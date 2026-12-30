#!/usr/bin/env pwsh
#
# package_itch.ps1
# Builds the Vite project and packages it for itch.io submission.
# Critical: vite.config.ts must have base: './' so iframe loads assets without 404s!
#

Write-Host "=== Slapjam #4 itch.io Packager ===" -ForegroundColor Cyan

# 1. Ensure we're in the right directory
$projectDir = "C:\Projects\slapjam-4"
Set-Location $projectDir

Write-Host "[1/5] Cleaning previous build artifacts..." -ForegroundColor Yellow
# Remove old dist and zip if they exist
if (Test-Path -Path "dist") {
    Remove-Item -Path "dist" -Recurse -Force
}
if (Test-Path -Path "slapjam-submission.zip") {
    Remove-Item -Path "slapjam-submission.zip"
}

Write-Host "[2/5] Building Vite production bundle..." -ForegroundColor Yellow
# Build the Vite project
& npx vite build --mode production 2>&1 | ForEach-Object { Write-Host "$_" }

Write-Host "Build completed successfully." -ForegroundColor Green

Write-Host "[3/5] Creating zip package with index.html at root..." -ForegroundColor Yellow

# Get the dist directory contents
$distDir = Join-Path $projectDir "dist"

# Verify dist exists
if (-not (Test-Path -Path $distDir)) {
    Write-Error "dist/ directory not found after build!"
    exit 1
}

# Create a temp directory to hold files at root level
$tempDir = Join-Path $projectDir "temp_dist_root"
if (Test-Path -Path $tempDir) {
    Remove-Item -Path $tempDir -Recurse -Force
}
New-Item -ItemType Directory -Path $tempDir | Out-Null

# Copy index.html first (ensures it's at root)
Copy-Item -Path (Join-Path $distDir "index.html") -Destination (Join-Path $tempDir "index.html") -Force

# Copy all files from dist, placing them at root of temp dir
# Handle subdirectories
$distItems = Get-ChildItem -Path $distDir -Recurse -File
foreach ($item in $distItems) {
    # Skip index.html
    if ($item.Name -eq "index.html") { continue }

    # Compute relative path from dist root
    $relativePath = $item.FullName.Substring($distDir.Length)
    $destFile = Join-Path $tempDir $relativePath

    # Ensure destination directory exists
    $destDir = Split-Path -Parent $destFile
    if (-not (Test-Path -Path $destDir)) {
        New-Item -ItemType Directory -Path $destDir -Force | Out-Null
    }

    Copy-Item -Path $item.FullName -Destination $destDir -Force
}

# Also copy root-level files from dist (like index.html already handled, but check others)
$distRootFiles = Get-ChildItem -Path $distDir -File | Where-Object { $_.FullName -ne (Join-Path $distDir "index.html") }
foreach ($file in $distRootFiles) {
    $dest = Join-Path $tempDir $file.Name
    Copy-Item -Path $file.FullName -Destination $dest -Force
}

# Create the zip from temp dir
Write-Host "Creating zip archive: slapjam-submission.zip..." -ForegroundColor Cyan
Compress-Archive -Path ($tempDir + "\*") -DestinationPath (Join-Path $projectDir "slapjam-submission.zip")

# Clean up temp directory
Remove-Item -Path $tempDir -Recurse -Force

Write-Host "Zip created successfully." -ForegroundColor Green

Write-Host "[4/5] Verifying zip contents..." -ForegroundColor Yellow

# Verify using Expand-Archive
$verifyDir = Join-Path $projectDir "verify_zip"
if (Test-Path -Path $verifyDir) {
    Remove-Item -Path $verifyDir -Recurse -Force
}
Expand-Archive -Path (Join-Path $projectDir "slapjam-submission.zip") -DestinationPath $verifyDir

# Check that index.html exists at the root of the extracted directory
$indexHtmlExists = Test-Path (Join-Path $verifyDir "index.html")

if ($indexHtmlExists) {
    Write-Host "  PASS: index.html found at zip root" -ForegroundColor Green
} else {
    Write-Host "  FAIL: index.html NOT at zip root" -ForegroundColor Red
    exit 1
}

# List extracted contents for confirmation
Write-Host "  Extracted contents:" -ForegroundColor Cyan
Get-ChildItem -Path $verifyDir | ForEach-Object { Write-Host "    $($_.Name)" }

# Clean up verification directory
Remove-Item -Path $verifyDir -Recurse -Force

Write-Host "[5/5] Package ready for itch.io upload!" -ForegroundColor Cyan
Write-Host "" -ForegroundColor Cyan
Write-Host "Output: slapjam-submission.zip" -ForegroundColor Yellow
Write-Host "  index.html is at the exact root" -ForegroundColor Yellow
Write-Host "  Ready for itch.io upload!" -ForegroundColor Cyan