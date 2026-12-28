-- TILLVORA commerce schema. Money: integer minor units. Time: unix seconds, UTC.
-- Holds purchase and licence records only. No shop sales, stock, passwords or backups ever belong here.
CREATE TABLE customers (id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT, company TEXT, locale TEXT NOT NULL DEFAULT 'en', marketing_opt_in INTEGER NOT NULL DEFAULT 0, deletion_requested_at INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE customer_emails (email TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id), verified_at INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE email_verification_tokens (token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, purpose TEXT NOT NULL CHECK (purpose IN ('customer','admin')), expires_at INTEGER NOT NULL, used_at INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE roles (code TEXT PRIMARY KEY, description TEXT NOT NULL);
CREATE TABLE permissions (code TEXT PRIMARY KEY);
CREATE TABLE role_permissions (role TEXT NOT NULL REFERENCES roles(code), permission TEXT NOT NULL REFERENCES permissions(code), PRIMARY KEY (role, permission));
CREATE TABLE admin_users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, totp_secret_enc TEXT NOT NULL, totp_last_step INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL);
CREATE TABLE role_assignments (admin_id TEXT NOT NULL REFERENCES admin_users(id), role TEXT NOT NULL REFERENCES roles(code), PRIMARY KEY (admin_id, role));
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('customer','admin')), subject_id TEXT NOT NULL, mfa_at INTEGER, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE rate_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, resets_at INTEGER NOT NULL);

CREATE TABLE products (id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE editions (id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id), name TEXT NOT NULL, summary TEXT NOT NULL, summary_si TEXT NOT NULL, max_devices INTEGER NOT NULL DEFAULT 1 CHECK (max_devices BETWEEN 1 AND 50), max_major_version INTEGER NOT NULL DEFAULT 1, visible INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE edition_features (edition_id TEXT NOT NULL REFERENCES editions(id), feature TEXT NOT NULL, PRIMARY KEY (edition_id, feature));
CREATE TABLE prices (id TEXT PRIMARY KEY, edition_id TEXT NOT NULL REFERENCES editions(id), currency TEXT NOT NULL CHECK (currency = 'LKR'), amount_cents INTEGER NOT NULL CHECK (amount_cents > 0), active INTEGER NOT NULL DEFAULT 1, owner_approved_at INTEGER, created_at INTEGER NOT NULL);
CREATE UNIQUE INDEX one_active_price ON prices(edition_id, currency) WHERE active = 1;
CREATE TABLE coupons (code TEXT PRIMARY KEY, percent_bps INTEGER NOT NULL DEFAULT 0 CHECK (percent_bps BETWEEN 0 AND 9000), amount_cents INTEGER NOT NULL DEFAULT 0 CHECK (amount_cents >= 0), max_uses INTEGER, starts_at INTEGER, expires_at INTEGER, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL);
CREATE TABLE policy_versions (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('terms','privacy','refund','license')), version TEXT NOT NULL, approved_at INTEGER, UNIQUE (kind, version));

CREATE TABLE orders (
  id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id), email TEXT NOT NULL, client_request_id TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL, access_hash TEXT NOT NULL,
  environment TEXT NOT NULL CHECK (environment IN ('test','live')), currency TEXT NOT NULL, subtotal_cents INTEGER NOT NULL, discount_cents INTEGER NOT NULL DEFAULT 0, tax_cents INTEGER NOT NULL DEFAULT 0, total_cents INTEGER NOT NULL CHECK (total_cents > 0),
  coupon_code TEXT REFERENCES coupons(code), snapshot_json TEXT NOT NULL,
  payment_state TEXT NOT NULL DEFAULT 'pending' CHECK (payment_state IN ('pending','paid','failed','expired','cancelled')),
  refund_state TEXT NOT NULL DEFAULT 'none' CHECK (refund_state IN ('none','partial','full')),
  review_flag TEXT, paid_at INTEGER, created_at INTEGER NOT NULL);
CREATE INDEX orders_customer ON orders(customer_id, created_at);
CREATE TRIGGER orders_money_locked BEFORE UPDATE ON orders WHEN NEW.total_cents <> OLD.total_cents OR NEW.currency <> OLD.currency OR NEW.snapshot_json <> OLD.snapshot_json OR NEW.environment <> OLD.environment BEGIN SELECT RAISE(ABORT, 'order amounts are immutable'); END;
CREATE TRIGGER orders_paid_final BEFORE UPDATE ON orders WHEN OLD.payment_state = 'paid' AND NEW.payment_state <> 'paid' BEGIN SELECT RAISE(ABORT, 'a paid order cannot regress'); END;
CREATE TABLE order_items (id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), edition_id TEXT NOT NULL REFERENCES editions(id), quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 10), unit_cents INTEGER NOT NULL, max_devices INTEGER NOT NULL, max_major_version INTEGER NOT NULL);
CREATE TABLE coupon_redemptions (order_id TEXT PRIMARY KEY REFERENCES orders(id), code TEXT NOT NULL REFERENCES coupons(code), state TEXT NOT NULL CHECK (state IN ('reserved','used','released')), reserved_until INTEGER NOT NULL);
CREATE TABLE policy_acceptances (order_id TEXT NOT NULL REFERENCES orders(id), policy_id TEXT NOT NULL REFERENCES policy_versions(id), accepted_at INTEGER NOT NULL, PRIMARY KEY (order_id, policy_id));

CREATE TABLE payment_attempts (id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), provider TEXT NOT NULL, mode TEXT NOT NULL CHECK (mode IN ('test','live')), idempotency_key TEXT NOT NULL UNIQUE, request_json TEXT NOT NULL, amount_cents INTEGER NOT NULL, currency TEXT NOT NULL, checkout_id TEXT, payment_id TEXT, checkout_url TEXT, expires_at INTEGER, state TEXT NOT NULL DEFAULT 'created' CHECK (state IN ('created','open','unknown','rejected','succeeded','failed','expired','cancelled')), error_code TEXT, last_checked_at INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE UNIQUE INDEX attempts_checkout ON payment_attempts(provider, mode, checkout_id) WHERE checkout_id IS NOT NULL;
CREATE UNIQUE INDEX attempts_payment ON payment_attempts(provider, mode, payment_id) WHERE payment_id IS NOT NULL;
CREATE TABLE payment_events (provider TEXT NOT NULL, mode TEXT NOT NULL, event_id TEXT NOT NULL, type TEXT NOT NULL, body_hash TEXT NOT NULL, facts_json TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('received','processed','ignored','held','rejected')), note TEXT, received_at INTEGER NOT NULL, PRIMARY KEY (provider, mode, event_id));
CREATE TABLE payment_transactions (id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), attempt_id TEXT NOT NULL REFERENCES payment_attempts(id), provider TEXT NOT NULL, mode TEXT NOT NULL, payment_id TEXT NOT NULL, amount_cents INTEGER NOT NULL, currency TEXT NOT NULL, is_duplicate INTEGER NOT NULL DEFAULT 0, verified_by TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE (provider, mode, payment_id));
CREATE TABLE settlements (id TEXT PRIMARY KEY, provider TEXT NOT NULL, reference TEXT NOT NULL UNIQUE, amount_cents INTEGER NOT NULL, settled_at INTEGER NOT NULL, recorded_by TEXT NOT NULL);
CREATE TABLE refunds (id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), payment_id TEXT, provider_refund_id TEXT UNIQUE, amount_cents INTEGER NOT NULL CHECK (amount_cents > 0), reason TEXT, state TEXT NOT NULL CHECK (state IN ('requested','approved','declined','pending','succeeded','failed','canceled')), requested_by TEXT NOT NULL, decided_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);

CREATE TABLE entitlements (id TEXT PRIMARY KEY, order_item_id TEXT NOT NULL REFERENCES order_items(id), unit_index INTEGER NOT NULL, order_id TEXT NOT NULL REFERENCES orders(id), customer_id TEXT NOT NULL REFERENCES customers(id), edition_id TEXT NOT NULL REFERENCES editions(id), state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active','disabled')), created_at INTEGER NOT NULL, UNIQUE (order_item_id, unit_index));
CREATE TABLE licenses (id TEXT PRIMARY KEY, entitlement_id TEXT NOT NULL UNIQUE REFERENCES entitlements(id), environment TEXT NOT NULL, max_devices INTEGER NOT NULL, max_major_version INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active','activation_disabled')), created_at INTEGER NOT NULL);
CREATE TABLE activation_codes (code_hash TEXT PRIMARY KEY, license_id TEXT NOT NULL REFERENCES licenses(id), expires_at INTEGER NOT NULL, used_binding TEXT, created_at INTEGER NOT NULL);
CREATE TABLE activations (id TEXT PRIMARY KEY, license_id TEXT NOT NULL REFERENCES licenses(id), device_binding TEXT NOT NULL, device_label TEXT, app_version TEXT, issued_at INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active','released')), released_at INTEGER, UNIQUE (license_id, device_binding));
CREATE TABLE activation_requests (nonce TEXT PRIMARY KEY, license_id TEXT NOT NULL REFERENCES licenses(id), device_binding TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE transfer_requests (id TEXT PRIMARY KEY, activation_id TEXT NOT NULL REFERENCES activations(id), reason TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'requested' CHECK (state IN ('requested','approved','declined')), decided_by TEXT, decision_note TEXT, created_at INTEGER NOT NULL, decided_at INTEGER);
CREATE UNIQUE INDEX one_open_transfer ON transfer_requests(activation_id) WHERE state = 'requested';
CREATE TABLE signing_key_metadata (key_id TEXT PRIMARY KEY, purpose TEXT NOT NULL, public_key TEXT NOT NULL, environment TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('active','retired')), created_at INTEGER NOT NULL);

CREATE TABLE releases (id TEXT PRIMARY KEY, version TEXT NOT NULL, channel TEXT NOT NULL DEFAULT 'stable', platform TEXT NOT NULL DEFAULT 'windows-x64', major INTEGER NOT NULL, notes TEXT NOT NULL DEFAULT '', requirements TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','verified','published','withdrawn')), is_sample INTEGER NOT NULL DEFAULT 0, released_at INTEGER, created_at INTEGER NOT NULL, UNIQUE (version, channel, platform));
CREATE TABLE release_artifacts (id TEXT PRIMARY KEY, release_id TEXT NOT NULL REFERENCES releases(id), kind TEXT NOT NULL CHECK (kind IN ('installer','package','guide_en','guide_si','guide_printer','guide_backup')), filename TEXT NOT NULL, r2_key TEXT NOT NULL UNIQUE, content_type TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, signature_status TEXT NOT NULL DEFAULT 'unsigned' CHECK (signature_status IN ('unsigned','signed','not_applicable')), malware_scan TEXT, UNIQUE (release_id, kind));
CREATE TRIGGER published_artifacts_locked BEFORE UPDATE ON release_artifacts WHEN (SELECT state FROM releases WHERE id = OLD.release_id) IN ('published','withdrawn') BEGIN SELECT RAISE(ABORT, 'published files are immutable'); END;
CREATE TABLE release_entitlements (release_id TEXT NOT NULL REFERENCES releases(id), edition_id TEXT NOT NULL REFERENCES editions(id), PRIMARY KEY (release_id, edition_id));
CREATE TABLE download_grants (token_hash TEXT PRIMARY KEY, entitlement_id TEXT NOT NULL REFERENCES entitlements(id), artifact_id TEXT NOT NULL REFERENCES release_artifacts(id), expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE download_events (id INTEGER PRIMARY KEY AUTOINCREMENT, entitlement_id TEXT NOT NULL, artifact_id TEXT NOT NULL, range TEXT, created_at INTEGER NOT NULL);
CREATE TABLE receipts (id TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES orders(id), number INTEGER NOT NULL UNIQUE, issued_at INTEGER NOT NULL);
CREATE TABLE email_outbox (id TEXT PRIMARY KEY, job_key TEXT NOT NULL UNIQUE, to_email TEXT NOT NULL, template TEXT NOT NULL, locale TEXT NOT NULL, data_json TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','sending','sent','dead')), attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL, lease_until INTEGER, last_error TEXT, provider_id TEXT, created_at INTEGER NOT NULL);
CREATE INDEX outbox_due ON email_outbox(state, next_at);
CREATE TABLE fulfillment_jobs (job_key TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), state TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE support_tickets (id TEXT PRIMARY KEY, customer_id TEXT REFERENCES customers(id), email TEXT NOT NULL, subject TEXT NOT NULL, message TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open','closed')), created_at INTEGER NOT NULL);
CREATE TABLE audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, outcome TEXT NOT NULL DEFAULT 'ok', reason TEXT, data_json TEXT, created_at INTEGER NOT NULL);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_logs BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_logs BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TABLE application_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

INSERT INTO roles VALUES ('owner','Everything'),('admin','Orders, customers, licences, products'),('support','Look up customers, resend mail, handle tickets'),('finance','Payments and refunds'),('release','Releases');
INSERT INTO permissions VALUES ('orders.view'),('orders.act'),('customers.view'),('licenses.view'),('licenses.act'),('refunds.request'),('refunds.approve'),('products.edit'),('releases.edit'),('releases.publish'),('tickets.act'),('audit.view'),('settings.edit');
INSERT INTO role_permissions SELECT 'owner', code FROM permissions;
INSERT INTO role_permissions SELECT 'admin', code FROM permissions WHERE code NOT IN ('refunds.approve','settings.edit','releases.publish');
INSERT INTO role_permissions SELECT 'support', code FROM permissions WHERE code IN ('orders.view','orders.act','customers.view','licenses.view','tickets.act','refunds.request');
INSERT INTO role_permissions SELECT 'finance', code FROM permissions WHERE code IN ('orders.view','customers.view','refunds.request','refunds.approve','audit.view');
INSERT INTO role_permissions SELECT 'release', code FROM permissions WHERE code IN ('releases.edit','releases.publish');

-- Proposed sample prices. owner_approved_at stays empty until the owner approves them, and unapproved prices cannot be sold live.
INSERT INTO products VALUES ('tillvora-pos','TILLVORA POS');
INSERT INTO editions (id, product_id, name, summary, summary_si, sort) VALUES
 ('standard','tillvora-pos','Standard','One shop counter: billing, stock, customers, reports and backup.','එක් කවුන්ටරයක් සඳහා: බිල්පත්, තොග, පාරිභෝගිකයන්, වාර්තා සහ උපස්ථ.',1),
 ('professional','tillvora-pos','Professional','Everything in Standard, with setup help from us.','Standard හි සියල්ල, අපගේ ස්ථාපන සහාය සමඟ.',2);
INSERT INTO edition_features VALUES ('standard','core'),('professional','core'),('professional','assisted_setup');
INSERT INTO prices VALUES ('price_std_1','standard','LKR',1500000,1,NULL,unixepoch()),('price_pro_1','professional','LKR',2500000,1,NULL,unixepoch());
INSERT INTO policy_versions VALUES ('terms-draft','terms','draft',NULL),('privacy-draft','privacy','draft',NULL),('refund-draft','refund','draft',NULL),('license-draft','license','draft',NULL);
INSERT INTO application_settings VALUES ('sales_enabled','0'),('tax_bps','0'),('download_ttl_seconds','600');
