# Known Limitations, Compliance Notes & Versioning — TILLVORA POS v1.0.0

## Current Build Environment & Hardware Limitations
1. **Windows `.exe` Compilation Host Required:** The source repository and NSIS installer scripts (`src-tauri/nsis/installer.nsi`, `build-windows-installer.ps1`) were authored and verified on a Linux x86_64 sandbox without a Windows Rust/MSVC toolchain or `makensis`. Running `.\build-windows-installer.ps1` on a Windows 10/11 x64 build host produces the final `TillvoraPOS-Setup-v1.0.0.exe` binary.
2. **Physical Printer & Weighing Scale Hardware Testing:** 58 mm, 80 mm, A4, and 3-column barcode layouts are implemented and validated in software, but **physical thermal printer, barcode scanner, and electronic weighing scale hardware tests have NOT been executed** in this environment and must be verified on target counter hardware prior to commercial rollout.
3. **Card & QR Payments:** Card and QR payment methods record externally completed terminal/bank-app transactions. TILLVORA POS does not perform live online payment gateway verification.
4. **Pharmacy Compliance:** Pharmacy batch/expiry/FEFO and restricted-sale controls are configurable inventory management tools. Local Sri Lankan NMRA / regulatory compliance review is required before commercial pharmacy deployment.

## Versioning & Future Updates
- Semantic versioning (`MAJOR.MINOR.PATCH`) is tracked in `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.
- Every schema change must be added as a numbered forward-only SQL file in `src-tauri/migrations/` (e.g., `004_add_scale_profiles.sql`) and recorded in `schema_migrations`.
- Before applying any software update, TILLVORA POS creates a `PRE_UPDATE` backup in `C:\ProgramData\TillvoraPOS\Backups\`.
