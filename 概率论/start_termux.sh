#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

export PREFIX="${PREFIX:-/data/data/com.termux/files/usr}"
export PATH="${PREFIX}/bin:/system/bin:/system/xbin:${PATH:-}"
export PYTHONDONTWRITEBYTECODE=1

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_TAG="概率论"
APP_SLUG="prob"
SHORTCUT_NAME="概率论学习.sh"
BIN_ALIAS="prob-start"
HOST="127.0.0.1"
PORT="8766"
if [ -n "${EXAM_TEST_PORT:-}" ]; then
  PORT="$EXAM_TEST_PORT"
fi
URL="http://${HOST}:${PORT}/"

# 申请 Termux 唤醒锁，防止小米澎湃 OS 切后台 15 秒冻结 Python 进程
termux-wake-lock >/dev/null 2>&1 || true

detect_device() {
  if [ -n "${1:-}" ]; then
    printf '%s' "$1"
    return
  fi
  if [ -n "${PROB_DEVICE_ID:-}" ]; then
    printf '%s' "${PROB_DEVICE_ID}"
    return
  fi
  if [ -n "${EXAM_DEVICE_ID:-}" ]; then
    printf '%s' "$EXAM_DEVICE_ID"
    return
  fi
  if [ -n "${OO_DEVICE_ID:-}" ]; then
    printf '%s' "$OO_DEVICE_ID"
    return
  fi
  local model lowered
  model="$(getprop ro.product.model 2>/dev/null || true)"
  lowered="$(printf '%s' "$model" | tr '[:upper:]' '[:lower:]')"
  case "$lowered" in
    *pad*|*tablet*|*2409*|*2410*|*2401*)
      printf 'pad7'
      ;;
    *)
      printf 'phone17'
      ;;
  esac
}

DEV_ID="$(detect_device "${1:-}")"

find_python() {
  local cand
  for cand in python3 python "${PREFIX}/bin/python3" "${PREFIX}/bin/python"; do
    if command -v "$cand" >/dev/null 2>&1; then
      printf '%s' "$cand"
      return 0
    fi
    if [ -x "$cand" ]; then
      printf '%s' "$cand"
      return 0
    fi
  done
  return 1
}

PY_BIN="$(find_python || true)"
if [ -z "$PY_BIN" ]; then
  echo "[${APP_TAG}] 未检测到 Python，请先在 Termux 运行顶层 setup_termux.sh 或 bash \"$SCRIPT_DIR/termux_setup.sh\""
  exit 1
fi

is_port_bound() {
  "$PY_BIN" -c '
import socket, sys
host, port = sys.argv[1], int(sys.argv[2])
s = socket.socket()
s.settimeout(0.35)
rc = s.connect_ex((host, port))
s.close()
sys.exit(0 if rc == 0 else 1)
' "$HOST" "$PORT" >/dev/null 2>&1
}

# 使用 http.client 直连 127.0.0.1（彻底绕过 Clash/VPN 系统代理），并校验科目与工作目录一致
is_server_alive() {
  "$PY_BIN" -c '
import http.client, json, os, sys
host, port, expected_slug, expected_root = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
try:
    conn = http.client.HTTPConnection(host, port, timeout=1.2)
    conn.request("GET", "/api/ping")
    resp = conn.getresponse()
    raw = resp.read().decode("utf-8", errors="replace")
    conn.close()
    if resp.status != 200:
        sys.exit(1)
    payload = json.loads(raw)
    if payload.get("ok") is not True:
        sys.exit(1)
    if payload.get("chatSyncVersion") != 1:
        sys.exit(1)
    course = payload.get("course")
    if course is not None and course != expected_slug:
        sys.exit(1)
    reported_root = payload.get("root")
    if not reported_root:
        sys.exit(1)
    if os.path.normcase(os.path.realpath(reported_root)) != os.path.normcase(os.path.realpath(expected_root)):
        sys.exit(1)
    sys.exit(0)
except Exception:
    sys.exit(1)
' "$HOST" "$PORT" "$APP_SLUG" "$SCRIPT_DIR" >/dev/null 2>&1
}

# 纯 Python 扫描 PID 文件、/api/ping 与 /proc（不依赖 procps/pkill 正则），按端口精准清理当前科目进程
cleanup_stale_server() {
  "$PY_BIN" -c '
import http.client, json, os, signal, socket, sys, time

host = sys.argv[1]
port = int(sys.argv[2])
app_slug = sys.argv[3]
pid_files = [p for p in sys.argv[4:] if p]

def port_open() -> bool:
    s = socket.socket()
    s.settimeout(0.25)
    try:
        return s.connect_ex((host, port)) == 0
    finally:
        s.close()

def pid_alive(pid: int) -> bool:
    if pid <= 1 or pid == os.getpid() or pid == os.getppid():
        return False
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False

pids = set()

# 1. 若端口上已有旧/错目录服务在响应 /api/ping，先取其返回的 pid
try:
    conn = http.client.HTTPConnection(host, port, timeout=0.6)
    conn.request("GET", "/api/ping")
    resp = conn.getresponse()
    data = json.loads(resp.read().decode("utf-8", errors="replace"))
    conn.close()
    if isinstance(data, dict) and isinstance(data.get("pid"), int):
        pids.add(data["pid"])
except Exception:
    pass

# 2. 读取当前与历史遗留 PID 文件
for pf in pid_files:
    if os.path.isfile(pf):
        try:
            txt = open(pf, "r", encoding="utf-8", errors="ignore").read().strip()
            if txt.isdigit():
                pids.add(int(txt))
        except OSError:
            pass
        try:
            os.remove(pf)
        except OSError:
            pass

# 3. 扫描 /proc/[0-9]*/cmdline（Android/Termux 原生可用），仅匹配当前 PORT 的 server.py
if os.path.isdir("/proc"):
    port_str = str(port)
    for name in os.listdir("/proc"):
        if not name.isdigit():
            continue
        pid = int(name)
        if pid <= 1 or pid == os.getpid() or pid == os.getppid():
            continue
        try:
            raw = open(f"/proc/{pid}/cmdline", "rb").read()
        except OSError:
            continue
        if not raw:
            continue
        args = [a.decode("utf-8", errors="ignore") for a in raw.split(bytes([0])) if a]
        if not any(os.path.basename(a) == "server.py" or a.endswith("/server.py") for a in args):
            continue
        matched = False
        for i, a in enumerate(args):
            if a == "--port" and i + 1 < len(args) and args[i + 1] == port_str:
                matched = True
                break
            if a == f"--port={port_str}":
                matched = True
                break
        if not matched and "--port" not in args and not any(a.startswith("--port=") for a in args):
            joined = " ".join(args)
            if app_slug == "oop" and port == 8765 and ("面向对象" in joined or "ObjectOrient" in joined):
                matched = True
            elif app_slug == "prob" and port == 8766 and "概率论" in joined:
                matched = True
        if matched:
            pids.add(pid)

pids = {p for p in pids if p > 1 and p != os.getpid() and p != os.getppid()}

# 先发 SIGTERM 优雅停止
for pid in list(pids):
    try:
        os.kill(pid, signal.SIGTERM)
    except OSError:
        pass

for _ in range(10):
    if not port_open() and not any(pid_alive(p) for p in pids):
        break
    time.sleep(0.15)

# 若仍占用端口或进程被澎湃 OS 冻结未响应 SIGTERM，强制 SIGKILL
if port_open() or any(pid_alive(p) for p in pids):
    kill_sig = getattr(signal, "SIGKILL", signal.SIGTERM)
    for pid in list(pids):
        try:
            os.kill(pid, kill_sig)
        except OSError:
            pass
    for _ in range(8):
        if not port_open():
            break
        time.sleep(0.15)
' "$HOST" "$PORT" "$APP_SLUG" "$PID_FILE" "$LEGACY_PID_FILE" >/dev/null 2>&1 || true

  # 兜底：若端口仍被占且系统存在 pkill，再尝试一次按端口强杀
  if is_port_bound && command -v pkill >/dev/null 2>&1; then
    pkill -9 -f "server\.py.*--port ${PORT}" >/dev/null 2>&1 || true
    sleep 0.25
  fi
}

start_server_detached() {
  "$PY_BIN" -c '
import os, subprocess, sys
server_py, host, port, dev_id, script_dir, log_file, pid_file = sys.argv[1:8]
kwargs = dict(
    cwd=script_dir,
    stdin=subprocess.DEVNULL,
    close_fds=True,
)
if os.name == "nt":
    kwargs["creationflags"] = (
        getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
        | getattr(subprocess, "DETACHED_PROCESS", 0)
    )
else:
    kwargs["start_new_session"] = True
with open(log_file, "wb") as lf:
    proc = subprocess.Popen(
        [sys.executable, server_py, "--host", host, "--port", port, "--device", dev_id],
        stdout=lf,
        stderr=subprocess.STDOUT,
        **kwargs,
    )
with open(pid_file, "w", encoding="utf-8", newline=chr(10)) as pf:
    pf.write(str(proc.pid) + chr(10))
' "$SCRIPT_DIR/server.py" "$HOST" "$PORT" "$DEV_ID" "$SCRIPT_DIR" "$LOG_FILE" "$PID_FILE"
}

is_pid_running() {
  local target_pid="$1"
  [ -n "$target_pid" ] || return 1
  "$PY_BIN" -c '
import os, sys
pid = int(sys.argv[1])
try:
    os.kill(pid, 0)
    sys.exit(0)
except OSError:
    sys.exit(1)
' "$target_pid" >/dev/null 2>&1
}

open_browser() {
  if [ "${EXAM_NO_BROWSER:-0}" = "1" ]; then
    echo "[${APP_TAG}] 已跳过浏览器唤起 (EXAM_NO_BROWSER=1): $URL"
    return 0
  fi
  local opened=0
  if command -v termux-open-url >/dev/null 2>&1; then
    if termux-open-url "$URL" >/dev/null 2>&1; then
      opened=1
    fi
  fi
  if [ "$opened" -eq 0 ] && command -v am >/dev/null 2>&1; then
    if am start --user 0 -a android.intent.action.VIEW -d "$URL" >/dev/null 2>&1; then
      opened=1
    elif am start -a android.intent.action.VIEW -d "$URL" >/dev/null 2>&1; then
      opened=1
    fi
  fi
  if [ "$opened" -eq 0 ]; then
    echo "[${APP_TAG}] 提示: 自动唤起浏览器未成功，请手动在浏览器打开: $URL"
    echo "[${APP_TAG}] 小米澎湃 OS 请在「设置 -> 应用管理 -> Termux -> 权限管理」开启「后台弹出界面」权限。"
  fi
}

LOG_DIR="${TMPDIR:-${PREFIX}/tmp}"
mkdir -p "$LOG_DIR"
LOG_FILE="$LOG_DIR/${APP_SLUG}_server_${PORT}.log"
PID_FILE="$LOG_DIR/${APP_SLUG}_server_${PORT}.pid"
LEGACY_PID_FILE=""

if [ ! -s "$SCRIPT_DIR/chatgpt_bridge/local.py" ] || ! grep -q 'chatSyncVersion' "$SCRIPT_DIR/server.py"; then
  echo "[${APP_TAG}] 同步文件尚未到齐，请完成 DriveSync 同步后重试。"
  exit 1
fi

if is_server_alive; then
  echo "[${APP_TAG}] 本地服务健康运行中 ($URL)，直接打开浏览器..."
  open_browser
  exit 0
fi

# 端口被占用（僵死、被系统冻结或仍运行旧目录版本）或残留 PID 文件，精准清理当前 PORT
if is_port_bound || [ -f "$PID_FILE" ] || { [ -n "$LEGACY_PID_FILE" ] && [ -f "$LEGACY_PID_FILE" ]; }; then
  echo "[${APP_TAG}] 检测到旧服务无响应或目录已更新，正在按端口 ${PORT} 精准清理并重启..."
  cleanup_stale_server
fi

echo "[${APP_TAG}] 启动本地服务 ($URL, device=$DEV_ID)..."
start_server_detached
SERVER_PID="$(cat "$PID_FILE" 2>/dev/null || true)"

for _ in $(seq 1 32); do
  if is_server_alive; then
    echo "[${APP_TAG}] 服务就绪 (PID=$SERVER_PID)，正在唤起浏览器: $URL"
    open_browser
    exit 0
  fi
  if ! is_pid_running "$SERVER_PID"; then
    break
  fi
  sleep 0.25
done

echo "[${APP_TAG}] 错误: 服务启动失败或超时 (/api/ping 未就绪)，日志文件: $LOG_FILE"
if [ -f "$LOG_FILE" ]; then
  echo "---------- 最近服务日志 ----------"
  tail -n 25 "$LOG_FILE" 2>/dev/null || cat "$LOG_FILE" 2>/dev/null || true
  echo "----------------------------------"
fi
exit 1
