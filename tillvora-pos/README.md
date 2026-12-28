# TILLVORA POS — One System. Every Business.

**Version:** 1.0.0  
**Architecture:** Tauri v2 + React 18 + TypeScript (Strict) + Vite + Rust + Local SQLite (WAL) + NSIS 64-bit Windows Installer

TILLVORA POS is an original, 100% offline Windows desktop POS and ERP system engineered for Sri Lankan retail and wholesale businesses (Grocery, Food City/Supermarket, Hardware, Paint Shop, Book Shop & Communication Centre, Pharmacy, Electronics, Wholesale, Fashion, Auto Parts, General Retail, and Custom Business).

## Key Engineering Highlights
- **Zero Cloud / Zero Subscription:** Runs entirely offline with SQLite stored in `C:\ProgramData\TillvoraPOS\Database\tillvora.db` (WAL + Foreign Keys enforced).
- **Exact Integer-Scaled Arithmetic:** All currency totals use integer minor units (`*_cents`) and all quantities/conversions use integer micro-units (`*_micro`, `1_000_000 = 1.000000`)—zero floating-point rounding drift.
- **Argon2id Offline Security:** Passwords, quick 4–6 digit PINs, and 24-character offline recovery keys are hashed with Argon2id. No hidden admin accounts or remote backdoors.
- **Locally Bundled English & Sinhala Unicode Fonts:** `NotoSansSinhala-Regular.ttf` and `NotoSansSinhala-Bold.ttf` are bundled inside `public/fonts/` for offline rendering and receipt printing.
- **Non-Destructive Business Profile Engine:** Switch or customize business profiles and feature flags at any time without deleting existing products, invoices, or ledgers.

## Building `TillvoraPOS-Setup-v1.0.0.exe` on Windows 10/11
Run the included PowerShell build script on a 64-bit Windows machine with Node.js 18+, Rust (`msvc` toolchain), and Visual Studio C++ Build Tools installed:

```powershell
.\build-windows-installer.ps1
```

See `docs/INSTALLATION_AND_BUILD_GUIDE.md` for full build and customer installation steps.
