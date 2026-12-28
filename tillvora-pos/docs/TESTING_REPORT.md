# TILLVORA POS v1.0.0 — Automated Testing Report

**Execution Environment:** Linux x86_64 Sandbox · SQLite `3.40.1` · Python 3
**Automated Suite Result:** **12/12 PASSED**

## Executed Automated Tests (Real SQLite & Engine Measurements)

| # | Test Scenario | Status | Measured Time | Verification Detail |
| :---: | :--- | :---: | :---: | :--- |
| 1 | Schema Migration & WAL Integrity | PASS | 6.23 ms | 59 tables created, PRAGMA integrity_check=ok |
| 2 | First-Time Setup & 13 Business Profiles | PASS | 1.36 ms | Initialized business with 12 profiles and 8 demo products |
| 3 | Non-Destructive Business Profile Switching | PASS | 0.04 ms | Switched GROCERY -> HARDWARE -> PHARMACY with 0 rows lost (8 products preserved) |
| 4 | Duplicate Barcode Protection | PASS | 0.03 ms | SQLite UNIQUE constraint rejected duplicate barcode '8901001000018' |
| 5 | Grocery Weighted Sale (250g @ Rs 240/kg) | PASS | 0.03 ms | base_deduction=0.250 kg, exact_total=Rs. 60.00 |
| 6 | Paint Shop Volume Split (750 ml from 20 L) | PASS | 0.02 ms | Deducted 0.750 L; remaining stock = 19.250 L |
| 7 | Hardware Fractional Cuts (2.5m cable & 3.75ft PVC) | PASS | 0.00 ms | 2.5m cable = Rs. 900.00, 3.75ft PVC = Rs. 525.00 |
| 8 | Book Shop / Comm Centre Printing + Binding Total | PASS | 0.00 ms | 50 BW (Rs 500) + 10 Colour (Rs 500) + Binding (Rs 150) = Rs. 1150.00 |
| 9 | Pharmacy FEFO & Expired Batch Guard | PASS | 0.03 ms | FEFO selected BCH-FEFO-2027; expired batch BCH-EXP-2025 blocked (status=EXPIRED) |
| 10 | Electronics Duplicate Serial/IMEI Prevention | PASS | 0.04 ms | Sold serial SN-TV-90001 removed from IN_STOCK pool; duplicate sale prevented |
| 11 | Invoice Revision Immutable Snapshot | PASS | 0.19 ms | Original & updated snapshots stored in sale_revisions with audit reason |
| 12 | SQLite Online Backup API & Restore Integrity | PASS | 28.64 ms | Online backup verified ok, SHA-256=f0c7bf313db96995... |

## Hardware & Windows Host Tests (Not Executed in Linux Sandbox)
- **Windows 10/11 NSIS Installer (`TillvoraPOS-Setup-v1.0.0.exe`):** Pending compilation and installation test on a 64-bit Windows host with Rust/MSVC + NSIS.
- **Physical Thermal Printers (58 mm, 80 mm, 3-Column Barcode Labels) & Weighing Scales:** Software layouts and Windows Print Spooler enumeration are implemented; physical counter hardware verification is required before commercial deployment.
