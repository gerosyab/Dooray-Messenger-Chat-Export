# Dooray Chat Export — Chrome Web Store / 테스트용 ZIP 패키징
# 사용: .\scripts\pack-extension.ps1

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$ExtDir = Join-Path $Root "extension"
$DistDir = Join-Path $Root "dist"

# manifest에서 버전 읽기 (UTF-8 한글 description 호환)
$manifestRaw = Get-Content (Join-Path $ExtDir "manifest.json") -Raw -Encoding UTF8
if ($manifestRaw -match '"version"\s*:\s*"([^"]+)"') {
    $version = $Matches[1]
} else {
    Write-Error "Cannot parse version from manifest.json"
}
$zipName = "dooray-chat-export-v$version.zip"
$zipPath = Join-Path $DistDir $zipName

# 포함할 파일만 (아이콘, JS, CSS, HTML)
$include = @(
    "manifest.json",
    "content.js",
    "content.css",
    "page-hook.js",
    "popup.html",
    "popup.js",
    "popup.css",
    "html2canvas.min.js",
    "pdf-lib.min.js",
    "pdf-encrypt.bundle.js",
    "capture-seal.js",
    "pdf-export.js",
    "icons\icon16.png",
    "icons\icon48.png",
    "icons\icon128.png"
)

foreach ($f in $include) {
    $full = Join-Path $ExtDir $f
    if (-not (Test-Path $full)) {
        Write-Error "Missing required file: $f"
    }
}

New-Item -ItemType Directory -Force -Path $DistDir | Out-Null
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }

# 임시 스테이징 (zip 루트 = manifest.json)
$stage = Join-Path $env:TEMP "dooray-export-pack-$version"
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force -Path $stage | Out-Null

foreach ($f in $include) {
    $src = Join-Path $ExtDir $f
    $dst = Join-Path $stage $f
    $dstDir = Split-Path $dst -Parent
    if (-not (Test-Path $dstDir)) { New-Item -ItemType Directory -Force -Path $dstDir | Out-Null }
    Copy-Item $src $dst
}

Compress-Archive -Path (Join-Path $stage "*") -DestinationPath $zipPath -Force
Remove-Item $stage -Recurse -Force

Write-Host ""
Write-Host "OK: $zipPath" -ForegroundColor Green
Write-Host "Size: $([math]::Round((Get-Item $zipPath).Length / 1KB, 1)) KB"
Write-Host ""
Write-Host "Web Store: Developer Dashboard -> New item -> upload this zip"
Write-Host "Test: unzip -> chrome://extensions -> Load unpacked -> select folder"
