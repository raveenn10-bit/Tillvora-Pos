-- Functions made for one customer. The list of what exists is shared/custom-features.json; this says whose licence has them.
CREATE TABLE license_features (license_id TEXT NOT NULL REFERENCES licenses(id), feature TEXT NOT NULL, added_by TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (license_id, feature));
