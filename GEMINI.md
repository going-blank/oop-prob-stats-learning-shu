# 大二下期末考试 · 项目协作规范与防踩坑手册

> 作用域：适用于 `大二下期末考试/` 及其全部子目录（`同步内容/` 与 `本地资料/`）。本文件位于 `同步内容/` 之外，不参与 DriveSync 同步，同时作为本项目的人类速查文档与 AI 协作规则（推送 GitHub 时由 `sync_to_github.ps1` 自动镜像至仓库根目录）。

---

## 1. 目录与同步红线

- **`同步内容/`**（唯一参与 PC / 小米 Pad 7 / 小米 17 Max 三端双向同步的运行区）：
  1. **严禁**出现 `.git/`、`__pycache__/`、`*.pyc`、`*.log`、`*.tmp` 或 AI 配置目录（`.agents/` 等）。本地运行自动化验证或服务时，始终设置 `PYTHONDONTWRITEBYTECODE=1` 或使用 `python -B`。
  2. **单文件体积严格 ≤ 8.5 MiB**：超限 PDF 统一拆分为 8 MiB `.parts/` 分片目录，由各科 `server.py` 透明流式拼接。
  3. **全部 `.sh` 脚本强制纯 LF（`\n`）换行、UTF-8 无 BOM、零 NUL 字节**：在 Windows 上新建或修改任何 `.sh` 后，必须校验不包含 `\r`（CRLF）、BOM 或 `\x00`，并通过 `bash -n` 语法检查。
- **多科目固定端口与隔离约定**（禁止冲突）：
  - `面向对象`：`8765`（`oo_*` / `course="oop"` / `面向对象学习.sh` / `oo-start`）
  - `概率论`：`8766`（`prob_*` / `course="prob"` / `概率论学习.sh` / `prob-start`）
  - `数字逻辑`（预留）：`8767`（`dlogic_*` / `course="dlogic"` / `数字逻辑学习.sh` / `dlogic-start`）
  - `离散数学`：`8768`（`discrete_*` / `course="discrete"` / `离散数学学习.sh` / `discrete-start`）

---

## 2. Termux / Android 脚本编写与迁移防踩坑规则

以下是小米 Pad 7 / 小米 17 Max 实测踩过的核心坑，维护现有三科（面向对象、概率论、离散数学）及后续新增科目（如数字逻辑）或修改启动脚本时**必须全部遵守**：

### 2.1 源码脚本与快捷方式均必须使用 Termux 原生 Bash Shebang 并显式初始化 `PREFIX`/`PATH`
- **踩过的坑**：
  1. 安卓系统根目录不存在 `/usr/bin/env`。当 `Termux:Widget` 未注入 `termux-exec` 时，首行为 `#!/usr/bin/env bash` 的快捷方式或直接被执行的启动脚本会报错：
     `env: '/data/data/com.termux/files/home/.shortcuts/xxx.sh': No such file or directory (code 127)`。
  2. `Termux:Widget` 常以非登录 Shell 拉起快捷方式，若脚本未显式兜底 `PREFIX` 与 `PATH`，会导致找不到 `python3` / `termux-open-url` / `am` / `getprop`，进而出现「点击图标毫无反应或启动失败」。
- **规范**：
  - 所有 Termux 专用源码 `.sh` 脚本（`setup_termux.sh`、各科 `start_termux.sh`、`termux_setup.sh`）第 1 行**统一使用 Termux 原生路径**：
    ```bash
    #!/data/data/com.termux/files/usr/bin/bash
    ```
    （在桌面端或任何环境用 `bash xxx.sh` 调用时，Bash 会忽略 `#!` 行，不影响跨平台测试；在 Termux 直接执行时则彻底摆脱对 `/usr/bin/env` 和 `termux-exec` 的依赖。）
  - 所有生成 `~/.shortcuts/*.sh` 与 `~/bin/*` 的脚本（[setup_termux.sh](同步内容/setup_termux.sh) 及各科 `termux_setup.sh`）必须先解析真实 `BASH_BIN`，写入 `#!${BASH_BIN}`、显式初始化 `PREFIX` 与 `PATH`，并用 `exec "${BASH_BIN}" "$start_sh"` 执行（规避 `/sdcard` FUSE `noexec`）：
    ```bash
    BASH_BIN="$(command -v bash || printf '%s' "${PREFIX}/bin/bash")"
    ```
    生成的快捷方式模板必须包含：
    ```bash
    export PREFIX="${PREFIX:-/data/data/com.termux/files/usr}"
    export PATH="${PREFIX}/bin:/system/bin:/system/xbin:${PATH:-}"
    ```
  - 若旧设备仍残留旧版 `#!/usr/bin/env bash` 快捷方式，重跑 `setup_termux.sh`（或直接执行 `termux-fix-shebang ~/.shortcuts/*.sh ~/bin/*-start`）即可一次性修复。

### 2.2 避免脆弱的固定层级通配符与 `/sdcard` 软链接陷阱，先查权限再用真实路径定位
- **踩过的坑**：
  1. 在文档或命令中写死 `bash /sdcard/Documents/*/*/setup_termux.sh` 时，在三种情况下都会报同一句 `No such file or directory`，极易误判：Termux 无权读取存储（Bash 通配符展开失败会静默保留字面量 `*/*`）、DriveSync 本地文件夹建错层级、或同步尚未到位；
  2. **Android `/sdcard` 软链接陷阱（2026-12-07 实测踩坑）**：在 Android 中 `/sdcard` 是指向 `/storage/emulated/0` 的符号链接，GNU `find /sdcard -maxdepth 4 ...`（起点路径末尾未带 `/`）默认不穿透起点软链接，会直接跳过整个存储目录并静默返回 `Found: none`；且 `2>/dev/null` 会吞掉无存储权限时的 `Permission denied`。
- **规范**：
  - 项目内**所有 README、使用指南与执行手册**给移动端提供初始化命令时，**严禁写 `*/*` 固定通配符，也严禁写裸 `find /sdcard`**，必须先探测真实路径 `/storage/emulated/0` 权限，再用 `/storage/emulated/0 -maxdepth 6` 动态定位执行：
    ```bash
    ls /storage/emulated/0 >/dev/null 2>&1 || echo "无存储权限: 请先执行 termux-setup-storage 或在系统设置开启所有文件访问权限"
    f=$(find /storage/emulated/0 -maxdepth 6 -name 'setup_termux.sh' 2>/dev/null | head -n 1); echo "Found: ${f:-none}"; [ -n "$f" ] && bash "$f"
    ```
  - **存储权限修复**：若提示无存储权限或 `Permission denied`，先执行 `termux-setup-storage` 点允许；小米澎湃 OS 需额外在「设置 → 应用设置 → 应用管理 → Termux → 权限管理」开启**所有文件访问权限**。

### 2.3 给交互式 Bash 复制的命令严禁在双引号内放 `!`
- **踩过的坑**：粘贴 `sed -i "1s|^#!/usr/bin/env bash|..."` 时，交互式 Bash 的历史展开（`histexpand`）会把双引号里的 `!` 当作历史引用，直接报错 `bash: !/usr/bin/env: event not found`。
- **规范**：提供给用户粘贴到交互式 Bash/Zsh 的命令，**绝不在双引号 `"..."` 中包含字面量 `!`（尤其是 `#!`）**；改用单引号 `'...'`，或在 Termux 上直接调用专用工具 `termux-fix-shebang`。

### 2.4 桌面小部件缓存、DriveSync 同步边界与小米澎湃 OS 保活/权限 3 步
- **DriveSync 同步边界（关键认知）**：DriveSync 只双向同步 `/sdcard/.../同步内容/` 下的项目文件，**不会自动修改 Termux 内部的 `$HOME/.shortcuts/` 与 `$HOME/bin/`**。因此，每当升级启动脚本架构、新增科目或迁移目录后，必须在移动端 Termux 重跑一次 `setup_termux.sh`（它会同时清理 `~/.shortcuts/`、`~/.shortcuts/tasks/` 与 `~/bin/` 中的失效/旧目录入口），然后回桌面点击 **Termux:Widget 右上角刷新按钮**（若仍点到失效旧缓存或报 `code 127`，长按删除旧小部件重新添加一次即可）。
- **澎湃 OS 必做 3 步**（防冻结 + 防打不开浏览器）：
  1. 「设置 → 应用设置 → 应用管理 → Termux → 省电策略」设为 **无限制**；
  2. 最近任务界面下拉/长按 Termux 卡片点击 **锁定**；
  3. 「设置 → 应用设置 → 应用管理 → Termux → 权限管理」开启 **所有文件访问权限** 与 **后台弹出界面**（缺少后者时，点击桌面小部件后服务虽已启动但浏览器可能被系统拦截无法自动弹出）。

### 2.5 `start_termux.sh` 与 `server.py` 五项硬性启动可靠性规范（2026-12-07 踩坑补齐）
以下 5 条为实测排查「更新后点击面向对象打不开」暴露的底层工程隐患，**所有科目 `start_termux.sh` 与 `server.py` 必须严格遵守**：

1. **`/api/ping` 探活严禁走系统代理，且必须校验科目与工作目录身份**：
   - **踩过的坑**：使用 `urllib.request.urlopen('http://127.0.0.1:8765/api/ping')` 时，只要 Termux 环境中存在 `http_proxy` / `HTTP_PROXY` / `all_proxy`（用户日常使用 Google Drive / DriveSync / Gemini 普遍开启 Clash/VPN），回环探活会被发往代理并永久失败，导致启动超时退出、根本不会唤起浏览器！同时，旧版 `/api/ping` 只返回 `{ok, ts, device}`，若旧目录 `ExaminationFinal/ObjectOrient/server.py` 仍在占 8765 端口，新版脚本会误判其健康运行而拒绝重启。
   - **规范**：
     - 各科 `server.py` 的 `/api/ping` 必须返回 `ok`、`course`（`"oop"`/`"prob"`/`"discrete"`）、`root`（`str(ROOT_DIR)`）、`pid`、`ts`、`device`；`/api/info` 必须包含 `course`；
     - `start_termux.sh` 必须使用 `http.client.HTTPConnection(HOST, PORT, timeout=1.2)` 直连回环（与 `start_pc.bat` 一致，100% 绕过系统代理），并校验 `course == APP_SLUG` 且 `os.path.realpath(root) == os.path.realpath(SCRIPT_DIR)`（兼容 `/sdcard` 与 `/storage/emulated/0` 软链接等价）。
2. **僵死进程清理严禁依赖 Termux 未必安装/兼容的 `pkill -f` 扩展正则**：
   - **踩过的坑**：`setup_termux.sh` 仅安装 `python`，未装 `procps`；Termux 下的 `pkill` 可能缺失或回退到 Android `/system/bin/pkill`（Toybox），对 `([[:space:]]|$)` 正则与含中文路径的 cmdline 兼容极差；且旧版迁移时 PID 文件从 `oo_server_8765.pid` 改名为 `oop_server_8765.pid`，又未对 `OLD_PID` 做 `SIGKILL` 兜底，导致端口被冻结进程或旧版服务占死后新服务反复 `Address already in use` 启动失败。
   - **规范**：统一由已确保可用的 Python 标准库直接汇总三类目标 PID（`/api/ping` 返回的旧 `pid` + 当前与历史遗留 PID 文件 + 扫描 `/proc/[0-9]*/cmdline` 按 `--port <PORT>` 及默认端口目录精准匹配），仅针对当前科目端口先发 `SIGTERM`、等待释放、超时后统一 `SIGKILL`，**绝不误杀其他科目端口**。
3. **后台拉起 `server.py` 必须彻底脱离 PTY 会话与标准输入**：
   - **踩过的坑**：裸 `nohup python3 server.py ... >"$LOG_FILE" 2>&1 &` 未重定向 `stdin`（`</dev/null`）也未新建会话（`setsid`），在 `Termux:Widget` 执行完毕关闭 PTY 会话时容易连带终止子进程，导致浏览器打开瞬间报 `ERR_CONNECTION_REFUSED`。
   - **规范**：使用 Python `subprocess.Popen(..., stdin=subprocess.DEVNULL, start_new_session=True, close_fds=True)` 脱离终端会话拉起 `server.py`，将日志与 PID 文件统一写入 Termux 内部 `${TMPDIR:-${PREFIX}/tmp}`（严禁写入 `同步内容/`）。
4. **启动等待循环必须快速失败（Fail-Fast）并直接回显日志尾部**：
   - **规范**：轮询 `/api/ping` 期间每次检查 `SERVER_PID` 是否仍存活，若进程已崩溃立即跳出循环；失败退出前必须把 `$LOG_FILE` 最后 25 行直接打印到终端，杜绝“一闪而过不知道哪报错”。
5. **浏览器唤起需兼容 `--user 0` 且失败时给出可见 URL 与权限提示**：
   - **规范**：`open_browser()` 依次尝试 `termux-open-url "$URL"` → `am start --user 0 -a android.intent.action.VIEW -d "$URL"` → `am start -a android.intent.action.VIEW -d "$URL"`；若全部返回非零，必须输出可手动访问的 `$URL` 及澎湃 OS「后台弹出界面」权限提示，禁止静默吞错。

### 2.6 自动化验收门禁清单（每次同步 GitHub 前必跑）
所有验收工具均位于 `本地资料/00_版本控制_Git/tools/`（不进入 `同步内容/`）：

| 验收脚本 | 覆盖范围 |
| :--- | :--- |
| `python -B verify_migration.py` | 同步区零禁用目录、单文件 ≤ 8.5 MiB、`.sh` 纯 LF 无 BOM、OOP 8 处补丁、`.parts/` 8 MiB HTTP 206 单段/多段/416/503 与 SHA-256 整文件流式拼装 |
| `python -B verify_prob_site.py` | 概率论全部 13 项门禁（题库/填空/踩分点/14114 处 LaTeX KaTeX 渲染/零 OOP 残留/8 MiB 分片 HTTP 206） |
| `python -B verify_discrete_site.py` | 离散数学全部 15 项门禁（题库/多选与7类智能填空/踩分点/离线 KaTeX 渲染/零他科残留/8 MiB 分片 HTTP 206/只读预览隧道 403 隔离） |
| `python -B verify_discrete_e2e.py` | 离散数学隔离临时目录 Playwright E2E 浏览器实测（5 套主题、6 大交互图解实验室、移动端触控多选 5 步流、筛选自动下题稳定性、生产同步目录零污染） |
| `node verify_ask_ai.mjs` | 三科划词问 Gemini 静态回归、6 大跨端跳转场景（确保安卓绝不回退 Google Play 商店）与 KaTeX DOM 选区还原 LaTeX 行为测试 |
| `python -B verify_termux_scripts.py` | 全部 `.sh` 原生 Termux Shebang、LF/无 BOM/无 NUL、`bash -n` 语法、`setup_termux.sh` 沙盒清理与生成验证、三科 `start_termux.sh` 在伪造故障代理 (`HTTP_PROXY`) 下的真机逻辑启动/旧目录替换/残留 PID 复用防误杀/三端口互不误杀验收，以及项目文档合规检查 |

---

## 3. 移动端快速排障对照表

| 报错 / 异常现象 | 优先排查步骤 | 一键修复命令 / 动作 |
| :--- | :--- | :--- |
| `find /sdcard ...` 返回 `Found: none` 或 `bash: /sdcard/Documents/*/*/setup_termux.sh: No such file or directory` | 1. `/sdcard` 是软链接，裸 `find /sdcard`（无尾斜杠）不会穿透进入存储目录<br>2. 跑 `ls /storage/emulated/0` 看是否无权限<br>3. 检查 DriveSync 是否已同步 `setup_termux.sh` | 授权存储权限，并改用真实路径 `/storage/emulated/0` 执行：<br>`ls /storage/emulated/0 >/dev/null 2>&1 \|\| echo "无存储权限"; f=$(find /storage/emulated/0 -maxdepth 6 -name 'setup_termux.sh' 2>/dev/null \| head -n 1); echo "Found: ${f:-none}"; [ -n "$f" ] && bash "$f"` |
| `env: '.../.shortcuts/xxx.sh': No such file or directory (code 127)` | 1. 跑 `ls -la ~/.shortcuts/` 看脚本是否已生成<br>2. 跑 `head -n 5 ~/.shortcuts/面向对象学习.sh` 看首行是否为 `#!/usr/bin/env bash` | 重跑 `setup_termux.sh` → 执行 `termux-fix-shebang ~/.shortcuts/*.sh ~/bin/*-start` → 回桌面刷新/删除重建 **Termux:Widget** |
| 更新后点击「面向对象学习.sh」打不开 / 闪退 / 超时 | 1. 在 Termux 手动执行 `bash ~/.shortcuts/面向对象学习.sh` 看报错与日志尾部<br>2. 检查是否仍是旧快捷方式、旧目录进程占 8765 端口或代理干扰探活 | 先确认 DriveSync 已同步最新 `同步内容/` → 重跑 `setup_termux.sh` 更新快捷方式 → 再次点击即可自动清理旧进程并重启新版 |
| 点击图标显示服务已就绪，但浏览器没有自动弹出来 | 小米澎湃 OS 拦截了后台弹出界面，或 `termux-open-url` / `am start` 权限受限 | 「设置 → 应用管理 → Termux → 权限管理」开启 **后台弹出界面**；也可直接在 Chrome 打开 `http://127.0.0.1:8765/`（面向对象）、`http://127.0.0.1:8766/`（概率论）或 `http://127.0.0.1:8768/`（离散数学） |
| `bash: !/...: event not found` | 双引号里的 `!` 触发了交互式 Bash 历史展开 | 改用单引号或 `termux-fix-shebang` |
| 切后台后浏览器加载 PDF 卡死 | 小米澎湃 OS 冻结了后台 Termux 进程 | 省电策略设为「无限制」+ 多任务锁定 Termux + 再点一次桌面图标自动自愈重启 |
