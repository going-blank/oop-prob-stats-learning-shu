# 离散数学第四端

在 ChatGPT 的连接设置中选 OAuth，MCP 地址为 `https://discrete-study-bridge.study-hub-7b92dc.workers.dev/mcp`。仅在自己刚发起连接、浏览器位于该域名的 `/oauth/authorize` 页面时使用本机口令。通过 `%LOCALAPPDATA%\DiscreteMathBridge\Copy-Study-Passcode.cmd` 复制，保留窗口 120 秒以便自动清理剪贴板。不要把口令发到聊天中。

首次只读查询用 `get_study_overview`。未建立设备目录时应返回 8 关、261 道题及空设备列表。仅在确认实际学习进度后调用 `sync_study_progress`。云端只更新自己的设备记录，其他设备由 DriveSync 同步。

## 部署维护

- 在同步目录以外的独立部署副本运行 clasp 与 Wrangler。仅在部署副本用共享密钥的 SHA-256 替换 `DEPLOY_SHA256`。项目所有者在 Apps Script 编辑器运行 `authorizeDiscreteMath()` 授权。该函数只读。
- Worker 用 `DB` 绑定独立 D1 数据库 `discrete-study-auth`，初始化脚本为 `worker/schema.sql`。通过加密 Secrets 配置 GAS_WEBAPP_URL、GAS_SHARED_SECRET、OAUTH_SIGNING_KEY、OAUTH_PASSCODE。线上不配置静态 REST 密钥。切勿将部署配置、口令或 OAuth 令牌放入同步目录。
- 测试一律从同步区外临时副本根目录运行。副本须含 assets、data、index.html、server.py 和 chatgpt_bridge。用 `node --test chatgpt_bridge/tests/bridge.test.mjs`、`python -B -m unittest discover -s chatgpt_bridge/tests` 和两个 `*_smoke.py` 验证。线上只核对已有数据。
