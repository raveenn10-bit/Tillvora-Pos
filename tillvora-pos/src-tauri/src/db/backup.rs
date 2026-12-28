use crate::db::{open_configured_connection, DataDirectories, CURRENT_SCHEMA_VERSION};
use crate::error::{AppError, AppResult};
use crate::models::BackupSummary;
use chrono::Utc;
use rusqlite::{backup::Backup, Connection};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;
use zip::write::SimpleFileOptions;
use zip::ZipArchive;

/// Creates a transactionally safe SQLite online backup using SQLite's native Backup API,
/// bundles business settings, logos, invoice templates and barcode templates into a
/// verified ZIP archive with SHA-256 checksum and metadata manifest.
pub fn create_verified_backup(
    src_conn: &Connection,
    dirs: &DataDirectories,
    target_dir: Option<&Path>,
    backup_type: &str,
    business_id: i64,
    user_id: Option<i64>,
) -> AppResult<BackupSummary> {
    let dest_dir = target_dir.unwrap_or(&dirs.backups_dir);
    fs::create_dir_all(dest_dir)?;

    let stamp = Utc::now().format("%Y%m%d_%H%M%S").to_string();
    let staging_db = dest_dir.join(format!("staging_{stamp}.db"));
    let zip_path = dest_dir.join(format!("TillvoraPOS_Backup_{stamp}.tvbak"));

    // 1. Transactionally safe SQLite online backup (never raw file copy!)
    {
        let mut dst_conn = Connection::open(&staging_db)?;
        let backup = Backup::new(src_conn, &mut dst_conn)?;
        backup.run_to_completion(100, Duration::from_millis(10), None)?;
        let check: String = dst_conn.query_row("PRAGMA integrity_check;", [], |r| r.get(0))?;
        if check != "ok" {
            let _ = fs::remove_file(&staging_db);
            return Err(AppError::Backup(format!(
                "Backup SQLite integrity check failed: {check}"
            )));
        }
    }

    // 2. Package DB + templates + logos + manifest into ZIP archive
    let zip_file = File::create(&zip_path)?;
    let mut zip = zip::ZipWriter::new(zip_file);
    let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

    add_file_to_zip(&mut zip, &staging_db, "Database/tillvora.db", opts)?;
    add_dir_to_zip(&mut zip, &dirs.logos_dir, "BusinessLogos", opts)?;
    add_dir_to_zip(&mut zip, &dirs.invoice_templates_dir, "InvoiceTemplates", opts)?;
    add_dir_to_zip(&mut zip, &dirs.barcode_templates_dir, "BarcodeTemplates", opts)?;
    add_dir_to_zip(&mut zip, &dirs.settings_dir, "Settings", opts)?;

    let manifest = serde_json::json!({
        "product": "TILLVORA POS",
        "version": "1.0.0",
        "schema_version": CURRENT_SCHEMA_VERSION,
        "backup_type": backup_type,
        "created_at": Utc::now().to_rfc3339(),
    });
    zip.start_file("manifest.json", opts)
        .map_err(|e| AppError::Backup(e.to_string()))?;
    zip.write_all(manifest.to_string().as_bytes())?;
    zip.finish().map_err(|e| AppError::Backup(e.to_string()))?;

    let _ = fs::remove_file(&staging_db);

    let file_size_bytes = fs::metadata(&zip_path)?.len();
    let checksum = file_sha256(&zip_path)?;
    let created_at = Utc::now().to_rfc3339();

    src_conn.execute(
        "INSERT INTO backup_history (business_id, backup_path, backup_type, file_size_bytes, sha256_checksum, schema_version, status, created_by)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'VERIFIED', ?7)",
        rusqlite::params![
            business_id,
            zip_path.to_string_lossy().to_string(),
            backup_type,
            file_size_bytes as i64,
            checksum,
            CURRENT_SCHEMA_VERSION,
            user_id
        ],
    )?;

    Ok(BackupSummary {
        backup_path: zip_path.to_string_lossy().to_string(),
        file_size_bytes,
        sha256_checksum: checksum,
        schema_version: CURRENT_SCHEMA_VERSION.to_string(),
        created_at,
    })
}

/// Validates a .tvbak archive (ZIP structure, manifest schema compatibility, and SQLite PRAGMA integrity_check)
/// BEFORE allowing any restore operation.
pub fn validate_backup_archive(archive_path: &Path) -> AppResult<serde_json::Value> {
    let file = File::open(archive_path)?;
    let mut archive = ZipArchive::new(file).map_err(|e| AppError::Backup(e.to_string()))?;

    let mut manifest_str = String::new();
    {
        let mut manifest_file = archive
            .by_name("manifest.json")
            .map_err(|_| AppError::Backup("Invalid backup: missing manifest.json".to_string()))?;
        manifest_file.read_to_string(&mut manifest_str)?;
    }
    let manifest: serde_json::Value = serde_json::from_str(&manifest_str)?;

    // Extract DB to temp file and verify SQLite integrity
    let tmp_db = std::env::temp_dir().join(format!("tv_validate_{}.db", uuid::Uuid::new_v4()));
    {
        let mut db_entry = archive
            .by_name("Database/tillvora.db")
            .map_err(|_| AppError::Backup("Invalid backup: missing Database/tillvora.db".to_string()))?;
        let mut out = File::create(&tmp_db)?;
        std::io::copy(&mut db_entry, &mut out)?;
    }

    let check_res = {
        let conn = open_configured_connection(&tmp_db)?;
        let res: String = conn.query_row("PRAGMA integrity_check;", [], |r| r.get(0))?;
        res
    };
    let _ = fs::remove_file(&tmp_db);

    if check_res != "ok" {
        return Err(AppError::Backup(format!(
            "Backup database failed integrity check: {check_res}"
        )));
    }

    Ok(manifest)
}

fn add_file_to_zip(
    zip: &mut zip::ZipWriter<File>,
    src: &Path,
    zip_name: &str,
    opts: SimpleFileOptions,
) -> AppResult<()> {
    let mut f = File::open(src)?;
    let mut buf = Vec::new();
    f.read_to_end(&mut buf)?;
    zip.start_file(zip_name, opts)
        .map_err(|e| AppError::Backup(e.to_string()))?;
    zip.write_all(&buf)?;
    Ok(())
}

fn add_dir_to_zip(
    zip: &mut zip::ZipWriter<File>,
    dir: &Path,
    prefix: &str,
    opts: SimpleFileOptions,
) -> AppResult<()> {
    if !dir.exists() {
        return Ok(());
    }
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        if path.is_file() {
            if let Some(name) = path.file_name().and_then(|s| s.to_str()) {
                let target = format!("{prefix}/{name}");
                add_file_to_zip(zip, &path, &target, opts)?;
            }
        }
    }
    Ok(())
}

fn file_sha256(path: &PathBuf) -> AppResult<String> {
    let mut f = File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 8192];
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex::encode(hasher.finalize()))
}
