# Audit closure report

Baseline: `TillvoraPOS-v1.0.0-Complete-Source.zip`, SHA-256 `81c6963961b75396444f2e36ad8fed301d3b42df8a0819589975c6c6b85e707a`, kept unchanged. "Old evidence" refers to that file.

**Closed** means the behaviour exists and a named test exercises it. **Closed in code** means a Windows, printer or owner step is still open. Paths are inside `tillvora-pos/` unless they start with `tillvora-commerce/`. Tests in `engine.rs` and `platform.rs` are in `src-tauri/core/tests/`; "UI" is `tests/e2e/pos.spec.ts`; "web" is `tillvora-commerce/tests/`.

## P0

| ID | Old evidence | Fix | Tests | Outcome | What remains |
|---|---|---|---|---|---|
| P0-01 Cashier not connected to real products | `PosBillingScreen.tsx` INITIAL_CATALOGUE | `core/src/catalog.rs`, `screens/{Pos,Inventory}.tsx`: products, variants, batches, serials, barcodes, prices, CSV and Excel import, database search | `clean_store_is_empty_then_create_scan_sell_restart_reconcile`; UI "a new store shows zero everywhere" and the add, scan, sell tests | Closed | Demonstration data is an opt-in at setup |
| P0-02 Invented report values | `ReportsDashboardScreen.tsx:13-35` | `core/src/reports/mod.rs`; screen and export use the same result; tax, returns, service consumables; Sri Lanka day | `report_matches_an_independent_calculation`, `colombo_midnight_decides_the_day` | Closed | Management report, not statutory accounts |
| P0-03 No authorisation | `commands/mod.rs:29-222` | One `access()` table in `core/src/lib.rs`; session held in Rust; ids come from the session; lockout on password, PIN and recovery; one-time approvals | `every_protected_command_refuses_without_a_session`, `cashier_cannot_reach_management_commands`, `disabling_a_user_ends_their_session_immediately`, `lockout_covers_password_pin_and_recovery`, `recovery_key_works_once_and_rotates`, `manager_approval_is_single_use_and_bound_to_one_permission` | Closed | No outside penetration test |
| P0-04 Money and stock integrity | `billing/mod.rs:52-373`, migration 001 | `core/src/billing/*`, `units`, migration `004`: prices from the database, checked integer maths, non-negative stock, split batches, single-use serials, idempotent submit, append-only ledgers | `client_cannot_supply_identity_or_prices`, `repeated_submission_creates_one_invoice`, `concurrent_submission_creates_one_invoice`, `stock_cannot_go_negative_even_across_lines`, `batches_are_fefo_split_and_never_overrun_or_expired`, `serial_items_sell_once_one_at_a_time`, `payment_rules`, `overflow_and_absurd_values_are_rejected`, `discounts_and_tax_allocate_to_the_cent` | Closed | |
| P0-05 No restore | `BackupRestoreScreen.tsx`, `db/backup.rs` | `core/src/db/backup.rs`: manifest with checksums, bounded ZIP, staged restore with rollback, safety copy, schedule, retention, USB copy, optional encryption | `backup_restore_round_trip_with_assets_and_new_computer`, `encrypted_backup_needs_its_password`, `hostile_archives_change_nothing`, `scheduled_backup_runs_once_a_day_copies_to_usb_and_prunes_only_its_own`; UI restore | Closed in code | A real USB drive on Windows |
| P0-06 Build not reproducible | no lockfiles; `embedBootstrapper` | Lockfiles, pinned versions, `offlineInstaller`, pre-install copy, restricted folder permissions, build script, Windows CI | see `TEST_REPORT.md`, Windows | Closed: built, installed, started, reinstalled and removed on Windows in CI | **BLOCKED: signing** needs the owner's certificate |
| P0-07 No licensing or shop | absent | `tillvora-commerce/`, `shared/license-spec/`, `core/src/license.rs` | web `shop.test.ts` (48) and `shop.spec.ts` (4), `licence_is_bound_and_tamper_evident`, `shared_test_vectors` | Closed in code | **BLOCKED:** real Payments.lk, email and R2 need the owner's accounts and approval |

## P1

| Item | Fix | Tests | Outcome |
|---|---|---|---|
| Setup choices lost, business reset on restart | `core/src/admin.rs`; the app loads everything from the database | `setup_runs_once_and_settings_persist`, `profile_switch_keeps_records` | Closed |
| 12 profiles, not 13 | Communication Centre is its own profile | same; Python schema check | Closed |
| Mock purchasing, customers, suppliers, cash | `core/src/trade.rs`, `screens/{Purchases,Parties,Shifts}.tsx` | `purchasing_updates_stock_cost_and_supplier_balance`, `credit_limit_needs_override_and_ledgers_agree`, `shifts_hold_quotes_deliveries_and_import`, `stock_count_adjust_and_repairs` | Closed |
| Held bills, search, reprint, returns, corrections, quotes, deliveries, split payment | `core/src/billing/corrections.rs`, `screens/{Sales,Documents,Receipt}.tsx` | `void_and_revise_are_compensating_and_history_is_immutable`, `return_limits`; UI | Closed. Void and correct are same-day only |
| Fixed photocopy rates, no real batches or serials | Stored rates by paper, colour, sides and quantity; batch and serial screens | `print_services_use_stored_rates_and_consume_paper`, `scale_labels`, `packs_tiers_customer_prices_variants_and_promotions` | Closed. Pharmacy sales need the owner's regulatory review |
| Templates not saved, no real printing | Saved templates; preview and print share one drawing; ESC/POS and TSPL through the Windows spooler | `printer_encoding`; UI receipt, labels | Closed in code. **BLOCKED: physical printers** |
| Sinhala fonts missing | Inter and Noto Sans Sinhala are bundled; receipts drawn as pictures | UI Sinhala billing and receipt | Closed. Main screens are translated; some settings and messages are English |
| Unencrypted files, broad access, unchecked migrations | Encrypted backup option, least Tauri permissions, checked migration checksums, restricted folder | `encrypted_backup_needs_its_password`, startup check | Closed. The live database is not encrypted: use BitLocker |

## Defects found that the audit did not list

| Defect | Severity | Fix |
|---|---|---|
| Demonstration stock (200) did not match its batches (220) | P2 | Migration `003` corrected |
| A barcode scanner's Enter did not add the item | P1 | Scan form submits correctly; UI test |
| Fast scans could be joined into one code | P1 | Box is cleared when submitted |
| Clearing the sign-in cookie dropped its protection flags | P3 | `tillvora-commerce/apps/worker/src/auth.ts` |
| A wrong discount code cleared its own error message | P3 | `checkout.tsx`; web test |
| Known vulnerabilities in the SQLite, zip and Ed25519 packages | P1 | Upgraded; engine and UI tests rerun |
| The old test suite did not test the program | P1 | Labelled as a schema check; 39 engine tests added |
