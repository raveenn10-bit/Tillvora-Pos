-- LOCAL TESTING ONLY. Opens sales against the built-in payment stand-in with a labelled sample release.
UPDATE application_settings SET value = '1' WHERE key = 'sales_enabled';
INSERT OR IGNORE INTO releases (id, version, channel, major, notes, requirements, state, is_sample, released_at, created_at) VALUES ('rel_sample','1.1.0','sandbox',1,'Sample release for local testing. Not a real installer.','64-bit Windows 10 or 11','published',1,unixepoch(),unixepoch());
INSERT OR IGNORE INTO release_entitlements SELECT 'rel_sample', id FROM editions;
INSERT OR IGNORE INTO coupons (code, percent_bps, max_uses, created_at) VALUES ('WELCOME10', 1000, 100, unixepoch());
