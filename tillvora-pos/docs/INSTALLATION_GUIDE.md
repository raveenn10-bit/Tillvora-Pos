# Installation guide

## You need
- 64-bit Windows 10 or Windows 11, 4 GB memory, 1 GB free space
- A Windows account that can install programs

The installer has everything inside. The shop computer does not need the internet.

## Install
1. Download **TILLVORA-POS-Setup.exe** from your account, or copy it from a USB drive.
2. Double-click it. If Windows shows **Windows protected your PC**, the file is not signed yet. Go on only if you downloaded it from your own account: press **More info**, then **Run anyway**.
3. Press **Yes**, then follow the steps.
4. Open **TillvoraPOS** from the Start menu.

## Check the file
Your download page shows a SHA-256 code. To compare, open PowerShell in the folder and run:

`Get-FileHash .\TILLVORA-POS-Setup.exe`

If the codes differ, delete the file and download it again.

## Update
Run the new installer over the old one. Your data stays, and a copy is made first. Close the program before you start.

## Remove
Use **Settings, Apps** in Windows. Your shop's data stays in `C:\ProgramData\TillvoraPOS`.

## If it does not open
| Problem | Try |
|---|---|
| Nothing happens | Restart the computer and try again |
| Message about the data folder | Sign in to Windows as an administrator once and open the program |
| Antivirus blocks it | Check the SHA-256 code, then ask support |
