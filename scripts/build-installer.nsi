Unicode true

; 大肥鱼GO 最小安装包脚本（避免 electron-builder NSIS 模板里的 System 插件瞬态崩溃）。
; 用法（makensis 3.x）：
;   makensis /DAPP_VERSION=0.8.2 /DAPP_SRC="C:\path\to\appdir" /DOUT_FILE="C:\path\to\DaFeiYuGO-0.8.2-setup.exe" /DICON_FILE="C:\path\to\icon.ico" scripts\build-installer.nsi
; 本文件必须保存为 UTF-8 with BOM，中文页面文字才不会被 NSIS 误读。

!ifndef APP_VERSION
  !define APP_VERSION "0.8.2"
!endif
!ifndef APP_SRC
  !error "APP_SRC 未定义"
!endif
!ifndef OUT_FILE
  !error "OUT_FILE 未定义"
!endif
!ifndef ICON_FILE
  !error "ICON_FILE 未定义"
!endif

Name "大肥鱼GO"
Caption "安装 大肥鱼GO"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\大肥鱼GO"
InstallDirRegKey HKCU "Software\大肥鱼GO" "InstallDir"
RequestExecutionLevel user
ShowInstDetails show
ShowUninstDetails show
Icon "${ICON_FILE}"
UninstallIcon "${ICON_FILE}"
BrandingText "大肥鱼GO ${APP_VERSION}"

SetCompressor /SOLID zlib

VIProductVersion "${APP_VERSION}.0"
VIAddVersionKey /LANG=2052 "ProductName" "大肥鱼GO"
VIAddVersionKey /LANG=2052 "FileDescription" "大肥鱼GO 安装程序"
VIAddVersionKey /LANG=2052 "FileVersion" "${APP_VERSION}.0"
VIAddVersionKey /LANG=2052 "ProductVersion" "${APP_VERSION}.0"
VIAddVersionKey /LANG=2052 "CompanyName" "大肥鱼GO"
VIAddVersionKey /LANG=2052 "LegalCopyright" "Copyright (c) 2026 DaFeiYu"

!include "MUI2.nsh"
!define MUI_ICON "${ICON_FILE}"
!define MUI_UNICON "${ICON_FILE}"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "安装 大肥鱼GO"
!define MUI_WELCOMEPAGE_TEXT "这将把大肥鱼GO安装到你的用户目录，并创建桌面与开始菜单快捷方式。$\r$\n$\r$\n安装前请保存棋局并退出大肥鱼GO。升级会保留存档、棋谱和设置。$\r$\n$\r$\n点击“下一步”继续。"
!define MUI_FINISHPAGE_TITLE "大肥鱼GO 已安装"
!define MUI_FINISHPAGE_TEXT "大肥鱼GO ${APP_VERSION} 已安装完成。你的存档、棋谱与设置已保留。"
!define MUI_FINISHPAGE_RUN "$INSTDIR\大肥鱼GO.exe"
!define MUI_FINISHPAGE_RUN_TEXT "启动 大肥鱼GO"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

!include "FileFunc.nsh"
!tempfile PackageList
!system 'node "${__FILEDIR__}\installer-files.js" "${APP_SRC}" "${PackageList}"' = 0

Section "安装大肥鱼GO" SecInstall
  SetRegView 64
  ; Report actual extraction errors. Never open installed binaries for append.
  ReadEnvStr $R0 "DAFEIYU_UPDATE"
  StrCmp $R0 "1" 0 +2
  Sleep 1500
  DetailPrint "正在解压大肥鱼GO…"
  SetOutPath "$INSTDIR"
  SetOverwrite on
  SetDetailsPrint both
  ClearErrors
  File /r "${APP_SRC}\*.*"
  IfErrors 0 files_ok
  SetErrorLevel 5
  Abort "文件解压未完成，请检查上方显示的文件路径和目录权限。"
files_ok:
  ; v0.8 使用「大肥鱼GO.exe 启动器 + DafeiyuGo-core.exe 核心」布局：这里只清理旧版 cmd，
  ; 绝不能删除刚解压的 *-core.exe。
  Delete "$INSTDIR\启动大肥鱼GO.cmd"
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/EXTRACT" $R1
  IfErrors register_app
  Goto no_update_auto_launch
register_app:
  DetailPrint "正在创建卸载信息和快捷方式…"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  WriteRegStr HKCU "Software\大肥鱼GO" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\大肥鱼GO" "DisplayName" "大肥鱼GO"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\大肥鱼GO" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\大肥鱼GO" "Publisher" "大肥鱼GO"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\大肥鱼GO" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\大肥鱼GO" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\大肥鱼GO" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\大肥鱼GO" "DisplayIcon" "$INSTDIR\大肥鱼GO.exe"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\大肥鱼GO" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\大肥鱼GO" "NoRepair" 1
  CreateDirectory "$SMPROGRAMS\大肥鱼GO"
  CreateShortcut "$SMPROGRAMS\大肥鱼GO\大肥鱼GO.lnk" "$INSTDIR\大肥鱼GO.exe" "" "$INSTDIR\大肥鱼GO.exe" 0
  CreateShortcut "$SMPROGRAMS\大肥鱼GO\卸载 大肥鱼GO.lnk" "$INSTDIR\uninstall.exe" "" "$INSTDIR\uninstall.exe" 0
  CreateShortcut "$DESKTOP\大肥鱼GO.lnk" "$INSTDIR\大肥鱼GO.exe" "" "$INSTDIR\大肥鱼GO.exe" 0

  ; 应用内更新：安装器由更新后的应用以 DAFEIYU_UPDATE=1 启动，静默装完自动重新打开新版。
  ReadEnvStr $R0 "DAFEIYU_UPDATE"
  StrCmp $R0 "1" 0 no_update_auto_launch
  Exec '"$INSTDIR\大肥鱼GO.exe"'
no_update_auto_launch:
SectionEnd

Section "Uninstall"
  SetRegView 64
  ReadRegStr $R0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\大肥鱼GO" "InstallLocation"
  StrCmp $R0 "$INSTDIR" 0 remove_files
  Delete "$DESKTOP\大肥鱼GO.lnk"
  Delete "$SMPROGRAMS\大肥鱼GO\大肥鱼GO.lnk"
  Delete "$SMPROGRAMS\大肥鱼GO\卸载 大肥鱼GO.lnk"
  RMDir "$SMPROGRAMS\大肥鱼GO"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\大肥鱼GO"
  DeleteRegValue HKCU "Software\大肥鱼GO" "InstallDir"
  DeleteRegKey /ifempty HKCU "Software\大肥鱼GO"
remove_files:
  !include "${PackageList}"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
!delfile "${PackageList}"
