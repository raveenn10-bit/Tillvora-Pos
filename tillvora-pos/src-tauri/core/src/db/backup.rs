//! Verified backups (.tvbak) and staged, reversible restore.
use super::*;
use crate::error::{AppError, AppResult};
use crate::util::{setting, setting_i64};
use chacha20poly1305::{aead::Aead, KeyInit, XChaCha20Poly1305, XNonce};
use rand::RngCore;
use rusqlite::params;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::io::{Cursor, Read, Write};
use zip::{write::SimpleFileOptions, ZipArchive, ZipWriter};

const PRODUCT: &str = "TILLVORA POS";
const MAGIC: &[u8; 8] = b"TVBENC01";
const MAX_ARCHIVE: u64 = 2 << 30;
const MAX_TOTAL: u64 = 4 << 30;
const MAX_ASSET: u64 = 50 << 20;
const MAX_ENTRIES: usize = 5_000;

fn err<T>(m: impl Into<String>) -> AppResult<T> {
    Err(AppError::Backup(m.into()))
}
fn sha(b: &[u8]) -> String {
    hex::encode(Sha256::digest(b))
}

fn walk(dir: &Path, prefix: &str, out: &mut Vec<(String, PathBuf)>) -> AppResult<()> {
    if !dir.exists() {
        return Ok(());
    }
    for e in fs::read_dir(dir)? {
        let e = e?;
        let (t, name) = (e.file_type()?, format!("{prefix}/{}", e.file_name().to_string_lossy()));
        if t.is_dir() {
            walk(&e.path(), &name, out)?;
        } else if t.is_file() {
            out.push((name, e.path()));
        }
    }
    Ok(())
}

fn key(pass: &str, salt: &[u8]) -> AppResult<[u8; 32]> {
    let mut k = [0u8; 32];
    argon2::Argon2::new(argon2::Algorithm::Argon2id, argon2::Version::V0x13, argon2::Params::new(65_536, 3, 1, None).expect("params"))
        .hash_password_into(pass.as_bytes(), salt, &mut k)
        .map_err(|e| AppError::Backup(e.to_string()))?;
    Ok(k)
}

fn protect(data: &[u8], p: &str) -> AppResult<Vec<u8>> {
    if p.chars().count() < 8 {
        return err("Use a backup password of at least 8 characters");
    }
    let (mut salt, mut nonce) = ([0u8; 16], [0u8; 24]);
    rand::rngs::OsRng.fill_bytes(&mut salt);
    rand::rngs::OsRng.fill_bytes(&mut nonce);
    let c = XChaCha20Poly1305::new((&key(p, &salt)?).into()).encrypt(XNonce::from_slice(&nonce), data).map_err(|_| AppError::Backup("Encryption failed".into()))?;
    Ok([MAGIC.as_slice(), &salt, &nonce, &c].concat())
}
fn write_checked(dest: &Path, tag: &str, data: &[u8]) -> AppResult<PathBuf> {
    let path = dest.join(format!("TillvoraPOS_{tag}.tvbak"));
    let part = path.with_extension("part");
    {
        let mut f = fs::File::create(&part)?;
        f.write_all(data)?;
        f.sync_all()?;
    }
    fs::rename(&part, &path)?;
    // Read the file back from the destination: a failing USB stick is found now, not on the day it is needed.
    if sha(&fs::read(&path)?) != sha(data) {
        let _ = fs::remove_file(&path);
        return err("The backup could not be read back correctly from the destination drive");
    }
    Ok(path)
}
/// Adds the password to the open backups already in the program's own folder. Each is replaced only by a checked copy.
pub fn protect_old(conn: &Connection, dirs: &DataDirectories, p: &str) -> AppResult<usize> {
    let mut n = 0;
    for e in fs::read_dir(&dirs.backups_dir)?.flatten() {
        let f = e.path();
        if f.extension().is_none_or(|x| x != "tvbak") || is_encrypted(&f) {
            continue;
        }
        let data = protect(&fs::read(&f)?, p)?;
        let part = f.with_extension("part");
        fs::write(&part, &data)?;
        if fs::read(&part)? != data {
            let _ = fs::remove_file(&part);
            return err("A backup could not be read back correctly");
        }
        fs::rename(&part, &f)?;
        conn.execute("UPDATE backup_history SET is_encrypted = 1, sha256_checksum = ?1, file_size_bytes = ?2 WHERE backup_path = ?3", params![sha(&data), data.len() as i64, f.to_string_lossy()])?;
        n += 1;
    }
    Ok(n)
}

/// Writes one archive: consistent database copy, every asset, and a manifest with a digest per file.
pub fn create(conn: &Connection, dirs: &DataDirectories, target: Option<&Path>, kind: &str, user: Option<i64>, passphrase: Option<&str>) -> AppResult<Value> {
    let dest = target.unwrap_or(&dirs.backups_dir);
    fs::create_dir_all(dest)?;
    let tag = format!("{}_{}", chrono::Utc::now().format("%Y%m%d_%H%M%S"), &uuid::Uuid::new_v4().simple().to_string()[..6]);
    // Without a password of its own, a backup gets the one set for automatic backups
    let own = passphrase.is_none().then(|| crypt::backup_password(dirs)).flatten();
    let passphrase = passphrase.or(own.as_deref());
    let made = (|| -> AppResult<Vec<u8>> {
        let store: Option<String> = conn.query_row("SELECT store_name FROM businesses LIMIT 1", [], |r| r.get(0)).ok();
        let mut db = Some(crypt::plain_bytes(conn)?);
        let mut files = vec![("Database/tillvora.db".to_string(), PathBuf::new())];
        for d in ASSET_DIRS {
            walk(&dirs.root.join(d), d, &mut files)?;
        }
        let mut z = ZipWriter::new(Cursor::new(Vec::new()));
        let o = SimpleFileOptions::default().large_file(true);
        let e = |e: zip::result::ZipError| AppError::Backup(e.to_string());
        let mut list = vec![];
        for (name, p) in &files {
            let b = match db.take() { Some(b) => b, None => fs::read(p)? }; // the database comes first
            list.push(json!({ "path": name, "size": b.len(), "sha256": sha(&b) }));
            z.start_file(name.as_str(), o).map_err(e)?;
            z.write_all(&b)?;
        }
        let m = json!({ "product": PRODUCT, "format": 2, "app_version": env!("CARGO_PKG_VERSION"), "schema_version": CURRENT_SCHEMA_VERSION, "backup_type": kind, "created_at": chrono::Utc::now().to_rfc3339(), "store_name": store, "files": list });
        z.start_file("manifest.json", o).map_err(e)?;
        z.write_all(m.to_string().as_bytes())?;
        Ok(z.finish().map_err(e)?.into_inner())
    })();
    let mut data = made?;
    if let Some(p) = passphrase {
        data = protect(&data, p)?;
    }
    let path = write_checked(dest, &tag, &data)?;
    let sum = sha(&data);
    let biz: Option<i64> = conn.query_row("SELECT id FROM businesses LIMIT 1", [], |r| r.get(0)).ok();
    if let Some(b) = biz {
        conn.execute("INSERT INTO backup_history (business_id, backup_path, backup_type, file_size_bytes, sha256_checksum, schema_version, is_encrypted, status, created_by) VALUES (?1,?2,?3,?4,?5,?6,?7,'VERIFIED',?8)", params![b, path.to_string_lossy(), kind, data.len() as i64, sum, CURRENT_SCHEMA_VERSION, passphrase.is_some() as i64, user])?;
    }
    Ok(json!({ "backup_path": path, "file_size_bytes": data.len(), "sha256_checksum": sum, "encrypted": passphrase.is_some() }))
}

pub fn is_encrypted(p: &Path) -> bool {
    let mut b = [0u8; 8];
    fs::File::open(p).and_then(|mut f| f.read_exact(&mut b)).is_ok() && &b == MAGIC
}

fn safe_name(n: &str) -> bool {
    n == "Database/tillvora.db"
        || (n.len() < 300
            && !n.contains(['\\', ':', '\0'])
            && n.split('/').all(|s| !s.is_empty() && s != "." && s != "..")
            && ASSET_DIRS.iter().any(|d| n.starts_with(&format!("{d}/"))))
}

/// Unpacks into `stage` after checking product, version, every name, size and digest. Nothing live is touched.
fn unpack(archive: &Path, passphrase: Option<&str>, stage: &Path) -> AppResult<Value> {
    if fs::metadata(archive).map_err(|_| AppError::Backup("The backup file could not be opened".into()))?.len() > MAX_ARCHIVE {
        return err("The backup file is too large");
    }
    let mut data = fs::read(archive)?;
    if data.starts_with(MAGIC) {
        let p = passphrase.filter(|p| !p.is_empty()).ok_or_else(|| AppError::Backup("This backup is protected. Enter its password.".into()))?;
        if data.len() < 48 {
            return err("The backup file is damaged");
        }
        data = XChaCha20Poly1305::new((&key(p, &data[8..24])?).into()).decrypt(XNonce::from_slice(&data[24..48]), &data[48..]).map_err(|_| AppError::Backup("Wrong backup password, or the file is damaged".into()))?;
    }
    let mut z = ZipArchive::new(Cursor::new(data)).map_err(|_| AppError::Backup("This is not a TILLVORA backup file".into()))?;
    if z.len() > MAX_ENTRIES {
        return err("The backup contains too many files");
    }
    let mut text = String::new();
    z.by_name("manifest.json").map_err(|_| AppError::Backup("The backup has no manifest".into()))?.take(5_000_000).read_to_string(&mut text)?;
    let m: Value = serde_json::from_str(&text)?;
    if m["product"] != PRODUCT {
        return err("This backup belongs to a different product");
    }
    let schema = m["schema_version"].as_str().unwrap_or("");
    if !MIGRATIONS.iter().any(|(v, _, _)| *v == schema) {
        return err("This backup was made by a newer version of TILLVORA POS. Update the application first.");
    }
    let listed = m["files"].as_array().cloned();
    let (mut seen, mut total) = (HashSet::new(), 0u64);
    for i in 0..z.len() {
        let f = z.by_index(i).map_err(|e| AppError::Backup(e.to_string()))?;
        let name = f.name().map_err(|_| AppError::Backup("This backup file is damaged".into()))?.to_string();
        if name == "manifest.json" {
            continue;
        }
        if !safe_name(&name) || f.is_dir() || !seen.insert(name.to_lowercase()) {
            return err(format!("The backup contains an unexpected file: {name}"));
        }
        let cap = if name == "Database/tillvora.db" { MAX_TOTAL } else { MAX_ASSET };
        // The size in the header is not trusted; reading stops at the limit whatever it says.
        let mut b = Vec::new();
        f.take(cap + 1).read_to_end(&mut b)?;
        total += b.len() as u64;
        if b.len() as u64 > cap || total > MAX_TOTAL {
            return err("The backup expands to more than the allowed size");
        }
        if let Some(l) = &listed {
            let want = l.iter().find(|x| x["path"] == name.as_str());
            if want.is_none_or(|w| w["sha256"] != sha(&b).as_str()) {
                return err(format!("{name} does not match the backup manifest"));
            }
        }
        let to = stage.join(&name);
        fs::create_dir_all(to.parent().unwrap())?;
        fs::write(to, b)?;
    }
    if let Some(l) = &listed {
        if l.len() != seen.len() {
            return err("The backup is missing files listed in its manifest");
        }
    }
    if !seen.contains("database/tillvora.db") {
        return err("The backup does not contain a database");
    }
    Ok(m)
}

fn probe(db: &Path) -> AppResult<Value> {
    let mut c = open_configured_connection(db).map_err(|_| AppError::Backup("The database inside the backup cannot be opened".into()))?;
    let ok: String = c.query_row("PRAGMA integrity_check", [], |r| r.get(0)).map_err(|_| AppError::Backup("The database inside the backup is damaged".into()))?;
    if ok != "ok" {
        return err(format!("The database inside the backup is damaged: {ok}"));
    }
    // Bring an older backup up to date while it is still only a staged copy.
    run_migrations(&mut c)?;
    let n = |s: &str| c.query_row(s, [], |r| r.get::<_, i64>(0));
    if n("SELECT COUNT(*) FROM pragma_foreign_key_check")? > 0 {
        return err("The database inside the backup has broken references");
    }
    if n("SELECT COUNT(*) FROM businesses")? != 1 || n("SELECT COUNT(*) FROM users WHERE is_active = 1")? == 0 {
        return err("The backup does not contain a usable store");
    }
    let info = json!({ "store_name": c.query_row("SELECT store_name FROM businesses", [], |r| r.get::<_, String>(0))?, "sales": n("SELECT COUNT(*) FROM sales")?, "products": n("SELECT COUNT(*) FROM products")?, "customers": n("SELECT COUNT(*) FROM customers")?, "last_sale": c.query_row("SELECT MAX(created_at) FROM sales", [], |r| r.get::<_, Option<String>>(0))? });
    c.execute_batch("PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;")?;
    Ok(info)
}

fn stage_dir(d: &DataDirectories) -> PathBuf {
    d.root.join(format!("restore-stage-{}", uuid::Uuid::new_v4().simple()))
}

pub fn verify(dirs: &DataDirectories, archive: &Path, pass: Option<&str>) -> AppResult<Value> {
    let s = stage_dir(dirs);
    let r = unpack(archive, pass, &s).and_then(|mut m| {
        m["contents"] = probe(&s.join("Database/tillvora.db"))?;
        m["file_count"] = m["files"].as_array().map_or(0, Vec::len).into();
        m.as_object_mut().unwrap().remove("files");
        Ok(m)
    });
    let _ = fs::remove_dir_all(&s);
    r
}

/// Replaces the store with a backup. Order: verify and migrate a staged copy, take a safety backup, swap by rename,
/// reopen. Any failure after the swap begins puts the previous files back.
pub fn restore(conn: &mut Connection, dirs: &DataDirectories, archive: &Path, pass: Option<&str>, user: Option<i64>) -> AppResult<Value> {
    let s = stage_dir(dirs);
    let checked = unpack(archive, pass, &s).and_then(|m| Ok((m, probe(&s.join("Database/tillvora.db"))?)));
    let (m, info) = match checked {
        Ok(x) => x,
        Err(e) => {
            let _ = fs::remove_dir_all(&s);
            return Err(e);
        }
    };
    let sealed = s.join("Database/sealed.db");
    if let Err(e) = crypt::encrypt_file(dirs, &s.join("Database/tillvora.db"), &sealed) {
        let _ = fs::remove_dir_all(&s);
        return Err(e);
    }
    let had_store = conn.query_row("SELECT COUNT(*) FROM businesses", [], |r| r.get::<_, i64>(0))? > 0;
    let safety = if had_store { Some(create(conn, dirs, None, "PRE_RESTORE_SAFETY", user, None)?) } else { None };
    let old = dirs.root.join(format!("restore-previous-{}", uuid::Uuid::new_v4().simple()));
    fs::create_dir_all(&old)?;
    conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")?;
    // Release the live file (Windows refuses to rename an open database)
    drop(std::mem::replace(conn, Connection::open_in_memory()?));
    let live = &dirs.database_path;
    let side = |x: &str| PathBuf::from(format!("{}{x}", live.display()));
    let swap = (|| -> AppResult<Connection> {
        fs::rename(live, old.join("tillvora.db"))?;
        for x in ["-wal", "-shm"] {
            if side(x).exists() {
                fs::rename(side(x), old.join(format!("tillvora.db{x}")))?;
            }
        }
        fs::rename(&sealed, live)?;
        for d in ASSET_DIRS {
            let (cur, new) = (dirs.root.join(d), s.join(d));
            if cur.exists() {
                fs::rename(&cur, old.join(d))?;
            }
            if new.exists() { fs::rename(&new, &cur)? } else { fs::create_dir_all(&cur)? }
        }
        let mut c = crypt::open_live(dirs)?;
        run_migrations(&mut c)?;
        Ok(c)
    })();
    let result = match swap {
        Ok(c) => {
            *conn = c;
            let biz: i64 = conn.query_row("SELECT id FROM businesses LIMIT 1", [], |r| r.get(0))?;
            crate::util::audit(conn, biz, None, "BACKUP_RESTORED", "backup", archive.display(), None, Some(&json!({ "created_at": m["created_at"], "safety": safety })))?;
            // The history of the machine's own backup files continues after the restore
            if let Some(x) = &safety {
                conn.execute("INSERT INTO backup_history (business_id, backup_path, backup_type, file_size_bytes, sha256_checksum, schema_version, status) VALUES (?1,?2,'PRE_RESTORE_SAFETY',?3,?4,?5,'VERIFIED')", params![biz, x["backup_path"].as_str(), x["file_size_bytes"].as_i64(), x["sha256_checksum"].as_str(), CURRENT_SCHEMA_VERSION])?;
            }
            let _ = fs::remove_dir_all(&old);
            Ok(json!({ "restored": info, "safety_backup": safety }))
        }
        Err(e) => {
            for x in ["", "-wal", "-shm"] {
                let kept = old.join(format!("tillvora.db{x}"));
                if x.is_empty() && kept.exists() || !x.is_empty() {
                    let _ = fs::remove_file(side(x));
                }
                if kept.exists() {
                    let _ = fs::rename(kept, side(x));
                }
            }
            for d in ASSET_DIRS {
                if old.join(d).exists() {
                    let _ = fs::remove_dir_all(dirs.root.join(d));
                    let _ = fs::rename(old.join(d), dirs.root.join(d));
                }
            }
            *conn = crypt::open_live(dirs)?;
            err(format!("Restore stopped and your previous data was put back: {e}"))
        }
    };
    let _ = fs::remove_dir_all(&s);
    result
}

/// Daily automatic backup (first opportunity of each day), copy to the external drive when present, then retention.
pub fn scheduled(conn: &Connection, dirs: &DataDirectories, kind: &str) -> AppResult<Option<Value>> {
    let on = if kind == "AUTO_EXIT" { "backup_on_exit" } else { "backup_daily" };
    if setting_i64(conn, on, 1) == 0 || conn.query_row("SELECT COUNT(*) FROM businesses", [], |r| r.get::<_, i64>(0))? == 0 {
        return Ok(None);
    }
    if kind == "SCHEDULED" {
        let last: Option<String> = conn.query_row("SELECT MAX(created_at) FROM backup_history WHERE backup_type = 'SCHEDULED' AND status = 'VERIFIED'", [], |r| r.get(0))?;
        if last.is_some_and(|l| crate::util::local_date(conn, &l) == crate::util::today(conn)) {
            return Ok(None);
        }
    }
    let mut r = create(conn, dirs, None, kind, None, None)?;
    if let Some(x) = setting(conn, "backup_external_dir").filter(|x| !x.is_empty()) {
        let copy = Path::new(&x).join(Path::new(r["backup_path"].as_str().unwrap()).file_name().unwrap());
        let done = Path::new(&x).is_dir() && fs::copy(r["backup_path"].as_str().unwrap(), &copy).is_ok() && fs::read(&copy).is_ok_and(|b| sha(&b) == r["sha256_checksum"].as_str().unwrap_or(""));
        r["external_copy"] = done.into();
        crate::util::set_setting(conn, "backup_external_last", if done { "OK" } else { "FAILED" })?;
    }
    prune(conn, dirs)?;
    Ok(Some(r))
}

/// Removes only automatic backups this program recorded, inside its own folder, and always keeps the newest seven.
pub fn prune(conn: &Connection, dirs: &DataDirectories) -> AppResult<usize> {
    let days = setting_i64(conn, "backup_retention_days", 30);
    let mut s = conn.prepare("SELECT backup_path FROM (SELECT backup_path, created_at, ROW_NUMBER() OVER (ORDER BY id DESC) AS n FROM backup_history WHERE backup_type IN ('SCHEDULED','AUTO_EXIT')) WHERE n > 7 AND created_at < datetime('now', ?1)")?;
    let list: Vec<String> = s.query_map([format!("-{days} days")], |r| r.get(0))?.collect::<Result<_, _>>()?;
    let mut n = 0;
    for p in list {
        let p = PathBuf::from(p);
        if p.parent() == Some(dirs.backups_dir.as_path()) && p.extension().is_some_and(|e| e == "tvbak") && p.exists() && fs::remove_file(&p).is_ok() {
            n += 1;
        }
    }
    Ok(n)
}
