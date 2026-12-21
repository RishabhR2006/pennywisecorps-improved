# Signs the Android app that people download from the website, and puts it where the website serves it.
#
#   1. cd mobile;  npm run build;  npx cap copy android
#   2. cd android; .\gradlew.bat assembleWeb --no-daemon
#   3. powershell -ExecutionPolicy Bypass -File mobile\scripts\sign-download.ps1
#
# The signing key is yours. The first run makes it (keytool asks you to choose a password); later runs use the same one.
# It is kept in a "signing" folder NEXT TO the project, never inside it. Back up that folder and remember the password:
# Android only accepts an update signed with the same key, so without it people would have to uninstall first.
# Nothing here stores or prints the password; keytool and apksigner ask for it in this window.
#
# -TestOutput <folder>  only for testing this script: signs with Android's public debug key into that folder instead.
param([string]$TestOutput = "")
$ErrorActionPreference = "Stop"

$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$unsigned = Join-Path $repo "mobile\android\app\build\outputs\apk\web\app-web-unsigned.apk"
if (-not (Test-Path $unsigned)) { throw "Build the app first: gradlew assembleWeb (missing $unsigned)" }

# ---- the tools
$sdk = $env:ANDROID_HOME
if (-not $sdk) { $sdk = Join-Path $env:LOCALAPPDATA "Android\Sdk" }
$tools = Get-ChildItem (Join-Path $sdk "build-tools") -Directory | Sort-Object { [version]($_.Name -replace "[^0-9.].*$", "") } | Select-Object -Last 1
if (-not $tools) { throw "Android build-tools not found in $sdk" }
if (-not $env:JAVA_HOME -or -not (Test-Path (Join-Path $env:JAVA_HOME "bin\keytool.exe"))) {
  $jdk = Get-ChildItem (Join-Path $env:USERPROFILE ".jdks") -Directory -ErrorAction SilentlyContinue |
    Where-Object { Test-Path (Join-Path $_.FullName "bin\keytool.exe") } | Sort-Object Name | Select-Object -Last 1
  if (-not $jdk) { throw "Java was not found. Set JAVA_HOME to a JDK." }
  $env:JAVA_HOME = $jdk.FullName
}
$keytool = Join-Path $env:JAVA_HOME "bin\keytool.exe"
$apksigner = Join-Path $tools.FullName "apksigner.bat"
$aapt = Join-Path $tools.FullName "aapt2.exe"
$zipalign = Join-Path $tools.FullName "zipalign.exe"

# ---- the key
if ($TestOutput) {
  $key = Join-Path $env:USERPROFILE ".android\debug.keystore"; $alias = "androiddebugkey"; $out = $TestOutput
} else {
  $keyDir = Join-Path (Split-Path $repo -Parent) "signing"
  $key = Join-Path $keyDir "pennywise-release.jks"; $alias = "pennywise"; $out = Join-Path $repo "public\app"
  if (-not (Test-Path $key)) {
    New-Item -ItemType Directory -Force $keyDir | Out-Null
    Write-Host ""
    Write-Host "First time: making your PennyWise signing key." -ForegroundColor Cyan
    Write-Host "Choose a password (6 characters or more) and write it down. Nothing shows while you type."
    Write-Host ""
    & $keytool -genkeypair -keystore $key -alias $alias -keyalg RSA -keysize 4096 -validity 10950 -dname "CN=PennyWise"
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $key)) { throw "The key was not made. Run this again." }
  }
}

# ---- align, sign, check
New-Item -ItemType Directory -Force $out | Out-Null
$work = Join-Path ([IO.Path]::GetTempPath()) ("pennywise-" + [Guid]::NewGuid().ToString("N") + ".apk")
$signed = "$work.signed.apk"
try {
  & $zipalign -f -P 16 4 $unsigned $work
  if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }
  Write-Host ""
  Write-Host "Signing the app. Type your signing password when asked." -ForegroundColor Cyan
  $signArgs = @("sign", "--ks", $key, "--ks-key-alias", $alias, "--v4-signing-enabled", "false", "--out", $signed)
  if ($TestOutput) { $signArgs += @("--ks-pass", "pass:android") }     # the debug key's password is public
  & $apksigner @signArgs $work
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $signed)) { throw "Signing failed (wrong password?). Run this again." }
  & $apksigner verify $signed
  if ($LASTEXITCODE -ne 0) { throw "The signed app did not pass Android's check" }

  $info = (& $aapt dump badging $signed) -join "`n"
  if ($info -match "application-debuggable") { throw "This is a debug build. Build it with assembleWeb." }
  if ($info -match "android\.permission\.(READ_SMS|RECEIVE_SMS)") { throw "This build asks for SMS access. Build it with assembleWeb." }
  $size = (Get-Item $signed).Length
  if ($size -gt 25MB) { throw "The app is over 25 MB, the most Cloudflare Pages accepts for one file" }
  $version = [regex]::Match($info, "versionName='([^']+)'").Groups[1].Value
  $code = [int][regex]::Match($info, "versionCode='([^']+)'").Groups[1].Value

  Copy-Item $signed (Join-Path $out "PennyWise.apk") -Force
  $sha = (Get-FileHash (Join-Path $out "PennyWise.apk") -Algorithm SHA256).Hash.ToLower()
  $json = '{ "file": "app/PennyWise.apk", "version": "' + $version + '", "code": ' + $code + ', "bytes": ' + $size + ', "sha256": "' + $sha + '" }' + "`n"
  [IO.File]::WriteAllText((Join-Path $out "android.json"), $json, (New-Object Text.UTF8Encoding $false))
} finally {
  Remove-Item $work, $signed -Force -ErrorAction SilentlyContinue
}
Write-Host ""
Write-Host ("Done: PennyWise " + $version + ", " + [math]::Round($size / 1MB, 1) + " MB, is in " + $out) -ForegroundColor Green
if (-not $TestOutput) {
  Write-Host "Back up this file and your password, and keep both private: $key"
  Write-Host "It goes live with the next push."
}
