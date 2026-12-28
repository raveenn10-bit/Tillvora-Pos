# Backup, Restore & Computer Migration Guide — TILLVORA POS

## What a `.tvbak` Backup Contains
- Transactionally consistent SQLite database (`Database/tillvora.db`) created via SQLite's native Online Backup API (never a raw file copy while open)
- Business logo (`BusinessLogos/`)
- Custom invoice templates (`InvoiceTemplates/`)
- Custom barcode label templates (`BarcodeTemplates/`)
- Application settings & `manifest.json` (schema version + SHA-256 verification)

## Safe Restore Workflow
1. Open **Backup & Restore** and select the `.tvbak` archive.
2. TILLVORA POS automatically validates the ZIP structure, verifies schema compatibility, and runs `PRAGMA integrity_check` on the archived database.
3. A **Pre-Restore Safety Backup** of your current live database is created automatically before replacing any files.
4. Administrator confirmation is required to complete the atomic swap.

## Migrating to a New Windows Computer
1. On the old PC, click **Run SQLite Safe Backup Now** targeting a USB flash drive.
2. Install `TillvoraPOS-Setup-v1.0.0.exe` on the new Windows 10/11 PC.
3. On Step 1 of the First-Time Wizard, select **Restore an existing business from backup** and choose the `.tvbak` file from your USB drive.
4. Sign in with your existing Administrator username and password.
