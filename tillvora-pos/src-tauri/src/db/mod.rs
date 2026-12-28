pub mod backup;

use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OpenFlags};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub const CURRENT_SCHEMA_VERSION: &str = "002_seed_defaults";

const MIGRATION_001_SQL: &str = include_str!("../../migrations/001_initial_schema.sql");
const MIGRATION_002_SQL: &str = include_str!("../../migrations/002_seed_defaults.sql");
pub const MIGRATION_003_DEMO_SQL: &str =
    include_str!("../../migrations/003_demo_profiles_optional.sql");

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
}

impl DataDirectories {
    /// Resolves the authoritative Windows shared-machine storage directory:
    /// C:\ProgramData\TillvoraPOS\ (with safe per-user fallback if not writable).
    pub fn resolve() -> AppResult<Self> {
        let root = if cfg!(target_os = "windows") {
            let program_data =
                std::env::var("PROGRAMDATA").unwrap_or_else(|_| r"C:\ProgramData".to_string());
            let shared = PathBuf::from(program_data).join("TillvoraPOS");
            if fs::create_dir_all(&shared).is_ok() {
                shared
            } else {
                let local_app = std::env::var("LOCALAPPDATA")
                    .map(PathBuf::from)
                    .unwrap_or_else(|_| PathBuf::from("."));
                local_app.join("TillvoraPOS")
            }
        } else {
            let home = std::env::var("HOME")
                .map(PathBuf::from)
                .unwrap_or_else(|_| PathBuf::from("/tmp"));
            home.join(".tillvora-pos")
        };

        let dirs = Self {
            database_dir: root.join("Database"),
            database_path: root.join("Database").join("tillvora.db"),
            backups_dir: root.join("Backups"),
            logos_dir: root.join("BusinessLogos"),
            invoice_templates_dir: root.join("InvoiceTemplates"),
            barcode_templates_dir: root.join("BarcodeTemplates"),
            reports_dir: root.join("Reports"),
            documents_dir: root.join("Documents"),
            settings_dir: root.join("Settings"),
            logs_dir: root.join("Logs"),
            root,
        };

        for dir in [
            &dirs.root,
            &dirs.database_dir,
            &dirs.backups_dir,
            &dirs.logos_dir,
            &dirs.invoice_templates_dir,
            &dirs.barcode_templates_dir,
            &dirs.reports_dir,
            &dirs.documents_dir,
            &dirs.settings_dir,
            &dirs.logs_dir,
        ] {
            fs::create_dir_all(dir)?;
        }

        Ok(dirs)
    }
}

pub struct DbState {
    pub conn: Mutex<Connection>,
    pub dirs: DataDirectories,
}

impl DbState {
    pub fn initialize() -> AppResult<Self> {
        let dirs = DataDirectories::resolve()?;
        let conn = open_configured_connection(&dirs.database_path)?;
        run_migrations(&conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
            dirs,
        })
    }
}

pub fn open_configured_connection(path: &Path) -> AppResult<Connection> {
    let conn = Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_WRITE
            | OpenFlags::SQLITE_OPEN_CREATE
            | OpenFlags::SQLITE_OPEN_FULL_MUTEX,
    )?;
    conn.execute_batch(
        "PRAGMA foreign_keys = ON;
         PRAGMA journal_mode = WAL;
         PRAGMA synchronous = FULL;
         PRAGMA busy_timeout = 5000;
         PRAGMA temp_store = MEMORY;",
    )?;
    Ok(conn)
}

fn sha256_hex(content: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(content.as_bytes());
    hex::encode(hasher.finalize())
}

pub fn run_migrations(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version TEXT PRIMARY KEY,
            description TEXT NOT NULL,
            checksum TEXT NOT NULL,
            applied_at TEXT NOT NULL DEFAULT (datetime('now'))
        );",
    )?;

    let migrations = [
        ("001_initial_schema", "Initial normalized TILLVORA POS schema", MIGRATION_001_SQL),
        ("002_seed_defaults", "Default roles, permissions, units and 13 business profiles", MIGRATION_002_SQL),
    ];

    for (version, desc, sql) in migrations {
        let already_applied: bool = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = ?1)",
                [version],
                |row| row.get(0),
            )
            .unwrap_or(false);

        if !already_applied {
            conn.execute_batch(sql)?;
            conn.execute(
                "INSERT INTO schema_migrations (version, description, checksum) VALUES (?1, ?2, ?3)",
                [version, desc, &sha256_hex(sql)],
            )?;
        }
    }

    // Verify database integrity on startup
    let integrity: String = conn.query_row("PRAGMA quick_check;", [], |r| r.get(0))?;
    if integrity != "ok" {
        return Err(AppError::Database(rusqlite::Error::InvalidQuery));
    }

    Ok(())
}
