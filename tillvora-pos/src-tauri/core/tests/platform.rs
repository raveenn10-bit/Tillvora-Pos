//! Migration, backup, restore, licence and printer-encoding tests.
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use ed25519_dalek::{Signer, SigningKey};
use rusqlite::Connection;
use serde_json::{json, Value};
use std::io::Write;
use tillvora_core::{db::DataDirectories, license, printing, Core};

fn store(dir: &std::path::Path, demo: bool) -> Core {
    let c = Core::open(DataDirectories::at(dir).unwrap()).unwrap();
    c.invoke("setup", json!({"business": {"store_name": "Backup Store", "business_type": "GROCERY", "currency_code": "LKR", "timezone": "Asia/Colombo", "invoice_prefix": "INV", "invoice_start_number": 1, "language": "en"},
        "admin_full_name": "Owner", "admin_username": "owner", "admin_password": "correct-horse", "admin_pin": "1357", "load_demo_data": demo})).unwrap();
    c
}
fn live(dir: &std::path::Path) -> Connection {
    tillvora_core::db::crypt::open_live(&DataDirectories::at(dir).unwrap()).unwrap()
}
fn count(dir: &std::path::Path, t: &str) -> i64 {
    live(dir).query_row(&format!("SELECT COUNT(*) FROM {t}"), [], |r| r.get(0)).unwrap()
}
fn sell(c: &Core, n: u32) {
    c.invoke("sale_finalize", json!({"client_request_id": format!("backup-sale-{n}"), "items": [{"item_kind": "PRODUCT", "product_id": 2, "unit_id": 1, "qty_micro": 1_000_000}], "payments": [{"method": "CASH", "amount_cents": 50_000}]})).unwrap();
}

#[test]
fn upgrades_a_real_v1_database_after_taking_a_backup() {
    let t = tempfile::tempdir().unwrap();
    let d = DataDirectories::at(t.path()).unwrap();
    {
        let c = Connection::open(&d.database_path).unwrap();
        c.execute_batch("CREATE TABLE schema_migrations (version TEXT PRIMARY KEY, description TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT (datetime('now')));").unwrap();
        use sha2::Digest;
        for (v, sql) in [("001_initial_schema", include_str!("../migrations/001_initial_schema.sql")), ("002_seed_defaults", include_str!("../migrations/002_seed_defaults.sql"))] {
            c.execute_batch(sql).unwrap();
            c.execute("INSERT INTO schema_migrations (version, description, checksum) VALUES (?1, '', ?2)", [v, &hex::encode(sha2::Sha256::digest(sql.as_bytes()))]).unwrap();
        }
        c.execute_batch("INSERT INTO businesses (store_name, business_type) VALUES ('Old Shop', 'HARDWARE');
            INSERT INTO users (business_id, full_name, username, password_hash) VALUES (1, 'Old', 'old', 'x');").unwrap();
        c.execute_batch(include_str!("../migrations/003_demo_profiles_optional.sql")).unwrap();
        c.execute_batch("INSERT INTO sales (business_id, invoice_number, serial_seq, cashier_id, subtotal_cents, invoice_discount_cents, net_total_cents, paid_cents) VALUES (1, 'INV-000001', 1, 1, 100000, 1001, 98999, 98999);
            INSERT INTO sale_items (sale_id, line_no, product_id, unit_id, description, qty_micro, base_qty_micro, unit_cost_cents, unit_price_cents, line_total_cents) VALUES (1, 1, 2, 1, 'Plug', 1000000, 1000000, 38000, 50000, 50000), (1, 2, 2, 1, 'Plug', 1000000, 1000000, 38000, 50000, 50000);").unwrap();
    }
    drop(Core::open(d.clone()).unwrap());
    let c = live(t.path());
    let one = |q: &str| c.query_row(q, [], |r| r.get::<_, i64>(0)).unwrap();
    assert_eq!((one("SELECT COUNT(*) FROM schema_migrations"), one("SELECT SUM(alloc_discount_cents) FROM sale_items"), one("SELECT SUM(cost_total_cents) FROM sale_items")), (3, 1001, 76_000));
    assert_eq!(one("SELECT COUNT(*) FROM backup_history WHERE backup_type = 'PRE_UPDATE'"), 1);
    assert_eq!(std::fs::read_dir(&d.backups_dir).unwrap().count(), 1);
    drop(Core::open(d.clone()).unwrap());
    assert_eq!(std::fs::read_dir(&d.backups_dir).unwrap().count(), 1, "no second backup when nothing changes");
    c.execute("UPDATE schema_migrations SET checksum = 'tampered' WHERE version = '001_initial_schema'", []).unwrap();
    assert!(Core::open(d).is_err());
}

#[test]
fn backup_restore_round_trip_with_assets_and_new_computer() {
    let t = tempfile::tempdir().unwrap();
    let usb = tempfile::tempdir().unwrap();
    let c = store(t.path(), true);
    sell(&c, 1);
    let mut png = vec![0x89, b'P', b'N', b'G'];
    png.extend([1, 2, 3]);
    c.invoke("logo_save", json!({"data": base64::engine::general_purpose::STANDARD.encode(&png)})).unwrap();
    let b = c.invoke("backup_create", json!({"dir": usb.path()})).unwrap();
    let path = b["backup_path"].clone();
    sell(&c, 2);
    assert_eq!(count(t.path(), "sales"), 2);
    let v = c.invoke("backup_verify", json!({"path": path})).unwrap();
    assert_eq!((v["contents"]["sales"].as_i64(), v["contents"]["store_name"].as_str()), (Some(1), Some("Backup Store")));
    assert!(c.invoke("backup_restore", json!({"path": path, "admin_password": "wrong"})).is_err());
    let r = c.invoke("backup_restore", json!({"path": path, "admin_password": "correct-horse"})).unwrap();
    assert_eq!(count(t.path(), "sales"), 1);
    assert_eq!(c.invoke("config", json!({})).unwrap_err().code(), "AUTH", "restore signs out");
    // The safety copy holds the state from just before the restore, and it restores too
    c.invoke("login", json!({"username": "owner", "secret": "correct-horse"})).unwrap();
    c.invoke("backup_restore", json!({"path": r["safety_backup"]["backup_path"], "admin_password": "correct-horse"})).unwrap();
    assert_eq!(count(t.path(), "sales"), 2);
    drop(c);
    // Another computer, before any setup
    let n = tempfile::tempdir().unwrap();
    let c2 = Core::open(DataDirectories::at(n.path()).unwrap()).unwrap();
    c2.invoke("setup_restore", json!({"path": path})).unwrap();
    assert_eq!(std::fs::read(n.path().join("BusinessLogos/logo.png")).unwrap(), png);
    c2.invoke("login", json!({"username": "owner", "secret": "correct-horse"})).unwrap();
    sell(&c2, 3);
    assert!(c2.invoke("setup_restore", json!({"path": path})).is_err(), "only before setup");
    assert!(!std::fs::read_dir(n.path()).unwrap().flatten().any(|e| e.file_name().to_string_lossy().starts_with("restore-")), "no leftovers");
}

/// The database as version 1.2 left it: an ordinary file, with sales in it.
fn plain_store(dir: &std::path::Path, sales: u32) -> DataDirectories {
    let d = DataDirectories::at(dir).unwrap();
    let c = store(dir, true);
    for n in 1..=sales { sell(&c, n); }
    drop(c);
    let b = tillvora_core::db::crypt::plain_bytes(&live(dir)).unwrap();
    std::fs::remove_file(&d.database_path).unwrap();
    for x in ["tillvora.db-wal", "tillvora.db-shm", "store.key"] { let _ = std::fs::remove_file(d.database_dir.join(x)); }
    std::fs::remove_file(d.device_dir.join("store.key")).unwrap();
    std::fs::write(&d.database_path, b).unwrap();
    d
}
fn holds(dir: &std::path::Path, text: &[u8]) -> Vec<String> {
    let mut out = vec![];
    for e in std::fs::read_dir(dir).unwrap().flatten() {
        if e.path().is_dir() { out.extend(holds(&e.path(), text)); } else if std::fs::read(e.path()).unwrap().windows(text.len()).any(|w| w == text) { out.push(e.path().display().to_string()); }
    }
    out
}

#[test]
fn the_store_is_encrypted_on_disk_and_locked_to_its_key() {
    let t = tempfile::tempdir().unwrap();
    let c = store(t.path(), true);
    sell(&c, 1);
    drop(c);
    let f = t.path().join("Database/tillvora.db");
    assert_ne!(&std::fs::read(&f).unwrap()[..15], b"SQLite format 3");
    assert_eq!(holds(t.path(), b"SQLite format 3"), Vec::<String>::new());
    assert_eq!(holds(&t.path().join("Database"), b"INV-000001"), Vec::<String>::new());
    assert!(Connection::open(&f).unwrap().query_row("SELECT COUNT(*) FROM sales", [], |r| r.get::<_, i64>(0)).is_err());
    // One lost key copy is repaired from the other; without both the store stays shut and untouched
    let keys = [t.path().join("Device/store.key"), t.path().join("Database/store.key")];
    std::fs::remove_file(&keys[0]).unwrap();
    assert_eq!(count(t.path(), "sales"), 1);
    assert!(keys[0].exists());
    std::fs::write(&keys[1], "damaged").unwrap();
    assert_eq!(count(t.path(), "sales"), 1);
    let saved = std::fs::read(&keys[0]).unwrap();
    for k in &keys { std::fs::remove_file(k).unwrap(); }
    let before = std::fs::read(&f).unwrap();
    let e = Core::open(DataDirectories::at(t.path()).unwrap()).err().unwrap().to_string();
    assert!(e.contains("Restore"), "{e}");
    assert_eq!(std::fs::read(&f).unwrap(), before);
    assert!(!keys[0].exists(), "a new key must not be made for a store it cannot open");
    std::fs::write(&keys[0], saved).unwrap();
    assert_eq!(count(t.path(), "sales"), 1);
}

#[test]
fn a_store_from_version_1_2_is_encrypted_after_a_backup_and_keeps_every_row() {
    let t = tempfile::tempdir().unwrap();
    let d = plain_store(t.path(), 3);
    let tables = ["sales", "sale_items", "sale_payments", "stock_movements", "products", "users", "audit_logs", "customers"];
    let plain = Connection::open(&d.database_path).unwrap();
    let was: Vec<i64> = tables.iter().map(|x| plain.query_row(&format!("SELECT COUNT(*) FROM {x}"), [], |r| r.get(0)).unwrap()).collect();
    drop(plain);
    std::fs::create_dir_all(d.backups_dir.join("BeforeInstall")).unwrap();
    std::fs::copy(&d.database_path, d.backups_dir.join("BeforeInstall/tillvora.db")).unwrap();
    let c = Core::open(d.clone()).unwrap();
    c.invoke("login", json!({"username": "owner", "secret": "correct-horse"})).unwrap();
    assert_eq!(c.invoke("backup_protection", json!({})).unwrap()["database_encrypted"], true);
    sell(&c, 9);
    assert_eq!(count(t.path(), "sales"), was[0] + 1);
    for (x, n) in tables.iter().zip(&was).skip(4).take(2) { assert_eq!(count(t.path(), x), *n, "{x}"); }
    assert_eq!(holds(t.path(), b"SQLite format 3"), Vec::<String>::new(), "no plain copy is left");
    assert!(live(t.path()).execute("DELETE FROM sales", []).is_err(), "the rules of the database came along");
    let b: String = live(t.path()).query_row("SELECT backup_path FROM backup_history WHERE backup_type = 'PRE_UPDATE'", [], |r| r.get(0)).unwrap();
    assert_eq!(c.invoke("backup_verify", json!({"path": b})).unwrap()["contents"]["sales"], was[0]);
    drop(c);
    let n = std::fs::read_dir(&d.backups_dir).unwrap().count();
    drop(Core::open(d.clone()).unwrap());
    assert_eq!(std::fs::read_dir(&d.backups_dir).unwrap().count(), n, "done once");
}

#[test]
fn a_power_cut_during_encryption_loses_nothing() {
    // After the old file was moved away and before the new one arrived
    let t = tempfile::tempdir().unwrap();
    let d = plain_store(t.path(), 2);
    std::fs::rename(&d.database_path, d.database_dir.join("tillvora.db.plain")).unwrap();
    std::fs::write(d.database_dir.join("tillvora.db.new"), "half a file").unwrap();
    drop(Core::open(d.clone()).unwrap());
    assert_eq!(count(t.path(), "sales"), 2);
    assert_eq!(holds(t.path(), b"SQLite format 3"), Vec::<String>::new());
    // After the new one arrived and before the old one was removed
    std::fs::write(d.database_dir.join("tillvora.db.plain"), "SQLite format 3\0 old").unwrap();
    drop(Core::open(d.clone()).unwrap());
    assert!(!d.database_dir.join("tillvora.db.plain").exists());
    assert_eq!(count(t.path(), "sales"), 2);
}

#[test]
fn a_backup_password_covers_old_and_automatic_backups_and_opens_elsewhere() {
    let t = tempfile::tempdir().unwrap();
    let c = store(t.path(), true);
    sell(&c, 1);
    let old = c.invoke("backup_create", json!({})).unwrap()["backup_path"].as_str().unwrap().to_string();
    assert_eq!(c.invoke("backup_password", json!({"passphrase": "a long secret", "admin_password": "wrong"})).unwrap_err().code(), "AUTH");
    assert!(c.invoke("backup_password", json!({"passphrase": "short", "admin_password": "correct-horse"})).is_err());
    assert_eq!(c.invoke("backup_password", json!({"passphrase": "a long secret", "admin_password": "correct-horse"})).unwrap()["protected"], 1);
    let auto = c.scheduled_backup("AUTO_EXIT").unwrap().unwrap();
    assert_eq!(auto["encrypted"], true);
    assert!(holds(t.path(), b"a long secret").is_empty());
    for p in [old.as_str(), auto["backup_path"].as_str().unwrap()] {
        assert!(tillvora_core::db::backup::is_encrypted(std::path::Path::new(p)));
        assert_eq!(c.invoke("backup_verify", json!({"path": p})).unwrap()["contents"]["sales"], 1, "this computer knows the password");
    }
    // Another computer: another key, the same password
    let n = tempfile::tempdir().unwrap();
    let e = Core::open(DataDirectories::at(n.path()).unwrap()).unwrap();
    assert!(e.invoke("setup_restore", json!({"path": auto["backup_path"]})).is_err());
    e.invoke("setup_restore", json!({"path": auto["backup_path"], "passphrase": "a long secret"})).unwrap();
    drop(e);
    assert_eq!(count(n.path(), "sales"), 1);
    assert_eq!(holds(n.path(), b"SQLite format 3"), Vec::<String>::new());
    assert_ne!(std::fs::read(t.path().join("Device/store.key")).unwrap(), std::fs::read(n.path().join("Device/store.key")).unwrap());
}

#[test]
fn encrypted_backup_needs_its_password() {
    let t = tempfile::tempdir().unwrap();
    let c = store(t.path(), false);
    let b = c.invoke("backup_create", json!({"passphrase": "long enough"})).unwrap();
    let p = b["backup_path"].clone();
    assert!(!std::fs::read(p.as_str().unwrap()).unwrap().windows(12).any(|w| w == b"Backup Store"));
    assert_eq!(c.invoke("backup_verify", json!({"path": p})).unwrap()["encrypted"], true);
    assert!(c.invoke("backup_verify", json!({"path": p, "passphrase": "wrong password"})).is_err());
    c.invoke("backup_verify", json!({"path": p, "passphrase": "long enough"})).unwrap();
}

fn zip(files: &[(&str, &[u8])], path: &std::path::Path) {
    let mut z = zip::ZipWriter::new(std::fs::File::create(path).unwrap());
    for (n, b) in files {
        z.start_file(*n, zip::write::SimpleFileOptions::default()).unwrap();
        z.write_all(b).unwrap();
    }
    z.finish().unwrap();
}

#[test]
fn hostile_archives_change_nothing() {
    let t = tempfile::tempdir().unwrap();
    let c = store(t.path(), true);
    let good = c.invoke("backup_create", json!({})).unwrap()["backup_path"].as_str().unwrap().to_string();
    let p = t.path().join("evil.tvbak");
    let m = |s: &str, f: Value| json!({"product": "TILLVORA POS", "schema_version": s, "files": f}).to_string().into_bytes();
    let v4 = tillvora_core::db::CURRENT_SCHEMA_VERSION;
    let bomb = vec![0u8; 60 << 20];
    let cases: Vec<(&str, Vec<(&str, Vec<u8>)>)> = vec![
        ("no manifest", vec![("Database/tillvora.db", vec![1])]),
        ("other product", vec![("manifest.json", br#"{"product":"X"}"#.to_vec())]),
        ("newer schema", vec![("manifest.json", m("009_future", json!([])))]),
        ("path traversal", vec![("manifest.json", m(v4, json!([]))), ("../../evil.txt", vec![1])]),
        ("absolute path", vec![("manifest.json", m(v4, json!([]))), ("Settings/C:/x", vec![1])]),
        ("licence smuggling", vec![("manifest.json", m(v4, json!([]))), ("Device/device.json", vec![1])]),
        ("oversized asset", vec![("manifest.json", m("001_initial_schema", Value::Null)), ("Settings/big", bomb)]),
        ("digest mismatch", vec![("manifest.json", m(v4, json!([{"path": "Database/tillvora.db", "sha256": "00"}]))), ("Database/tillvora.db", vec![1])]),
        ("not a database", vec![("manifest.json", m("002_seed_defaults", Value::Null)), ("Database/tillvora.db", b"garbage garbage garbage".to_vec())]),
    ];
    for (name, f) in cases {
        zip(&f.iter().map(|(a, b)| (*a, b.as_slice())).collect::<Vec<_>>(), &p);
        assert!(c.invoke("backup_restore", json!({"path": p, "admin_password": "correct-horse"})).is_err(), "{name}");
    }
    let mut b = std::fs::read(&good).unwrap();
    let mid = b.len() / 2;
    b[mid] ^= 0xFF;
    std::fs::write(&p, &b).unwrap();
    assert!(c.invoke("backup_restore", json!({"path": p, "admin_password": "correct-horse"})).is_err(), "bit flip");
    assert_eq!((count(t.path(), "products"), t.path().parent().unwrap().join("evil.txt").exists()), (8, false));
    sell(&c, 9);
}

#[test]
fn scheduled_backup_runs_once_a_day_copies_to_usb_and_prunes_only_its_own() {
    let t = tempfile::tempdir().unwrap();
    let usb = tempfile::tempdir().unwrap();
    let c = store(t.path(), false);
    c.invoke("config_save", json!({"settings": {"backup_external_dir": usb.path(), "backup_retention_days": 5}})).unwrap();
    assert_eq!(c.scheduled_backup("SCHEDULED").unwrap().unwrap()["external_copy"], true);
    assert!(c.scheduled_backup("SCHEDULED").unwrap().is_none());
    assert_eq!(std::fs::read_dir(usb.path()).unwrap().count(), 1);
    let manual = c.invoke("backup_create", json!({})).unwrap()["backup_path"].clone();
    for _ in 0..9 {
        c.scheduled_backup("AUTO_EXIT").unwrap().unwrap();
    }
    live(t.path()).execute("UPDATE backup_history SET created_at = '2020-01-01 00:00:00'", []).unwrap();
    c.scheduled_backup("AUTO_EXIT").unwrap();
    assert_eq!(std::fs::read_dir(t.path().join("Backups")).unwrap().count(), 8, "seven automatic plus the manual one");
    assert!(std::path::Path::new(manual.as_str().unwrap()).exists());
}

// Licence ----------------------------------------------------------------------------------------------
fn sign(k: &SigningKey, v: &Value) -> license::Envelope {
    let b = license::canonical(v).unwrap();
    license::Envelope { format: "tillvora-license-v1".into(), key_id: "test-1".into(), signature: B64.encode(k.sign(b.as_bytes()).to_bytes()), payload: B64.encode(b) }
}

#[test]
fn licence_is_bound_and_tamper_evident() {
    let t = tempfile::tempdir().unwrap();
    let dev = license::Device::load(&DataDirectories::at(t.path()).unwrap()).unwrap();
    let again = license::Device::load(&DataDirectories::at(t.path()).unwrap()).unwrap();
    assert_eq!(dev.binding(), again.binding());
    let k = SigningKey::from_bytes(&[7; 32]);
    let keys = vec![("test-1".to_string(), k.verifying_key())];
    let v = json!({"type": "license", "schema_version": 1, "product_id": "tillvora-pos", "max_major_version": 1, "device_binding": dev.binding(), "environment": "live", "license_id": "L1"});
    license::check(&sign(&k, &v), &dev, &keys, 0).unwrap();
    for (f, x) in [("product_id", json!("other")), ("device_binding", json!("00")), ("max_major_version", json!(0)), ("type", json!("activation-request")), ("expires_at", json!(5))] {
        let mut w = v.clone();
        w[f] = x;
        assert!(license::check(&sign(&k, &w), &dev, &keys, 10).is_err(), "{f}");
    }
    let mut e = sign(&k, &v);
    let mut b = B64.decode(&e.payload).unwrap();
    let at = b.iter().position(|c| *c == b'L').unwrap();
    b[at] = b'M';
    e.payload = B64.encode(b);
    assert!(license::check(&e, &dev, &keys, 0).unwrap_err().to_string().contains("signature"));
    assert!(license::check(&sign(&SigningKey::from_bytes(&[8; 32]), &v), &dev, &keys, 0).is_err());
    let mut u = sign(&k, &v);
    u.key_id = "other".into();
    assert!(license::check(&u, &dev, &keys, 0).unwrap_err().to_string().contains("unknown key"));
}

/// The same file is checked by the Worker's test suite.
#[test]
fn shared_test_vectors() {
    let v: Value = serde_json::from_str(include_str!("../../../../shared/license-spec/test-vectors.json")).unwrap();
    let raw: [u8; 32] = B64.decode(v["public_key"].as_str().unwrap()).unwrap().try_into().unwrap();
    let keys = vec![(v["key_id"].as_str().unwrap().to_string(), ed25519_dalek::VerifyingKey::from_bytes(&raw).unwrap())];
    for c in v["canonical"].as_array().unwrap() {
        assert_eq!(license::canonical(&c["value"]).unwrap(), c["text"].as_str().unwrap());
    }
    for c in v["envelopes"].as_array().unwrap() {
        let e: license::Envelope = serde_json::from_value(c["envelope"].clone()).unwrap();
        assert_eq!(license::open_envelope(&e, &keys).is_ok(), c["valid"].as_bool().unwrap(), "{}", c["name"]);
    }
}

#[test]
fn expired_evaluation_blocks_only_new_invoices() {
    let k = SigningKey::from_bytes(&[7; 32]);
    std::env::set_var("TILLVORA_TEST_LICENSE_KEYS", format!("test-1:{}", B64.encode(k.verifying_key().to_bytes())));
    let t = tempfile::tempdir().unwrap();
    let c = store(t.path(), true);
    sell(&c, 1);
    let old = (chrono::Utc::now() - chrono::Duration::days(15)).to_rfc3339();
    live(t.path()).execute("UPDATE application_settings SET value = ?1 WHERE key = 'installed_at'", [old]).unwrap();
    assert_eq!(c.invoke("license_status", json!({})).unwrap()["state"], "EXPIRED");
    let e = c.invoke("sale_finalize", json!({"client_request_id": "after-expiry", "items": [{"item_kind": "PRODUCT", "product_id": 2, "unit_id": 1, "qty_micro": 1_000_000}], "payments": [{"method": "CASH", "amount_cents": 50_000}]})).unwrap_err();
    assert_eq!(e.code(), "LICENSE");
    let p = c.invoke("backup_create", json!({})).unwrap()["backup_path"].clone();
    c.invoke("backup_verify", json!({"path": p})).unwrap();
    c.invoke("dashboard", json!({})).unwrap();
    c.invoke("report_export", json!({"kind": "stock", "format": "csv", "from": "2026-01-01", "to": "2026-01-02"})).unwrap();
    // Offline activation file
    let req = c.invoke("license_request", json!({"label": "Counter 1"})).unwrap();
    let r: Value = serde_json::from_slice(&B64.decode(req["payload"].as_str().unwrap()).unwrap()).unwrap();
    use sha2::Digest;
    let bind = hex::encode(sha2::Sha256::digest(format!("{}|{}", r["installation_id"].as_str().unwrap(), r["device_public_key"].as_str().unwrap())));
    let lic = sign(&k, &json!({"type": "license", "schema_version": 1, "product_id": "tillvora-pos", "max_major_version": 1, "device_binding": bind, "environment": "test", "license_id": "L1"}));
    let period = json!({"from": "2026-01-01", "to": "2026-01-07"});
    assert_eq!(c.invoke("insights", period.clone()).unwrap_err().code(), "LICENSE"); // the trial is over
    assert_eq!(c.invoke("license_install", json!({"body": serde_json::to_string(&lic).unwrap()})).unwrap()["state"], "ACTIVE");
    sell(&c, 2);
    // Standard keeps its dashboard, Professional opens the rest. The engine decides, not the screen.
    let mut plan = |edition: &str| {
        let v = json!({"type": "license", "schema_version": 1, "product_id": "tillvora-pos", "max_major_version": 1, "device_binding": bind, "environment": "test", "license_id": "L1", "edition": edition, "features": ["core"]});
        c.invoke("license_install", json!({"body": serde_json::to_string(&sign(&k, &v)).unwrap()})).unwrap();
        c.invoke("config", json!({})).unwrap()["pro"].as_bool().unwrap()
    };
    assert!(!plan("standard"));
    c.invoke("dashboard", json!({})).unwrap();
    for cmd in ["insights", "layout_save"] {
        assert_eq!(c.invoke(cmd, period.clone()).unwrap_err().code(), "LICENSE");
    }
    assert!(plan("professional"));
    c.invoke("insights", period).unwrap();
}

#[test]
fn printer_encoding() {
    use base64::engine::general_purpose::STANDARD;
    let mk = |l: &str| serde_json::from_value::<printing::Raster>(json!({"printer": "x", "language": l, "width": 16, "height": 300, "bits": STANDARD.encode(vec![0x80; 600]), "open_drawer": true, "label_mm": [30, 15, 2]})).unwrap();
    let e = printing::encode(&mk("ESCPOS")).unwrap();
    assert_eq!(&e[..10], &[0x1B, b'@', 0x1D, b'v', b'0', 0, 2, 0, 0, 1]);
    assert_eq!(&e[e.len() - 5..], &[0x1B, b'p', 0, 25, 250]);
    let l = printing::encode(&mk("TSPL")).unwrap();
    assert!(l.starts_with(b"SIZE 30 mm,15 mm\r\nGAP 2 mm") && l.ends_with(b"PRINT 1,1\r\n") && l.contains(&0x7F));
    let mut bad = mk("ESCPOS");
    bad.height = 299;
    assert!(printing::encode(&bad).is_err());
}
