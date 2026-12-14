#!/usr/bin/env python3
"""Zero-dependency HTTP server & multi-device progress sync for ObjectOrient."""

from __future__ import annotations

import argparse
import bisect
from dataclasses import dataclass
from typing import Literal
import email.utils
import http.server
import json
import os
import platform
import posixpath
import re
import shutil
import socket
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True
from chatgpt_bridge import local

ROOT_DIR = Path(__file__).resolve().parent
SYNC_DEVICES_DIR = ROOT_DIR / "sync" / "devices"
DEFAULT_PORT = 8765
DEFAULT_HOST = "127.0.0.1"
MAX_POST_BYTES = 16 * 1024 * 1024
COPY_CHUNK_SIZE = 256 * 1024
LARGE_FULL_RESPONSE_BYTES = 2 * 1024 * 1024
REQUEST_TIMEOUT_SECONDS = 15
SILENT_NET_ERRORS = (
    BrokenPipeError,
    ConnectionResetError,
    TimeoutError,
    socket.timeout,
    OSError,
)

MIME_TYPES: dict[str, str] = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".wasm": "application/wasm",
    ".bcmap": "application/octet-stream",
    ".pdf": "application/pdf",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".txt": "text/plain; charset=utf-8",
    ".md": "text/markdown; charset=utf-8",
    ".csv": "text/csv; charset=utf-8",
}

PROGRESS_BUCKETS = ("questions", "flashcards", "lessons", "checklist", "notes", "chatSessions")
WRITE_LOCK = threading.Lock()
MAX_CPP_SOURCE_BYTES = 64 * 1024
MAX_CPP_OUTPUT_CHARS = 16000
CPP_COMPILE_TIMEOUT = 10
CPP_RUN_TIMEOUT = 4
_CPP_COMPILER_CACHE: tuple[str | None, str] | None = None


def detect_cpp_compiler() -> tuple[str | None, str]:
    """Detect local g++ or clang++ once and cache its version string."""
    global _CPP_COMPILER_CACHE
    if _CPP_COMPILER_CACHE is not None:
        return _CPP_COMPILER_CACHE
    for name in ("g++", "clang++"):
        exe = shutil.which(name)
        if exe:
            try:
                out = subprocess.check_output(
                    [exe, "--version"],
                    stderr=subprocess.STDOUT,
                    text=True,
                    timeout=3,
                )
                first_line = (out.splitlines() or [name])[0].strip()[:120]
            except Exception:
                first_line = name
            _CPP_COMPILER_CACHE = (exe, first_line)
            return _CPP_COMPILER_CACHE
    _CPP_COMPILER_CACHE = (None, "")
    return _CPP_COMPILER_CACHE


def run_cpp_snippet(code: str, stdin_text: str = "") -> dict[str, Any]:
    """Compile and execute a C++17 snippet in an isolated temp directory."""
    compiler_exe, compiler_ver = detect_cpp_compiler()
    if not compiler_exe:
        return {
            "ok": False,
            "compiled": False,
            "error": "本机未检测到 g++ / clang++ 编译器，无法在线实测。",
        }
    if not isinstance(code, str) or not code.strip():
        return {"ok": False, "compiled": False, "error": "源码不能为空"}
    if len(code.encode("utf-8")) > MAX_CPP_SOURCE_BYTES:
        return {"ok": False, "compiled": False, "error": "源码超过 64KB 限制"}

    t0 = time.perf_counter()
    with tempfile.TemporaryDirectory(prefix="oo_cpp_") as td:
        td_path = Path(td)
        src_path = td_path / "main.cpp"
        exe_name = "main.exe" if os.name == "nt" else "main.out"
        exe_path = td_path / exe_name
        src_path.write_text(code, encoding="utf-8")

        try:
            cp = subprocess.run(
                [compiler_exe, "-std=c++17", "-O0", "-Wall", str(src_path), "-o", str(exe_path)],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=CPP_COMPILE_TIMEOUT,
            )
        except subprocess.TimeoutExpired:
            return {
                "ok": False,
                "compiled": False,
                "compiler": compiler_ver,
                "error": f"编译超时（>{CPP_COMPILE_TIMEOUT}s）",
            }
        except Exception as exc:
            return {
                "ok": False,
                "compiled": False,
                "compiler": compiler_ver,
                "error": f"调用编译器失败: {exc}",
            }

        compile_stderr = (cp.stderr or "").replace(str(td_path), "<sandbox>")[:MAX_CPP_OUTPUT_CHARS]
        if cp.returncode != 0:
            return {
                "ok": True,
                "compiled": False,
                "compiler": compiler_ver,
                "compileStderr": compile_stderr.strip(),
                "stdout": "",
                "stderr": "",
                "exitCode": cp.returncode,
                "elapsedMs": int((time.perf_counter() - t0) * 1000),
            }

        try:
            rp = subprocess.run(
                [str(exe_path)],
                input=stdin_text if isinstance(stdin_text, str) else "",
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=CPP_RUN_TIMEOUT,
                cwd=td,
            )
        except subprocess.TimeoutExpired:
            return {
                "ok": True,
                "compiled": True,
                "compiler": compiler_ver,
                "compileStderr": compile_stderr.strip(),
                "stdout": "",
                "stderr": f"运行超时（>{CPP_RUN_TIMEOUT}s，请检查是否存在死循环或缺少标准输入）",
                "exitCode": -1,
                "elapsedMs": int((time.perf_counter() - t0) * 1000),
            }
        except Exception as exc:
            return {
                "ok": False,
                "compiled": True,
                "compiler": compiler_ver,
                "error": f"运行可执行文件失败: {exc}",
            }

        stdout = (rp.stdout or "").replace("\r\n", "\n")[:MAX_CPP_OUTPUT_CHARS]
        stderr = (rp.stderr or "").replace("\r\n", "\n")[:MAX_CPP_OUTPUT_CHARS]
        return {
            "ok": True,
            "compiled": True,
            "compiler": compiler_ver,
            "compileStderr": compile_stderr.strip(),
            "stdout": stdout.rstrip("\n"),
            "stderr": stderr.strip(),
            "exitCode": rp.returncode,
            "elapsedMs": int((time.perf_counter() - t0) * 1000),
        }


def sanitize_device_id(raw: Any) -> str:
    """Keep only [A-Za-z0-9_-] for device identifiers."""
    if raw is None:
        return ""
    return re.sub(r"[^A-Za-z0-9_-]", "", str(raw).strip())[:64]


def detect_default_device() -> str:
    """Infer default device ID from env, Termux getprop, or platform.system()."""
    env_dev = sanitize_device_id(
        os.environ.get("OO_DEVICE_ID") or os.environ.get("EXAM_DEVICE_ID")
    )
    if env_dev:
        return env_dev

    system = platform.system().lower()
    if system == "windows":
        return "pc"

    # Termux / Android detection
    is_android = (
        "ANDROID_ROOT" in os.environ
        or "com.termux" in os.environ.get("PREFIX", "")
        or Path("/system/bin/getprop").exists()
    )
    if is_android:
        try:
            model = subprocess.check_output(
                ["getprop", "ro.product.model"],
                stderr=subprocess.DEVNULL,
                text=True,
                timeout=1.5,
            ).strip()
            lowered = model.lower()
            if any(k in lowered for k in ("pad", "tablet", "2409", "2410", "2401")):
                return "pad7"
            if model:
                return "phone17"
        except Exception:
            pass
        return "pad7"

    if system == "darwin":
        return "mac"

    node = sanitize_device_id(platform.node())
    return node or "pc"


def to_ms_timestamp(value: Any, fallback: int = 0) -> int:
    """Normalize numeric or ISO timestamp to integer milliseconds."""
    if isinstance(value, bool):
        return fallback
    if isinstance(value, (int, float)):
        ts = int(value)
        if 0 < ts < 10_000_000_000:
            ts *= 1000
        return ts if ts >= 0 else fallback
    if isinstance(value, str) and value.strip():
        text = value.strip()
        if text.isdigit():
            return to_ms_timestamp(int(text), fallback)
        try:
            from datetime import datetime

            dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
            return int(dt.timestamp() * 1000)
        except Exception:
            return fallback
    return fallback


def ensure_sync_dir() -> None:
    SYNC_DEVICES_DIR.mkdir(parents=True, exist_ok=True)


def list_and_load_devices() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Read all valid sync/devices/*.json files safely."""
    ensure_sync_dir()
    loaded: list[dict[str, Any]] = []
    summaries: list[dict[str, Any]] = []

    for path in sorted(SYNC_DEVICES_DIR.glob("*.json")):
        if path.name.startswith("."):
            continue
        safe_id = sanitize_device_id(path.stem)
        if not safe_id or safe_id != path.stem:
            continue
        try:
            stat = path.stat()
            raw = json.loads(path.read_text(encoding="utf-8"))
            if not isinstance(raw, dict):
                continue
        except (OSError, UnicodeDecodeError, json.JSONDecodeError):
            continue

        file_mtime_ms = int(stat.st_mtime * 1000)
        state = raw.get("state") if isinstance(raw.get("state"), dict) else raw
        doc_ts = to_ms_timestamp(
            raw.get("updatedAt"),
            to_ms_timestamp(state.get("updatedAt") if isinstance(state, dict) else 0, file_mtime_ms),
        )
        device_id = safe_id
        loaded.append(
            {
                "id": device_id,
                "updatedAt": doc_ts,
                "state": state if isinstance(state, dict) else {},
            }
        )
        summaries.append({"id": device_id, "updatedAt": doc_ts})

    summaries.sort(key=lambda item: (-item["updatedAt"], item["id"]))
    loaded.sort(key=lambda item: (item["updatedAt"], item["id"]))
    return loaded, summaries


def merge_device_states(loaded: list[dict[str, Any]]) -> dict[str, Any]:
    """Merge per-item entries across all devices by latest updatedAt (ms)."""
    merged: dict[str, Any] = {bucket: {} for bucket in PROGRESS_BUCKETS}
    bucket_ts: dict[str, dict[str, tuple[int, int]]] = {bucket: {} for bucket in PROGRESS_BUCKETS}
    extra_ts: dict[str, int] = {}
    max_updated_at = 0

    for dev in loaded:
        dev_ts = int(dev.get("updatedAt", 0))
        if dev_ts > max_updated_at:
            max_updated_at = dev_ts
        state = dev.get("state")
        if not isinstance(state, dict):
            continue

        state_ts = to_ms_timestamp(state.get("updatedAt"), dev_ts)
        if state_ts > max_updated_at:
            max_updated_at = state_ts

        for bucket in PROGRESS_BUCKETS:
            entries = state.get(bucket)
            if not isinstance(entries, dict):
                continue
            target_bucket = merged[bucket]
            target_ts = bucket_ts[bucket]
            for key, val in entries.items():
                key_str = str(key)
                if isinstance(val, dict):
                    item_ts = to_ms_timestamp(val.get("updatedAt"), state_ts)
                else:
                    item_ts = state_ts
                max_updated_at = max(max_updated_at, item_ts)
                candidate_rank = (item_ts, dev_ts)
                prev_rank = target_ts.get(key_str)
                if prev_rank is None or candidate_rank >= prev_rank:
                    target_bucket[key_str] = val
                    target_ts[key_str] = candidate_rank

        if dev["id"].lower() == "chatgpt":
            continue
        pref_ts = to_ms_timestamp(state.get("prefsUpdatedAt"), state_ts)
        if ("theme" in state or "font" in state) and pref_ts >= merged.get("prefsUpdatedAt", -1):
            for name in ("theme", "font"):
                if name in state:
                    merged[name] = state[name]
            merged["prefsUpdatedAt"] = pref_ts

        # Preserve any extra top-level state keys cleanly (e.g., settings/prefs)
        for key, val in state.items():
            if key in PROGRESS_BUCKETS or key in ("updatedAt", "theme", "font", "prefsUpdatedAt"):
                continue
            if isinstance(val, dict):
                existing = merged.get(key)
                if not isinstance(existing, dict):
                    merged[key] = {}
                    extra_ts[key] = state_ts
                if state_ts >= extra_ts.get(key, -1):
                    # Merge dict entries if they carry updatedAt, else update latest
                    for sub_k, sub_v in val.items():
                        sub_key = str(sub_k)
                        cur_sub = merged[key].get(sub_key)
                        sub_ts = to_ms_timestamp(
                            sub_v.get("updatedAt") if isinstance(sub_v, dict) else None,
                            state_ts,
                        )
                        cur_ts = to_ms_timestamp(
                            cur_sub.get("updatedAt") if isinstance(cur_sub, dict) else None,
                            extra_ts.get(key, 0),
                        )
                        if sub_key not in merged[key] or sub_ts >= cur_ts:
                            merged[key][sub_key] = sub_v
                    extra_ts[key] = state_ts
            else:
                if key not in merged or state_ts >= extra_ts.get(key, -1):
                    merged[key] = val
                    extra_ts[key] = state_ts

    merged["updatedAt"] = max_updated_at
    return merged


def atomic_write_json(target_path: Path, payload: dict[str, Any]) -> None:
    """Atomically write JSON via temp file + fsync + os.replace."""
    ensure_sync_dir()
    tmp_name = f".{target_path.stem}.{os.getpid()}.{threading.get_ident()}.tmp"
    tmp_path = target_path.parent / tmp_name
    data = json.dumps(payload, ensure_ascii=False, indent=2)
    try:
        with open(tmp_path, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(data)
            fh.write("\n")
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp_path, target_path)
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass


def parse_range_header(header_value: str, file_size: int) -> tuple[str, list[tuple[int, int]]]:
    """
    Parse RFC 7233 Range header.
    Returns (status, ranges) where status is 'none' | 'ok' | 'invalid' | 'unsatisfiable'.
    """
    if not header_value:
        return "none", []
    value = header_value.strip()
    if not value.lower().startswith("bytes="):
        return "none", []
    spec_str = value[6:].strip()
    if not spec_str:
        return "invalid", []

    specs = [part.strip() for part in spec_str.split(",")]
    parsed: list[tuple[int, int]] = []
    has_unsatisfiable = False

    for spec in specs:
        if "-" not in spec:
            return "invalid", []
        start_str, end_str = spec.split("-", 1)
        start_str = start_str.strip()
        end_str = end_str.strip()

        if start_str == "" and end_str == "":
            return "invalid", []
        if file_size == 0:
            has_unsatisfiable = True
            continue

        try:
            if start_str == "":
                # Suffix byte-range: bytes=-N
                suffix_len = int(end_str)
                if suffix_len <= 0:
                    has_unsatisfiable = True
                    continue
                start = max(0, file_size - suffix_len)
                end = file_size - 1
            elif end_str == "":
                # Open-ended: bytes=N-
                start = int(start_str)
                if start < 0:
                    return "invalid", []
                if start >= file_size:
                    has_unsatisfiable = True
                    continue
                end = file_size - 1
            else:
                start = int(start_str)
                end = int(end_str)
                if start < 0 or end < start:
                    return "invalid", []
                if start >= file_size:
                    has_unsatisfiable = True
                    continue
                end = min(end, file_size - 1)
        except ValueError:
            return "invalid", []

        parsed.append((start, end))

    if not parsed:
        return ("unsatisfiable" if has_unsatisfiable else "invalid"), []
    return "ok", parsed


@dataclass(frozen=True)
class StaticAsset:
    kind: Literal["file", "parts"]
    virtual_path: Path
    size: int
    mtime: float
    mtime_ns: int
    etag: str
    parts: tuple[tuple[Path, int, int], ...] = ()
    part_ends: tuple[int, ...] = ()


_MANIFEST_CACHE_LOCK = threading.Lock()
# key: manifest_path -> (manifest_mtime_ns, manifest_size, StaticAsset)
_MANIFEST_CACHE: dict[Path, tuple[int, int, StaticAsset]] = {}


def _load_parts_asset(virtual_path: Path, parts_dir: Path) -> tuple[str, StaticAsset | None]:
    """
    解析 <file>.parts/manifest.json。
    返回 ("ok", StaticAsset) | ("syncing", None) | ("missing", None)。
    """
    manifest_path = parts_dir / "manifest.json"
    if not manifest_path.is_file():
        return "missing", None

    try:
        m_stat = manifest_path.stat()
    except OSError:
        return "syncing", None

    with _MANIFEST_CACHE_LOCK:
        cached = _MANIFEST_CACHE.get(manifest_path)
        if cached and cached[0] == m_stat.st_mtime_ns and cached[1] == m_stat.st_size:
            asset = cached[2]
            # 全量复核所有分片存在且字节大小精确匹配（3–10 片，耗时 < 0.1 ms），杜绝中间分片缺失延迟报错
            try:
                if asset.parts and all(
                    p.is_file() and p.stat().st_size == sz
                    for p, _, sz in asset.parts
                ):
                    return "ok", asset
            except OSError:
                pass

    try:
        meta = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return "syncing", None

    raw_parts = meta.get("parts")
    total_size = meta.get("totalSize")
    if not isinstance(raw_parts, list) or not raw_parts or not isinstance(total_size, int) or total_size < 0:
        return "syncing", None

    entries: list[tuple[Path, int, int]] = []
    ends: list[int] = []
    offset = 0
    max_mtime = m_stat.st_mtime
    max_mtime_ns = m_stat.st_mtime_ns

    for item in raw_parts:
        if not isinstance(item, dict):
            return "syncing", None
        fname = item.get("file")
        expected_sz = item.get("size")
        if (
            not isinstance(fname, str)
            or not fname
            or Path(fname).name != fname
            or not isinstance(expected_sz, int)
            or expected_sz <= 0
        ):
            return "syncing", None

        p_path = (parts_dir / fname).resolve()
        try:
            p_path.relative_to(parts_dir.resolve())
            p_stat = p_path.stat()
        except (ValueError, OSError):
            return "syncing", None

        if p_stat.st_size != expected_sz:
            return "syncing", None

        entries.append((p_path, offset, expected_sz))
        offset += expected_sz
        ends.append(offset)
        if p_stat.st_mtime_ns > max_mtime_ns:
            max_mtime_ns = p_stat.st_mtime_ns
            max_mtime = p_stat.st_mtime

    if offset != total_size:
        return "syncing", None

    etag = f'"{int(max_mtime_ns):x}-{total_size:x}-p{len(entries)}"'
    asset = StaticAsset(
        kind="parts",
        virtual_path=virtual_path,
        size=total_size,
        mtime=max_mtime,
        mtime_ns=max_mtime_ns,
        etag=etag,
        parts=tuple(entries),
        part_ends=tuple(ends),
    )
    with _MANIFEST_CACHE_LOCK:
        _MANIFEST_CACHE[manifest_path] = (m_stat.st_mtime_ns, m_stat.st_size, asset)
    return "ok", asset


class ObjectOrientHandler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    default_device_id = "pc"
    disable_nagle_algorithm = True
    timeout = REQUEST_TIMEOUT_SECONDS

    def setup(self) -> None:
        super().setup()
        try:
            self.connection.settimeout(REQUEST_TIMEOUT_SECONDS)
        except OSError:
            pass

    def handle(self) -> None:
        try:
            super().handle()
        except SILENT_NET_ERRORS:
            self.close_connection = True

    def finish(self) -> None:
        try:
            super().finish()
        except SILENT_NET_ERRORS:
            pass

    def end_headers(self) -> None:
        if not self.path.startswith("/api/chatgpt/"):
            self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header(
            "Access-Control-Expose-Headers",
            "Accept-Ranges, Content-Range, Content-Length, ETag",
        )
        super().end_headers()

    def log_message(self, format: str, *args: Any) -> None:
        # Compact single-line server log
        sys.stderr.write(f"[{self.log_date_time_string()}] {self.address_string()} {format % args}\n")

    def _send_json(self, status: int, payload: dict[str, Any], send_body: bool = True) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if send_body:
            try:
                self.wfile.write(body)
            except SILENT_NET_ERRORS:
                self.close_connection = True

    def _resolve_static_asset(self, url_path: str) -> tuple[str, StaticAsset | None]:
        decoded = urllib.parse.unquote(url_path)
        norm = posixpath.normpath(decoded)
        if norm in ("/", "."):
            rel = "index.html"
        else:
            rel = norm.lstrip("/")
        if rel.startswith("..") or "/.." in rel or "\\.." in rel:
            return "missing", None

        candidate = (ROOT_DIR / rel).resolve()
        try:
            if any(part.startswith(".") for part in candidate.relative_to(ROOT_DIR).parts):
                return "missing", None
        except ValueError:
            return "missing", None

        # 禁止直接浏览 .parts 内部目录本身
        if candidate.name.endswith(".parts") and candidate.is_dir():
            return "missing", None

        # 1) 优先命中单文件（100% 向后兼容未拆分文件）
        if candidate.is_file():
            try:
                st = candidate.stat()
            except OSError:
                return "missing", None
            etag = f'"{int(st.st_mtime_ns):x}-{st.st_size:x}"'
            return "ok", StaticAsset(
                kind="file",
                virtual_path=candidate,
                size=st.st_size,
                mtime=st.st_mtime,
                mtime_ns=st.st_mtime_ns,
                etag=etag,
            )

        # 2) 回退命中同级 <name>.parts/ 虚拟分片资产
        parts_dir = candidate.parent / f"{candidate.name}.parts"
        if parts_dir.is_dir():
            return _load_parts_asset(candidate, parts_dir)

        # 3) 普通目录回退至 index.html
        if candidate.is_dir():
            idx_file = candidate / "index.html"
            if idx_file.is_file():
                try:
                    st = idx_file.stat()
                except OSError:
                    return "missing", None
                etag = f'"{int(st.st_mtime_ns):x}-{st.st_size:x}"'
                return "ok", StaticAsset(
                    kind="file",
                    virtual_path=idx_file,
                    size=st.st_size,
                    mtime=st.st_mtime,
                    mtime_ns=st.st_mtime_ns,
                    etag=etag,
                )

        return "missing", None

    def _cache_control_for(self, url_path: str) -> str:
        if url_path.startswith("/pdfs/") or url_path.startswith("/assets/pdfjs/"):
            return "public, max-age=86400"
        return "no-cache"

    def _mime_for(self, file_path: Path) -> str:
        return MIME_TYPES.get(file_path.suffix.lower(), "application/octet-stream")

    def _send_disposition_header(self, file_path: Path, is_download: bool) -> None:
        if is_download:
            encoded_name = urllib.parse.quote(file_path.name, safe="")
            self.send_header(
                "Content-Disposition",
                f"attachment; filename*=UTF-8''{encoded_name}",
            )
        elif file_path.suffix.lower() == ".pdf":
            self.send_header("Content-Disposition", "inline")

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Allow", "GET, HEAD, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Range, Content-Type, If-Range")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_HEAD(self) -> None:
        self._handle_get_or_head(send_body=False)

    def do_GET(self) -> None:
        self._handle_get_or_head(send_body=True)

    def _handle_get_or_head(self, send_body: bool) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/favicon.ico":
            self.send_response(204)
            self.send_header("Cache-Control", "public, max-age=86400")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return

        if path == "/api/ping":
            self._send_json(
                200,
                {
                    "ok": True,
                    "course": "oop",
                    "root": str(ROOT_DIR),
                    "chatSyncVersion": 1,
                    "pid": os.getpid(),
                    "ts": int(time.time() * 1000),
                    "device": self.default_device_id,
                },
                send_body=send_body,
            )
            return

        if path == "/api/chatgpt/summary":
            loaded, devices = list_and_load_devices()
            self._send_json(200, local.summary(merge_device_states(loaded), devices), send_body)
            return

        if path == "/api/info":
            _, devices = list_and_load_devices()
            compiler_exe, compiler_ver = detect_cpp_compiler()
            self._send_json(
                200,
                {
                    "ok": True,
                    "mode": "server",
                    "course": "oop",
                    "defaultDeviceId": self.default_device_id,
                    "devices": devices,
                    "cppRunner": bool(compiler_exe),
                    "cppCompiler": compiler_ver,
                },
                send_body=send_body,
            )
            return

        if path == "/api/progress":
            loaded, devices = list_and_load_devices()
            merged = merge_device_states(loaded)
            self._send_json(
                200,
                {
                    "ok": True,
                    "merged": merged,
                    "devices": devices,
                },
                send_body=send_body,
            )
            return

        if path.startswith("/api/"):
            self._send_json(404, {"ok": False, "error": "Unknown API endpoint"}, send_body=send_body)
            return

        asset_status, asset = self._resolve_static_asset(path)
        if asset_status == "syncing":
            self.send_response(503)
            msg = b"503 File parts are still syncing via DriveSync, please retry shortly."
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Retry-After", "5")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(msg)))
            self.end_headers()
            if send_body:
                try:
                    self.wfile.write(msg)
                except SILENT_NET_ERRORS:
                    self.close_connection = True
            return

        if asset_status != "ok" or asset is None:
            self.send_response(404)
            msg = b"404 Not Found"
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(msg)))
            self.end_headers()
            if send_body:
                try:
                    self.wfile.write(msg)
                except SILENT_NET_ERRORS:
                    self.close_connection = True
            return

        query_params = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
        is_download = "1" in query_params.get("download", [])

        file_path = asset.virtual_path
        file_size = asset.size
        mime_type = self._mime_for(file_path)
        cache_control = self._cache_control_for(path)
        last_modified = email.utils.formatdate(asset.mtime, usegmt=True)
        etag = asset.etag

        range_header = self.headers.get("Range", "")
        if_range = self.headers.get("If-Range", "").strip()
        if if_range and if_range not in (etag, last_modified):
            range_status, ranges = "none", []
        else:
            range_status, ranges = parse_range_header(range_header, file_size)

        if range_status == "unsatisfiable":
            self.send_response(416)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Range", f"bytes */{file_size}")
            self.send_header("Content-Length", "0")
            self.send_header("Cache-Control", cache_control)
            self.end_headers()
            return

        if range_status == "ok" and len(ranges) == 1:
            start, end = ranges[0]
            content_len = end - start + 1
            self.send_response(206)
            self.send_header("Content-Type", mime_type)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
            self.send_header("Content-Length", str(content_len))
            self.send_header("Last-Modified", last_modified)
            self.send_header("ETag", etag)
            self.send_header("Cache-Control", cache_control)
            self._send_disposition_header(file_path, is_download)
            self.end_headers()
            if send_body:
                self._stream_asset_range(asset, start, content_len)
            return

        if range_status == "ok" and len(ranges) > 1:
            boundary = f"oo_range_{os.getpid()}_{int(time.time() * 1000)}"
            parts_meta: list[tuple[bytes, int, int]] = []
            total_len = 0
            for start, end in ranges:
                part_header = (
                    f"--{boundary}\r\n"
                    f"Content-Type: {mime_type}\r\n"
                    f"Content-Range: bytes {start}-{end}/{file_size}\r\n"
                    f"\r\n"
                ).encode("ascii")
                part_len = end - start + 1
                parts_meta.append((part_header, start, part_len))
                total_len += len(part_header) + part_len + 2  # + \r\n
            closing = f"--{boundary}--\r\n".encode("ascii")
            total_len += len(closing)

            self.send_response(206)
            self.send_header("Content-Type", f"multipart/byteranges; boundary={boundary}")
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(total_len))
            self.send_header("Last-Modified", last_modified)
            self.send_header("ETag", etag)
            self.send_header("Cache-Control", cache_control)
            self._send_disposition_header(file_path, is_download)
            self.end_headers()
            if send_body:
                try:
                    for part_header, start, part_len in parts_meta:
                        self.wfile.write(part_header)
                        if not self._stream_asset_range(asset, start, part_len):
                            return
                        self.wfile.write(b"\r\n")
                    self.wfile.write(closing)
                except SILENT_NET_ERRORS:
                    self.close_connection = True
            return

        # Full 200 OK response (含 ?download=1 完整单文件下载)
        self.send_response(200)
        self.send_header("Content-Type", mime_type)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(file_size))
        self.send_header("Last-Modified", last_modified)
        self.send_header("ETag", etag)
        self.send_header("Cache-Control", cache_control)
        self._send_disposition_header(file_path, is_download)
        if file_size > LARGE_FULL_RESPONSE_BYTES:
            self.send_header("Connection", "close")
            self.close_connection = True
        self.end_headers()
        if send_body and file_size > 0:
            self._stream_asset_range(asset, 0, file_size)

    def _copy_exact(self, fh: Any, start: int, length: int) -> bool:
        try:
            fh.seek(start)
            remaining = length
            while remaining > 0:
                chunk = fh.read(min(COPY_CHUNK_SIZE, remaining))
                if not chunk:
                    break
                self.wfile.write(chunk)
                remaining -= len(chunk)
            return True
        except SILENT_NET_ERRORS:
            self.close_connection = True
            return False

    def _stream_range(self, file_path: Path, start: int, length: int) -> bool:
        try:
            with open(file_path, "rb") as fh:
                return self._copy_exact(fh, start, length)
        except SILENT_NET_ERRORS:
            self.close_connection = True
            return False

    def _stream_asset_range(self, asset: StaticAsset, start: int, length: int) -> bool:
        if length <= 0:
            return True
        if asset.kind == "file":
            return self._stream_range(asset.virtual_path, start, length)

        cur = start
        remaining = length
        idx = bisect.bisect_right(asset.part_ends, cur)
        try:
            while remaining > 0 and idx < len(asset.parts):
                p_path, p_start, p_size = asset.parts[idx]
                local_off = cur - p_start
                take = min(remaining, p_size - local_off)
                with open(p_path, "rb") as fh:
                    if not self._copy_exact(fh, local_off, take):
                        return False
                cur += take
                remaining -= take
                idx += 1
            return True
        except SILENT_NET_ERRORS:
            self.close_connection = True
            return False

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path not in ("/api/progress", "/api/run_cpp", "/api/chatgpt/merge_delta"):
            self._send_json(404, {"ok": False, "error": "Unknown API endpoint"})
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"ok": False, "error": "Invalid Content-Length"})
            return

        if parsed.path == "/api/chatgpt/merge_delta":
            origin = self.headers.get("Origin")
            if (self.headers.get_content_type() != "application/json" or content_length > 65536
                    or (origin and origin not in ("http://" + self.headers.get("Host", ""),
                                                 "https://" + self.headers.get("Host", "")))):
                self.close_connection = True
                self._send_json(400, {"ok": False, "error": "需要同源 JSON，最大 64 KiB"})
                return

        if content_length <= 0 or content_length > MAX_POST_BYTES:
            self._send_json(400, {"ok": False, "error": "Invalid payload size"})
            return

        try:
            raw_body = self.rfile.read(content_length)
        except SILENT_NET_ERRORS:
            self.close_connection = True
            return

        try:
            body = json.loads(raw_body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            self._send_json(400, {"ok": False, "error": "Invalid JSON body"})
            return

        if not isinstance(body, dict):
            self._send_json(400, {"ok": False, "error": "JSON body must be an object"})
            return

        if parsed.path == "/api/run_cpp":
            code = body.get("code", "")
            stdin_text = body.get("stdin", "")
            result = run_cpp_snippet(code, stdin_text)
            status = 200 if result.get("ok") else 400
            self._send_json(status, result)
            return

        if parsed.path == "/api/chatgpt/merge_delta":
            try:
                with WRITE_LOCK:
                    loaded, _ = list_and_load_devices()
                    target = SYNC_DEVICES_DIR / "chatgpt.json"
                    old = next((d["state"] for d in loaded if d["id"] == "chatgpt"), None)
                    if target.is_symlink() or (target.exists() and (old is None or "state" in old)):
                        raise ValueError("已有 ChatGPT 记录异常，请检查后重试")
                    merged = merge_device_states(loaded)
                    stamp = max(int(time.time() * 1000), merged["updatedAt"] + 1)
                    doc = local.apply_delta(body, merged, old or {}, stamp)
                    atomic_write_json(target, doc)
                    loaded, devices = list_and_load_devices()
                self._send_json(200, dict(ok=True, merged=merge_device_states(loaded), devices=devices))
            except ValueError as exc:
                self._send_json(400, dict(ok=False, error=str(exc)))
            except OSError:
                self._send_json(500, dict(ok=False, error="写入失败，请检查同步目录"))
            return

        raw_dev = body.get("deviceId")
        if raw_dev is None:
            raw_dev = body.get("device_id")

        if raw_dev is None or str(raw_dev).strip() == "":
            safe_dev = self.default_device_id
        else:
            safe_dev = sanitize_device_id(raw_dev)
            if not safe_dev:
                self._send_json(400, {"ok": False, "error": "Invalid deviceId"})
                return

        if safe_dev.lower() == "chatgpt":
            self._send_json(400, {"ok": False, "error": "ChatGPT 为保留设备名"})
            return

        state = body.get("state")
        if state is None:
            # Compatibility fallback if caller posted flat fields
            state = {k: body[k] for k in PROGRESS_BUCKETS if isinstance(body.get(k), dict)}
        elif not isinstance(state, dict):
            self._send_json(400, {"ok": False, "error": "state must be an object"})
            return

        now_ms = int(time.time() * 1000)
        doc_updated_at = to_ms_timestamp(
            body.get("updatedAt"),
            to_ms_timestamp(state.get("updatedAt"), now_ms),
        )

        record = {
            "deviceId": safe_dev,
            "updatedAt": doc_updated_at,
            "state": state,
        }

        target_file = SYNC_DEVICES_DIR / f"{safe_dev}.json"
        with WRITE_LOCK:
            atomic_write_json(target_file, record)
            loaded, devices = list_and_load_devices()
            merged = merge_device_states(loaded)

        self._send_json(
            200,
            {
                "ok": True,
                "deviceId": safe_dev,
                "updatedAt": doc_updated_at,
                "merged": merged,
                "devices": devices,
            },
        )


class ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    request_queue_size = 128
    daemon_threads = True
    allow_reuse_address = True

    def handle_error(self, request: Any, client_address: Any) -> None:
        _, exc, _ = sys.exc_info()
        if isinstance(exc, SILENT_NET_ERRORS):
            return
        super().handle_error(request, client_address)


def main() -> None:
    parser = argparse.ArgumentParser(description="ObjectOrient local learning & sync server")
    parser.add_argument("--host", default=DEFAULT_HOST, help=f"Bind host (default: {DEFAULT_HOST})")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help=f"Bind port (default: {DEFAULT_PORT})")
    parser.add_argument(
        "--device",
        default=None,
        help="Default deviceId (pc / pad7 / phone17; auto-detected if omitted)",
    )
    args = parser.parse_args()

    default_dev = sanitize_device_id(args.device) if args.device else detect_default_device()
    if not default_dev:
        default_dev = detect_default_device()

    ensure_sync_dir()
    ObjectOrientHandler.default_device_id = default_dev

    server = ThreadingHTTPServer((args.host, args.port), ObjectOrientHandler)
    print(
        f"[ObjectOrient] Serving {ROOT_DIR} at http://{args.host}:{args.port}/ (device={default_dev})",
        flush=True,
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[ObjectOrient] Shutting down server...", flush=True)
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
