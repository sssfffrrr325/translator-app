$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$androidRoot = Join-Path $projectRoot 'android'
$jdkHome = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { 'C:\Users\sssfffrrr\AndroidTools\jdk-21' }
$sdkRoot = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { 'C:\Users\sssfffrrr\AndroidTools\AndroidSdk' }
$gradle = 'C:\Users\sssfffrrr\AndroidTools\gradle-full\gradle-8.14.3\bin\gradle.bat'
$shortTemp = 'C:\gtmp'
$version = '1.4.3'

$keystoreProperties = Join-Path $androidRoot 'keystore.properties'
if (-not (Test-Path -LiteralPath $keystoreProperties)) {
  throw 'Missing android/keystore.properties. Configure release signing before building a release APK.'
}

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
  & $gradle --no-daemon assembleRelease --console=plain
  if ($LASTEXITCODE -ne 0) { throw 'Android Gradle release build failed' }
} finally {
  Pop-Location
}

$builtApk = Join-Path $androidRoot 'app\build\outputs\apk\release\app-release.apk'
$outputRoot = Join-Path $projectRoot 'dist-apk'
$outputApk = Join-Path $outputRoot "manyitai-$version.apk"
New-Item -ItemType Directory -Force -Path $outputRoot | Out-Null
Copy-Item -LiteralPath $builtApk -Destination $outputApk -Force

$apksigner = Join-Path $sdkRoot 'build-tools\36.0.0\apksigner.bat'
& $apksigner verify --verbose $outputApk
if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed' }

$hash = (Get-FileHash -LiteralPath $outputApk -Algorithm SHA256).Hash.ToLower()
$hashFile = "$outputApk.sha256"
"$hash  manyitai-$version.apk" | Set-Content -LiteralPath $hashFile -Encoding ASCII

Write-Output "APK generated: $outputApk"
Write-Output "SHA-256: $hash"
Get-Item -LiteralPath $outputApk | Select-Object FullName, Length, LastWriteTime
