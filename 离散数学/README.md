# SHU DiscreteMath · 离散数学三端离线学习系统

面向上海大学（SHU）《离散数学》（屈婉玲、耿素云、张立昂第 4 版，考纲范围 Ch1–7 & Ch14）期末冲刺打造的离线三端 Web 学习系统，与《面向对象》（端口 `8765`）、《概率论与数理统计》（端口 `8766`）同源架构、独立运行于端口 **`8768`**，支持 **PC（Windows） / 小米 Pad 7 / 小米 17 Max（Termux）** 零冲突双向进度同步，并提供 ChatGPT 第四端同步桥接。

> **AI 与开发者必读（公用规范提示）**：本项目与《面向对象》《概率论》同处于 `大二下期末考试/同步内容/` 多科同步目录下。全项目统一的协作规范与防踩坑手册存放在上两级目录 `大二下期末考试/` 中：
> - [../../GEMINI.md](../../GEMINI.md)：**全项目 AI 协作规范与防踩坑手册**（修改代码、`.sh` 脚本、端口或增删文件前必读，含单文件 ≤ 8.5 MiB、零 `.git/` / `__pycache__/`、纯 LF 行尾及 Termux 规范）。
> - [../../README.md](../../README.md)：**多科三端离线学习与同步总导航**（含全科目端口、启动入口与 `localStorage` 前缀隔离总表）。
> - 本科目完整工程建设说明书见 [离散数学学习系统全量建设说明书.md](离散数学学习系统全量建设说明书.md)。

---

## 核心特性

- **四大板块对称通关（8 关 × 22 节）**：完整覆盖集合论（Ch1/4/5）、数理逻辑（Ch2/3）、图论与树（Ch6/7）、代数系统与群论（Ch14）各 25% 考纲权重，明确剔除超纲内容并标注新旧记号切换（屈婉玲第 4 版从左到右复合 vs 早期旧卷从右到左复合）。
- **零联网离线公式渲染与划词问 Gemini**：内置离线 KaTeX（20 个 `.woff2` 字体）适配 5 套学习主题，划选含逻辑量词、集合/矩阵公式的题干自动还原干净 LaTeX 源码。
- **6 大离散数学专属交互实验室**：
  - `v_truth_nf` 命题真值表与主范式生成器
  - `v_relation_warshall` 关系性质判定与 Warshall 闭包步进器
  - `v_hasse_poset` 偏序集哈斯图与等价划分分析器
  - `v_graph_special` 特殊图判定实验室（二部 / 欧拉 / 哈密顿 / 平面与对偶）
  - `v_matrix_kruskal` 有向图邻接矩阵通路计数与 Kruskal 步进器
  - `v_algebra_group` 运算表分类、循环群子群格与置换群计算器
- **离散智能判题引擎（多选 + 整数精确 / `kind` 分派填空）**：
  - 多选题支持触控、鼠标与键盘（`A–D` 勾选 + `Enter` / 按钮提交），统一以排序大写字符串（如 `"BC"`）存储与同步；
  - 填空题严格按 `number` / `set` / `tuple` / `permutation` / `logic` / `minterms` / `text` 分派，默认整数精确相等、保留数学标识符大小写、支持阶乘 `n!` / `c(n,k)` / `gcd` / `lcm` / 科学计数法、嵌套幂集、轮换归约与真值表逻辑等价判定。
- **237P 考纲版教材 + 167P 习题指导 + 21 份官方课件（914 页）+ 8 套历年真题**：超大 PDF 采用 `.parts/` 8 MiB 透明分片流式拼接，全同步区单文件严格 ≤ 8.5 MiB。
- **只读安全预览隧道**：远程预览使用独立只读端口 `8778`（`--preview-readonly`），以 HTTP `403` 隔离全部进度读写、ChatGPT 接口与 `/sync/*` 目录。

---

## 快速启动

### Windows（PC）

双击 `start_pc.bat`，或命令行运行：
```powershell
python -B server.py --host 127.0.0.1 --port 8768 --device pc
```
浏览器打开 `http://127.0.0.1:8768/`（访问 `http://127.0.0.1:8768/api/ping` 应返回 `course: "discrete"`, `mode: "local"`, `chatSyncVersion: 1`）。可与面向对象（`8765`）、概率论（`8766`）并行运行。

如需远程 HTTPS 只读预览，请双击 `start_preview_tunnel.bat`（自动在独立端口 **`8778`** 以 `--preview-readonly` 只读隔离模式启动并完成前置安全核验后再开启隧道，绝不暴露 `8768` 主服务与个人进度）。

### Android 平板 / 手机（Termux）

在 DriveSync 同步完 `大二下期末考试/同步内容` 后，在 Termux 运行顶层初始化命令（免输中文，兼容任意目录深度与 `/storage/emulated/0` 真实路径）：
```bash
ls /storage/emulated/0 >/dev/null 2>&1 || echo "无存储权限: 请先执行 termux-setup-storage 或在系统设置开启所有文件访问权限"
f=$(find /storage/emulated/0 -maxdepth 6 -name 'setup_termux.sh' 2>/dev/null | head -n 1); echo "Found: ${f:-none}"; [ -n "$f" ] && bash "$f"
```
若仅需单科初始化，也可在离散数学目录下运行 `bash termux_setup.sh`。

回桌面刷新 **Termux:Widget** 并点击 **`离散数学学习.sh`**（或在终端运行 `discrete-start`）即可自动保活启动并打开 `http://127.0.0.1:8768/`。

> **小米澎湃 OS 必做权限**：开启 Termux 的「省电策略：无限制」「多任务锁定」「所有文件访问权限」与「后台弹出界面」。

---

## 本地同步与 ChatGPT 第四端

- 三端离线进度按设备独立写入 `sync/devices/<deviceId>.json`（`pc` / `pad7` / `phone17`），支持按条时间戳合并，零冲突同步。
- 启动前请等待 DriveSync 同步完成；网页端每 20 秒及切回前台时自动检查本机同步目录更新。
- 「同步设置」页支持离线 JSON 备份恢复与 ChatGPT 自由学习记录查看/增量导入。

- 第四端只向自己的 `sync/devices/chatgpt.json` 写入已确认的进度。初次读取允许没有设备。连接时请使用独立的离散数学授权口令，勿在聊天中粘贴。
- 离线使用无需连接云端。第四端导师指令见 [学习助手说明](chatgpt_bridge/CHATGPT_LEARNING_PROMPT.md)。
