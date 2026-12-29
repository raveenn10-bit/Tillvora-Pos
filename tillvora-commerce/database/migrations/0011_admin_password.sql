-- Password sign-in for the owner. The password itself is never stored: hash = salted PBKDF2, sealed with the session secret.
CREATE TABLE admin_passwords (admin_id TEXT PRIMARY KEY REFERENCES admin_users(id), hash TEXT NOT NULL, changed_at INTEGER NOT NULL);
-- Phones and computers that have already given an authenticator code once
CREATE TABLE admin_devices (token_hash TEXT PRIMARY KEY, admin_id TEXT NOT NULL REFERENCES admin_users(id), created_at INTEGER NOT NULL, used_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
