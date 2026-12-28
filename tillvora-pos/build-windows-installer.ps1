# =============================================================================
# TILLVORA POS — Windows 64-bit NSIS Installer Build Script
# Output: dist-installer\TillvoraPOS-Setup-v1.0.0.exe
# Prerequisites: Windows 10/11 x64, Node.js 18+, Rustup (x86_64-pc-windows-msvc),
#                Visual Studio Build Tools (Desktop development with C++).
# =============================================================================
$ErrorActionPreference = "Stop"

Write-Host "==> 1. Installing frontend dependencies..." -ForegroundColor Cyan
npm ci

Write-Host "==> 2. Running strict TypeScript check..." -ForegroundColor Cyan
npm run typecheck

Write-Host "==> 3. Running SQLite schema & business-logic test suite..." -ForegroundColor Cyan
python3 tests\run_sqlite_and_engine_tests.py

Write-Host "==> 4. Building Tauri v2 production bundle & NSIS installer..." -ForegroundColor Cyan
npm run tauri:build

$nsisDir = "src-tauri\target\release\bundle\nsis"
$builtExe = Get-ChildItem -Path $nsisDir -Filter "*setup*.exe" | Select-Object -First 1
if (-not $builtExe) {
    throw "NSIS installer executable was not found in $nsisDir"
}

New-Item -ItemType Directory -Force -Path "dist-installer" | Out-Null
$finalPath = "dist-installer\TillvoraPOS-Setup-v1.0.0.exe"
Copy-Item -Path $builtExe.FullName -Destination $finalPath -Force

Write-Host "==> Build complete: $finalPath" -ForegroundColor Green
Get-FileHash -Algorithm SHA256 $finalPath | Format-Table -AutoSize
