ObjectOrient 三端学习进度同步目录说明
====================================

1. 目录用途
   - `sync/devices/` 存放每台终端各自独立的学习进度文件，例如：
     * `pc.json`      （Windows 电脑端）
     * `pad7.json`    （Xiaomi Pad 7 平板端）
     * `phone17.json` （Xiaomi 17 Max 手机端）

2. 为什么每台设备写独立文件（防冲突核心原理）
   - 若多台设备同时修改同一个 `progress.json`，Google Drive / FolderSync / DriveSync
     在离线或弱网同步时会触发文件覆盖或产生 `conflict` 副本。
   - 本系统采用「单设备单文件独占写盘」：
     * PC 只写入 `sync/devices/pc.json`
     * 平板只写入 `sync/devices/pad7.json`
     * 手机只写入 `sync/devices/phone17.json`
   - 任意本地 `server.py` 收到 `GET /api/progress` 或 `POST /api/progress` 时，
     会读取 `sync/devices/*.json` 全部设备文件，对 `questions`、`flashcards`、
     `lessons`、`checklist`、`notes` 中的每一道题/每一张卡按 `updatedAt`
     （整数毫秒时间戳）取最新记录自动合并。

3. 同步注意事项
   - 请勿手工编辑或删除其他设备正在同步的 `.json` 文件。
   - 仅需将 `大二下期末考试/同步内容/` 设为唯一双向同步文件夹对，本科目进度位于
     `大二下期末考试/同步内容/面向对象/sync/devices/`；
     其余 `data/`、`pdfs/`（含 `.parts/` 分片）、`assets/` 为只读静态资源，三端互不修改，零冲突风险。
