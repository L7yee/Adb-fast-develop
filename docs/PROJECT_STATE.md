# 项目接手说明

最后更新于 2026-12-31。此文件记录当前状态和长期决策；完整修改历史见 [CHANGELOG.md](../CHANGELOG.md)。接手时先核对实际 Git 状态，不把这里的日期当成文件永远有效的保证。

## 当前基线

| 项目 | 当前记录 |
| --- | --- |
| 本机源码 | `E:\workplace\project\adb_dashboard`；其他机器以实际检出目录为准 |
| GitHub | https://github.com/L7yee/Adb-fast-develop，公开仓库，MIT |
| 主分支 | main |
| 应用版本 | 2.3.0，见 electron/package.json 和 package-lock.json 根版本 |
| 最新应用发布 | [v2.3.0](https://github.com/L7yee/Adb-fast-develop/releases/tag/v2.3.0) |
| 该发布的源码 | 80125a4bd08feedc2139a984bc08ccc8977b2300 |
| 上次发布验证 | 2026-12-21 通过 17 项单元测试和 Electron 界面回归。GitHub 最新正式版及两个公开下载链接已核实，大小和 SHA-256 与本地一致。 |
| 当前工作 | 设备日志支持自定义绝对目录，电脑保存位置可固定。18 项单元测试、Electron 界面检查和本机 ADB 客户端连接模拟设备的传输检查通过，待实机验证。 |
| 上次本地打包 | 2026-12-31 在 `electron/dist/` 更新 Windows x64 安装包、ZIP 和解包版。保留版本号 2.3.0，含尚未发布的改动。已从原桌面入口启动，5 个用户配置文件校验值未变。 |

上表的源码 hash 指最后一个应用 Release，文档提交会在它之后。当前仓库 HEAD 和每次 commit 的版本请运行 `node electron/scripts/history.js`，不要为保持上表而反复补写文档提交自身的 hash。

## 已确定的产品行为

- 当前应用只使用 Electron，Python/PyQt 仅保留在 `legacy-python/`，不为 Electron 引入 Python 依赖。
- 使用深色可折叠单侧栏。顶部可搜索、管理和新建指令，Ctrl+F 聚焦搜索。屏幕概览在指令列表上方，右侧执行结果占主工作区大部分宽度，指令和输出分别滚动。
- 每条指令占一行，悬停可查看完整命令，点击整行执行一次。保留编辑菜单，不添加实时监控或独立运行按钮。
- 设备接入后自动尝试一次 `adb root` 并复查状态。现有实现容忍 root 重启导致的短暂掉线，连续 3 次未检测到设备后允许下次接入重新尝试；设备检测间隔为 5 秒。
- 在日志工作区手选设备目录，MTK 为 `/data/debuglogger` 或 `/storage/emulated/0/debuglogger`，展锐为 `/data/ylog` 或 `/storage/emulated/0/ylog`。也可选「自定义目录」并填写手机端绝对路径，开始抓取后在 localStorage 记住该输入。默认每次选择保存位置，也可以把电脑目录固定到 log-paths.json 的 fixedDirectory，重启后继续沿用。固定目录失效会报错，可重新选择或恢复每次询问。取消选择不会发起传输。填写「本地文件夹名」时，在所选目录内新建该文件夹并直接拉取日志内容，重名停止。为避免 Windows ADB 截断中文路径，使用新文件夹作为工作目录，执行 `adb pull 设备目录/. .`。失败后只尝试清理本次新建的空目录。名称留空时按设备路径末级文件夹名保存，四个预设路径可能覆盖同名文件，其他路径重名时停止。
- 展开「日志快照」可抓取内核 `dmesg` 与 `logcat -d`，各自保存可编辑的绝对路径，再次写同一路径会覆盖旧文件。
- 「安装 APK」首次从 `E:\workplace\apk` 打开选择框，以后打开上次选 APK 的目录。
- 普通安装使用 `adb -s SERIAL install -r -g FILE`，失败后自动尝试 `adb -s SERIAL install --abi arm64-v8a -r FILE`。遇到 `INSTALL_FAILED_DEPRECATED_SDK_VERSION` 时，先对当前方式添加 `--bypass-low-target-sdk-block` 重试一次。
- 「推送文件」将单个本地文件传到当前设备的 `/sdcard/原文件名`，输出区显示结果并支持停止。文件选择框独立记住上次选推送文件的目录，首次使用系统默认目录。
- MIPI CLK 计算器来自用户的 `104269__MIPI CLK计算表.xlsx`。所需 DPI 时钟显示 Hz，DPI 时钟源输入和 MIPI CLK 输出仍是 MHz；样例所需 DPI 时钟为 191,289,600 Hz。
- 屏幕概览连接后读取一次，可手动重新读取；优先解析 `/proc/cmdline` 的 `lcd_name`、`lcd_id` 等，再尝试 bootconfig、属性及常见 sysfs 节点。字段保留来源；物理/覆盖分辨率分开，断开或切换设备后清空旧值。
- DDI 需要实际来源；不能把 LCD ID、触控芯片型号或设备树的第一个候选 Panel 当成已识别的 DDI。

## 发行与用户数据

- 本项目由开发助手在修改应用后主动测试和打包 Windows 安装版及便携 ZIP。
- 本地打包时在 `electron/` 中运行 `npm run dist -- --x64`，生成安装版 EXE 和便携 ZIP，并更新固定的 `electron/dist/win-unpacked/ADB Dashboard.exe`。桌面和开始菜单的 ADB Dashboard 快捷方式均指向该程序，不按日期或提交创建新的启动目录。保留原有用户数据。便携 ZIP 解压一次后运行文件夹内的 `ADB Dashboard.exe`。
- `electron/dist/win-unpacked/ADB Dashboard.exe` 是已经解压的完整应用的一部分，启动快，不能只拿这一个 EXE 脱离旁边文件运行。
- 早期 `ADB Dashboard 2.1.0.exe` 是每次启动都解压的自解压便携包，已停用这种发行方式。
- dist、node_modules 被 Git 忽略，代码页看不到安装包是正常的；安装包在 GitHub Releases。Release 允许版本迭代，用户期望本地 dist 只保留当前发行文件。
- 历史本机旧包/测速目录的清理曾被自动审批拦下。打包不会自动清除旧版本；接手时实际检查，不宣称已经清理，也不把过去的审批结果当成永久权限规则。
- productName 为 ADB Dashboard，appId 为 `dev.l7yee.adbdashboard`；保持应用身份稳定，以便覆盖升级。
- 自定义命令、窗口设置、日志路径和三个选择框的最近目录存放在 Electron userData，分别对应 commands.yaml、window.json、log-paths.json、apk-directory.json、push-directory.json、log-directory.json。不要把用户配置替换为内置默认文件。
- GitHub 认证使用本机已有 Git 凭据；不要向用户索取私钥，也不要把 token、密钥或真实设备序列号写入交接文档。

## 代码入口与验证

| 文件 | 作用 |
| --- | --- |
| electron/main.js | 窗口、设备接入、自动 root、IPC |
| electron/adb.js | 设备检测、ADB 进程、APK 兼容重试 |
| electron/display-info.js | 屏幕信息采集、来源优先级、解析 |
| electron/config.js | YAML 命令迁移、校验与用户数据持久化 |
| electron/preload.js | 隔离的渲染进程 API |
| electron/renderer/app.js、index.html、styles.css、dark.css、manager.css | 界面行为、内容和当前深色样式 |
| electron/renderer/mipi-clock.js | MIPI 计算公式 |
| electron/tests/ | 单元测试和 visual-smoke.js 界面检查 |

根目录读取记录：`node electron/scripts/history.js`。应用开发在 `electron/` 中进行：`npm ci`、`npm start`、`npm test`。涉及界面时运行 `npx electron tests/visual-smoke.js`；需要实体设备才能完成的检查应注明是否已实测。界面检查会生成 preview.png 和 preview-logs.png，提交前只保留本次有意义的预览变化。

## 接手顺序与已知限制

1. 读 AGENTS.md、本文件、CHANGELOG.md，检查工作区，运行历史命令；核对当前需求是否已完成。
2. 涉及某个模块再阅读其代码；依照当前会话授权做最小改动，并记录真实验证结果。
3. 完成后更新记录、提交并推送；应用发布核对标签、包内版本及 GitHub Release 资产，再告知用户。

屏幕节点存在厂商差异，当前仅在一台 Unisoc 设备验证了 1600×2400、Panel `lcd_jt122wqh009_mipi_wqxga2400` 和 LCD ID `ID122015`。该机 DDI 未识别，跨平台解析有测试样例，但不等于所有平台均已实机验证。进一步兼容时依据用户设备的实际接口补充，避免猜测。
