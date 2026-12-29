# Installs, starts, updates and removes the real installer on THIS Windows computer. For a test computer only.
param([Parameter(Mandatory)][string]$Installer, [string]$Shots = "smoke")
$ErrorActionPreference = "Stop"
$data = Join-Path $env:ProgramData "TillvoraPOS"; $db = Join-Path $data "Database\tillvora.db"; $exe = Join-Path $env:ProgramFiles "TillvoraPOS\tillvora-pos.exe"
if (Test-Path $db) { throw "A TILLVORA store already exists on this computer. This test refuses to run here." }
New-Item -ItemType Directory -Force $Shots | Out-Null
function Ok($name, $cond) { if (-not $cond) { throw "FAILED: $name" }; Write-Host "PASS  $name" -ForegroundColor Green }
function Setup($file, $a) { $p = Start-Process $file -ArgumentList $a -Wait -PassThru; Ok "$(Split-Path $file -Leaf) exits with 0 (got $($p.ExitCode))" ($p.ExitCode -eq 0) }
function Shot($n) { try { Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object Drawing.Bitmap $b.Width, $b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0, 0, 0, 0, $i.Size); $i.Save((Join-Path (Resolve-Path $Shots) "$n.png")) } catch { Write-Host "No screenshot: $_" } }
function Launch($n) { $p = Start-Process $exe -PassThru; Start-Sleep 20; $p.Refresh(); Shot $n; Ok "the program is running with a window" (-not $p.HasExited -and $p.MainWindowHandle -ne 0); [void]$p.CloseMainWindow(); if (-not $p.WaitForExit(20000)) { $p.Kill(); throw "FAILED: the program did not close" }; Ok "the program closes normally (code $($p.ExitCode))" ($p.ExitCode -eq 0) }

Setup $Installer "/S"
Ok "program installed" (Test-Path $exe)
Ok "Start menu shortcut" (@(Get-ChildItem "$env:ProgramData\Microsoft\Windows\Start Menu\Programs" -Recurse -Filter "*Tillvora*.lnk").Count -gt 0)
$acl = (icacls $data) -join "`n"; Write-Host $acl
Ok "data folder is limited to SYSTEM, Administrators and signed-in people" ($acl -match "INTERACTIVE" -and $acl -notmatch "Everyone" -and $acl -notmatch "BUILTIN\\Users")
Launch "first-start"
Ok "the store database was created" ((Get-Item $db).Length -gt 0)
$fs = [IO.File]::Open($db, "Open", "Read", "ReadWrite"); $head = New-Object byte[] 15; [void]$fs.Read($head, 0, 15); $fs.Close()
Ok "the store database is encrypted on the disk" ([Text.Encoding]::ASCII.GetString($head) -ne "SQLite format 3")
Ok "the store key is sealed by Windows" ([Convert]::FromBase64String((Get-Content "$data\Device\store.key" -Raw).Trim()).Length -gt 100)
$id = Get-ChildItem $data -Recurse -Filter device.json | Select-Object -First 1
if ($id) { Ok "the device key is not stored in plain text" ((Get-Content $id.FullName -Raw | ConvertFrom-Json).key.Length -gt 100) }
Setup $Installer "/S"
Ok "installing again keeps the store and copies it first" ((Test-Path $db) -and (Test-Path "$data\Backups\BeforeInstall\tillvora.db"))
Launch "after-update"
Setup (Join-Path $env:ProgramFiles "TillvoraPOS\uninstall.exe") "/S"
Start-Sleep 8
Ok "program removed" (-not (Test-Path $exe))
Ok "store data kept after uninstall" (Test-Path $db)
