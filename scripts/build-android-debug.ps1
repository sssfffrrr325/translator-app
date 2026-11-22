$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$androidRoot = Join-Path $projectRoot 'android'
$jdkHome = 'C:\Users\sssfffrrr\AndroidTools\jdk-21'
$sdkRoot = 'C:\Users\sssfffrrr\AndroidTools\AndroidSdk'
$gradle = 'C:\Users\sssfffrrr\AndroidTools\gradle-full\gradle-8.14.3\bin\gradle.bat'
$shortTemp = 'C:\gtmp'

foreach ($required in @($jdkHome, $sdkRoot, $gradle)) {
  if (-not (Test-Path -LiteralPath $required)) {
    throw "Missing Android build tool: $required"
  }
}

New-Item -ItemType Directory -Force -Path $shortTemp | Out-Null
$env:JAVA_HOME = $jdkHome
$env:ANDROID_HOME = $sdkRoot
$env:ANDROID_SDK_ROOT = $sdkRoot
$env:Path = "$jdkHome\bin;$sdkRoot\platform-tools;$env:Path"
$env:TEMP = $shortTemp
$env:TMP = $shortTemp
$env:JAVA_TOOL_OPTIONS = "-Djava.io.tmpdir=$shortTemp"

Push-Location $projectRoot
try {
  & pnpm build
  if ($LASTEXITCODE -ne 0) { throw 'Web build failed' }
  & pnpm exec cap sync android
  if ($LASTEXITCODE -ne 0) { throw 'Capacitor sync failed' }
} finally {
  Pop-Location
}

Push-Location $androidRoot
try {
  & $gradle --no-daemon assembleDebug --console=plain
  if ($LASTEXITCODE -ne 0) { throw 'Android Gradle build failed' }
} finally {
  Pop-Location
}

$builtApk = Join-Path $androidRoot 'app\build\outputs\apk\debug\app-debug.apk'
$outputRoot = Join-Path $projectRoot 'dist-apk'
$outputApk = Join-Path $outputRoot 'manyitai-1.4.3-debug.apk'
New-Item -ItemType Directory -Force -Path $outputRoot | Out-Null
Copy-Item -LiteralPath $builtApk -Destination $outputApk -Force

$apksigner = Join-Path $sdkRoot 'build-tools\36.0.0\apksigner.bat'
& $apksigner verify --verbose $outputApk
if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed' }

Write-Output "APK generated: $outputApk"
Get-Item -LiteralPath $outputApk | Select-Object FullName, Length, LastWriteTime
