-- Editable policies, packages, promotions, update periods, two more guides. Existing rows are kept.
PRAGMA defer_foreign_keys = TRUE;
CREATE TABLE release_artifacts_new (id TEXT PRIMARY KEY, release_id TEXT NOT NULL REFERENCES releases(id), kind TEXT NOT NULL CHECK (kind IN ('installer','package','guide_en','guide_si','guide_install','guide_license','guide_printer','guide_backup')), filename TEXT NOT NULL, r2_key TEXT NOT NULL UNIQUE, content_type TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, signature_status TEXT NOT NULL DEFAULT 'unsigned' CHECK (signature_status IN ('unsigned','signed','not_applicable')), malware_scan TEXT, UNIQUE (release_id, kind));
INSERT INTO release_artifacts_new SELECT * FROM release_artifacts;
DROP TABLE release_artifacts;
ALTER TABLE release_artifacts_new RENAME TO release_artifacts;
CREATE TRIGGER published_artifacts_locked BEFORE UPDATE ON release_artifacts WHEN (SELECT state FROM releases WHERE id = OLD.release_id) IN ('published','withdrawn') BEGIN SELECT RAISE(ABORT, 'published files are immutable'); END;

CREATE TABLE policy_versions_new (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('terms','privacy','refund','license','delivery','support','updates','activation','backup')), version TEXT NOT NULL, approved_at INTEGER, body_en TEXT NOT NULL DEFAULT '', body_si TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL DEFAULT 0, created_by TEXT NOT NULL DEFAULT 'setup', UNIQUE (kind, version));
INSERT INTO policy_versions_new (id, kind, version, approved_at) SELECT id, kind, version, approved_at FROM policy_versions;
DROP TABLE policy_versions;
ALTER TABLE policy_versions_new RENAME TO policy_versions;
INSERT INTO policy_versions (id, kind, version) VALUES ('delivery-draft','delivery','draft'),('support-draft','support','draft'),('updates-draft','updates','draft'),('activation-draft','activation','draft'),('backup-draft','backup','draft');
CREATE TRIGGER approved_policy_locked BEFORE UPDATE ON policy_versions WHEN OLD.approved_at IS NOT NULL BEGIN SELECT RAISE(ABORT, 'an approved policy cannot be changed'); END;

ALTER TABLE editions ADD COLUMN support_months INTEGER CHECK (support_months BETWEEN 0 AND 120);
ALTER TABLE editions ADD COLUMN update_months INTEGER CHECK (update_months BETWEEN 0 AND 120);
ALTER TABLE editions ADD COLUMN highlights_en TEXT NOT NULL DEFAULT '';
ALTER TABLE editions ADD COLUMN highlights_si TEXT NOT NULL DEFAULT '';
UPDATE editions SET highlights_en = 'Billing, stock, purchases' || char(10) || 'Customers, credit, suppliers' || char(10) || 'Reports, labels, backups' || char(10) || 'Sinhala and English' || char(10) || 'Guides in both languages' || CASE id WHEN 'professional' THEN char(10) || 'Help with setting up' ELSE '' END,
 highlights_si = 'බිල්පත්, තොග, මිලදී ගැනීම්' || char(10) || 'පාරිභෝගිකයන්, ණය, සැපයුම්කරුවන්' || char(10) || 'වාර්තා, ලේබල්, උපස්ථ' || char(10) || 'සිංහල සහ ඉංග්‍රීසි' || char(10) || 'භාෂා දෙකෙන්ම උපදෙස්' || CASE id WHEN 'professional' THEN char(10) || 'ස්ථාපනයට සහාය' ELSE '' END;
CREATE TABLE promotions (id TEXT PRIMARY KEY, edition_id TEXT NOT NULL REFERENCES editions(id), amount_cents INTEGER NOT NULL CHECK (amount_cents > 0), starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, ended_at INTEGER, created_by TEXT NOT NULL, created_at INTEGER NOT NULL, CHECK (ends_at > starts_at));
ALTER TABLE licenses ADD COLUMN updates_until INTEGER;
ALTER TABLE licenses ADD COLUMN support_until INTEGER;
INSERT INTO application_settings VALUES ('allow_unsigned_installer','0') ON CONFLICT DO NOTHING;
INSERT INTO signing_key_metadata VALUES ('sandbox-2026-a','license','nF_O57vHJo3J-XBXg0wUGHDX_Kt6FgtYYcuQMRFxW98','test','active',unixepoch()),('live-2026-a','license','0yLh_FVIkghOnv1S2lMrKMkVLXENe9R0zzwxe-hIgAA','live','active',unixepoch()) ON CONFLICT DO NOTHING;
