param(
    [Parameter(Mandatory=$true)][string]$JdkRoot,
    [Parameter(Mandatory=$true)][string]$AndroidJar,
    [Parameter(Mandatory=$true)][string]$BuildTools,
    [Parameter(Mandatory=$true)][string]$BuildDirectory,
    [Parameter(Mandatory=$true)][string]$Keystore,
    [Parameter(Mandatory=$true)][string]$OutputApk
)

$ErrorActionPreference = 'Stop'
if (-not $env:RADAR_KEY_PASSWORD) { throw 'Set RADAR_KEY_PASSWORD for signing.' }
$env:JAVA_HOME = (Resolve-Path -LiteralPath $JdkRoot).Path
$android = (Resolve-Path -LiteralPath $AndroidJar).Path
$tools = (Resolve-Path -LiteralPath $BuildTools).Path
$manifest = Join-Path $PSScriptRoot 'AndroidManifest.xml'
$build = [IO.Directory]::CreateDirectory($BuildDirectory).FullName
$classes = [IO.Directory]::CreateDirectory((Join-Path $build 'classes')).FullName
$dex = [IO.Directory]::CreateDirectory((Join-Path $build 'dex')).FullName
$res = Join-Path $build 'resources.zip'
$bytecode = Join-Path $build 'classes.jar'
$unsigned = Join-Path $build 'unsigned.apk'
$aligned = Join-Path $build 'aligned.apk'
$source = Get-ChildItem -Path (Join-Path $PSScriptRoot 'src') -Recurse -Filter '*.java' | Select-Object -ExpandProperty FullName

function Invoke-BuildTool([string]$Program, [string[]]$Parameters) {
    & $Program @Parameters
    if ($LASTEXITCODE -ne 0) { throw "Build command failed: $Program ($LASTEXITCODE)" }
}

Invoke-BuildTool (Join-Path $env:JAVA_HOME 'bin/javac.exe') (@(
    '-encoding', 'UTF-8', '--release', '8', '-classpath', $android, '-d', $classes
) + $source)
Invoke-BuildTool (Join-Path $env:JAVA_HOME 'bin/jar.exe') @('cf', $bytecode, '-C', $classes, '.')
Invoke-BuildTool (Join-Path $tools 'd8.bat') @('--min-api', '26', '--lib', $android, '--output', $dex, $bytecode)
Invoke-BuildTool (Join-Path $tools 'aapt2.exe') @('compile', '--dir', (Join-Path $PSScriptRoot 'res'), '-o', $res)
Invoke-BuildTool (Join-Path $tools 'aapt2.exe') @('link', '--manifest', $manifest, '-I', $android, '-o', $unsigned, $res)

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$package = [IO.Compression.ZipFile]::Open($unsigned, [IO.Compression.ZipArchiveMode]::Update)
try { [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($package, (Join-Path $dex 'classes.dex'), 'classes.dex') | Out-Null }
finally { $package.Dispose() }

Invoke-BuildTool (Join-Path $tools 'zipalign.exe') @('-f', '4', $unsigned, $aligned)
Invoke-BuildTool (Join-Path $tools 'apksigner.bat') @(
    'sign', '--ks', $Keystore, '--ks-key-alias', 'radar', '--ks-pass', 'env:RADAR_KEY_PASSWORD',
    '--out', $OutputApk, $aligned
)
Invoke-BuildTool (Join-Path $tools 'apksigner.bat') @('verify', '--verbose', $OutputApk)
