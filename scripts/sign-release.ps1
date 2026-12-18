# Optional Authenticode signing / verification for DaFeiYuGO release binaries.
# ASCII-only on purpose so Windows PowerShell 5.1 reads it safely without a BOM.
#
# Requirements:
#   - A publicly trusted code-signing certificate for releases shared with others.
#   - PowerShell 4+ and Windows SDK signtool.exe (only for signing, not -VerifyOnly).
#   - DAFEIYU_SIGN_PFX_PASSWORD in the environment when using a password-protected PFX.
#
# PFX example:
#   $env:DAFEIYU_SIGN_PFX_PASSWORD = '<secret>'
#   .\scripts\sign-release.ps1 -ReleaseDir .\deliverables\DaFeiYuGO-x.y.z-win-x64 `
#       -Installer .\deliverables\DaFeiYuGO-x.y.z-setup.exe -Pfx D:\keys\dafeiyu.pfx
#
# Current-user certificate store example (certificate must have a private key):
#   .\scripts\sign-release.ps1 -ReleaseDir .\deliverables\DaFeiYuGO-x.y.z-win-x64 `
#       -Installer .\deliverables\DaFeiYuGO-x.y.z-setup.exe -Thumbprint <sha1-thumbprint>
#
# Verify without signing:
#   .\scripts\sign-release.ps1 -ReleaseDir .\deliverables\DaFeiYuGO-x.y.z-win-x64 `
#       -Installer .\deliverables\DaFeiYuGO-x.y.z-setup.exe -VerifyOnly
param(
  [Parameter(Mandatory = $true)][string]$ReleaseDir,
  [string[]]$Installer = @(),
  [string]$Pfx = $env:DAFEIYU_SIGN_PFX,
  [string]$Thumbprint = $env:DAFEIYU_SIGN_THUMBPRINT,
  [string]$TimestampUrl = "http://timestamp.digicert.com",
  [switch]$VerifyOnly
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Get-ReleaseTargets {
  param([string]$Dir, [string[]]$Installers)

  if (-not (Test-Path -LiteralPath $Dir -PathType Container)) {
    throw "Release directory not found: $Dir"
  }
  $resolvedDir = (Resolve-Path -LiteralPath $Dir).Path
  $core = @(Get-ChildItem -LiteralPath $resolvedDir -File -Filter '*-core.exe')
  if ($core.Count -ne 1) {
    throw "Expected exactly one *-core.exe in $resolvedDir, found $($core.Count)."
  }
  $launcher = @(Get-ChildItem -LiteralPath $resolvedDir -File -Filter '*.exe' |
    Where-Object { $_.Name -notmatch '-core\.exe$' -and $_.Name -notmatch '^uninstall\.exe$' })
  if ($launcher.Count -ne 1) {
    throw "Expected exactly one launcher exe in $resolvedDir (besides *-core.exe / uninstall.exe), found $($launcher.Count)."
  }

  $targets = @($launcher[0], $core[0])
  foreach ($item in $Installers) {
    if (-not (Test-Path -LiteralPath $item -PathType Leaf)) {
      throw "Installer not found: $item"
    }
    $targets += Get-Item -LiteralPath $item
  }
  return ,$targets
}

function Find-SignTool {
  $command = Get-Command 'signtool.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($null -ne $command) { return $command.Source }

  $roots = @(
    (Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'),
    (Join-Path $env:ProgramFiles 'Windows Kits\10\bin')
  )
  $found = @()
  foreach ($root in $roots) {
    if (Test-Path -LiteralPath $root -PathType Container) {
      $found += @(Get-ChildItem -LiteralPath $root -Recurse -File -Filter 'signtool.exe' -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -match '\\x64\\signtool\.exe$' })
    }
  }
  if ($found.Count -gt 0) {
    return ($found | Sort-Object FullName -Descending | Select-Object -First 1).FullName
  }
  throw 'signtool.exe (x64) was not found. Install the Windows SDK or run from a Developer Command Prompt.'
}

function Assert-ValidSignature {
  param([System.IO.FileInfo]$File)
  $sig = Get-AuthenticodeSignature -LiteralPath $File.FullName
  if ($sig.Status -ne 'Valid') {
    throw "Signature check failed for $($File.Name): Status=$($sig.Status); $($sig.StatusMessage)"
  }
  if ($null -eq $sig.SignerCertificate) {
    throw "Signature check failed for $($File.Name): no signer certificate."
  }
  if ($null -eq $sig.TimeStamperCertificate) {
    throw "Signature check failed for $($File.Name): no trusted timestamp."
  }
  Write-Host ("VALID  {0}  [{1}]  signer={2}" -f $File.Name, $sig.Status, $sig.SignerCertificate.Subject)
}

$targets = Get-ReleaseTargets -Dir $ReleaseDir -Installers $Installer

if ($VerifyOnly) {
  foreach ($file in $targets) { Assert-ValidSignature -File $file }
  Write-Host ("Verified {0} Authenticode signature(s)." -f $targets.Count)
  exit 0
}

if ([string]::IsNullOrWhiteSpace($Pfx) -eq [string]::IsNullOrWhiteSpace($Thumbprint)) {
  throw 'Provide exactly one of -Pfx or -Thumbprint (or their DAFEIYU_SIGN_* environment variables). A trusted certificate is required; self-signed test certificates are not trusted by SmartScreen.'
}
if ([string]::IsNullOrWhiteSpace($TimestampUrl) -or $TimestampUrl -notmatch '^https?://') {
  throw 'TimestampUrl must be an http(s) RFC 3161 timestamp service URL.'
}

$signtool = Find-SignTool
if (-not [string]::IsNullOrWhiteSpace($Pfx)) {
  if (-not (Test-Path -LiteralPath $Pfx -PathType Leaf)) { throw "PFX file not found: $Pfx" }
  $pfxPath = (Resolve-Path -LiteralPath $Pfx).Path
  if ($null -eq $env:DAFEIYU_SIGN_PFX_PASSWORD) {
    throw 'Set DAFEIYU_SIGN_PFX_PASSWORD in the environment before signing with a PFX.'
  }
} else {
  $normalizedThumbprint = ($Thumbprint -replace '[^0-9A-Fa-f]', '').ToUpperInvariant()
  $cert = @(Get-ChildItem Cert:\CurrentUser\My | Where-Object { $_.Thumbprint -eq $normalizedThumbprint }) | Select-Object -First 1
  if ($null -eq $cert) { throw "No certificate with thumbprint $normalizedThumbprint exists in Cert:\CurrentUser\My." }
  if (-not $cert.HasPrivateKey) { throw "Certificate $normalizedThumbprint has no private key in Cert:\CurrentUser\My." }
}

foreach ($file in $targets) {
  $arguments = @('sign', '/fd', 'sha256', '/td', 'sha256', '/tr', $TimestampUrl, '/v')
  if (-not [string]::IsNullOrWhiteSpace($Pfx)) {
    $arguments += @('/f', $pfxPath, '/p', $env:DAFEIYU_SIGN_PFX_PASSWORD)
  } else {
    $arguments += @('/sha1', $normalizedThumbprint)
  }
  $arguments += $file.FullName
  & $signtool @arguments
  if ($LASTEXITCODE -ne 0) { throw "signtool failed for $($file.Name) with exit code $LASTEXITCODE." }
  Assert-ValidSignature -File $file
}

Write-Host ("Signed and verified {0} file(s)." -f $targets.Count)
