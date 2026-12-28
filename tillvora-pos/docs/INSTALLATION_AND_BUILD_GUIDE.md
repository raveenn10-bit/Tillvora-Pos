# Installation & Windows Build Guide — TILLVORA POS v1.0.0

## 1. Customer Installation (Windows 10 / 11 64-bit)
1. Double-click **`TillvoraPOS-Setup-v1.0.0.exe`**.
2. Approve Windows UAC so the installer can create the shared-machine data folder `C:\ProgramData\TillvoraPOS\`.
3. Follow the installer prompts (Desktop and Start Menu shortcuts are created automatically).
4. Launch **TILLVORA POS**. On first launch, the **8-Step First-Time Setup Wizard** opens automatically:
   - Choose English or සිංහල (Sinhala).
   - Select your business profile (e.g., Grocery, Hardware, Paint Shop, Pharmacy, Book Shop, Electronics).
   - Enter Store Name, Address, Phone, Currency (`LKR`), Timezone (`Asia/Colombo`), and starting invoice number.
   - Create your Administrator account, 4–6 digit PIN, and **write down your 24-character Offline Recovery Key**.
   - Configure printers and automatic backup directory.
5. **Safe Updates & Uninstallation:** Re-running a newer installer upgrades the application binary while leaving `C:\ProgramData\TillvoraPOS\Database\tillvora.db` untouched. Uninstalling the program never deletes customer databases or backups.

## 2. Developer Build Instructions (Compiling the `.exe` on Windows)
1. Install **Node.js 18+** (LTS), **Rust** (`rustup` with `x86_64-pc-windows-msvc`), and **Visual Studio C++ Build Tools**.
2. Open PowerShell in the `tillvora-pos` root folder and run:
   ```powershell
   .\build-windows-installer.ps1
   ```
3. The signed/unsigned 64-bit NSIS installer is written to `dist-installer\TillvoraPOS-Setup-v1.0.0.exe`.
4. **Offline WebView2 Option:** `tauri.conf.json` defaults to `embedBootstrapper`. For 100% air-gapped PCs without WebView2 pre-installed (Windows 10 older builds), download the Microsoft Edge WebView2 Fixed Version Runtime (x64) and set `"webviewInstallMode": { "type": "fixedRuntime", "path": "./webview2-fixed" }` before running `npm run tauri:build`.
