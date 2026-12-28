# Builds dist-installer\TillvoraPOS-Setup-v<version>.exe on 64-bit Windows 10/11.
# Needs: Node.js 22, Rust stable (msvc), Visual Studio Build Tools with "Desktop development with C++".
# Before a build you intend to sell, set these (neither is secret):
#   $env:TILLVORA_LICENSE_PUBLIC_KEYS = "key-id:base64url-public-key"
#   $env:TILLVORA_ACTIVATION_URL      = "https://your-approved-domain"
param([switch]$Evaluation, [switch]$SkipTests)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
function Run([string]$what, [scriptblock]$cmd) { Write-Host "==> $what" -ForegroundColor Cyan; & $cmd; if ($LASTEXITCODE -ne 0) { throw "$what failed with code $LASTEXITCODE" } }

if (-not $env:TILLVORA_LICENSE_PUBLIC_KEYS) {
  if (-not $Evaluation) { throw "TILLVORA_LICENSE_PUBLIC_KEYS is not set. A build without it cannot be activated. Use -Evaluation for a test build." }
  Write-Host "Evaluation build: it contains no licence key and must not be sold." -ForegroundColor Yellow
} elseif ($env:TILLVORA_LICENSE_PUBLIC_KEYS -match "vector-") { throw "The public test key must never be built into a release." }

$version = (Get-Content src-tauri\tauri.conf.json -Raw | ConvertFrom-Json).version
if ((Get-Content package.json -Raw | ConvertFrom-Json).version -ne $version) { throw "package.json and tauri.conf.json have different versions" }
Run "Install exact dependencies" { npm ci }
Run "Check types" { npm run typecheck }
if (-not $SkipTests) { Run "Test the engine" { cargo test --locked --manifest-path src-tauri\Cargo.toml -p tillvora-core } }
Run "Build program and installer" { npm run tauri:build }

$built = Get-ChildItem src-tauri\target\release\bundle\nsis -Filter "*_${version}_*setup.exe" | Select-Object -First 1
if (-not $built) { throw "The installer was not produced" }
New-Item -ItemType Directory -Force dist-installer | Out-Null
$final = "dist-installer\TillvoraPOS-Setup-v$version.exe"
Copy-Item $built.FullName $final -Force
$hash = (Get-FileHash $final -Algorithm SHA256).Hash.ToLower()
"$hash  TillvoraPOS-Setup-v$version.exe" | Set-Content "$final.sha256" -Encoding ascii
Write-Host "`n$final`nSHA-256   $hash`nSignature $((Get-AuthenticodeSignature $final).Status)" -ForegroundColor Green
Write-Host "Sign the program and installer with your own certificate before selling; Windows warns about unsigned files."
