#!/usr/bin/env pwsh
#
# package_itch.ps1
# Builds the Vite project and packages it as a single self-contained
# slapjam-submission.zip with index.html at the exact root.
# Inlining the bundle avoids module/CORS issues inside itch.io's iframe
# and works even when previewed from a local file.
#

Write-Host "=== Slapjam #4 itch.io Packager ===" -ForegroundColor Cyan

$projectDir = "C:\Projects\slapjam-4"
Set-Location $projectDir

Write-Host "[1/5] Cleaning previous build artifacts..." -ForegroundColor Yellow
if (Test-Path -Path "dist") { Remove-Item -Path "dist" -Recurse -Force }
if (Test-Path -Path "slapjam-submission.zip") { Remove-Item -Path "slapjam-submission.zip" }
$tempDir = Join-Path $projectDir "temp_dist_root"
if (Test-Path -Path $tempDir) { Remove-Item -Path $tempDir -Recurse -Force }
New-Item -ItemType Directory -Path $tempDir | Out-Null

Write-Host "[2/5] Building production bundle..." -ForegroundColor Yellow
& npx vite build --mode production 2>&1 | ForEach-Object { Write-Host "$_" }
if ($LASTEXITCODE -ne 0) { Write-Error "Vite build failed!"; exit 1 }

# Bundle into a classic (non-module) IIFE so no CORS/module loader is needed.
$bundlePath = Join-Path $tempDir "bundle.js"
& node (Join-Path $projectDir "node_modules/esbuild/bin/esbuild") src/main.ts --bundle --format=iife --minify --target=es2019 --outfile=$bundlePath 2>&1 | ForEach-Object { Write-Host "$_" }
if ($LASTEXITCODE -ne 0) { Write-Error "esbuild bundling failed!"; exit 1 }

Write-Host "[3/5] Inlining bundle into single index.html..." -ForegroundColor Yellow
$html = [IO.File]::ReadAllText((Join-Path $projectDir "dist/index.html"))
$js = [IO.File]::ReadAllText($bundlePath).Replace('</script', '<\\/script')
$html = [Text.RegularExpressions.Regex]::Replace(
  $html,
  '<script type="module"[^>]*src="[^"]+"></script>',
  { param($m) "<script>`n$js`n</script>" }
)
if ($html -match '<script type="module"') { Write-Error "Failed to inline module script!"; exit 1 }

$singleHtmlPath = Join-Path $tempDir "index.html"
[IO.File]::WriteAllText($singleHtmlPath, $html, (New-Object System.Text.UTF8Encoding($false)))
Remove-Item -Path $bundlePath -Force

Write-Host "[4/5] Creating zip archive with index.html at root..." -ForegroundColor Cyan
Compress-Archive -Path (Join-Path $tempDir "*") -DestinationPath (Join-Path $projectDir "slapjam-submission.zip") -Force
Remove-Item -Path $tempDir -Recurse -Force

# Verify zip contents
$verifyDir = Join-Path $projectDir "verify_zip"
if (Test-Path -Path $verifyDir) { Remove-Item -Path $verifyDir -Recurse -Force }
Expand-Archive -Path (Join-Path $projectDir "slapjam-submission.zip") -DestinationPath $verifyDir
$indexHtmlExists = Test-Path (Join-Path $verifyDir "index.html")
if (-not $indexHtmlExists) { Write-Error "FAIL: index.html NOT at zip root"; exit 1 }
$extracted = Get-ChildItem -Path $verifyDir
Write-Host "  PASS: index.html found at zip root" -ForegroundColor Green
$extracted | ForEach-Object { Write-Host "    $($_.Name) ($($_.Length) bytes)" }
Remove-Item -Path $verifyDir -Recurse -Force

Write-Host "[5/5] Package ready for itch.io upload!" -ForegroundColor Cyan
Write-Host "Output: slapjam-submission.zip (single self-contained file)" -ForegroundColor Yellow
Write-Host "  index.html is at the exact root" -ForegroundColor Yellow
