$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$jdkHome = 'C:\Users\sssfffrrr\AndroidTools\jdk-21'
$sdkRoot = 'C:\Users\sssfffrrr\AndroidTools\AndroidSdk'
$emulator = Join-Path $sdkRoot 'emulator\emulator.exe'
$adb = Join-Path $sdkRoot 'platform-tools\adb.exe'
$apk = Join-Path $projectRoot 'dist-apk\manyitai-1.4.0-debug.apk'

foreach ($required in @($jdkHome, $sdkRoot, $emulator, $adb, $apk)) {
  if (-not (Test-Path -LiteralPath $required)) {
    throw "Missing Android runtime file: $required"
  }
}

$env:JAVA_HOME = $jdkHome
$env:ANDROID_HOME = $sdkRoot
$env:ANDROID_SDK_ROOT = $sdkRoot
$env:Path = "$jdkHome\bin;$sdkRoot\platform-tools;$sdkRoot\emulator;$env:Path"

& $adb start-server | Out-Null
$connected = ((& $adb devices) -join "`n") -match 'emulator-\d+\s+device'
$emulatorProcess = Get-Process qemu-system-x86_64 -ErrorAction SilentlyContinue
if (-not $connected -and -not $emulatorProcess) {
  Write-Output 'Starting Android emulator...'
  Start-Process -FilePath $emulator -ArgumentList @(
    '-avd', 'Manyitai_API36',
    '-gpu', 'auto',
    '-no-boot-anim',
    '-no-audio',
    '-netdelay', 'none',
    '-netspeed', 'full'
  ) -WindowStyle Normal | Out-Null
}

$deadline = (Get-Date).AddSeconds(180)
$boot = ''
while ($boot -ne '1' -and (Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 4
  $deviceState = (& $adb devices) -join "`n"
  if ($deviceState -match 'emulator-\d+\s+offline') {
    & $adb reconnect offline | Out-Null
    continue
  }
  if ($deviceState -notmatch 'emulator-\d+\s+device') {
    continue
  }
  try {
    $boot = ((& $adb shell getprop sys.boot_completed 2>$null) -join '').Trim()
  } catch {
    $boot = ''
  }
}
if ($boot -ne '1') {
  throw 'Android emulator did not finish booting within 180 seconds'
}

$internetSettings = Get-ItemProperty `
  'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'
if ($internetSettings.ProxyEnable -eq 1 -and $internetSettings.ProxyServer) {
  $proxyValue = [string]$internetSettings.ProxyServer
  $proxyUri = if ($proxyValue.Contains('://')) {
    [Uri]$proxyValue
  } else {
    [Uri]("http://$proxyValue")
  }
  $proxyHost = if (
    $proxyUri.Host -in @('127.0.0.1', 'localhost', '::1')
  ) { '10.0.2.2' } else { $proxyUri.Host }
  & $adb shell settings put global global_http_proxy_host $proxyHost | Out-Null
  & $adb shell settings put global global_http_proxy_port $proxyUri.Port | Out-Null
  & $adb shell settings put global http_proxy "${proxyHost}:$($proxyUri.Port)" | Out-Null
  Write-Output "Emulator proxy: ${proxyHost}:$($proxyUri.Port)"
} else {
  & $adb shell settings put global http_proxy :0 | Out-Null
}

& $adb install -r $apk
if ($LASTEXITCODE -ne 0) {
  throw 'APK installation failed'
}
& $adb shell am force-stop com.manyitai.mobile | Out-Null
& $adb shell input keyevent KEYCODE_WAKEUP | Out-Null
& $adb shell wm dismiss-keyguard | Out-Null
& $adb shell am start -n com.manyitai.mobile/.MainActivity | Out-Null
Write-Output 'Manyitai Android app started'
