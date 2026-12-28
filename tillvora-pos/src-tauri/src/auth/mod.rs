use crate::error::{AppError, AppResult};
use crate::models::AuthSession;
use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Algorithm, Argon2, Params, Version,
};
use chrono::{Duration, Utc};
use rand::Rng;
use rusqlite::{params, Connection};

const MAX_FAILED_ATTEMPTS: i64 = 5;
const LOCKOUT_MINUTES: i64 = 15;

fn argon2_engine() -> Argon2<'static> {
    // OWASP-aligned Argon2id parameters tuned for responsive Core i3 / 4GB RAM Windows PCs
    let params = Params::new(19_456, 2, 1, None).expect("valid Argon2id params");
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
}

pub fn hash_secret(plain: &str) -> AppResult<String> {
    let salt = SaltString::generate(&mut OsRng);
    argon2_engine()
        .hash_password(plain.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| AppError::Auth(format!("Hashing error: {e}")))
}

pub fn verify_secret(plain: &str, hash: &str) -> bool {
    let parsed = match PasswordHash::new(hash) {
        Ok(p) => p,
        Err(_) => return false,
    };
    argon2_engine()
        .verify_password(plain.as_bytes(), &parsed)
        .is_ok()
}

/// Generates a 24-character human-readable offline recovery key (e.g. TVR4-8K2P-9M7X-3Q6N-5W1Z-2B4C).
/// Only its Argon2id hash is stored in SQLite; the plaintext is shown once during setup.
pub fn generate_offline_recovery_key() -> String {
    const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let mut rng = rand::thread_rng();
    let mut groups = Vec::with_capacity(6);
    for _ in 0..6 {
        let mut g = String::with_capacity(4);
        for _ in 0..4 {
            let idx = rng.gen_range(0..ALPHABET.len());
            g.push(ALPHABET[idx] as char);
        }
        groups.push(g);
    }
    groups.join("-")
}

pub fn authenticate_password(
    conn: &Connection,
    username: &str,
    password: &str,
) -> AppResult<AuthSession> {
    authenticate_internal(conn, username, password, false)
}

pub fn authenticate_pin(conn: &Connection, username: &str, pin: &str) -> AppResult<AuthSession> {
    authenticate_internal(conn, username, pin, true)
}

fn authenticate_internal(
    conn: &Connection,
    username: &str,
    secret: &str,
    is_pin: bool,
) -> AppResult<AuthSession> {
    let row = conn.query_row(
        "SELECT id, business_id, full_name, username, password_hash, pin_hash, is_active, failed_login_attempts, locked_until
         FROM users WHERE lower(username) = lower(?1)",
        [username],
        |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, Option<String>>(5)?,
                r.get::<_, i64>(6)?,
                r.get::<_, i64>(7)?,
                r.get::<_, Option<String>>(8)?,
            ))
        },
    );

    let (user_id, business_id, full_name, db_username, password_hash, pin_hash, is_active, attempts, locked_until) =
        match row {
            Ok(data) => data,
            Err(_) => {
                log_auth_event(conn, None, username, "LOGIN_FAILED", false, Some("Unknown user"))?;
                return Err(AppError::Auth("Invalid username or credentials".into()));
            }
        };

    if is_active == 0 {
        return Err(AppError::Auth("User account is disabled".into()));
    }

    if let Some(lock_ts) = locked_until {
        if let Ok(lock_dt) = chrono::DateTime::parse_from_rfc3339(&lock_ts) {
            if Utc::now() < lock_dt.with_timezone(&Utc) {
                log_auth_event(conn, Some(user_id), &db_username, "LOCKOUT", false, Some("Account temporarily locked"))?;
                return Err(AppError::Auth("Account temporarily locked due to failed attempts. Try again later.".into()));
            }
        }
    }

    let ok = if is_pin {
        pin_hash.as_deref().map(|h| verify_secret(secret, h)).unwrap_or(false)
    } else {
        verify_secret(secret, &password_hash)
    };

    if !ok {
        let next_attempts = attempts + 1;
        let next_lock = if next_attempts >= MAX_FAILED_ATTEMPTS {
            Some((Utc::now() + Duration::minutes(LOCKOUT_MINUTES)).to_rfc3339())
        } else {
            None
        };
        conn.execute(
            "UPDATE users SET failed_login_attempts = ?1, locked_until = ?2 WHERE id = ?3",
            params![next_attempts, next_lock, user_id],
        )?;
        log_auth_event(conn, Some(user_id), &db_username, "LOGIN_FAILED", false, Some("Invalid secret"))?;
        return Err(AppError::Auth("Invalid username or credentials".into()));
    }

    conn.execute(
        "UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = datetime('now') WHERE id = ?1",
        [user_id],
    )?;

    let event_type = if is_pin { "LOGIN_PIN" } else { "LOGIN_PASSWORD" };
    log_auth_event(conn, Some(user_id), &db_username, event_type, true, None)?;

    load_session(conn, user_id, business_id, full_name, db_username)
}

pub fn reset_password_with_recovery_key(
    conn: &Connection,
    username: &str,
    recovery_key: &str,
    new_password: &str,
) -> AppResult<()> {
    if new_password.len() < 8 {
        return Err(AppError::Validation("New password must be at least 8 characters".into()));
    }
    let (user_id, rec_hash): (i64, Option<String>) = conn
        .query_row(
            "SELECT id, recovery_key_hash FROM users WHERE lower(username) = lower(?1)",
            [username],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| AppError::Auth("Account not found".into()))?;

    let valid = rec_hash
        .as_deref()
        .map(|h| verify_secret(recovery_key.trim(), h))
        .unwrap_or(false);

    if !valid {
        log_auth_event(conn, Some(user_id), username, "PASSWORD_RECOVERY", false, Some("Invalid recovery key"))?;
        return Err(AppError::Auth("Invalid offline recovery key".into()));
    }

    let new_hash = hash_secret(new_password)?;
    conn.execute(
        "UPDATE users SET password_hash = ?1, failed_login_attempts = 0, locked_until = NULL, updated_at = datetime('now') WHERE id = ?2",
        params![new_hash, user_id],
    )?;
    log_auth_event(conn, Some(user_id), username, "PASSWORD_RECOVERY", true, Some("Password reset offline"))?;
    Ok(())
}

fn load_session(
    conn: &Connection,
    user_id: i64,
    business_id: i64,
    full_name: String,
    username: String,
) -> AppResult<AuthSession> {
    let mut role_stmt = conn.prepare(
        "SELECT r.code FROM roles r INNER JOIN user_roles ur ON ur.role_id = r.id WHERE ur.user_id = ?1",
    )?;
    let roles: Vec<String> = role_stmt
        .query_map([user_id], |r| r.get(0))?
        .filter_map(Result::ok)
        .collect();

    let mut perm_stmt = conn.prepare(
        "SELECT DISTINCT p.code FROM permissions p
         INNER JOIN role_permissions rp ON rp.permission_id = p.id
         INNER JOIN user_roles ur ON ur.role_id = rp.role_id
         WHERE ur.user_id = ?1",
    )?;
    let permissions: Vec<String> = perm_stmt
        .query_map([user_id], |r| r.get(0))?
        .filter_map(Result::ok)
        .collect();

    Ok(AuthSession {
        user_id,
        business_id,
        full_name,
        username,
        roles,
        permissions,
    })
}

fn log_auth_event(
    conn: &Connection,
    user_id: Option<i64>,
    username: &str,
    event_type: &str,
    success: bool,
    reason: Option<&str>,
) -> AppResult<()> {
    conn.execute(
        "INSERT INTO authentication_events (user_id, username, event_type, success, reason)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![user_id, username, event_type, if success { 1 } else { 0 }, reason],
    )?;
    Ok(())
}
