#requires -Version 5.1
<#
  Veroeffentlicht release-upload\ als GitHub Release.

  Voraussetzungen:
    - GitHub CLI installiert:  winget install --id GitHub.cli -e
    - Einmal angemeldet:       gh auth login

  Usage:
    powershell -ExecutionPolicy Bypass -File .\publish-release.ps1
    powershell -ExecutionPolicy Bypass -File .\publish-release.ps1 -Draft
#>
param(
  [string]$Repo = 'pfandsammler334/pfandtools.app',
  [switch]$Draft
)

$ErrorActionPreference = 'Continue'
$root = Split-Path $PSScriptRoot -Parent
$releaseDir = Join-Path $root 'release-upload'
$releaseReadme = Join-Path $releaseDir 'README.md'
$version = (Get-Content (Join-Path $PSScriptRoot 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
if (-not $version) { throw 'Version konnte nicht aus desktop\package.json gelesen werden.' }
$tag = "v$version"

$ghCommand = Get-Command gh -ErrorAction SilentlyContinue
if ($ghCommand) {
  $gh = $ghCommand.Source
} elseif (Test-Path "$env:ProgramFiles\GitHub CLI\gh.exe") {
  $gh = Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe'
} else {
  throw "GitHub CLI fehlt. Installation:`n  winget install --id GitHub.cli -e`nDanach:`n  gh auth login"
}

& $gh auth status --hostname github.com *> $null
if ($LASTEXITCODE -ne 0) {
  throw "Nicht bei GitHub angemeldet. Bitte ausfuehren:`n  gh auth login"
}

if (-not (Test-Path $releaseDir)) {
  throw "Fehlt: $releaseDir. Zuerst desktop\build-github-upload.ps1 ausfuehren."
}
if (-not (Test-Path $releaseReadme)) { throw "Fehlt: $releaseReadme" }

$assets = Get-ChildItem $releaseDir -File |
  Where-Object { $_.Name -ne 'README.md' } |
  Sort-Object Name |
  ForEach-Object { $_.FullName }
if (-not $assets) { throw "Keine Installationsdateien in $releaseDir gefunden." }

Write-Host "Version: $version" -ForegroundColor Cyan
Write-Host "Repository: $Repo"
Write-Host "Dateien: $($assets.Count)"

& $gh release view $tag --repo $Repo *> $null
if ($LASTEXITCODE -eq 0) {
  Write-Host "Release $tag existiert bereits - Dateien werden ersetzt ..." -ForegroundColor Yellow
  & $gh release upload $tag @assets --repo $Repo --clobber
  if ($LASTEXITCODE -ne 0) { throw 'Upload fehlgeschlagen.' }
  & $gh release edit $tag --repo $Repo --title "PS334 Tools $version" --notes-file $releaseReadme
  if ($LASTEXITCODE -ne 0) { throw 'Release-Notizen konnten nicht aktualisiert werden.' }
} else {
  Write-Host "Erstelle Release $tag ..." -ForegroundColor Yellow
  $releaseArgs = @(
    'release', 'create', $tag
  ) + $assets + @(
    '--repo', $Repo,
    '--title', "PS334 Tools $version",
    '--notes-file', $releaseReadme,
    '--latest'
  )
  if ($Draft) { $releaseArgs += '--draft' }
  & $gh @releaseArgs
  if ($LASTEXITCODE -ne 0) { throw 'Release konnte nicht erstellt werden.' }
}

Write-Host ''
Write-Host "Fertig: https://github.com/$Repo/releases/tag/$tag" -ForegroundColor Green
