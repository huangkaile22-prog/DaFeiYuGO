# Assemble the v0.8 portable folder with the proven launcher layout:
#   <OutDir>\<launcher>.exe   (WinExe, clears ELECTRON_RUN_AS_NODE, starts the core)
#   <OutDir>\DafeiyuGo-core.exe (real Electron program; renamed from build output)
# Usage: powershell -ExecutionPolicy Bypass -File scripts\assemble-portable.ps1 -Src dist-r8\win-unpacked -OutDir <new empty folder>
# The source is the electron-builder win-unpacked directory. The script is ASCII-only.
param(
  [Parameter(Mandatory = $true)][string]$Src,
  [Parameter(Mandatory = $true)][string]$OutDir
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$Src = (Resolve-Path -LiteralPath $Src).Path
if (Test-Path -LiteralPath $OutDir) { throw "Output directory already exists (use a new folder): $OutDir" }
New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
$OutDir = (Resolve-Path -LiteralPath $OutDir).Path
Copy-Item -Path (Join-Path $Src '*') -Destination $OutDir -Recurse -Force
$core = Get-ChildItem -LiteralPath $OutDir -Filter '*.exe' -File | Where-Object { $_.Length -gt 50MB } | Select-Object -First 1
if (-not $core) { throw 'No main Electron exe (>50 MB) found in output directory.' }
$coreDst = Join-Path $OutDir 'DafeiyuGo-core.exe'
if ($core.FullName -ne $coreDst) { Move-Item -LiteralPath $core.FullName -Destination $coreDst -Force }
if (-not (Test-Path -LiteralPath (Join-Path $OutDir 'resources\app.asar'))) { throw 'resources\app.asar missing in output directory.' }
& (Join-Path $root 'scripts\build-launcher.ps1') -OutDir $OutDir
$launcher = Get-ChildItem -LiteralPath $OutDir -Filter '*.exe' -File | Where-Object { $_.Length -lt 1MB } | Select-Object -First 1
if (-not $launcher) { throw 'Launcher build did not produce a <=1 MB exe.' }
# Workspace deliverables inherit Low integrity; mark the finished folder Medium so Explorer can run/install it normally.
icacls $OutDir /setintegritylevel '(OI)(CI)M' /T /C /Q | Out-Null
Write-Output ("portable assembled: " + $OutDir)
Write-Output ("launcher: " + $launcher.Name + " " + $launcher.Length + " bytes")
Write-Output ("core: DafeiyuGo-core.exe " + (Get-Item -LiteralPath $coreDst).Length + " bytes")
