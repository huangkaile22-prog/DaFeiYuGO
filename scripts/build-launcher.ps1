# Build the DaFeiYuGO portable launcher (named "<DaFeiYu>GO.exe") into -OutDir.
# This script is ASCII-only on purpose so Windows PowerShell 5.1 (no BOM) reads it identically.
# Usage: powershell -ExecutionPolicy Bypass -File scripts\build-launcher.ps1 -OutDir "deliverables\DaFeiYuGO-0.2.0-win-x64"
param(
  [Parameter(Mandatory = $true)][string]$OutDir
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc)) { $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (-not (Test-Path -LiteralPath $csc)) { throw 'Cannot find the .NET Framework 4 C# compiler (csc.exe).' }
if (-not (Test-Path -LiteralPath $OutDir)) { throw "Output directory does not exist: $OutDir" }

$src = Join-Path $root 'scripts\launcher\DafeiyuGoLauncher.cs'
$icon = Join-Path $root 'assets\icons\icon.ico'
# File name: U+5927 U+80A5 U+9C7C + "GO.exe"
$launcherName = ([string][char]0x5927) + ([string][char]0x80A5) + ([string][char]0x9C7C) + 'GO.exe'
$out = Join-Path $OutDir $launcherName

& $csc /nologo /target:winexe /codepage:65001 /optimize+ /win32icon:$icon /r:System.Windows.Forms.dll /out:$out $src
if ($LASTEXITCODE -ne 0) { throw "Launcher build failed (exit $LASTEXITCODE)" }
Write-Output "launcher built: $out ($((Get-Item -LiteralPath $out).Length) bytes)"
