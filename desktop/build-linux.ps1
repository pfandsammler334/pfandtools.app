#requires -Version 5.1
<#
  Baut Linux-Versionen von PS334 Tools auf Windows.

  Erzeugt standardmaessig .deb und .tar.gz fuer x64 und arm64 in dist-linux\.
  Die Pakete werden direkt aus der offiziellen Electron-Runtime gebaut; es
  werden weder Docker noch WSL, fpm oder electron-builder benoetigt.

  AppImage laesst sich nur unter Linux bauen (braucht mksquashfs). Auf Linux
  dafuer ./build-appimage.sh verwenden.

  Usage:
    powershell -ExecutionPolicy Bypass -File .\build-linux.ps1
    powershell -ExecutionPolicy Bypass -File .\build-linux.ps1 -Targets deb -Arch x64
    powershell -ExecutionPolicy Bypass -File .\build-linux.ps1 -Targets deb,tar.gz -Arch x64,arm64
#>
param(
  [string]$AppVersion = '1.0.0',
  [string]$OutDir = (Join-Path (Split-Path $PSScriptRoot -Parent) 'dist-linux'),
  [string[]]$Targets = @('deb', 'tar.gz'),
  [string[]]$Arch = @('x64', 'arm64'),
  [string]$ElectronVersion = '33.4.11',
  [switch]$KeepWork
)

$ErrorActionPreference = 'Stop'

# Allow both -Targets deb,tar.gz and -Targets deb tar.gz.
$Targets = @($Targets | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$Arch = @($Arch | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
if (-not $Targets.Count) { throw 'Keine Linux-Targets angegeben.' }
if (-not $Arch.Count) { throw 'Keine Architektur angegeben.' }

$buildTargets = @($Targets | Where-Object { $_ -in @('deb', 'tar.gz') })
$wantsAppImage = $Targets -contains 'AppImage'

if ($wantsAppImage) {
  Write-Host ''
  Write-Host 'Hinweis: AppImage kann unter Windows nicht gebaut werden.' -ForegroundColor Yellow
  Write-Host 'AppImage braucht Linux-Werkzeuge (mksquashfs). Unter Linux:' -ForegroundColor Yellow
  Write-Host '  ./build-appimage.sh' -ForegroundColor Yellow
  Write-Host ''
}
if (-not $buildTargets.Count) {
  if ($wantsAppImage) { exit 0 }
  throw "Unbekannte Targets: $($Targets -join ', ') (unter Windows: deb, tar.gz)"
}

$script = Join-Path $PSScriptRoot 'build-linux.py'
if (-not (Test-Path $script)) { throw "Fehlt: $script" }

$pythonExe = $null
$pythonArgs = @()
foreach ($candidate in @(@('py', '-3'), @('python'))) {
  $exe = $candidate[0]
  $pre = @($candidate | Select-Object -Skip 1)
  if (-not (Get-Command $exe -ErrorAction SilentlyContinue)) { continue }
  & $exe @pre --version *> $null
  if ($LASTEXITCODE -eq 0) {
    $pythonExe = $exe
    $pythonArgs = $pre
    break
  }
}
if (-not $pythonExe) {
  throw 'Python 3 wird gebraucht: https://www.python.org/downloads/'
}

$arguments = @(
  $script,
  '--app-version', $AppVersion,
  '--electron-version', $ElectronVersion,
  '--targets', ($buildTargets -join ','),
  '--arch', ($Arch -join ','),
  '--out', $OutDir
)
if ($KeepWork) { $arguments += '--keep-work' }

& $pythonExe @pythonArgs @arguments
if ($LASTEXITCODE -ne 0) { throw "Linux-Build fehlgeschlagen (Exitcode $LASTEXITCODE)." }
