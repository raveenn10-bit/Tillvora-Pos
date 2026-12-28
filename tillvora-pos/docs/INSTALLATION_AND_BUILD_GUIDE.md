# Install and build

## Install (customer)
Run `TillvoraPOS-Setup-v1.1.0.exe` as an administrator on 64-bit Windows 10 or 11. The full build includes the WebView2 runtime, so no internet is needed. An unsigned installer makes Windows show a warning; the released one must be signed.

## Build (developer, Windows)
Install Node.js 22, Rust stable with the MSVC toolchain, and Visual Studio Build Tools with "Desktop development with C++".

```powershell
# a build for testing: 14-day evaluation, cannot be activated
.\build-windows-installer.ps1 -Evaluation

# a build to sell: both values are public
$env:TILLVORA_LICENSE_PUBLIC_KEYS = "live-2027-a:PUBLIC_KEY"
$env:TILLVORA_ACTIVATION_URL = "https://your-approved-domain"
.\build-windows-installer.ps1
```

The installer and its SHA-256 are written to `dist-installer`. The script stops if a licence key is missing or if it is the public test key.

`scripts\smoke-test-windows.ps1` installs, starts, reinstalls and removes the result. Run it only on a test computer without a shop on it.

## Work on the code
```
npm ci
npm run typecheck
npm run test:core          # engine rules, real SQLite
npm run test:db            # migrations only
cargo build --manifest-path src-tauri/Cargo.toml -p tillvora-dev-bridge
npm run test:e2e           # screens against the real engine (set CHROME_PATH)
npm run tauri:dev
```
