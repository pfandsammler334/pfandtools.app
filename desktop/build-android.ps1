#requires -Version 5.1
<#
  Synchronizes the website into the Android WebView app and builds an APK.

  Requirements: JDK 17, Android SDK (platform 35 + build-tools 35.0.0),
  and Gradle 8.9 available on PATH.
#>
param(
  [string]$AndroidSdk = (Join-Path $env:LOCALAPPDATA 'Android\Sdk'),
  [int]$AndroidVersionCode = 0
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$androidDir = Join-Path $root 'android'
$assetsDir = Join-Path $androidDir 'app\src\main\assets'
$version = (Get-Content (Join-Path $PSScriptRoot 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
if (-not $version) { throw 'Version konnte nicht aus desktop\package.json gelesen werden.' }
$versionParts = [regex]::Match($version, '^(\d+)\.(\d+)\.(\d+)')
if (-not $versionParts.Success) { throw "Ungueltige Android-Version: $version" }
$versionCode = ([int]$versionParts.Groups[1].Value * 10000) +
  ([int]$versionParts.Groups[2].Value * 100) +
  [int]$versionParts.Groups[3].Value + 1

$java = Get-Command java -ErrorAction SilentlyContinue
if (-not $java) {
  $jdk = Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Programs\Microsoft') -Directory -Filter 'jdk-17*' -ErrorAction SilentlyContinue |
    Select-Object -First 1
  if ($jdk -and (Test-Path (Join-Path $jdk.FullName 'bin\java.exe'))) {
    $env:JAVA_HOME = $jdk.FullName
    $env:Path = "$(Join-Path $jdk.FullName 'bin');$env:Path"
    $java = Get-Command java -ErrorAction SilentlyContinue
  }
}
if (-not $java) { throw 'JDK 17 fehlt. Installiere z. B. Microsoft OpenJDK 17.' }

$gradle = Get-Command gradle -ErrorAction SilentlyContinue
if (-not $gradle) {
  $gradleBin = Join-Path $env:LOCALAPPDATA 'Programs\gradle-8.9\bin'
  if (Test-Path (Join-Path $gradleBin 'gradle.bat')) {
    $env:Path = "$gradleBin;$env:Path"
    $gradle = Get-Command gradle -ErrorAction SilentlyContinue
  }
}
if (-not $gradle) { throw 'Gradle 8.9 fehlt oder ist nicht im PATH.' }

$sdkmanager = Join-Path $AndroidSdk 'cmdline-tools\latest\bin\sdkmanager.bat'
if (-not (Test-Path $sdkmanager)) { throw "Android SDK command-line tools fehlen: $sdkmanager" }

foreach ($file in @('index.html', 'tools.html', 'about.html', 'feedback.html', 'imprint.html', 'privacy.html', '404.html', 'manifest.json')) {
  Copy-Item -LiteralPath (Join-Path $root $file) -Destination $assetsDir -Force
}
foreach ($directory in @('css', 'data', 'img', 'js', 'lang', 'tools')) {
  $target = Join-Path $assetsDir $directory
  if (Test-Path $target) { Remove-Item $target -Recurse -Force }
  Copy-Item -LiteralPath (Join-Path $root $directory) -Destination $assetsDir -Recurse -Force
}

# Add Android-only styles without changing the public website.
$androidCss = Join-Path $androidDir 'android.css'
if (-not (Test-Path $androidCss)) { throw "Android styles are missing: $androidCss" }
Copy-Item -LiteralPath $androidCss -Destination (Join-Path $assetsDir 'css\android.css') -Force

# Give each bundled HTML page an Android-only class and stylesheet before it
# renders, so the hero title is centered from the first paint.
$androidBootstrap = '<script>document.documentElement.classList.add("ps334-android-app");</script><link rel="stylesheet" href="/css/android.css?v=1" />'
foreach ($page in Get-ChildItem $assetsDir -Recurse -Filter '*.html' -File) {
  $pageHtml = Get-Content -LiteralPath $page.FullName -Raw -Encoding UTF8
  if ($pageHtml -notmatch 'ps334-android-app') {
    $pageHtml = [regex]::Replace($pageHtml, '(?i)<head>', "<head>`n$androidBootstrap", 1)
    [System.IO.File]::WriteAllText($page.FullName, $pageHtml, (New-Object System.Text.UTF8Encoding($false)))
  }
}

# Match the desktop app's English-first default, while leaving the website
# itself unchanged. The website language switch remains available in-app.
$indexPath = Join-Path $assetsDir 'index.html'
$indexHtml = Get-Content -LiteralPath $indexPath -Raw -Encoding UTF8
$defaultLanguage = '<script>try{if(!localStorage.getItem("ps334_lang"))localStorage.setItem("ps334_lang","en");}catch(_){}</script>'
if ($indexHtml -notmatch 'ps334_lang.*en') {
  $indexHtml = [regex]::Replace($indexHtml, '(?i)<head>', "<head>`n$defaultLanguage", 1)
  [System.IO.File]::WriteAllText($indexPath, $indexHtml, (New-Object System.Text.UTF8Encoding($false)))
}

$gradleFile = Join-Path $androidDir 'app\build.gradle'
$gradleText = Get-Content $gradleFile -Raw -Encoding UTF8
$currentVersionCodeMatch = [regex]::Match($gradleText, 'versionCode\s+(\d+)')
$currentVersionCode = if ($currentVersionCodeMatch.Success) { [int]$currentVersionCodeMatch.Groups[1].Value } else { 0 }
if ($AndroidVersionCode -gt 0) {
  $versionCode = $AndroidVersionCode
} else {
  $versionCode = [Math]::Max($versionCode, $currentVersionCode)
}
$gradleText = [regex]::Replace($gradleText, 'versionName\s+"[^"]+"', "versionName `"$version`"")
$gradleText = [regex]::Replace($gradleText, 'versionCode\s+\d+', "versionCode $versionCode")
[System.IO.File]::WriteAllText($gradleFile, $gradleText, (New-Object System.Text.UTF8Encoding($false)))

$env:ANDROID_HOME = $AndroidSdk
$env:ANDROID_SDK_ROOT = $AndroidSdk
Push-Location $androidDir
try {
  & $gradle.Source --no-daemon assembleDebug
  if ($LASTEXITCODE -ne 0) { throw "Gradle-Build fehlgeschlagen (Exitcode $LASTEXITCODE)." }
} finally {
  Pop-Location
}

$apk = Join-Path $androidDir 'app\build\outputs\apk\debug\app-debug.apk'
if (-not (Test-Path $apk)) { throw "APK wurde nicht erzeugt: $apk" }
Write-Host "APK fertig: $apk" -ForegroundColor Green
Write-Host ("Groesse: {0:N1} MB" -f ((Get-Item $apk).Length / 1MB))
Write-Host "Version: $version (Android versionCode $versionCode)"
