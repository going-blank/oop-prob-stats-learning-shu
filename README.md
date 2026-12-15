# oop-prob-stats-learning-shu · 上海大学双科三端离线期末学习系统

面向上海大学（SHU）大二下期末冲刺打造的双科离线三端 Web 学习系统，由原 `oop-learning` 仓库升级并扩展而来，统一收纳 **`面向对象程序设计（C++ / OOP）`** 与 **`概率论与数理统计 A（浙大五版前 8 章）`** 两套同源架构、端口隔离的零依赖学习系统，支持 **Windows PC / 小米 Pad 7 / 小米 17 Max（Termux）** 本地离线运行与零冲突双向进度同步。

---

## 一、两门课程系统概览

| 科目目录 | 固定端口 | 题库与内容规模 | 核心亮点 | 详细说明 |
| :--- | :---: | :--- | :--- | :--- |
| **`面向对象/`** | **`8765`** | 8 关 16 节交互讲义 · **318 道真题** · 36 张核心精摘卡 · 111 张闪卡 · 38 份课件索引 · 241 条李青教材目录 | 一级推拉可折叠侧栏、5 套护眼配色、本机 `g++` 在线实测运行、划词问 Gemini、C++ 内存与多态交互图解 | [面向对象/README.md](面向对象/README.md) |
| **`概率论/`** | **`8766`** | 8 关 18 节讲义 · **345 道真题**（16 套卷 + 18 道补漏题，100% SymPy/SciPy 双验算）· 40 张精摘卡 · 120 张闪卡 · 20 篇套路范例 | 离线精简 KaTeX 公式渲染、划词还原纯 LaTeX、6 大概率统计交互图解、高精度离线统计查表器、数学表达式容差判题与大题踩分点自检 | [概率论/README.md](概率论/README.md) |

> **多科隔离设计**：两科拥有独立的 `127.0.0.1:<PORT>` 浏览器 Origin 与独立 `localStorage` 键名前缀（`oo_*` / `prob_*`），支持在 PC、平板与手机浏览器中双标签并行复习互不干扰；`server.py` 均内置透明 `.parts/` 8 MiB 虚拟分片流式协议，完美绕过 DriveSync 免费版单文件体积限制。

---

## 二、快速启动

### 1. Windows（PC）

两科可同时启动，互不冲突：

```powershell
# 启动《面向对象》（端口 8765）
cd 面向对象
python server.py --host 127.0.0.1 --port 8765 --device pc
# 或直接双击 面向对象\start_pc.bat

# 启动《概率论与数理统计》（端口 8766）
cd 概率论
python server.py --host 127.0.0.1 --port 8766 --device pc
# 或直接双击 概率论\start_pc.bat
```

浏览器访问：
- 面向对象：`http://127.0.0.1:8765/`
- 概率论：`http://127.0.0.1:8766/`

如需在平板上通过 HTTPS 远程预览 PC 端最新页面，可双击各科目录下的 `start_preview_tunnel.bat`。

### 2. Android 平板 / 手机（Termux + DriveSync）

1. 使用 DriveSync 将运行目录双向同步至设备本地（**注意**：设备同步区仅存放运行文件，**严禁**放入 `.git/` 目录，详见 [GEMINI.md](GEMINI.md)）。
2. 在 Termux 中运行顶层一键初始化命令（免输中文、兼容任意目录深度，自动扫描所有科目并生成带 Termux 原生 Bash Shebang 与 `PATH` 兜底的 Termux:Widget 桌面图标与快捷命令；升级启动脚本后请重跑一次刷新 `$HOME/.shortcuts/`）：
   ```bash
   ls /storage/emulated/0 >/dev/null 2>&1 || echo "无存储权限: 请先执行 termux-setup-storage 或在系统设置开启所有文件访问权限"
   f=$(find /storage/emulated/0 -maxdepth 6 -name 'setup_termux.sh' 2>/dev/null | head -n 1); echo "Found: ${f:-none}"; [ -n "$f" ] && bash "$f"
   ```
3. 回到桌面刷新 **Termux:Widget**（小米澎湃 OS 请开启省电策略「无限制」、多任务锁定、「所有文件访问权限」与「后台弹出界面」），点击对应图标即可一键启动并自动保活：
   - `面向对象学习.sh`（或命令 `oo-start`）→ `http://127.0.0.1:8765/`
   - `概率论学习.sh`（或命令 `prob-start`）→ `http://127.0.0.1:8766/`

---

## 三、仓库目录结构

```text
oop-prob-stats-learning-shu/
├── README.md                  # 本总览文档与更新日志
├── GEMINI.md                  # 同步红线、Termux/DriveSync 防踩坑与排障规范
├── setup_termux.sh            # 顶层全科目 Termux 一键初始化脚本（纯净 LF）
├── .gitattributes             # 强制 .sh 纯净 LF / .bat CRLF 行尾约束
├── .gitignore                 # 排除大体积 pdfs/、个人刷题进度 sync/devices/*.json 与缓存
├── 面向对象/                   # 端口 8765 · SHU C++ 面向对象三端学习系统
│   ├── index.html / server.py / start_pc.bat / start_preview_tunnel.bat / start_termux.sh / termux_setup.sh
│   ├── README.md / 三端同步与使用指南.md / 远程平板预览与内网穿透指南.md
│   ├── assets/                # 前端代码、5 套学习主题样式、交互图解、划词问 Gemini 与离线 PDF.js
│   ├── data/                  # 8 份结构化课程、真题、精摘卡、闪卡、手册、模板与教材/课件索引 JSON
│   └── sync/README.txt        # 三端设备快照同步目录说明（运行时 JSON 已忽略）
└── 概率论/                     # 端口 8766 · SHU 概率论与数理统计三端学习系统
    ├── index.html / server.py / start_pc.bat / start_preview_tunnel.bat / start_termux.sh / termux_setup.sh
    ├── README.md / 概率论学习系统全量建设说明书.md
    ├── assets/                # 前端代码、离线 KaTeX 引擎、高精度统计数学库、6 大交互图解与离线 PDF.js
    ├── data/                  # 8 份经 SymPy/SciPy 双验算的结构化课程、真题、精摘卡、闪卡与套路 JSON
    └── sync/README.txt        # 三端设备快照同步目录说明（运行时 JSON 已忽略）
```

> **关于 PDF 资料**：教材、课件与历年真题 PDF（含 8 MiB `.parts/` 分片）因版权与仓库体积原因已通过 `.gitignore` 排除，仅保留在个人网盘同步目录中；将对应 `pdfs/` 放回各科子目录后，离线 PDF.js 抽屉与原书精准跳页功能即自动生效。

---

## 四、更新日志

- **2026-12-15（《概率论》v1.3：修复课本与习题全解页码偏移错跳、统一 345 题 PDF 定位并重构 `t分布` 全库聚合搜索）**：
  - **课本与习题全解分段页码 1:1 校准**：在 `概率论/assets/course_config.js` 新增 `pageZones` 与 `getMappedPrintedPage` / `getMappedPdfPage`（浙大五版正文 PDF 16–235 偏移 `+15`、附表 PDF 236–246 偏移 `+158`；习题全解正文 PDF 6–191 偏移 `+5`），消除扉页（PDF P.1–15 / 1–5）页码泄漏；
  - **全量修复前端错跳与 345 题定位数据**：修复讲义 43 处 `book_guide` 按钮错显 PDF 页、教材目录「打开第 1 页」与侧栏误跳封面的问题（改为直达正文 P.1 / PDF P.16 并保留原书目录入口）；升级 PDF 阅读器页码输入框默认按**原书印刷页跳转**（输 `15` 直达书 P.15 / PDF P.30，输 `399` 直达附表 4 / PDF P.241，加 `p` 前缀如 `p11` 按 PDF 页跳）；全面统一 `概率论/data/questions.json` 345 题的 PDF 定位数组 Schema（修复 164 题芯片被静默丢弃、40 题 `2018-2019` 未加偏移印刷页、81 题错标 PDF 页与 21 题错页/错节号，370 条原卷 + 396 条教材定位零错误）；
  - **根治搜 `t分布` 仅出 1 页解答的问题**：新增 `概率论/assets/search_utils.js`（安全 HTML 剥离、全角转半角消除 `复习提纲` 全角 `＄`、LaTeX/空白/连字符折叠、中文章节数字与同义词及 `t(n)`/`t检验`/`附表4` 二级关联扩展、模糊 `<mark>` 高亮），为 `data/slides_index.json` 补齐习题全解印刷页偏移与 Ch6–8 OCR 受损页检索词，并将「教材原卷」升级为多源全库聚合检索（提纲与全解 + 教材目录 + 历年真题 + 讲义/精摘/手册/闪卡/套路），补全习题搜索全字段并清除 C++ 残留文案。实测搜 `t分布` 由 1 页提升至 **68 处命中（含提纲与全解 20 页、真题 26 题）**，全部 4 项官方验收门禁与 Playwright 真实浏览器端到端回归零报错通过，详见 [概率论/README.md](概率论/README.md)。
- **2026-12-07（修正全套文档中 Termux `/sdcard` 软链接 `find` 穿透陷阱）**：
  - 修复文档内对 `/sdcard` 软链接直接执行 `find`（末尾未带 `/`）在 Android 上不穿透目录、静默返回 `Found: none` 的问题：统一升级为先检测 `/storage/emulated/0` 存储权限，再使用真实路径 `find /storage/emulated/0 -maxdepth 6 -name 'setup_termux.sh'` 定位执行，并同步补齐 `GEMINI.md` 踩坑记录、排障对照表及 `verify_termux_scripts.py` 文档合规门禁。
- **2026-12-07（双科同步加固 Termux 启动链路、解决更新后点击「面向对象」打不开并完善项目规范文档）**：
  - 全部 5 份 Termux 源码脚本（`setup_termux.sh`、双科 `start_termux.sh` 与 `termux_setup.sh`）统一采用 Termux 原生 Bash Shebang（`#!/data/data/com.termux/files/usr/bin/bash`），并在脚本与生成的快捷方式中显式兜底 `PREFIX` 与 `PATH`，消除 `Termux:Widget` 非登录环境 `code 127` 或找不到命令的隐患；
  - 双科 `server.py` `/api/ping` 补充 `course`、`root`、`pid` 身份字段（《面向对象》`/api/info` 补齐 `course: "oop"`）；`start_termux.sh` 探活改用 `http.client.HTTPConnection` 直连 `127.0.0.1`（彻底绕过 VPN/Clash 代理干扰）并校验工作目录，彻底杜绝旧目录服务占端口误判；
  - 僵死进程清理改为纯 Python 扫描 `/api/ping` + 新旧 PID 文件 + `/proc/[0-9]*/cmdline` 按端口精准 `SIGTERM` → `SIGKILL`（摆脱 `procps`/`pkill` 缺失及 Toybox 正则不兼容问题）；后台启动升级为 `start_new_session=True` + `stdin=DEVNULL` 脱离 PTY 会话，新增进程早退快速失败、日志尾部回显与 `am start --user 0` 浏览器唤起兜底；
  - 全面补齐 `GEMINI.md`（新增 §2.5 Termux 五项启动可靠性规范、§2.6 自动化验收门禁清单与扩展排障表），并统一修正各文档中过时的 `#!/usr/bin/env bash` 与脆弱 `*/*` 通配符命令，新增 `verify_termux_scripts.py` 自动化测试套件。
- **2026-12-07（双科同步修复安卓端「问 Gemini」误跳 Google Play 商店）**：
  - 修复《面向对象》与《概率论》两科 `assets/ask_ai.js` 在安卓 Chrome 点击「问 Gemini / 前往 ↗」时错误跳转 Google Play 商店的问题：移除硬编码 `package=com.google.android.apps.bard` 且缺少 `S.browser_fallback_url` 的 `intent://` 跳转，统一改为独立复用标签页打开标准 `https://gemini.google.com/app`（并增加弹窗拦截时的 `<a>` 兜底打开逻辑），在开启系统 App Links 时平滑切入 Gemini App、未开启时直接打开网页版且不覆盖学习页；同步更新两科同步设置页提示文案与单元测试用例。
- **2026-12-06（仓库更名为 `oop-prob-stats-learning-shu` 并升级为双科统一仓库）**：
  - 将原单科仓库 `oop-learning` 正式更名为 `oop-prob-stats-learning-shu`，无损保留《面向对象》全部历史提交，并将《面向对象》源码归位至 `面向对象/` 子目录（同步纳入一级推拉侧栏、5 套学习主题、划词问 Gemini、8 MiB 透明分片流式服务、端口隔离与 Termux 原生 Bash Shebang 修复）。
  - 完整合并《概率论与数理统计》三端离线学习系统（v1.0 → v1.2 全量历史）至 `概率论/` 子目录，包含 345 道双验算真题、离线 KaTeX、6 大交互图解、高精度查表器及最新浏览器端到端渲染修复。
  - 新增仓库顶层 `setup_termux.sh`、`GEMINI.md`、`.gitattributes`（强制 `.sh` 纯净 LF 行尾）、`.gitignore` 与总览 `README.md`，并在本地版本控制目录配置一键同步脚本，严格保持 DriveSync 同步目录零 `.git/` 污染。
- **2026-12-01（原 `oop-learning` 阶段）**：完成《面向对象》16 节阶梯式精编交互讲义升级、全书 241 条目录与真题精准页码校准、右屏「核心摘录 | 原书 PDF」双 Tab 抽屉重构及 110 道 `g++` 实测题库优化。
