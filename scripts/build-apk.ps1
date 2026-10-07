$ErrorActionPreference = "Stop"

$env:JAVA_HOME = "C:\Users\Simone\.jdks\jdk-17.0.20.1+1"
$env:ANDROID_HOME = "C:\Users\Simone\AppData\Local\Android\Sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:Path = "$env:JAVA_HOME\bin;$env:Path"

$root = Split-Path -Parent $PSScriptRoot
$wd = Join-Path $root "android"

if (-not (Test-Path (Join-Path $wd "gradlew.bat"))) {
  Push-Location $root
  npx expo prebuild -p android --no-install
  Pop-Location
}

Push-Location $wd
& .\gradlew.bat assembleRelease "-PreactNativeArchitectures=arm64-v8a,armeabi-v7a" --console=plain
$code = $LASTEXITCODE
Pop-Location

if ($code -ne 0) { exit $code }

$version = (Get-Content (Join-Path $root "package.json") -Raw | ConvertFrom-Json).version
$dest = Join-Path $root "RegistroAxiosRighi-$version.apk"
Copy-Item (Join-Path $wd "app\build\outputs\apk\release\app-release.apk") $dest -Force
Write-Output "APK: $dest"
99