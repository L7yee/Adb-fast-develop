# ADB Dashboard

一款基于 Electron 的开源 Android ADB 调试桌面工具。当前维护的应用位于 [`electron/`](electron/)，采用深色双栏侧边导航界面；旧版 Python/PyQt 源码完整归档于 [`legacy-python/`](legacy-python/)。

新对话或新维护者接手时，先读 [AGENTS.md](AGENTS.md)、[项目接手说明](docs/PROJECT_STATE.md) 和 [版本/变更记录](CHANGELOG.md)。在根目录运行 `node electron/scripts/history.js`，可查看每个 commit 对应的应用版本和发布标签；此命令只读 Git 历史。

## 目录

```text
adb_dashboard/
├─ electron/              # 当前应用、配置、测试、资源和 Windows 启动脚本
│  ├─ renderer/            # 界面
│  ├─ config/              # 内置命令
│  ├─ resources/           # 图标
│  ├─ scripts/             # 开发辅助脚本
│  └─ tests/               # 自动测试与界面检查
├─ legacy-python/         # 旧版 Python/PyQt 源码，仅供查阅或独立运行
├─ LICENSE                # MIT 许可证
└─ README.md
```

## 运行 Electron 版

需要 Node.js 22.12+、npm 和 Android SDK Platform Tools，并将 `adb` 加入系统 `PATH`。在手机上开启 USB 调试后运行：

```powershell
cd electron
npm ci
npm start
```

Windows 下也可以在安装依赖后双击 `electron/启动ADB Dashboard.bat`。生成 Windows 安装版和快速便携 ZIP：

```powershell
cd electron
npm run dist
```

产物位于 `electron/dist/`，此目录不会提交到 Git；可从 [GitHub Releases](https://github.com/L7yee/Adb-fast-develop/releases) 下载。便携 ZIP 只需解压一次，之后直接运行解压目录中的 `ADB Dashboard.exe`，无需每次启动重新解压。应用默认命令来自 `electron/config/commands.yaml`；首次运行后，用户修改的命令与窗口设置保存在 Electron 用户数据目录。

## 功能

- 检测设备连接和 Root 状态，一次操作一台设备。
- 屏幕信息概览：连接后读取一次分辨率、Panel 名称、LCD ID 和 DDI，可手动重新读取；兼容启动参数、bootconfig、系统属性和常见屏幕节点，字段可悬停查看来源。设备未公开或权限不足的字段显示“未识别”。
- 在“指令”工作区单次执行读取与操作指令，支持停止和结果对比。
- 在“日志”中选择 MTK 的 `debuglogger`、展锐的 `ylog` 或“自定义目录”。自定义时填写手机上的完整目录，例如 `/sdcard/Camera Logs`。开始抓取后会记住上次输入的路径。
- 点击“固定保存位置”选择电脑目录，以后点击“抓取日志”就能直接保存。可随时更改目录或点击“恢复每次选择”。
- “本地文件夹名”可留空。例如从 `/sdcard/Camera Logs` 拉到 `D:\日志`，默认保存到 `D:\日志\Camera Logs`。填写 `相机闪退 01` 则保存到 `D:\日志\相机闪退 01`。仅在使用四个预设路径且未填写本地文件夹名时可能覆盖同名文件，其他情况遇到重名会提示换名。
- 展开“日志快照”可分别抓取内核日志（`dmesg`）和 Logcat（`logcat -d`）。两种快照独立保存路径，同一路径再次抓取会覆盖旧文件。
- 点击整张指令卡片执行一次命令，添加、编辑、删除及排序命令；设备接入后自动尝试一次 `adb root`。安装 APK 时自动授予运行时权限，遇到目标 SDK 版本过低时使用兼容参数重试一次；支持保存或复制输出、转换 Init Cmd。
- MIPI CLK 计算工具：输入显示时序、目标 FPS、DPI 时钟源与 Lane 数，计算所需 DPI 时钟、分频值、实际 FPS 和 MIPI CLK。
- 深色导航可折叠，左侧图标栏可快速切换工作区和打开工具；导航顶部可搜索指令。
- `Ctrl+1` 至 `Ctrl+0` 运行前十条命令，`Ctrl+R` 刷新设备，`Ctrl+S` 保存输出，`Esc` 停止。

## 开源协议

项目源码，包括 `electron/` 与 `legacy-python/`，以 [MIT 许可证](LICENSE) 开源。第三方依赖遵循各自的许可证。关联仓库：[L7yee/Adb-fast-develop](https://github.com/L7yee/Adb-fast-develop)。
