# 概率论学习助手

[导师指令](CHATGPT_LEARNING_PROMPT.md) · [部署与验收](CLOUD_SYNC.md)

## 手动同步

1. 在当前设备启动本地服务，等云盘同步完成。打开「同步设置 → 离线 / 手动同步」，复制摘要。摘要包含进度、错题 ID 和近期学习摘要，发送前检查隐私。
2. 结束学习后核对增量，确认只涉及本课程。暂停云端写入，在一台设备粘贴纯 JSON 并导入，等待云盘上传。不要贴整份设备文件。导入会实际写入，不能在正式目录试填示例。
3. 同步后核对记录、关联课时与题目。切回前台或等待一次轮询。没有本地服务时 file:// 不能读写设备目录。

## 接口

GET /api/chatgpt/summary 汇总各设备。POST /api/chatgpt/merge_delta 接受同源 application/json，限 64 KiB。只写 sync/devices/chatgpt.json，保留设备名 chatgpt。按记录时间合并，时间由服务端生成。主题字号独立计时。未提供的草稿继承最近一次明确值，空字符串表示主动清空。两处写入锁各自独立，无法跨云盘互斥。

字段白名单见 [local.py](local.py) 和 [工具定义](worker/src/tools_schema.js)。增量可以包含 lessons、questions、flashcards、notes 和 chatSession 或 chatSessions。每类至多 50 条，课时、题目、笔记和卡片均按真实 ID 校验。笔记会更新对应题号的文本。模板按标题人工标注适用章节，跨章可匹配多个阶段。

## 回归

在概率论目录执行。浏览器用例需要已安装 Playwright 和 Chromium，Node 测试使用内置 SQLite。HTTP 和写入测试只使用临时目录或内存模拟 Drive。

```sh
node --check assets/app.js
python -B -m unittest discover -s chatgpt_bridge/tests -v
node --test chatgpt_bridge/tests/bridge.test.mjs
python -B chatgpt_bridge/tests/browser_smoke.py
python -B chatgpt_bridge/tests/tablet_smoke.py
```

全项目另跑 verify_prob_site.py、verify_termux_scripts.py、verify_migration.py 和 verify_ask_ai.mjs。工具和依赖放在同步区外。
