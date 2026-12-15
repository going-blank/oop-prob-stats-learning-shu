#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

export PREFIX="${PREFIX:-/data/data/com.termux/files/usr}"
export PATH="${PREFIX}/bin:/system/bin:/system/xbin:${PATH:-}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_TAG="离散数学"
SHORTCUT_NAME="离散数学学习.sh"
BIN_ALIAS="discrete-start"

detect_device() {
  if [ -n "${1:-}" ]; then printf '%s' "$1"; return; fi
  if [ -n "${DISCRETE_DEVICE_ID:-}" ]; then printf '%s' "${DISCRETE_DEVICE_ID}"; return; fi
  if [ -n "${EXAM_DEVICE_ID:-}" ]; then printf '%s' "$EXAM_DEVICE_ID"; return; fi
  if [ -n "${OO_DEVICE_ID:-}" ]; then printf '%s' "$OO_DEVICE_ID"; return; fi
  local model lowered
  model="$(getprop ro.product.model 2>/dev/null || true)"
  lowered="$(printf '%s' "$model" | tr '[:upper:]' '[:lower:]')"
  case "$lowered" in
    *pad*|*tablet*|*2409*|*2410*|*2401*) printf 'pad7' ;;
    *) printf 'phone17' ;;
  esac
}

DEV_ID="$(detect_device "${1:-}")"
MODEL_RAW="$(getprop ro.product.model 2>/dev/null || echo unknown)"

echo "=========================================="
echo " ${APP_TAG} · Termux 单科初始化 (端口 8768)"
echo " 工作目录: $SCRIPT_DIR"
echo " 设备型号: $MODEL_RAW -> 自动识别为: $DEV_ID"
echo "=========================================="

if [ ! -d "$HOME/storage/shared" ]; then
  echo "[1/4] 申请 Android 存储访问权限..."
  termux-setup-storage || true
else
  echo "[1/4] 已有存储权限 ($HOME/storage/shared)。"
fi

if ! command -v python3 >/dev/null 2>&1 && ! command -v python >/dev/null 2>&1; then
  echo "[2/4] 安装 Python 3..."
  pkg update -y && pkg install -y python
else
  echo "[2/4] Python 已就绪: $(command -v python3 || command -v python)"
fi

echo "[3/4] 兼容设置脚本权限..."
chmod +x "$SCRIPT_DIR/start_termux.sh" 2>/dev/null || true
[ -f "$SCRIPT_DIR/server.py" ] && chmod +x "$SCRIPT_DIR/server.py" 2>/dev/null || true

echo "[4/4] 生成桌面快捷方式与命令行入口..."
mkdir -p "$HOME/.shortcuts" "$HOME/bin"
BASH_BIN="$(command -v bash || printf '%s' "${PREFIX}/bin/bash")"

cat > "$HOME/.shortcuts/$SHORTCUT_NAME" <<EOF
#!${BASH_BIN}
export PREFIX="\${PREFIX:-/data/data/com.termux/files/usr}"
export PATH="\${PREFIX}/bin:/system/bin:/system/xbin:\${PATH:-}"
export EXAM_DEVICE_ID="$DEV_ID"
export DISCRETE_DEVICE_ID="$DEV_ID"
exec "${BASH_BIN}" "$SCRIPT_DIR/start_termux.sh"
EOF
chmod +x "$HOME/.shortcuts/$SHORTCUT_NAME"

cat > "$HOME/bin/$BIN_ALIAS" <<EOF
#!${BASH_BIN}
export PREFIX="\${PREFIX:-/data/data/com.termux/files/usr}"
export PATH="\${PREFIX}/bin:/system/bin:/system/xbin:\${PATH:-}"
export EXAM_DEVICE_ID="$DEV_ID"
export DISCRETE_DEVICE_ID="$DEV_ID"
exec "${BASH_BIN}" "$SCRIPT_DIR/start_termux.sh" "\$@"
EOF
chmod +x "$HOME/bin/$BIN_ALIAS"
if command -v termux-fix-shebang >/dev/null 2>&1; then
  termux-fix-shebang "$HOME/.shortcuts/$SHORTCUT_NAME" "$HOME/bin/$BIN_ALIAS" >/dev/null 2>&1 || true
fi

echo "初始化完成！图标: ~/.shortcuts/$SHORTCUT_NAME | 命令: ~/bin/$BIN_ALIAS"
echo "提示: 小米澎湃 OS 请确认已开启 Termux 的「省电策略: 无限制」「多任务锁定」「所有文件访问权限」与「后台弹出界面」。"
