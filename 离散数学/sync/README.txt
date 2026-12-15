SHU DiscreteMath · 多端无冲突进度同步目录（端口 8768）

说明：
1. 本目录（大二下期末考试/同步内容/离散数学/sync/devices/）存放各设备的独占进度快照：
   - pc.json      （Windows PC）
   - pad7.json    （小米 Pad 7 / Termux）
   - phone17.json （小米 17 Max / Termux）
   - chatgpt.json （ChatGPT 第四端自由学习，由桥接服务独占写入，网页端只读合并）
2. 每台设备仅覆写自己的 <device>.json，读取时按条目 updatedAt 时间戳自动合并，杜绝云盘同步冲突副本。
3. 严禁在本目录存放超过 8.5 MiB 的文件或 .git / __pycache__ 临时文件。
