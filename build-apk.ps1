# Rebuild APK. ASCII only: Windows PowerShell 5.1 misreads UTF-8 scripts without BOM
$ErrorActionPreference = 'Stop'
if (-not $env:JAVA_HOME) { $env:JAVA_HOME = 'D:\android studio\jbr' }
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk" }
Set-Location $PSScriptRoot
npx cap sync android
if ($LASTEXITCODE) { exit 1 }
Push-Location android
.\gradlew.bat assembleRelease --no-daemon -q
$r = $LASTEXITCODE
Pop-Location
if ($r) { exit 1 }
New-Item -ItemType Directory -Force dist | Out-Null
Copy-Item android\app\build\outputs\apk\release\app-release.apk dist\MorskoiBoi.apk -Force
Write-Host "OK: dist\MorskoiBoi.apk"
