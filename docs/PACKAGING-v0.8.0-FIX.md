# v0.8.0 打包 / 启动 / 安装修复记录

日期：2026-12-19 21:15（Asia/Hong_Kong）  
发布：GitHub Release v0.8.0（id `489112715`；tag `v0.8.0` → 发布提交 `86d5340`；published `2026-12-19T13:30:56Z`），三资产 setup / zip / update.json 上传完成且 digest 校验一致。  
范围：只修打包、启动器、安装器与交付物完整性；**未改 `src/` 游戏内容，未运行 `npm test` / e2e 等内容测试**。  
用户问题：v0.8.0 更新后免安装版无法启动、安装包无法安装（与之前 v0.2 / v0.7.x 的启动问题相同）。

## 现象

- 交付的 `deliverables\DaFeiYuGO-0.8.0-win-x64\大肥鱼GO.exe` 为单文件 Electron 核心（186 MB，无启动器）；在 DSH / 工具有 `ELECTRON_RUN_AS_NODE=1` 的环境里启动不稳定（前一轮排查记录到 `0x80000003` / 需 `--disable-gpu --no-sandbox` 才能跑 e2e）。
- 交付目录、setup、zip 的 NTFS 完整性标签是 **Low Mandatory Level**（由 workspace 的 Low integrity 继承）。直接运行 Low 标签的 Electron 可执行文件会拉起 `smartscreen.exe` 并阻塞；Low 标签的 setup 也不能正常完成安装。本轮实测：从 Low 标签目录启动时卡在 SmartScreen；把同一文件放到普通 Medium 目录后正常。
- 上一轮 v0.8 报告里的“安装器未在本机执行 / 安装与默认启动未验证”是修复前状态；本轮已补齐真实安装与默认启动验证。

## 根因

1. **交付链路缺少启动器**：v0.7.2 验证过的结构是 `大肥鱼GO.exe`（约 131 KB 的 C# WinExe 启动器，清掉 `ELECTRON_RUN_AS_NODE` 后启动核心）+ `DafeiyuGo-core.exe`（真正 Electron 主程序）。v0.8 打包改成单 exe，删了启动器；在注入了 `ELECTRON_RUN_AS_NODE=1` 的终端/工具里直接启动核心会进 Electron 的 Node 模式或触发崩溃，无法保证出现 GUI。
2. **交付物为 Low integrity**：`deliverables\DaFeiYuGO-0.8.0-win-x64\`、`DaFeiYuGO-0.8.0-setup.exe`、zip 都是 Low 标签。Explorer 双击 Low 标签的未签名 Electron 核心 / 安装包会触发 SmartScreen 或无法写入 `HKCU` / `%LOCALAPPDATA%`。必须把最终交付目录与安装包、zip 设为 **Medium**（`icacls ... /setintegritylevel M`）。
3. **NSIS 脚本会删核心**：`scripts/build-installer.nsi` 在 `File /r` 之后执行 `Delete "$INSTDIR\DafeiyuGo-core.exe"`（旧版是删旧核心名）。恢复双文件布局后若保留这行，安装会删掉刚装好的核心；已改为只删除旧版 `启动大肥鱼GO.cmd`。
4. 其他打包隐患已一并修正：`build-installer.nsi` 的 `!system` 改为 `${__FILEDIR__}` 定位 `installer-files.js`（不再依赖 makensis 当前目录）；脚本修改后必须保留 **UTF-8 BOM**，否则 makensis 报 `Bad text encoding`。

## 修复内容（只动打包链路）

| 文件 | 变更 |
|---|---|
| `scripts/assemble-portable.ps1` | **新增**。把 electron-builder 的 `win-unpacked` 组装成启动器布局：源 Electron exe 改名 `DafeiyuGo-core.exe`，调用 `scripts\build-launcher.ps1` 生成 `大肥鱼GO.exe`（0.8.0.0），并统一设为 Medium。 |
| `scripts/build-installer.nsi` | 保留 `DafeiyuGo-core.exe`（不再删除），只清理旧 `启动大肥鱼GO.cmd`；`installer-files.js` 用 `${__FILEDIR__}` 定位；保持 zlib 压缩与 `RequestExecutionLevel user`。 |
| `scripts/build-launcher.ps1` / `scripts/launcher/DafeiyuGoLauncher.cs` | 直接复用 v0.7.2 的成熟启动器；0.8.0 版本号已在源码中。启动器清除 `ELECTRON_RUN_AS_NODE` 后启动同目录 `*-core.exe`。 |
| `docs/CHANGELOG.md`、`docs/ARCHITECTURE.md`、`docs/CONTRACT.md`、`README.md` | 补充本次打包修复记录与正确启动方式。 |
| `deliverables\*`（0.8.0） | 重新组装 portable、重建 zip、重建 setup、更新 `update.json` / `SHA256.txt` / 修复记录。 |

**没有修改** `src/`、`package.json`、测试与 `assets/`。打包修复阶段未提交/推送；随后随 v0.8.0 发布提交 `86d5340` 并推送、上传 GitHub Release `489112715`（tag `v0.8.0`；见 `docs/CHANGELOG.md` 发布记录）。

## 最终交付（`deliverables\`）

| 交付物 | 大小 | SHA-256 |
|---|---:|---|
| `DaFeiYuGO-0.8.0-setup.exe` | 231,302,261 B | `74B194CB405E197B450C5FB4504276B0E0187B979440A1894A6E6DABEB5AE8F3` |
| `DaFeiYuGO-0.8.0-win-x64.zip` | 231,345,190 B | `4AC65C6C85F5C74A5C0F2EBBC46E97D5E66C3A8FC1F725EF250F82420415B26F` |
| `update.json` | 442 B | `44C1B03131D499F3669D32B22E72133374138E8E3B5F2BACD4EC2BB3A00F98E3` |
| 免安装目录 `DaFeiYuGO-0.8.0-win-x64\` | 91 文件 / 444,065,180 B | 见下 |
| └ `大肥鱼GO.exe`（启动器） | 131,072 B | `BC0CB7CB3D5E42280624300B4F07C1A20308FE8B1518FD2AB371AF08407A691A` |
| └ `DafeiyuGo-core.exe`（Electron 核心） | 186,416,128 B | `2B7489107B559A581F2FEED6B8ECD550B6D7FC83D50DAD9D0C6FD87047E703F2` |
| └ `resources\app.asar` | 136,532,715 B | `6110194F742D8D5A38BD2B87CFEA3CA2245CBB5C6C22E1F55679F351606D7CEF` |

`update.json` 的 `size=231302261` 与 `sha256=74b194cb…ae8f3` 均指向新 setup；旧交付的 `C3F59C0A…65BBF`（231,178,222 B）与旧 zip `AB8DC579…9DC72`（234,703,022 B）是修复前坏包，**不要再用**（`dist-r8\DaFeiYuGO-0.8.0-setup.exe` 等历史产物同样是旧包）。

- 交付 portable 目录、setup、zip、update.json、SHA256.txt 均为 **Medium Mandatory Level**。
- zip 内根目录为 `DaFeiYuGO-0.8.0-win-x64\`，共 91 项；解压到普通目录（桌面/下载/`%TEMP%`）即可，**不要**在 Low integrity 工作区里直接运行解压产物。
- 免安装版必须保留整个文件夹：`大肥鱼GO.exe`（启动器）+ `DafeiyuGo-core.exe` + `resources\` 等；不要只复制一个 exe。

## 实测结果

1. **免安装目录（最终 deliverables，Medium）**：带 `ELECTRON_RUN_AS_NODE=1` 直接启动 `大肥鱼GO.exe`：启动器退出码 0，随后出现主窗口（标题 `大肥鱼GO`，`responding=True`，核心路径为交付目录的 `DafeiyuGo-core.exe`）；约 10 秒后发 `CloseMainWindow`，主进程正常退出，5 个 Electron 进程全部退出，无残留。
2. **zip 解压版**：把最终 zip 解压到普通 Medium 目录，91 文件 / 444,065,180 B；同样带 `ELECTRON_RUN_AS_NODE=1` 启动 `大肥鱼GO.exe` 成功、正常关闭，无残留。
3. **安装包**：从最终 deliverables（Medium）直接运行 `DaFeiYuGO-0.8.0-setup.exe /S`，6 秒退出，`exit=0`。  
   安装到 `%LOCALAPPDATA%\Programs\大肥鱼GO`：**92 文件 / 444,231,146 B**（91 个程序文件 + `uninstall.exe`）；`大肥鱼GO.exe` 131,072 B（启动器，哈希 `BC0C…691A`）、`DafeiyuGo-core.exe` 186,416,128 B（`2B74…703F2`）、`resources\app.asar`（`6110…7CEF`）与免安装目录一致；注册表 `DisplayVersion=0.8.0`，`InstallLocation` 正确，旧 `启动大肥鱼GO.cmd` 已清除。  
   桌面快捷方式与开始菜单快捷方式均指向 `%LOCALAPPDATA%\Programs\大肥鱼GO\大肥鱼GO.exe`（启动器）。
4. **安装后启动**：安装版启动器（干净环境）与 **桌面快捷方式**（注入 `ELECTRON_RUN_AS_NODE=1`）均成功出现 `大肥鱼GO` 主窗口，`responding=True`，正常关闭、0 残留。
5. **安装器 GUI 冒烟**：启动最终 setup 后 4 秒内出现 `安装 大肥鱼GO` 窗口且 `responding=True`（未卡死）；`/S` 已验证完整安装与写盘。  
   注：未做人工逐步点击向导；完整安装等价校验由 `/S` 完成。
6. **范围确认**：未运行单元/内容 e2e（按要求）；未改游戏源码。修复与自动化验证（21:15–21:20）未改动 `%APPDATA%\大肥鱼GO` 的存档、records、settings 与 secrets，仅正常追加运行日志 / Preferences；所有用户数据保留，未删除或重置。  
   旧安装遗留的 `resources\katago\logs\20261217-…log` 在升级后已手工清理；当前安装 92 文件与干净安装一致。

## 复现修复 / 重新打包（维护者）

```powershell
$repo = 'C:\Users\29850\Desktop\goniang\DafeiYuGo'
Set-Location $repo

# 1) 组装便携目录（Src 用 electron-builder 产出的 win-unpacked；OutDir 必须是新目录）
powershell -ExecutionPolicy Bypass -File scripts\assemble-portable.ps1 `
  -Src dist-r8\win-unpacked -OutDir test-results\rebuild\portable

# 2) 打 zip（根目录包含 DaFeiYuGO-0.8.0-win-x64 文件夹）
Add-Type -AssemblyName System.IO.Compression.FileSystem
# 先准备 ziproot\DaFeiYuGO-0.8.0-win-x64（复制自 portable），然后：
[IO.Compression.ZipFile]::CreateFromDirectory(
  (Resolve-Path 'test-results\rebuild\ziproot\DaFeiYuGO-0.8.0-win-x64').Path,
  (Join-Path $repo 'test-results\rebuild\DaFeiYuGO-0.8.0-win-x64.zip'),
  [IO.Compression.CompressionLevel]::Optimal, $true, [Text.Encoding]::UTF8)

# 3) 构建 NSIS 安装包（脚本需 UTF-8 BOM；已用 ${__FILEDIR__}，任意目录可调用）
$nsis = "$env:LOCALAPPDATA\electron-builder\Cache\nsis\nsis-3.0.4.1\Bin\makensis.exe"
& $nsis /DAPP_VERSION=0.8.0 `
  "/DAPP_SRC=$repo\test-results\rebuild\portable" `
  "/DOUT_FILE=$repo\test-results\rebuild\DaFeiYuGO-0.8.0-setup.exe" `
  "/DICON_FILE=$repo\assets\icons\icon.ico" `
  "$repo\scripts\build-installer.nsi"

# 4) 计算 size/SHA-256 → 写 update.json（version/asset/sha256/size/notes）与 SHA256.txt
#    setup 与 update.json 的 sha256/size 必须一致。

# 5) 设置 Medium 完整性（关键；否则双击仍会被 SmartScreen/权限拦截）
icacls "$repo\deliverables\DaFeiYuGO-0.8.0-win-x64" /setintegritylevel "(OI)(CI)M" /T /C /Q
icacls "$repo\deliverables\DaFeiYuGO-0.8.0-setup.exe" /setintegritylevel M
icacls "$repo\deliverables\DaFeiYuGO-0.8.0-win-x64.zip" /setintegritylevel M
icacls "$repo\deliverables\update.json" /setintegritylevel M
```

验证要点（本轮实际执行）：

```powershell
# 安装（无人值守）
Start-Process "$repo\deliverables\DaFeiYuGO-0.8.0-setup.exe" -ArgumentList '/S' -Wait
# 启动：桌面快捷方式 → %LOCALAPPDATA%\Programs\大肥鱼GO\大肥鱼GO.exe（启动器）
# 免安装：$repo\deliverables\DaFeiYuGO-0.8.0-win-x64\大肥鱼GO.exe
# 关键检查：icacls 交付物应为 Medium；进程出现“大肥鱼GO”窗口；安装目录存在 DafeiyuGo-core.exe 与 131,072 B 的 大肥鱼GO.exe；
#           快捷方式 TargetPath 指向启动器；注册表 DisplayVersion=0.8.0。
```

## 发布校验（2026-12-19）

- 发布提交 `86d53404d780ffd9207f708daf656a3225b6009f`；annotated tag `v0.8.0`（tag object `a0f26d…78af`）→ `86d5340`；已 push `main`、`v0.8.0-dev`、`v0.7.2-dev`、`v0.7.1-dev` 与 tag `v0.8.0`。
- GitHub Release id `489112715`，published `2026-12-19T13:30:56Z`，draft=false、prerelease=false；`releases/latest` 返回 `v0.8.0`；3 资产 `state=uploaded`，digest 与本地一致（setup `74b194cb…ae8f3`、zip `4ac65c6c…5b26f`、update `44c1b031…f98e3`；尺寸 231,302,261 / 231,345,190 / 442 B）。
- 实际下载 Release 的 `update.json` 与本地 SHA-256 一致；内容 `version=0.8.0`、`asset=DaFeiYuGO-0.8.0-setup.exe`，`size`/`sha256` 与 setup 资产一致。
- 发布后的 docs commit 使 main / dev 分支前进，tag `v0.8.0` 仍指向发布提交 `86d5340`。

## 给使用者的最短说明

- **安装**：双击新的 `deliverables\DaFeiYuGO-0.8.0-setup.exe`（若弹 SmartScreen：更多信息 → 仍要运行）；按向导安装；确认文件哈希是 `74B194CB…AE8F3`。安装完成后桌面「大肥鱼GO」快捷方式直接打开 0.8.0。
- **免安装**：解压新的 `DaFeiYuGO-0.8.0-win-x64.zip` 到普通文件夹，双击文件夹里的 `大肥鱼GO.exe`；同目录的 `DafeiyuGo-core.exe` 与 `resources` 要保留。
- 若之前把旧 setup/zip 复制到别处，先删除旧的；旧 setup `C3F59C0A…65BBF`、旧 zip `AB8DC579…9DC72`、旧 portable 目录均是修复前版本，不能用于 0.8.0 的启动/安装。
