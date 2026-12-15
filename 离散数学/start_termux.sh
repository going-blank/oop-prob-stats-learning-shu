#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

export PREFIX="${PREFIX:-/data/data/com.termux/files/usr}"
export PATH="${PREFIX}/bin:/system/bin:/system/xbin:${PATH:-}"
export PYTHONDONTWRITEBYTECODE=1

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_TAG="离散数学"
APP_SLUG="discrete"
SHORTCUT_NAME="离散数学学习.sh"
BIN_ALIAS="discrete-start"
HOST="127.0.0.1"
PORT="8768"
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
  if [ -n "${DISCRETE_DEVICE_ID:-}" ]; then
    printf '%s' "${DISCRETE_DEVICE_ID}"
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
  "$PY_BIN" -B -c '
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
  "$PY_BIN" -B -c '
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
    if course is None:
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

# 纯 Python 精准清理当前科目旧进程（P2-5 防 PID 复用误杀：每次发信号前重读 /proc/<pid>/cmdline 校验 server.py 与端口/目录归属）
cleanup_stale_server() {
  "$PY_BIN" -B -c '
import http.client, json, os, shlex, signal, socket, subprocess, sys, time

host = sys.argv[1]
port = int(sys.argv[2])
app_slug = sys.argv[3]
script_dir = os.path.normcase(os.path.realpath(sys.argv[4]))
pid_files = [p for p in sys.argv[5:] if p]
port_str = str(port)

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

def read_cmdline_args(pid: int) -> list[str]:
    if os.path.isdir("/proc"):
        try:
            raw = open(f"/proc/{pid}/cmdline", "rb").read()
        except OSError:
            return []
        if not raw:
            return []
        return [a.decode("utf-8", errors="ignore") for a in raw.split(bytes([0])) if a]
    if os.name == "nt":
        try:
            out = subprocess.check_output(
                [
                    "powershell",
                    "-NoProfile",
                    "-Command",
                    f"(Get-CimInstance Win32_Process -Filter \"ProcessId={pid}\" -ErrorAction SilentlyContinue).CommandLine",
                ],
                stderr=subprocess.DEVNULL,
                text=True,
                timeout=3.0,
            ).strip()
            if not out:
                return []
            return [tok.strip("\"'\''") for tok in shlex.split(out, posix=False) if tok.strip("\"'\''")]
        except Exception:
            return []
    return []

def is_verified_target_pid(pid: int) -> bool:
    if pid <= 1 or pid == os.getpid() or pid == os.getppid():
        return False
    args = read_cmdline_args(pid)
    if not args:
        return False
    if not os.path.basename(args[0]).lower().startswith("python"):
        return False
    rest = args[1:]
    while rest and rest[0] in ("-B", "-u", "-O", "-I"):
        rest = rest[1:]
    if not rest:
        return False
    script = rest[0]
    if not os.path.isabs(script):
        try:
            script = os.path.join(os.readlink(f"/proc/{pid}/cwd"), script)
        except OSError:
            return False
    if os.path.normcase(os.path.realpath(script)) != os.path.join(script_dir, "server.py"):
        return False
    ports = [rest[i+1] if i+1 < len(rest) else "" for i, a in enumerate(rest) if a == "--port"]
    ports.extend(a.split("=", 1)[1] for a in rest if a.startswith("--port="))
    return ports == [port_str] if ports else port == 8768

candidates = set()

# 1. 若端口上已有旧/错目录服务在响应 /api/ping，记录其返回的 pid（杀前仍必须经 cmdline 二次验证）
try:
    conn = http.client.HTTPConnection(host, port, timeout=0.6)
    conn.request("GET", "/api/ping")
    resp = conn.getresponse()
    data = json.loads(resp.read().decode("utf-8", errors="replace"))
    conn.close()
    if isinstance(data, dict) and isinstance(data.get("pid"), int):
        candidates.add(data["pid"])
except Exception:
    pass

# 2. 读取当前 PID 文件并清理文件本身（杀前必须经 cmdline 二次验证，防止 PID 复用误杀无关进程）
for pf in pid_files:
    if os.path.isfile(pf):
        try:
            txt = open(pf, "r", encoding="utf-8", errors="ignore").read().strip()
            if txt.isdigit():
                candidates.add(int(txt))
        except OSError:
            pass
        try:
            os.remove(pf)
        except OSError:
            pass

# 3. 扫描 /proc/[0-9]*/cmdline（Android/Termux 原生可用），发现归属本端口的 server.py
if os.path.isdir("/proc"):
    for name in os.listdir("/proc"):
        if not name.isdigit():
            continue
        pid = int(name)
        if is_verified_target_pid(pid):
            candidates.add(pid)

verified_pids = {p for p in candidates if is_verified_target_pid(p)}

# 发送 SIGTERM 前再次核验每个 PID 的实时 cmdline
for pid in list(verified_pids):
    if not is_verified_target_pid(pid):
        verified_pids.discard(pid)
        continue
    try:
        os.kill(pid, signal.SIGTERM)
    except OSError:
        pass

for _ in range(10):
    if not port_open() and not any(pid_alive(p) for p in verified_pids):
        break
    time.sleep(0.15)

# 若仍占用端口或进程被澎湃 OS 冻结未响应 SIGTERM，发送 SIGKILL 前再次重验 cmdline
if port_open() or any(pid_alive(p) for p in verified_pids):
    kill_sig = getattr(signal, "SIGKILL", signal.SIGTERM)
    for pid in list(verified_pids):
        if not is_verified_target_pid(pid):
            continue
        try:
            os.kill(pid, kill_sig)
        except OSError:
            pass
    for _ in range(8):
        if not port_open():
            break
        time.sleep(0.15)
' "$HOST" "$PORT" "$APP_SLUG" "$SCRIPT_DIR" "$PID_FILE" "$LEGACY_PID_FILE" >/dev/null 2>&1 || true
}

start_server_detached() {
  "$PY_BIN" -B -c '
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
        [sys.executable, "-B", server_py, "--host", host, "--port", port, "--device", dev_id],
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
  "$PY_BIN" -B -c '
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

# 端口被占用（僵死、被系统冻结或仍运行旧目录版本）或残留 PID 文件，精准核验后清理当前 PORT
if is_port_bound || [ -f "$PID_FILE" ] || { [ -n "$LEGACY_PID_FILE" ] && [ -f "$LEGACY_PID_FILE" ]; }; then
  echo "[${APP_TAG}] 检测到旧服务无响应或存在残留 PID，正在核验归属并按端口 ${PORT} 精准清理..."
  cleanup_stale_server
fi

# 若清理后端口仍被无法验证归属的进程占用，严禁盲杀，打印清晰提示并安全退出
if is_port_bound; then
  echo "[${APP_TAG}] 错误: 端口 ${PORT} 已被其他非本服务（或无法验证归属）的进程占用，为防误杀已安全中止启动。"
  echo "[${APP_TAG}] 请先排查并释放 127.0.0.1:${PORT} 后重新启动。"
  exit 1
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
