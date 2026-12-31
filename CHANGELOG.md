# 变更与版本记录

应用版本来自对应 commit 中的 `package.json`，不等同于每次提交都发布一个版本。带 `vX.Y.Z` 标签的提交才是本项目已登记的发布版本。下表已通过 Git 历史与 GitHub Releases 核对。

完整、实时的逐次提交记录：在根目录运行 `node electron/scripts/history.js`，或在 `electron/` 运行 `npm run history`。它直接从 Git 读取每个 commit 的版本和标签，也包含这份文件自身的后续提交，避免手工补 hash 形成循环。

## 未发布

- 2026-12-31 日志页可输入手机端绝对目录并记忆上次输入。电脑端新增固定、更改保存位置和恢复每次选择。保留四个预设和自定义本地命名。
- 18 项单元测试和 Electron 回归通过，检查了切换来源、路径校验、取消、重名提示、重启记忆、目录失效和恢复每次选择。真实 ADB 客户端连接模拟设备，验证含空格及中文的路径和嵌套文件。未用实体手机测试。
- 本地 2.3.0 构建因 7-Zip 内存分配失败，改用 `npm run dist -- --x64 --config.compression=store`，安装包和 ZIP 均通过完整性校验。两个包内的应用与桌面版一致，已重新打开，未发布新 Release。

- 2026-10-30：建立本文件、`docs/PROJECT_STATE.md` 和新对话接手流程；增加只读的 commit/版本清单命令，包含早期根目录 `package.json` 的版本读取。
- 当时应用版本为 2.2.0，记录流程的改动仅涉及文档和历史查询工具。
- 验证：历史命令与已有 12 个应用提交的版本、3 个发布标签逐一对照；检查命令从根目录与 `electron/` 均可运行，且不会修改工作区。

## 已发布版本

| 版本 | 发布日期 | 源码 commit | 主要改动 | 当次验证 |
| --- | --- | --- | --- | --- |
| [v2.3.0](https://github.com/L7yee/Adb-fast-develop/releases/tag/v2.3.0) | 2026-12-21 | [80125a4](https://github.com/L7yee/Adb-fast-develop/commit/80125a4bd08feedc2139a984bc08ccc8977b2300) | MTK 和展锐日志拉取、自定义中文目录、APK 自动重试、文件推送、单侧栏与指令搜索 | 17 项单元测试、Electron 界面回归、Windows x64 打包、公开下载和 SHA-256 校验通过 |
| [v2.2.0](https://github.com/L7yee/Adb-fast-develop/releases/tag/v2.2.0) | 2026-10-28 | [2633749](https://github.com/L7yee/Adb-fast-develop/commit/2633749) | 屏幕概览显示分辨率、Panel、LCD ID、DDI；接入读取一次、手动刷新和来源提示；兼容 cmdline、bootconfig、属性及常见屏幕节点 | 9 项测试、界面检查及 Unisoc 实机读取；两种发行文件上传后核对大小与 SHA256 |
| [v2.1.2](https://github.com/L7yee/Adb-fast-develop/releases/tag/v2.1.2) | 2026-10-27 | [89260be](https://github.com/L7yee/Adb-fast-develop/commit/89260be) | 所需 DPI 时钟数值和单位改为 Hz | 6 项测试、界面检查；默认样例 191,289,600 Hz；发行文件校验 |
| [v2.1.1](https://github.com/L7yee/Adb-fast-develop/releases/tag/v2.1.1) | 2026-10-26 | [82868d0](https://github.com/L7yee/Adb-fast-develop/commit/82868d0) | 将每次启动解压的便携 EXE 改为只需解压一次的 ZIP；首次在 GitHub Release 提供安装包和便携 ZIP | 6 项测试、ZIP 内容和包内版本检查；发行文件校验 |

### v2.3.0 下载与验证

- [Windows x64 安装包](https://github.com/L7yee/Adb-fast-develop/releases/download/v2.3.0/ADB.Dashboard.Setup.2.3.0.exe) 112,271,884 字节，SHA-256 为 `6dc07a9c9dd712a5a6da482a870e999241c59fe5ca059a60d271cc4ed2cd7598`。
- [Windows x64 便携 ZIP](https://github.com/L7yee/Adb-fast-develop/releases/download/v2.3.0/ADB.Dashboard-2.3.0-win.zip) 153,407,724 字节，SHA-256 为 `f1c90503634b7b7430755118af5d5fc6a3a27215e569d01da6d946f509463695`。
- GitHub 最新正式版为 v2.3.0，两项公开下载均返回 HTTP 200，GitHub 报告的大小与摘要和本地一致。两包内的 app.asar 与固定入口的解包版一致，16 个应用文件与源码一致。已用原快捷方式启动 2.3.0，5 个用户配置文件校验值未变。未重新安装，厂商日志、文件推送及 APK 兼容重试仍待实机验证。

### v2.3.0 发布前开发记录

- 2026-12-21 「抓取日志」新增可选的本地文件夹名。支持中文和空格，拒绝非法名称和已存在的自定义目录。留空时保留原有行为。
- 17 项单元测试与 Electron 模拟界面检查通过。用本机 ADB 37.0.1 客户端连接本地模拟设备，验证四条来源路径、中文名和嵌套文件，未连接实体手机。Windows x64 安装包与 ZIP 已重新生成，校验通过，两个包的应用内容均与桌面快捷方式指向的解包版一致。

- 2026-12-21 将桌面和开始菜单的 ADB Dashboard 快捷方式统一指向 `electron/dist/win-unpacked/ADB Dashboard.exe`。重新打包 Windows x64 版后，已核对两个入口的目标和工作目录，确认固定目录中的应用文件与已验证的日志抓取版本一致。

- 2026-12-21 在「抓取日志」中新增 MTK debuglogger 和展锐 ylog 目录拉取。可手选 /data 或共享存储下的日志目录，每次选择本地保存文件夹，单独记住上次位置。原内核和 Logcat 功能保留在「日志快照」。
- 16 项单元测试通过。使用模拟 ADB 和目录选择框完成 Electron 界面回归，检查了四条路径、取消、断开连接、非法来源、保存位置、目录记忆及窄窗口显示。权限错误和停止操作通过模拟进程测试。Windows x64 安装包内的 7z 数据和便携 ZIP 完整性检查通过，两个包的 app.asar 与解包版一致。未实机拉取，未安装或发布。

- 2026-12-14 将指令改为每行 43 像素的单列列表，整行点击执行，悬停可查看完整命令。右侧执行结果在 1280 × 800 窗口中占两栏可用宽度约 65%，与指令列表独立滚动。
- 合并为可折叠的单侧栏，将指令搜索、管理和新建移到顶部，支持 Ctrl+F 聚焦搜索。更新深色界面、屏幕信息、日志和工具弹窗，突出当前指令和执行状态。
- 15 项单元测试及模拟 ADB 的 Electron 界面回归通过。检查了 1000 × 700 窗口的单列布局、输出宽度和横向溢出，以及搜索、整行执行、编辑、日志与工具弹窗。另用模拟数据检查了 150% 缩放、断开连接、长设备名和执行出错的显示。
- 本地打包和安装使用 `1f081fb`，版本号保留 2.2.0。Windows x64 安装包和便携 ZIP 通过完整性检查，`electron/dist/win-unpacked/` 已更新。安装后 EXE 和 `app.asar` 与解包目录一致，5 个用户配置文件校验值保持不变。未发布新版本。

- 2026-12-09：合并 APK 安装入口，普通安装流程失败后自动使用 arm64-v8a 重试，保留低目标 SDK 兼容处理。「安装 APK」和「推送文件」分别记住上次选文件的目录。
- 验证：15 项单元测试、Electron 界面回归和模拟 ADB 检查通过，覆盖自动重试、错误显示、目录独立保存、取消选择及重启后恢复。实机安装和传输待验证。
- 本地打包：以 `7635bba` 生成 Windows x64 安装 EXE 和便携 ZIP，目录为 `electron/dist/local-7635bba/`。NSIS 安装包和 ZIP 完整性检查通过，包内 `app.asar` 的应用代码与源码一致。

- 2026-12-08：安装 APK 默认从 `E:\workplace\apk` 选择文件，可在侧栏修改并保存目录。新增 arm64-v8a 兼容安装和文件推送，选中的本地文件会以原名写入设备 `/sdcard/`。
- 验证：11 项单元测试通过，Electron 界面回归和模拟 ADB 检查通过，覆盖目录默认值、保存与取消、两种安装参数、推送的设备校验和结果显示。实机传输与安装待验证。

## 早期提交 · 未建立发布标签

这些版本号在源码中存在，但没有对应 Git 发布标签，不能据此声称它们曾发布到 GitHub Release。

| 日期 | 应用版本 | Commit | 改动 |
| --- | --- | --- | --- |
| 2026-10-26 | 2.1.0 | [30ca3f9](https://github.com/L7yee/Adb-fast-develop/commit/30ca3f9) | 调整自解压便携包压缩方式以缩短解压耗时；该发行形式已被 v2.1.1 的 ZIP 替代 |
| 2026-10-26 | 2.1.0 | [bdda1c2](https://github.com/L7yee/Adb-fast-develop/commit/bdda1c2) | 点击整张指令卡片执行；设备接入后自动尝试一次 adb root，并复查连接状态 |
| 2026-10-24 | 2.1.0 | [86138b6](https://github.com/L7yee/Adb-fast-develop/commit/86138b6) | 参考 Figma 页面建立深色双栏侧边导航；折叠、搜索、工具入口和界面回归检查 |
| 2026-10-22 | 2.1.0 | [b63e888](https://github.com/L7yee/Adb-fast-develop/commit/b63e888) | 移植 MIPI CLK 计算表，添加计算器 |
| 2026-10-22 | 2.0.0 | [a6c055e](https://github.com/L7yee/Adb-fast-develop/commit/a6c055e) | 旧目标 SDK APK 安装失败时，使用 --bypass-low-target-sdk-block 重试一次 |
| 2026-10-22 | 2.0.0 | [76c35b8](https://github.com/L7yee/Adb-fast-develop/commit/76c35b8) | APK 安装加入 -g 授予运行时权限 |
| 2026-10-22 | 2.0.0 | [6637b92](https://github.com/L7yee/Adb-fast-develop/commit/6637b92) | 取消指令实时监控，改为单次执行；日志分为 dmesg、logcat -d，并各自持久化保存路径 |
| 2026-10-21 | 2.0.0 | [4740f8f](https://github.com/L7yee/Adb-fast-develop/commit/4740f8f) | Electron 迁入 electron/，Python 归档至 legacy-python/，采用 MIT 开源 |
| 2026-10-21 | 2.0.0 | [5a4ba22](https://github.com/L7yee/Adb-fast-develop/commit/5a4ba22) | 初次迁移为 Electron；当时 package.json 位于仓库根目录 |

## 后续记录规则

1. 每次修改先写明目的、实际行为和已完成的验证；未验证、未发布或失败的步骤明确标出。
2. 普通提交归入“未发布”，Git 自动保存 commit 与当时的版本；历史命令可随时查阅，无需手填当前提交自身的 hash。
3. 发布应用时，先核对版本和锁文件，再登记 `vX.Y.Z`、源码 commit、Release 链接、下载文件与验证结果。GitHub 可保留多个历史 Release，本地 dist 按用户偏好保留当前发行文件。
4. 文档更新通常沿用当前应用版本，不为记录本身额外生成安装包。
