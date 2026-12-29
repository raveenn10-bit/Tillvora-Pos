-- Phones and computers of the administrator that asked to be told about new orders, questions and computer changes
CREATE TABLE push_subscriptions (endpoint TEXT PRIMARY KEY, admin_id TEXT NOT NULL REFERENCES admin_users(id), created_at INTEGER NOT NULL);
-- One row: the key that signs notifications (private part sealed with the session secret) and the newest event already told
CREATE TABLE push_state (id INTEGER PRIMARY KEY CHECK (id = 1), public_key TEXT NOT NULL, private_enc TEXT NOT NULL, told_at INTEGER NOT NULL);
