param(
  [string]$JavaHome = $env:JAVA_HOME,
  [string]$AndroidHome = $env:ANDROID_HOME
)
$ErrorActionPreference = 'Stop'
$project = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$buildId = [System.BitConverter]::ToString([System.Security.Cryptography.SHA256]::Create().ComputeHash([System.Text.Encoding]::UTF8.GetBytes($project))).Replace('-', '').Substring(0, 8)
$work = Join-Path ([System.IO.Path]::GetPathRoot($env:TEMP)) "ip$buildId"
if (-not $JavaHome) { $JavaHome = Join-Path $env:USERPROFILE '.jdks/ms-21.0.9' }
if (-not $AndroidHome) { $AndroidHome = Join-Path $env:LOCALAPPDATA 'Android/Sdk' }
if (-not (Test-Path -LiteralPath (Join-Path $JavaHome 'bin/java.exe'))) {
  throw 'Set JAVA_HOME or pass -JavaHome pointing to a compatible JDK.'
}
if (-not ((Test-Path -LiteralPath (Join-Path $AndroidHome 'platforms/android-37.0/android.jar')) -or (Test-Path -LiteralPath (Join-Path $AndroidHome 'platforms/android-37/android.jar')))) {
  throw 'Install the Android SDK platform for API 37 before building the APK.'
}
foreach ($component in @('build-tools/37.0.0', 'ndk/27.1.12297006', 'cmake/3.31.6')) {
  if (-not (Test-Path -LiteralPath (Join-Path $AndroidHome $component))) {
    throw "Android SDK component missing at $component. Install the Expo SDK 58 Android toolchain first."
  }
}
$env:JAVA_HOME = $JavaHome
$env:ANDROID_HOME = $AndroidHome
$env:ANDROID_SDK_ROOT = $AndroidHome
$env:EXPO_NO_DOTENV = '1'
$env:EXPO_OFFLINE = '1'
$env:CI = '1'
Remove-Item Env:OPENAI_API_KEY,Env:GOOGLE_CLIENT_SECRET,Env:GOOGLE_CLIENT_ID -ErrorAction SilentlyContinue

$node = (Get-Command node -ErrorAction Stop).Source
$version = & $node -p 'process.versions.node'
if ([version]$version -lt [version]'22.18.0') {
  $node = npm.cmd exec --yes --package=node@22 -- node -p process.execPath | Select-Object -Last 1
  if ($LASTEXITCODE -ne 0 -or -not $node) { throw 'Install Node 22 before building the APK.' }
}
$env:Path = "$(Split-Path $node);$env:Path"
try {
  New-Item -ItemType Directory -Path $work -Force | Out-Null
} catch {
  $work = Join-Path $env:TEMP "ip$buildId"
  New-Item -ItemType Directory -Path $work -Force | Out-Null
}
foreach ($name in @('app.json', 'index.js', 'package.json', 'package-lock.json', 'tsconfig.json', 'src', 'assets', 'scripts')) {
  Copy-Item -LiteralPath (Join-Path $project $name) -Destination $work -Recurse -Force
}
Push-Location $work
try {
  # Native CMake resolves dependency paths to their physical location.
  $lockHash = (Get-FileHash -LiteralPath 'package-lock.json').Hash
  $installed = if (Test-Path -LiteralPath '.dependency-lock') { Get-Content -LiteralPath '.dependency-lock' }
  if ($installed -ne $lockHash -or -not (Test-Path -LiteralPath 'node_modules/expo/bin/cli')) {
    $npm = Join-Path (Split-Path (Get-Command npm.cmd -ErrorAction Stop).Source) 'node_modules/npm/bin/npm-cli.js'
    & $node $npm ci --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'Installing dependencies for the Android build failed.' }
    Set-Content -LiteralPath '.dependency-lock' -Value $lockHash
  }
  & $node 'scripts/expo-prebuild-windows.cjs' prebuild --platform android --no-install
  if ($LASTEXITCODE -ne 0) { throw 'Expo prebuild failed.' }
  Push-Location 'android'
  try {
    $cmakePath = (Join-Path $AndroidHome 'cmake/3.31.6').Replace('\', '/')
    Set-Content -LiteralPath 'local.properties' -Encoding Ascii -Value "cmake.dir=$cmakePath"
    Add-Content -LiteralPath 'app/build.gradle' -Encoding Ascii -Value @'

// Keep generated object paths below the legacy Win32 path limit.
android.defaultConfig.externalNativeBuild.cmake.arguments '-DCMAKE_OBJECT_PATH_MAX=180'
'@
    & '.\gradlew.bat' assembleRelease '-PreactNativeArchitectures=arm64-v8a' --max-workers 2 --console plain
    if ($LASTEXITCODE -ne 0) { throw 'Gradle APK build failed.' }
  } finally { Pop-Location }
  $artifact = Join-Path $project '.inboxpilot/inboxpilot-demo.apk'
  New-Item -ItemType Directory -Path (Split-Path $artifact) -Force | Out-Null
  Copy-Item -LiteralPath 'android/app/build/outputs/apk/release/app-release.apk' -Destination $artifact -Force
  Write-Output $artifact
} finally { Pop-Location }
