#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

export PREFIX="${PREFIX:-/data/data/com.termux/files/usr}"
export PATH="${PREFIX}/bin:/system/bin:/system/xbin:${PATH:-}"

SYNC_ROOT="$(cd "$(dirname "$0")" && pwd)"

detect_device() {
  if [ -n "${1:-}" ]; then printf '%s' "$1"; return; fi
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
echo " 大二下期末考试 · Termux 全科目一键初始化"
echo " 同步根目录: $SYNC_ROOT"
echo " 设备型号: $MODEL_RAW -> 自动识别为: $DEV_ID"
echo "=========================================="

# [1/4] Android 存储访问权限
if [ ! -d "$HOME/storage/shared" ]; then
  echo "[1/4] 申请 Android 存储权限 (请在弹窗中点击允许)..."
  termux-setup-storage || true
else
  echo "[1/4] 存储权限已就绪 ($HOME/storage/shared)。"
fi
if [ ! -r "$SYNC_ROOT" ] || ! ls "$SYNC_ROOT" >/dev/null 2>&1; then
  echo "警告: 当前无法读取同步根目录 ($SYNC_ROOT)。"
  echo "请先执行 termux-setup-storage 并允许授权；小米澎湃 OS 请在「设置 -> 应用管理 -> Termux -> 权限管理」开启「所有文件访问权限」后重试。"
  exit 1
fi

# [2/4] Python 3 运行时
if ! command -v python3 >/dev/null 2>&1 && ! command -v python >/dev/null 2>&1; then
  echo "[2/4] 安装 Python 3..."
  pkg update -y && pkg install -y python
else
  echo "[2/4] Python 已就绪: $(command -v python3 || command -v python)"
fi

# [3/4] 精准清理旧版/失效快捷方式（覆盖 ~/.shortcuts、~/.shortcuts/tasks 与 ~/bin，绝不误删用户无关脚本）
mkdir -p "$HOME/.shortcuts" "$HOME/bin"
echo "[3/4] 清理指向旧目录或已失效的快捷方式..."
for f in "$HOME/.shortcuts"/*.sh "$HOME/.shortcuts/tasks"/*.sh "$HOME/bin"/*-start; do
  [ -f "$f" ] || continue
  if grep -q "start_termux\.sh" "$f" 2>/dev/null; then
    target="$(grep -oE '"[^"]*start_termux\.sh"' "$f" | head -n 1 | tr -d '"' || true)"
    if [ -z "$target" ]; then
      target="$(grep -oE '[^[:space:]"]+start_termux\.sh' "$f" | head -n 1 || true)"
    fi
    if [ -z "$target" ] || [ ! -f "$target" ] || printf '%s' "$target" | grep -q "ExaminationFinal" || [ "${target#"$SYNC_ROOT"/}" = "$target" ]; then
      echo "  - 移除失效旧入口: $f -> ${target:-unknown}"
      rm -f "$f"
    fi
  fi
done

# [4/4] 自动扫描所有含 start_termux.sh 的科目子目录并批量注册
echo "[4/4] 扫描科目并生成桌面小部件与命令入口..."
BASH_BIN="$(command -v bash || printf '%s' "${PREFIX}/bin/bash")"
FOUND_COUNT=0

read_var() {
  local file="$1" key="$2"
  grep -E "^${key}=" "$file" | head -n 1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" | tr -d '\r' || true
}

for subj_dir in "$SYNC_ROOT"/*; do
  [ -d "$subj_dir" ] || continue
  start_sh="$subj_dir/start_termux.sh"
  [ -f "$start_sh" ] || continue

  subj_name="$(basename "$subj_dir")"
  port="$(read_var "$start_sh" "PORT")"
  shortcut_name="$(read_var "$start_sh" "SHORTCUT_NAME")"
  bin_alias="$(read_var "$start_sh" "BIN_ALIAS")"
  app_slug="$(read_var "$start_sh" "APP_SLUG")"

  [ -n "$shortcut_name" ] || shortcut_name="${subj_name}学习.sh"
  if [ -z "$bin_alias" ]; then
    case "$subj_name" in
      面向对象) bin_alias="oo-start" ;;
      概率论)   bin_alias="prob-start" ;;
      数字逻辑) bin_alias="dlogic-start" ;;
      离散数学) bin_alias="discrete-start" ;;
      *)        bin_alias="exam-${port:-app}-start" ;;
    esac
  fi

  chmod +x "$start_sh" 2>/dev/null || true
  [ -f "$subj_dir/server.py" ] && chmod +x "$subj_dir/server.py" 2>/dev/null || true

  # 根据科目补充专属环境变量，统一兼顾 EXAM_DEVICE_ID
  subj_env_line=""
  case "$app_slug" in
    oop)      subj_env_line="export OO_DEVICE_ID=\"$DEV_ID\"" ;;
    prob)     subj_env_line="export PROB_DEVICE_ID=\"$DEV_ID\"" ;;
    dlogic)   subj_env_line="export DLOGIC_DEVICE_ID=\"$DEV_ID\"" ;;
    discrete) subj_env_line="export DISCRETE_DEVICE_ID=\"$DEV_ID\"" ;;
  esac

  cat > "$HOME/.shortcuts/$shortcut_name" <<EOF
#!${BASH_BIN}
export PREFIX="\${PREFIX:-/data/data/com.termux/files/usr}"
export PATH="\${PREFIX}/bin:/system/bin:/system/xbin:\${PATH:-}"
export EXAM_DEVICE_ID="$DEV_ID"
${subj_env_line}
exec "${BASH_BIN}" "$start_sh"
EOF
  chmod +x "$HOME/.shortcuts/$shortcut_name"

  cat > "$HOME/bin/$bin_alias" <<EOF
#!${BASH_BIN}
export PREFIX="\${PREFIX:-/data/data/com.termux/files/usr}"
export PATH="\${PREFIX}/bin:/system/bin:/system/xbin:\${PATH:-}"
export EXAM_DEVICE_ID="$DEV_ID"
${subj_env_line}
exec "${BASH_BIN}" "$start_sh" "\$@"
EOF
  chmod +x "$HOME/bin/$bin_alias"

  echo "  + [$subj_name] 端口=${port:-?} | 桌面图标: $shortcut_name | 命令: $bin_alias"
  FOUND_COUNT=$((FOUND_COUNT + 1))
done

if [ "$FOUND_COUNT" -eq 0 ]; then
  echo ""
  echo "警告: 未在 $SYNC_ROOT 下扫描到任何含 start_termux.sh 的科目目录！"
  echo "请确认 DriveSync 已将云端「大二下期末考试/同步内容」完整同步到本地后再重试。"
  exit 1
fi

if command -v termux-fix-shebang >/dev/null 2>&1; then
  termux-fix-shebang "$HOME/.shortcuts"/*.sh "$HOME/bin"/*-start >/dev/null 2>&1 || true
fi

echo ""
echo "初始化完成！共注册 $FOUND_COUNT 个科目 (Shebang: #!${BASH_BIN})。"
echo "1. 回到桌面刷新 Termux:Widget 小部件（若仍点不开，长按删除旧小部件重新添加一次）。"
echo "2. 未来新增科目或升级启动脚本后，只需再次执行本脚本即可自动同步更新快捷方式。"
echo ""
echo "=========================================="
echo " 【小米澎湃 OS 后台保活与权限必做 3 步】"
echo "=========================================="
echo " 1. 设置 -> 应用管理 -> Termux -> 省电策略 -> 选择「无限制」"
echo " 2. 多任务界面长按/下拉 Termux 卡片 -> 点击「锁定」"
echo " 3. 设置 -> 应用管理 -> Termux -> 权限管理 -> 开启「所有文件访问权限」与「后台弹出界面」"
echo "=========================================="
