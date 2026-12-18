Unicode true

; 大肥鱼GO 最小安装包脚本（避免 electron-builder NSIS 模板里的 System 插件瞬态崩溃）。
; 用法（makensis 3.x）：
;   makensis /DAPP_VERSION=0.7.0 /DAPP_SRC="C:\path\to\appdir" /DOUT_FILE="C:\path\to\DaFeiYuGO-0.7.0-setup.exe" /DICON_FILE="C:\path\to\icon.ico" scripts\build-installer.nsi
; 本文件必须保存为 UTF-8 with BOM，中文页面文字才不会被 NSIS 误读。

!ifndef APP_VERSION
  !define APP_VERSION "0.5.0"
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

SetCompressor /SOLID lzma
SetCompressorDictSize 64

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
!define MUI_WELCOMEPAGE_TEXT "这将把大肥鱼GO安装到你的用户目录，并创建桌面与开始菜单快捷方式。$\r$\n$\r$\n检测到旧版本时会自动关闭并清理旧版程序文件，只保留你的存档、棋谱、设置与 API Key。$\r$\n$\r$\n点击“下一步”继续。"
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

Section "安装大肥鱼GO" SecInstall
  ; v0.7：升级安装/应用内更新（/S /UPDATE + DAFEIYU_UPDATE=1）。
  ; 先请旧窗口正常关闭，再结束同产品核心进程，避免文件占用导致旧文件残留。
  SetRegView 64
  DetailPrint "正在关闭旧版本并清理旧版程序文件…"
  FindWindow $R0 "" "大肥鱼GO"
  StrCmp $R0 0 no_window_close
  SendMessage $R0 16 0 0
  Sleep 1200
no_window_close:
  nsExec::ExecToStack '"$SYSDIR\taskkill.exe" /IM DafeiyuGo-core.exe /F /T'
  Pop $R0
  Pop $R1
  nsExec::ExecToStack '"$SYSDIR\taskkill.exe" /IM 大肥鱼GO.exe /F /T'
  Pop $R0
  Pop $R1
  Sleep 450

  ; 清理 HKCU 卸载登记（含 electron-builder 旧模板的 GUID 项）。
  ; 注意：不能在 EnumRegKey 遍历过程中删除当前项（枚举索引会重复返回同一项造成死循环）；
  ; 因此每轮只“记下第一项匹配的旧登记”，遍历结束后再删除，然后从 0 重新扫描。
  nsExec::ExecToStack '"$SYSDIR\reg.exe" delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\大肥鱼GO" /f /reg:64'
  Pop $R0
  Pop $R1
legacy_scan_start:
  StrCpy $R8 ""
  StrCpy $R9 ""
  StrCpy $R2 0
legacy_scan_loop:
  ClearErrors
  EnumRegKey $R3 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall" $R2
  StrCmp $R3 "" legacy_scan_done
  ReadRegStr $R4 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\$R3" "DisplayName"
  StrCmp $R4 "大肥鱼GO" 0 legacy_scan_next
  ReadRegStr $R5 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\$R3" "InstallLocation"
  StrCpy $R8 $R5
  StrCpy $R9 $R3
  Goto legacy_scan_done
legacy_scan_next:
  IntOp $R2 $R2 + 1
  Goto legacy_scan_loop
legacy_scan_done:
  StrCmp $R9 "" legacy_uninstall_done
  nsExec::ExecToStack '"$SYSDIR\reg.exe" delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\$R9" /f /reg:64'
  Pop $R0
  Pop $R1
  StrCmp $R8 "" legacy_scan_start
  StrCmp $R8 "$INSTDIR" legacy_scan_start
  StrLen $R6 "$R8"
  IntCmp $R6 12 legacy_scan_start legacy_scan_start legacy_other_dir
legacy_other_dir:
  ; 只清理确实含本项目 marker 的旧程序目录；不触碰用户数据目录。
  IfFileExists "$R8\resources\app.asar" 0 legacy_scan_start
  RMDir /r "$R8"
  Goto legacy_scan_start
legacy_uninstall_done:

  ; 清空同一安装目录里的旧版本（包括旧启动器、核心、资源、卸载器、旧版独有文件）。
  ; 只清理带本项目 marker 的目录；绝不触碰 %APPDATA%\大肥鱼GO 与 %APPDATA%\大肥鱼围棋。
  StrCpy $R9 0
  IfFileExists "$INSTDIR\resources\app.asar" 0 check_core_marker
  StrCpy $R9 1
  Goto clean_current_dir
check_core_marker:
  IfFileExists "$INSTDIR\DafeiyuGo-core.exe" 0 clean_current_dir
  StrCpy $R9 1
clean_current_dir:
  StrCmp $R9 1 0 skip_clean_current_dir
  RMDir /r "$INSTDIR"
  Sleep 250
skip_clean_current_dir:

  SetOutPath "$INSTDIR"
  File /r "${APP_SRC}\*.*"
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
  RMDir /r "$SMPROGRAMS\大肥鱼GO"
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
  Delete "$DESKTOP\大肥鱼GO.lnk"
  RMDir /r "$SMPROGRAMS\大肥鱼GO"
  RMDir /r "$INSTDIR"
  nsExec::ExecToStack '"$SYSDIR\reg.exe" delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\大肥鱼GO" /f /reg:64'
  Pop $R0
  Pop $R1
  nsExec::ExecToStack '"$SYSDIR\reg.exe" delete "HKCU\Software\大肥鱼GO" /f /reg:64'
  Pop $R0
  Pop $R1
  ; 再按显示名清理历史安装器遗留的卸载登记（先记录、后删除，避免遍历中删项死循环）。
uninstall_reg_scan_start:
  StrCpy $R9 ""
  StrCpy $R2 0
uninstall_reg_scan:
  ClearErrors
  EnumRegKey $R3 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall" $R2
  StrCmp $R3 "" uninstall_reg_scan_done
  ReadRegStr $R4 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\$R3" "DisplayName"
  StrCmp $R4 "大肥鱼GO" 0 uninstall_reg_next
  StrCpy $R9 $R3
  Goto uninstall_reg_scan_done
uninstall_reg_next:
  IntOp $R2 $R2 + 1
  Goto uninstall_reg_scan
uninstall_reg_scan_done:
  StrCmp $R9 "" uninstall_reg_done
  nsExec::ExecToStack '"$SYSDIR\reg.exe" delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\$R9" /f /reg:64'
  Pop $R0
  Pop $R1
  Goto uninstall_reg_scan_start
uninstall_reg_done:
SectionEnd
