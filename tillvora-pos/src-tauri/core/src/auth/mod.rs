use crate::error::{invalid, AppError, AppResult};
use crate::util::text;
use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Algorithm, Argon2, Params, Version,
};
use chrono::{Duration, Utc};
use rand::Rng;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;

const MAX_FAILED_ATTEMPTS: i64 = 5;
const LOCKOUT_MINUTES: i64 = 15;
const GENERIC: &str = "Invalid username or credentials";

/// The authenticated user. Lives only in Rust memory; the UI receives a copy it cannot feed back.
#[derive(Debug, Clone, Serialize)]
pub struct Session {
    pub user_id: i64,
    pub business_id: i64,
    pub full_name: String,
    pub username: String,
    pub roles: Vec<String>,
    pub permissions: Vec<String>,
}

impl Session {
    pub fn can(&self, perm: &str) -> bool {
        self.permissions.iter().any(|p| p == perm)
    }
}

fn engine() -> Argon2<'static> {
    // OWASP-aligned Argon2id parameters tuned for Core i3 / 4GB RAM Windows PCs
    Argon2::new(Algorithm::Argon2id, Version::V0x13, Params::new(19_456, 2, 1, None).expect("valid Argon2id params"))
}

pub fn hash_secret(plain: &str) -> AppResult<String> {
    engine()
        .hash_password(plain.as_bytes(), &SaltString::generate(&mut OsRng))
        .map(|h| h.to_string())
        .map_err(|e| AppError::Auth(format!("Hashing error: {e}")))
}

pub fn verify_secret(plain: &str, hash: &str) -> bool {
    PasswordHash::new(hash).map(|p| engine().verify_password(plain.as_bytes(), &p).is_ok()).unwrap_or(false)
}

pub fn check_password_rules(p: &str) -> AppResult<()> {
    if p.chars().count() < 8 || p.len() > 200 {
        return invalid("Password must be at least 8 characters");
    }
    Ok(())
}

pub fn check_pin_rules(p: &str) -> AppResult<()> {
    if !(4..=6).contains(&p.len()) || !p.bytes().all(|c| c.is_ascii_digit()) {
        return invalid("Security PIN must be 4 to 6 digits");
    }
    Ok(())
}

/// 24-character offline recovery key. Only its hash is stored; the plaintext is shown once.
pub fn generate_offline_recovery_key() -> String {
    const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let mut rng = rand::thread_rng();
    (0..6).map(|_| (0..4).map(|_| ALPHABET[rng.gen_range(0..ALPHABET.len())] as char).collect::<String>()).collect::<Vec<_>>().join("-")
}

#[derive(Clone, Copy, PartialEq)]
pub enum Kind {
    Password,
    Pin,
    Recovery,
}

/// Checks one credential with a shared lockout counter for password, PIN and recovery key.
pub fn verify_user(conn: &Connection, username: &str, secret: &str, kind: Kind, event: &str) -> AppResult<i64> {
    type Row = (i64, String, String, Option<String>, Option<String>, i64, i64, Option<String>);
    let found: Option<Row> = conn
        .query_row(
            "SELECT id, username, password_hash, pin_hash, recovery_key_hash, is_active, failed_login_attempts, locked_until
             FROM users WHERE lower(username) = lower(?1)",
            [username.trim()],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?)),
        )
        .optional()?;
    let Some((id, name, pw, pin, rec, active, attempts, locked)) = found else {
        let _ = hash_secret(secret); // same cost as a real check, so response time reveals nothing
        log(conn, None, username, "LOGIN_FAILED", false, Some("Unknown user"))?;
        return Err(AppError::Auth(GENERIC.into()));
    };
    let mut attempts = attempts;
    if let Some(until) = locked.as_deref().and_then(|t| chrono::DateTime::parse_from_rfc3339(t).ok()) {
        if Utc::now() < until {
            log(conn, Some(id), &name, "LOCKOUT", false, Some("Account temporarily locked"))?;
            return Err(AppError::Auth("Account temporarily locked after failed attempts. Try again later.".into()));
        }
        attempts = 0;
    }
    let hash = match kind {
        Kind::Password => Some(pw),
        Kind::Pin => pin,
        Kind::Recovery => rec,
    };
    if active == 0 || !hash.is_some_and(|h| verify_secret(secret.trim_end_matches(['\r', '\n']), &h)) {
        let n = attempts + 1;
        let lock = (n >= MAX_FAILED_ATTEMPTS).then(|| (Utc::now() + Duration::minutes(LOCKOUT_MINUTES)).to_rfc3339());
        conn.execute("UPDATE users SET failed_login_attempts = ?1, locked_until = ?2 WHERE id = ?3", params![n, lock, id])?;
        log(conn, Some(id), &name, if kind == Kind::Recovery { "PASSWORD_RECOVERY" } else { "LOGIN_FAILED" }, false, Some("Invalid secret"))?;
        return Err(AppError::Auth(GENERIC.into()));
    }
    conn.execute("UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = datetime('now') WHERE id = ?1", [id])?;
    log(conn, Some(id), &name, event, true, None)?;
    Ok(id)
}

/// Resets the password and rotates the recovery key; returns the replacement key.
pub fn recover(conn: &mut Connection, username: &str, key: &str, new_password: &str) -> AppResult<String> {
    check_password_rules(new_password)?;
    let id = verify_user(conn, username, key.trim(), Kind::Recovery, "PASSWORD_RECOVERY")?;
    let next = generate_offline_recovery_key();
    conn.execute(
        "UPDATE users SET password_hash = ?1, recovery_key_hash = ?2, updated_at = datetime('now') WHERE id = ?3",
        params![hash_secret(new_password)?, hash_secret(&next)?, id],
    )?;
    Ok(next)
}

/// Loads current roles and permissions; None when the account was disabled or removed.
pub fn load_session(conn: &Connection, user_id: i64) -> AppResult<Option<Session>> {
    let base = conn
        .query_row("SELECT business_id, full_name, username FROM users WHERE id = ?1 AND is_active = 1", [user_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .optional()?;
    let Some((business_id, full_name, username)) = base else { return Ok(None) };
    let list = |sql: &str| -> AppResult<Vec<String>> { Ok(conn.prepare_cached(sql)?.query_map([user_id], |r| r.get(0))?.collect::<Result<_, _>>()?) };
    Ok(Some(Session {
        user_id,
        business_id,
        full_name,
        username,
        roles: list("SELECT r.code FROM roles r JOIN user_roles ur ON ur.role_id = r.id WHERE ur.user_id = ?1")?,
        permissions: list(
            "SELECT DISTINCT p.code FROM permissions p JOIN role_permissions rp ON rp.permission_id = p.id
             JOIN user_roles ur ON ur.role_id = rp.role_id WHERE ur.user_id = ?1",
        )?,
    }))
}

pub fn log(conn: &Connection, user: Option<i64>, username: &str, event: &str, ok: bool, reason: Option<&str>) -> AppResult<()> {
    let name: String = username.chars().take(80).collect();
    conn.execute(
        "INSERT INTO authentication_events (user_id, username, event_type, success, reason) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![user, name, event, ok as i64, reason],
    )?;
    Ok(())
}

pub fn set_roles(conn: &Connection, user_id: i64, roles: &[String]) -> AppResult<()> {
    if roles.is_empty() {
        return invalid("Choose at least one role");
    }
    conn.execute("DELETE FROM user_roles WHERE user_id = ?1", [user_id])?;
    for r in roles {
        if conn.execute("INSERT INTO user_roles (user_id, role_id) SELECT ?1, id FROM roles WHERE code = ?2", params![user_id, r])? != 1 {
            return invalid(format!("Unknown role {r}"));
        }
    }
    Ok(())
}

pub fn clean_username(u: &str) -> AppResult<String> {
    let u = text(u, "Username", 40)?;
    if !u.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c)) {
        return invalid("Username may use letters, digits, dot, dash and underscore");
    }
    Ok(u)
}
