# 概率论学习助手 · 云端部署与验收

2026-12-14 已部署并授权。18:33 实测独立 MCP 的六项只读工具均成功。写入仅在临时目录和模拟 Drive 中验收，首次正式写回留给真实学习。

## 部署记录

2026-12-17 更新原 GAS 部署至版本 3。教材检索词命中时直接返回对应公式、条件和印刷页。未命中时沿用普通全文检索。Worker 与学习进度协议未变。

| 项目 | 记录 |
| --- | --- |
| MCP | https://prob-study-bridge.study-hub-7b92dc.workers.dev/mcp |
| Worker | prob-study-bridge，生效版本 3bb1d62b-dc4b-4d8c-8ac9-dda940321989 |
| D1 | prob-study-auth，绑定 DB，仅存一次性授权码标识和过期时间 |
| GAS | [概率论学习助手 · ProbStatBridge](https://script.google.com/d/1BxUzo4EVpqzSLiezSXUcxy11lUwVuv5xnbVDFSA1EDemI0gXgkZESyeI/edit)，部署版本 3 |
| Drive | [大二下期末考试/同步内容/概率论](https://drive.google.com/drive/folders/165wG59CIcJBL5BXdfAnOPWoKedUM6zBD)，启动检查固定 ID、父目录链和我的云端硬盘根目录，重名数据目录或设备文件拒绝处理 |
| 本机 | %LOCALAPPDATA%\ProbStatBridge，clasp 3.4.1、Wrangler 4.173.1、独立部署副本和 Windows DPAPI 加密配置 |

DriveApp 申请账号级 Drive 权限。路径限制由脚本执行，只有 sync/devices/chatgpt.json 可写。勿共享项目编辑权。Worker 通过加密配置 GAS_WEBAPP_URL、GAS_SHARED_SECRET、OAUTH_SIGNING_KEY、OAUTH_PASSCODE 访问。GAS 部署副本以高熵共享密钥的 SHA-256 校验值替换 DEPLOY_SHA256，源码占位符默认拒绝请求。上传源码前须在外置目录重新替换校验值并保留项目关联。不得上传本机配置、发给聊天窗口或打印明文。worker/wrangler.toml 在部署副本绑定独立 D1，建表使用 worker/schema.sql 的单行幂等 SQL。不要直接在同步区运行部署工具。

## 读链路核对

- Drive 连接器逐级确认目录，pad7.json 为 2498 B、updatedAt 1796886715655，pc.json 为 419 B、updatedAt 1796569703366。两份文件云端与本机 SHA-256 均相同。尚无 phone17 或 chatgpt 文件。
- 本地摘要为课时掌握 0/18，做题 5/345，正确 3，错题 2，闪卡掌握 3/120。建议课时 L01_01、L01_02、L02_01。用实际数据在 Node VM 执行 GAS，七个顶层字段与 Python 完全相同，包括八关、设备、错题、近期记录和建议。此项为本地对照。
- 已实测线上 /health、OAuth 两份发现元数据、未授权 401、Chromium 表单 303、S256 PKCE、授权码重放拒绝、七项工具列表。GET 授权页保留 strict-origin，防止浏览器表单来源变为 null。回调限制为 ChatGPT。访问令牌 24 小时有效。
- 首次 get_study_overview 未取到数据，直接请求 GAS 返回 HTTP 403。clasp 已登录与脚本运行时授权分开。项目所有者需在上方编辑器运行 authorizeProbability 并核对日志。若授权后仍拒绝，核对部署以所有者运行、允许匿名访问及组织策略。不要放宽 Worker 来源检查或公开 Drive 文件。
- 所有者完成授权后，403 已解除。外置 Connect-Probability.cmd -CheckOnly 通过 Chromium 完成独立 OAuth 测试并拦截测试回调。线上 get_study_overview 与本机 /api/chatgpt/summary 的七个顶层字段深度比较完全相同，含全部八关。上报的日志差异未复现，重新核对 Drive 文件大小、时间戳和 SHA-256 均相符。
- 另通过线上 MCP 实测贝叶斯题库检索、L01_01 讲义、两空填空题默认隐藏答案和草稿、08 对应 CH08 手册、学习记录为空。工具清单包含 sync_study_progress，未调用线上写入。ChatGPT 客户端的连接状态由用户确认，自动化验证直接访问 MCP。
- 本地回归覆盖 4 项 Python 测试、3 项 Node 测试、前端语法、Chromium 手机及平板模拟、概率论 13 项门禁、Termux 启动、迁移及划词跳转。真机 DriveSync 需在首次真实写回时另行核对。

## 连接与首次真实写回

1. 如需重新连接，在 [ChatGPT 插件页](https://chatgpt.com/plugins) 点击加号添加自定义 MCP 服务器，旧版从设置的应用管理进入。名称为「概率论学习助手」，使用上表 MCP 地址和 OAuth。核对授权页域名后双击本机 Copy-Study-Passcode.cmd，直接粘贴。该脚本用系统 Windows PowerShell 和 STA，校验 64 位大写十六进制及剪贴板回读。保留窗口 120 秒，届时仅在剪贴板仍是该口令时清空。
2. 将 [导师指令](CHATGPT_LEARNING_PROMPT.md) 放入独立概率论项目。先只读概览，核对设备与进度。确认练习前不显示答案、草稿、填空标准或评分步骤。
3. 完成一次真实学习，核对标题、摘要、题号与掌握状态，明确确认后写入一次。不得为验收编造进度。回读 list_chat_sessions 和概览，核对同一 ID 只有一条。
4. 三端完成文件同步后切回页面或等 20 秒。核对公式、课时与真题跳转、收藏、草稿、主题和字号。检查云端操作只更新 chatgpt.json。若请求超时先回读再重试，手动导入前暂停云端写入。
5. 本地及线上只读验收通过后使用 sync_to_github.ps1 -NoPush 完成本地镜像与 bundle 备份。统一镜像含先前已存在的面向对象本地修改，预检时与同步区逐文件一致。禁止未经确认推送。
