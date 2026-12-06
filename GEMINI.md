# 大二下期末考试 · 项目协作规范与防踩坑手册

> 作用域：适用于 `大二下期末考试/` 及其全部子目录（`同步内容/` 与 `本地资料/`）。本文件位于 `同步内容/` 之外，不参与 DriveSync 同步，同时作为本项目的人类速查文档与 AI 协作规则。

---

## 1. 目录与同步红线

- **`同步内容/`**（唯一参与 PC / 小米 Pad 7 / 小米 17 Max 三端双向同步的运行区）：
  1. **严禁**出现 `.git/`、`__pycache__/`、`*.pyc`、`*.log`、`*.tmp` 或 AI 配置目录（`.agents/` 等）。
  2. **单文件体积严格 ≤ 8.5 MiB**：超限 PDF 统一拆分为 8 MiB `.parts/` 分片目录，由各科 `server.py` 透明流式拼接。
  3. **全部 `.sh` 脚本强制纯 LF（`\n`）换行**：在 Windows 上修改任何 `.sh` 后，必须校验不包含 `\r`（CRLF）。
- **多科目固定端口与隔离约定**（禁止冲突）：
  - `面向对象`：`8765`（`oo_*` / `面向对象学习.sh` / `oo-start`）
  - `概率论`：`8766`（`prob_*` / `概率论学习.sh` / `prob-start`）
  - `数字逻辑`（预留）：`8767`（`dlogic_*` / `数字逻辑学习.sh` / `dlogic-start`）
  - `离散数学`（预留）：`8768`（`discrete_*` / `离散数学学习.sh` / `discrete-start`）

---

## 2. Termux / Android 脚本编写与迁移防踩坑规则

以下是小米 Pad 7 / 小米 17 Max 实测踩过的核心坑，后续新增科目（数字逻辑、离散数学）或修改启动脚本时必须遵守：

### 2.1 快捷方式必须写入 Termux 原生 Bash Shebang
- **踩过的坑**：安卓系统根目录不存在 `/usr/bin/env`。当 `Termux:Widget` 未注入 `termux-exec` 时，首行为 `#!/usr/bin/env bash` 的快捷方式会直接报错：
  `env: '/data/data/com.termux/files/home/.shortcuts/xxx.sh': No such file or directory (code 127)`。
- **规范**：
  - 所有生成 `~/.shortcuts/*.sh` 与 `~/bin/*` 的脚本（[setup_termux.sh](同步内容/setup_termux.sh) 及各科 `termux_setup.sh`）必须先解析真实路径：
    ```bash
    BASH_BIN="$(command -v bash || printf '%s' "${PREFIX:-/data/data/com.termux/files/usr}/bin/bash")"
    ```
    并在首行写入 `#!${BASH_BIN}`，执行入口使用 `exec "${BASH_BIN}" "$start_sh"`。
  - 若旧设备已生成过 `#!/usr/bin/env bash` 快捷方式，直接在 Termux 执行 `termux-fix-shebang ~/.shortcuts/*.sh ~/bin/*-start` 修复。

### 2.2 避免脆弱的固定层级通配符，先查权限再动态定位
- **踩过的坑**：运行 `bash /sdcard/Documents/*/*/setup_termux.sh` 报 `No such file or directory`。固定两层通配符 `*/*` 在三种情况下都会报同一句错，极易误判：
  1. Termux 无权读取 `/sdcard/Documents`（Bash 通配符展开失败会静默保留字面量 `*/*`，误报成文件不存在而非 `Permission denied`）；
  2. DriveSync 本地文件夹建错层级（多一层或少一层）；
  3. 电脑端 Google Drive 或设备端 DriveSync 尚未把根目录 `setup_termux.sh` 同步到位。
- **规范**：给移动端提供免输中文复制命令时，优先用权限探测 + 有限深度 `find`：
  ```bash
  ls /sdcard/Documents
  f=$(find /sdcard -maxdepth 4 -name 'setup_termux.sh' 2>/dev/null | head -n 1); echo "Found: ${f:-none}"; [ -n "$f" ] && bash "$f"
  ```
- **存储权限修复**：若 `ls /sdcard/Documents` 报 `Permission denied`，先执行 `termux-setup-storage` 点允许；小米澎湃 OS 需额外在「设置 → 应用设置 → 应用管理 → Termux → 权限管理」开启**所有文件访问权限**。

### 2.3 给交互式 Bash 复制的命令严禁在双引号内放 `!`
- **踩过的坑**：粘贴 `sed -i "1s|^#!/usr/bin/env bash|..."` 时，交互式 Bash 的历史展开（`histexpand`）会把双引号里的 `!` 当作历史引用，直接报错 `bash: !/usr/bin/env: event not found`。
- **规范**：提供给用户粘贴到交互式 Bash/Zsh 的命令，**绝不在双引号 `"..."` 中包含字面量 `!`（尤其是 `#!`）**；改用单引号 `'...'`，或在 Termux 上直接调用专用工具 `termux-fix-shebang`。

### 2.4 桌面小部件缓存与小米澎湃 OS 后台保活
- **Termux:Widget 刷新**：每次重跑 `setup_termux.sh` 后，先执行 `ls -la ~/.shortcuts/` 确认目标 `.sh` 存在且具备可执行权限（`-rwx------`），再回桌面点击小部件右上角**刷新按钮**（若仍点到失效旧缓存或缺失新科目，删除旧小部件重新添加一次 **Termux:Widget**）。
- **澎湃 OS 防冻结两步**：
  1. 「设置 → 应用设置 → 应用管理 → Termux → 省电策略」设为 **无限制**；
  2. 最近任务界面下拉/长按 Termux 卡片点击 **锁定**，配合 `start_termux.sh` 内的 `termux-wake-lock` 与 `/api/ping` 僵死自愈。

---

## 3. 移动端快速排障对照表

| 报错现象 | 优先排查步骤 | 一键修复命令 / 动作 |
| :--- | :--- | :--- |
| `bash: /sdcard/Documents/*/*/setup_termux.sh: No such file or directory` | 1. 跑 `ls /sdcard/Documents` 看是否 `Permission denied`<br>2. 用 `find` 看真实同步路径 | 授权存储权限，或执行：<br>`f=$(find /sdcard -maxdepth 4 -name 'setup_termux.sh' 2>/dev/null \| head -n 1); [ -n "$f" ] && bash "$f"` |
| `env: '.../.shortcuts/xxx.sh': No such file or directory (code 127)` | 1. 跑 `ls -la ~/.shortcuts/` 看脚本是否已生成<br>2. 检查首行是否为 `#!/usr/bin/env bash` | 重跑 `setup_termux.sh` → 执行 `termux-fix-shebang ~/.shortcuts/*.sh ~/bin/*-start` → 回桌面刷新/重建小部件 |
| `bash: !/...: event not found` | 双引号里的 `!` 触发了交互式 Bash 历史展开 | 改用单引号或 `termux-fix-shebang` |
| 切后台后浏览器加载 PDF 卡死 | 小米澎湃 OS 冻结了后台 Termux 进程 | 省电策略设为「无限制」+ 多任务锁定 Termux + 再点一次桌面图标自动自愈重启 |
