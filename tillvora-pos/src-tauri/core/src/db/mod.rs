pub mod backup;
pub mod crypt;

use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OpenFlags};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};

pub const CURRENT_SCHEMA_VERSION: &str = "004_integrity_and_operations";

pub const MIGRATIONS: [(&str, &str, &str); 3] = [
    ("001_initial_schema", "Initial normalized TILLVORA POS schema", include_str!("../../migrations/001_initial_schema.sql")),
    ("002_seed_defaults", "Default roles, permissions, units and business profiles", include_str!("../../migrations/002_seed_defaults.sql")),
    ("004_integrity_and_operations", "Financial integrity, authorisation and operations", include_str!("../../migrations/004_integrity_and_operations.sql")),
];
pub const DEMO_SQL: &str = include_str!("../../migrations/003_demo_profiles_optional.sql");

#[derive(Debug, Clone)]
pub struct DataDirectories {
    pub root: PathBuf,
    pub database_dir: PathBuf,
    pub database_path: PathBuf,
    pub backups_dir: PathBuf,
    pub logos_dir: PathBuf,
    pub invoice_templates_dir: PathBuf,
    pub barcode_templates_dir: PathBuf,
    pub reports_dir: PathBuf,
    pub documents_dir: PathBuf,
    pub settings_dir: PathBuf,
    pub logs_dir: PathBuf,
    /// Device key and licence. Never part of a backup: they belong to the machine, not the business.
    pub device_dir: PathBuf,
}

/// Folders carried inside a backup next to the database.
pub const ASSET_DIRS: [&str; 5] = ["BusinessLogos", "InvoiceTemplates", "BarcodeTemplates", "Settings", "Documents"];

fn writable(dir: &Path) -> bool {
    if fs::create_dir_all(dir).is_err() {
        return false;
    }
    let probe = dir.join(format!(".write-test-{}", std::process::id()));
    let ok = fs::write(&probe, b"ok").is_ok();
    let _ = fs::remove_file(probe);
    ok
}

impl DataDirectories {
    /// C:\ProgramData\TillvoraPOS, or the user's LOCALAPPDATA when the shared folder is not writable.
    pub fn resolve() -> AppResult<Self> {
        if let Ok(custom) = std::env::var("TILLVORA_DATA_DIR") {
            return Self::at(Path::new(&custom));
        }
        if cfg!(target_os = "windows") {
            let shared = PathBuf::from(std::env::var("PROGRAMDATA").unwrap_or_else(|_| r"C:\ProgramData".into())).join("TillvoraPOS");
            let local = std::env::var("LOCALAPPDATA").map(|p| PathBuf::from(p).join("TillvoraPOS"));
            // An existing shared database must never be silently replaced by an empty per-user one.
            if shared.join("Database").join("tillvora.db").exists() && !writable(&shared.join("Database")) {
                return Err(AppError::Io(std::io::Error::new(
                    std::io::ErrorKind::PermissionDenied,
                    format!("The store database in {} is not writable by this Windows user", shared.display()),
                )));
            }
            return match local {
                Ok(l) if !writable(&shared) => Self::at(&l),
                _ => Self::at(&shared),
            };
        }
        let home = std::env::var("HOME").map(PathBuf::from).unwrap_or_else(|_| std::env::temp_dir());
        Self::at(&home.join(".tillvora-pos"))
    }

    pub fn at(root: &Path) -> AppResult<Self> {
        let d = |n: &str| root.join(n);
        let dirs = Self {
            root: root.to_path_buf(),
            database_dir: d("Database"),
            database_path: d("Database").join("tillvora.db"),
            backups_dir: d("Backups"),
            logos_dir: d("BusinessLogos"),
            invoice_templates_dir: d("InvoiceTemplates"),
            barcode_templates_dir: d("BarcodeTemplates"),
            reports_dir: d("Reports"),
            documents_dir: d("Documents"),
            settings_dir: d("Settings"),
            logs_dir: d("Logs"),
            device_dir: d("Device"),
        };
        for p in [&dirs.root, &dirs.database_dir, &dirs.backups_dir, &dirs.logos_dir, &dirs.invoice_templates_dir, &dirs.barcode_templates_dir, &dirs.reports_dir, &dirs.documents_dir, &dirs.settings_dir, &dirs.logs_dir, &dirs.device_dir] {
            fs::create_dir_all(p)?;
        }
        Ok(dirs)
    }
}

fn raw(path: &Path) -> AppResult<Connection> {
    Ok(Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_CREATE | OpenFlags::SQLITE_OPEN_FULL_MUTEX)?)
}
/// A plain database file: a backup being checked, or the store of version 1.2 and older.
pub fn open_configured_connection(path: &Path) -> AppResult<Connection> {
    let conn = raw(path)?;
    configure(&conn)?;
    Ok(conn)
}
fn configure(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        "PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;
         PRAGMA busy_timeout = 5000; PRAGMA temp_store = MEMORY; PRAGMA trusted_schema = OFF;",
    )?;
    conn.set_prepared_statement_cache_capacity(128);
    Ok(())
}

/// Checksums ignore CR so a Windows checkout and a Linux checkout agree.
fn checksum(sql: &str) -> String {
    hex::encode(Sha256::digest(sql.replace('\r', "").as_bytes()))
}

fn applied(conn: &Connection) -> AppResult<Vec<(String, String)>> {
    let exists: i64 = conn.query_row("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='schema_migrations'", [], |r| r.get(0))?;
    if exists == 0 {
        return Ok(vec![]);
    }
    let mut s = conn.prepare("SELECT version, checksum FROM schema_migrations")?;
    let v = s.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<Result<Vec<_>, _>>()?;
    Ok(v)
}

/// True when an existing store database would be changed by run_migrations.
pub fn needs_upgrade(conn: &Connection) -> AppResult<bool> {
    let a = applied(conn)?;
    Ok(!a.is_empty() && MIGRATIONS.iter().any(|(v, _, _)| !a.iter().any(|(x, _)| x == v)))
}

/// Applies each pending migration in its own transaction and verifies the recorded ones have not been altered.
pub fn run_migrations(conn: &mut Connection) -> AppResult<()> {
    let done = applied(conn)?;
    for (v, _) in &done {
        if !MIGRATIONS.iter().any(|(m, _, _)| m == v) {
            return Err(AppError::Backup(format!("This database was created by a newer TILLVORA POS (schema {v}). Update the application first.")));
        }
    }
    for (version, desc, sql) in MIGRATIONS {
        let sum = checksum(sql);
        if let Some((_, recorded)) = done.iter().find(|(v, _)| v == version) {
            if *recorded != sum {
                return Err(AppError::Backup(format!("Migration {version} does not match the recorded checksum")));
            }
            continue;
        }
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        let broken: i64 = tx.query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |r| r.get(0))?;
        if broken > 0 {
            return Err(AppError::Backup(format!("Migration {version} left {broken} broken references and was rolled back")));
        }
        tx.execute("INSERT INTO schema_migrations (version, description, checksum) VALUES (?1, ?2, ?3)", [version, desc, &sum])?;
        tx.commit()?;
    }
    let ok: String = conn.query_row("PRAGMA quick_check", [], |r| r.get(0))?;
    if ok != "ok" {
        return Err(AppError::Backup(format!("Database integrity check failed: {ok}")));
    }
    Ok(())
}
