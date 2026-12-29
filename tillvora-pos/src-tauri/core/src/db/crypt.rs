//! The store database is encrypted on disk (SQLCipher, AES-256). Its random key is sealed by Windows for this computer,
//! so a copied file or a removed disk shows nothing. Backups do not depend on this key: they open on any computer.
use super::*;
use crate::license::{seal, unseal};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use rand::RngCore;
use std::io::{Read, Write};

pub struct Key(String);
impl Key {
    /// A raw key, so opening the store needs no slow password step.
    fn pragma(&self) -> String {
        format!("PRAGMA key = \"x'{}'\";", self.0)
    }
}

fn save(path: &Path, data: &[u8]) -> AppResult<()> {
    let part = path.with_extension("part");
    let mut f = fs::File::create(&part)?;
    f.write_all(data)?;
    f.sync_all()?;
    drop(f);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&part, fs::Permissions::from_mode(0o600))?;
    }
    fs::rename(part, path)?;
    Ok(())
}
/// Two copies: one deleted or damaged file must not cost the shop its data.
fn key_files(d: &DataDirectories) -> [PathBuf; 2] {
    [d.device_dir.join("store.key"), d.database_dir.join("store.key")]
}
fn read_key(p: &Path) -> Option<Vec<u8>> {
    unseal(&B64.decode(fs::read_to_string(p).ok()?.trim()).ok()?).ok().filter(|k| k.len() == 32)
}
fn load(d: &DataDirectories) -> Option<Key> {
    let files = key_files(d);
    let k = files.iter().find_map(|p| read_key(p))?;
    for p in &files {
        if read_key(p).is_none() {
            let _ = seal(&k).and_then(|s| save(p, B64.encode(s).as_bytes()));
        }
    }
    Some(Key(hex::encode(k)))
}
fn make(d: &DataDirectories) -> AppResult<Key> {
    let mut k = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut k);
    let sealed = B64.encode(seal(&k)?);
    for p in key_files(d) {
        save(&p, sealed.as_bytes())?;
        // Read back through Windows before anything is encrypted with it
        if read_key(&p).as_deref() != Some(&k) {
            return Err(AppError::Backup("The store key could not be saved on this computer".into()));
        }
    }
    Ok(Key(hex::encode(k)))
}
fn is_plain(p: &Path) -> bool {
    let mut b = [0u8; 16];
    fs::File::open(p).and_then(|mut f| f.read_exact(&mut b)).is_ok() && &b == b"SQLite format 3\0"
}
fn exists(p: &Path) -> bool {
    fs::metadata(p).is_ok_and(|m| m.len() > 0)
}
fn beside(d: &DataDirectories, x: &str) -> PathBuf {
    d.database_dir.join(format!("tillvora.db{x}"))
}
fn open_with(path: &Path, key: &Key) -> AppResult<Connection> {
    let c = raw(path)?;
    c.execute_batch(&key.pragma())?;
    // The first read is what proves the key
    c.query_row("SELECT COUNT(*) FROM sqlite_master", [], |r| r.get::<_, i64>(0)).map_err(|_| locked())?;
    configure(&c)?;
    Ok(c)
}
fn locked() -> AppError {
    AppError::Backup("The store database is locked to another computer or another Windows installation, or its key file is missing. To continue here: rename the folder C:\\ProgramData\\TillvoraPOS\\Database, start TILLVORA POS and choose Restore with your latest backup file (.tvbak). Do not delete anything.".into())
}

/// The store on this computer. Creates it encrypted, or opens it.
pub fn open_live(d: &DataDirectories) -> AppResult<Connection> {
    if !exists(&d.database_path) {
        // A key left from an earlier, removed database is still good
        let k = match load(d) { Some(k) => k, None => make(d)? };
        return open_with(&d.database_path, &k);
    }
    if is_plain(&d.database_path) {
        return open_configured_connection(&d.database_path);
    }
    open_with(&d.database_path, &load(d).ok_or_else(locked)?)
}

pub fn is_encrypted(d: &DataDirectories) -> bool {
    exists(&d.database_path) && !is_plain(&d.database_path)
}

fn counts(c: &Connection, schema: &str) -> AppResult<Vec<(String, i64)>> {
    let mut s = c.prepare(&format!("SELECT name FROM {schema}.sqlite_master WHERE type = 'table' ORDER BY name"))?;
    let names: Vec<String> = s.query_map([], |r| r.get(0))?.collect::<Result<_, _>>()?;
    names.into_iter().map(|n| { let k = c.query_row(&format!("SELECT COUNT(*) FROM {schema}.\"{n}\""), [], |r| r.get(0))?; Ok((n, k)) }).collect()
}
fn objects(c: &Connection, schema: &str) -> AppResult<i64> {
    Ok(c.query_row(&format!("SELECT COUNT(*) FROM {schema}.sqlite_master"), [], |r| r.get(0))?)
}

/// Writes an encrypted copy of a plain database file and compares it before anyone relies on it.
pub fn encrypt_file(d: &DataDirectories, from: &Path, to: &Path) -> AppResult<()> {
    let k = match load(d) { Some(k) => k, None => make(d)? };
    let _ = fs::remove_file(to);
    let c = raw(from)?;
    c.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")?;
    c.execute("ATTACH DATABASE ?1 AS enc KEY ?2", [to.to_string_lossy().as_ref(), &format!("x'{}'", k.0)])?;
    c.query_row("SELECT sqlcipher_export('enc')", [], |_| Ok(()))?;
    let same = counts(&c, "main")? == counts(&c, "enc")? && objects(&c, "main")? == objects(&c, "enc")?;
    c.execute_batch("DETACH DATABASE enc;")?;
    drop(c);
    let n = open_with(to, &k)?;
    let ok: String = n.query_row("PRAGMA integrity_check", [], |r| r.get(0))?;
    let broken: i64 = n.query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |r| r.get(0))?;
    n.execute_batch("PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;")?;
    drop(n);
    if !same || ok != "ok" || broken > 0 || is_plain(to) {
        let _ = fs::remove_file(to);
        return Err(AppError::Backup("The encrypted copy did not match the store, so nothing was changed".into()));
    }
    fs::File::options().write(true).open(to)?.sync_all()?;
    Ok(())
}

/// Puts things right after a power cut in the middle of `protect_existing`.
pub fn settle(d: &DataDirectories) -> AppResult<()> {
    let (plain, new) = (beside(d, ".plain"), beside(d, ".new"));
    if exists(&plain) {
        if !exists(&d.database_path) {
            fs::rename(&plain, &d.database_path)?;
        } else if !is_plain(&d.database_path) && open_live(d).is_ok() {
            fs::remove_file(&plain)?;
        }
    }
    let _ = fs::remove_file(new);
    Ok(())
}

/// Turns the plain database of version 1.2 and older into an encrypted one. Called after a verified backup.
/// The plain file is removed only when the encrypted one has been opened in its final place.
pub fn protect_existing(c: Connection, d: &DataDirectories) -> AppResult<Connection> {
    if !is_plain(&d.database_path) {
        return Ok(c);
    }
    c.execute_batch("PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;")?;
    drop(c);
    let (plain, new) = (beside(d, ".plain"), beside(d, ".new"));
    encrypt_file(d, &d.database_path, &new)?;
    fs::rename(&d.database_path, &plain)?;
    let opened = fs::rename(&new, &d.database_path).map_err(AppError::from).and_then(|_| open_live(d));
    match opened {
        Ok(c) => {
            fs::remove_file(&plain)?;
            // The installer keeps a plain copy of the old file; the verified backup made just before replaces it
            for x in ["", "-wal", "-shm"] {
                let p = d.backups_dir.join("BeforeInstall").join(format!("tillvora.db{x}"));
                if x.is_empty() && !is_plain(&p) { break; }
                let _ = fs::remove_file(p);
            }
            Ok(c)
        }
        Err(e) => {
            let _ = fs::remove_file(&d.database_path);
            fs::rename(&plain, &d.database_path)?;
            Err(e)
        }
    }
}

/// The store as an ordinary database, made in memory: a plain copy never touches the disk.
pub fn plain_bytes(c: &Connection) -> AppResult<Vec<u8>> {
    c.execute_batch("ATTACH DATABASE ':memory:' AS plain KEY '';")?;
    let r = (|| -> AppResult<Vec<u8>> {
        c.query_row("SELECT sqlcipher_export('plain')", [], |_| Ok(()))?;
        let ok: String = c.query_row("PRAGMA plain.integrity_check", [], |r| r.get(0))?;
        if ok != "ok" || counts(c, "main")? != counts(c, "plain")? || objects(c, "main")? != objects(c, "plain")? {
            return Err(AppError::Backup(format!("The copied database failed its integrity check: {ok}")));
        }
        // SAFETY: a second view of the same open connection; it does not own it and ends inside this block
        let mut view = unsafe { Connection::from_handle(c.handle()) }?;
        let b = view.serialize("plain")?.to_vec();
        Ok(b)
    })();
    c.execute_batch("DETACH DATABASE plain;")?;
    r
}

// Password for automatic backups ----------------------------------------------------------------
fn pass_file(d: &DataDirectories) -> PathBuf {
    d.device_dir.join("backup.key")
}
pub fn backup_password(d: &DataDirectories) -> Option<String> {
    String::from_utf8(unseal(&B64.decode(fs::read_to_string(pass_file(d)).ok()?.trim()).ok()?).ok()?).ok().filter(|p| !p.is_empty())
}
pub fn set_backup_password(d: &DataDirectories, p: Option<&str>) -> AppResult<()> {
    match p {
        None => { let _ = fs::remove_file(pass_file(d)); }
        Some(p) => {
            save(&pass_file(d), B64.encode(seal(p.as_bytes())?).as_bytes())?;
            if backup_password(d).as_deref() != Some(p) {
                return Err(AppError::Backup("The password could not be saved on this computer".into()));
            }
        }
    }
    Ok(())
}
