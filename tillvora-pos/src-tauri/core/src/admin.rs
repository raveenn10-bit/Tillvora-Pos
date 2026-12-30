//! First-time setup, settings, users and templates.
use crate::auth::*;
use crate::ctx::Ctx;
use crate::db::DEMO_SQL;
use crate::error::{invalid, rule, AppError, AppResult};
use crate::util::*;
use rusqlite::{params, Connection, TransactionBehavior::Immediate};
use serde::Deserialize;
use serde_json::{json, Value};

pub fn initialized(conn: &Connection) -> AppResult<bool> {
    Ok(scalar(conn, "SELECT COUNT(*) FROM businesses", [])? > 0)
}

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct BusinessIn {
    pub store_name: String,
    pub registration_name: Option<String>,
    pub business_type: String,
    pub address: Option<String>,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub currency_code: String,
    pub timezone: String,
    pub tax_registration_no: Option<String>,
    pub invoice_prefix: String,
    pub invoice_start_number: i64,
    pub language: String,
}

#[derive(Deserialize)]
pub struct SetupIn {
    pub business: BusinessIn,
    pub admin_full_name: String,
    pub admin_username: String,
    pub admin_password: String,
    pub admin_pin: String,
    #[serde(default)]
    pub enabled_features: Vec<String>,
    #[serde(default)]
    pub printers: Vec<PrinterIn>,
    #[serde(default)]
    pub settings: serde_json::Map<String, Value>,
    #[serde(default)]
    pub load_demo_data: bool,
}

#[derive(Deserialize)]
pub struct PrinterIn {
    pub role: String,
    pub printer_name: String,
    pub paper_size: String,
    #[serde(default)]
    pub copies: i64,
    #[serde(default)]
    pub auto_print: bool,
}

fn check_business(b: &BusinessIn) -> AppResult<(String, String, String)> {
    let name = text(&b.store_name, "Store name", 120)?;
    let prefix = text(&b.invoice_prefix, "Invoice prefix", 12)?;
    if !prefix.chars().all(|c| c.is_ascii_alphanumeric()) {
        return invalid("The invoice prefix may use letters and digits only");
    }
    let cur = text(&b.currency_code, "Currency", 3)?.to_uppercase();
    if b.timezone.parse::<chrono_tz::Tz>().is_err() {
        return invalid("Unknown time zone");
    }
    if !(1..=1_000_000_000).contains(&b.invoice_start_number) || !["en", "si"].contains(&b.language.as_str()) {
        return invalid("Check the first invoice number and language");
    }
    Ok((name, prefix, cur))
}

fn activate_profile(tx: &Connection, code: &str) -> AppResult<()> {
    if opt_scalar(tx, "SELECT 1 FROM business_profiles WHERE code = ?1", [code])?.is_none() {
        return invalid("Unknown business type");
    }
    tx.execute("UPDATE business_profiles SET is_active = (code = ?1)", [code])?;
    Ok(())
}

/// Creates the store exactly once. A second call is refused no matter who makes it.
pub fn setup(conn: &mut Connection, s: SetupIn) -> AppResult<(i64, String)> {
    check_password_rules(&s.admin_password)?;
    check_pin_rules(&s.admin_pin)?;
    let (name, prefix, cur) = check_business(&s.business)?;
    let user = clean_username(&s.admin_username)?;
    let full = text(&s.admin_full_name, "Administrator name", 120)?;
    let key = generate_offline_recovery_key();
    let (pw, pin, rec) = (hash_secret(&s.admin_password)?, hash_secret(&s.admin_pin)?, hash_secret(&key)?);
    let tx = conn.transaction_with_behavior(Immediate)?;
    if initialized(&tx)? {
        return rule("This store is already set up");
    }
    let b = &s.business;
    tx.execute(
        "INSERT INTO businesses (store_name, registration_name, business_type, address, phone, email, currency_code, currency_symbol, timezone, tax_registration_no, invoice_prefix, invoice_start_number, language, is_demo) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)",
        params![name, opt_text(&b.registration_name, 160), b.business_type, opt_text(&b.address, 300), opt_text(&b.phone, 60), opt_text(&b.email, 120), cur, if cur == "LKR" { "Rs." } else { &cur }, b.timezone, opt_text(&b.tax_registration_no, 60), prefix, b.invoice_start_number, b.language, s.load_demo_data as i64],
    )?;
    let biz = tx.last_insert_rowid();
    activate_profile(&tx, &b.business_type)?;
    save_features(&tx, biz, &s.enabled_features)?;
    tx.execute("INSERT INTO users (business_id, full_name, username, password_hash, pin_hash, recovery_key_hash) VALUES (?1,?2,?3,?4,?5,?6)", params![biz, full, user, pw, pin, rec])?;
    let uid = tx.last_insert_rowid();
    set_roles(&tx, uid, &["OWNER".into(), "ADMIN".into()])?;
    tx.execute("INSERT INTO cash_registers (business_id, code, name) VALUES (?1, 'REG-01', 'Main Counter Register')", [biz])?;
    for p in &s.printers {
        save_printer(&tx, biz, p)?;
    }
    save_kv(&tx, &s.settings)?;
    set_setting(&tx, "installed_at", &chrono::Utc::now().to_rfc3339())?;
    if s.load_demo_data {
        tx.execute_batch(DEMO_SQL)?;
        // The sample rows arrive with stock but no history; give the ledger a matching opening entry.
        tx.execute("INSERT INTO stock_movements (business_id, product_id, movement_type, qty_delta_micro, balance_after_micro, unit_cost_cents, reference_type, reference_id, notes) SELECT business_id, id, 'OPENING', current_stock_micro, current_stock_micro, cost_per_base_cents, 'PRODUCT', id, 'Demonstration data' FROM products", [])?;
    }
    audit(&tx, biz, Some(uid), "STORE_CREATED", "business", biz, None, Some(&json!({"profile": b.business_type, "demo": s.load_demo_data})))?;
    tx.commit()?;
    Ok((uid, key))
}

fn save_features(tx: &Connection, biz: i64, list: &[String]) -> AppResult<()> {
    tx.execute("UPDATE feature_settings SET is_enabled = 0 WHERE business_id = ?1", [biz])?;
    for f in list {
        if f.is_empty() || f.len() > 40 || !f.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_') {
            return invalid("Unknown module");
        }
        tx.execute("INSERT INTO feature_settings (business_id, feature_key, is_enabled) VALUES (?1, ?2, 1) ON CONFLICT(business_id, feature_key) DO UPDATE SET is_enabled = 1, updated_at = datetime('now')", params![biz, f])?;
    }
    Ok(())
}

fn save_printer(tx: &Connection, biz: i64, p: &PrinterIn) -> AppResult<()> {
    if !["RECEIPT", "BARCODE", "A4"].contains(&p.role.as_str()) {
        return invalid("Unknown printer role");
    }
    if p.printer_name.trim().is_empty() {
        tx.execute("DELETE FROM printer_settings WHERE business_id = ?1 AND role = ?2", params![biz, p.role])?;
        return Ok(());
    }
    tx.execute(
        "INSERT INTO printer_settings (business_id, role, printer_name, paper_size, copies, auto_print) VALUES (?1,?2,?3,?4,?5,?6)
         ON CONFLICT(business_id, role) DO UPDATE SET printer_name = excluded.printer_name, paper_size = excluded.paper_size, copies = excluded.copies, auto_print = excluded.auto_print, updated_at = datetime('now')",
        params![biz, p.role, text(&p.printer_name, "Printer", 200)?, text(&p.paper_size, "Paper size", 40)?, p.copies.clamp(1, 5), p.auto_print as i64],
    )?;
    Ok(())
}

/// Settings the UI may write, each with its own check. Anything else is refused.
fn save_kv(tx: &Connection, m: &serde_json::Map<String, Value>) -> AppResult<()> {
    for (k, v) in m {
        let s = match v {
            Value::String(s) => s.trim().to_string(),
            Value::Bool(b) => (*b as i64).to_string(),
            Value::Number(n) => n.to_string(),
            _ => return invalid(format!("Invalid value for {k}")),
        };
        let int = |lo: i64, hi: i64| s.parse::<i64>().is_ok_and(|n| (lo..=hi).contains(&n));
        let ok = match k.as_str() {
            "idle_lock_minutes" => int(0, 480),
            "backup_retention_days" => int(1, 3650),
            "loyalty_cents_per_point" | "loyalty_point_value_cents" => int(1, 100_000_000),
            "service_tax_bps" => int(0, 10_000),
            "prices_include_tax" | "backup_daily" | "backup_on_exit" => int(0, 1),
            "scale_prefix" => s.is_empty() || (s.len() == 2 && s.bytes().all(|b| b.is_ascii_digit())),
            "scale_value" => ["WEIGHT", "PRICE"].contains(&s.as_str()),
            "theme" => ["light", "dark"].contains(&s.as_str()),
            "backup_external_dir" => s.is_empty() || std::path::Path::new(&s).is_absolute(),
            _ => false,
        };
        if !ok {
            return invalid(format!("Invalid setting: {k}"));
        }
        set_setting(tx, k, &s)?;
    }
    Ok(())
}

/// What the UI needs before sign-in: names and look only.
pub fn boot(conn: &Connection) -> AppResult<Value> {
    if !initialized(conn)? {
        return Ok(json!({ "initialized": false }));
    }
    let b = row(conn, "SELECT store_name, language, is_demo FROM businesses LIMIT 1", [])?.unwrap();
    Ok(json!({ "initialized": true, "store_name": b["store_name"], "language": b["language"], "is_demo": b["is_demo"] == 1, "theme": setting(conn, "theme") }))
}

pub fn config(ctx: &Ctx) -> AppResult<Value> {
    let c = &*ctx.conn;
    let biz = ctx.me.business_id;
    let b = row(c, "SELECT * FROM businesses WHERE id = ?1", [biz])?.unwrap();
    let mut settings = serde_json::Map::new();
    for r in rows(c, "SELECT key, value FROM application_settings", [])? {
        settings.insert(r["key"].as_str().unwrap().into(), r["value"].clone());
    }
    let feats: Vec<Value> = rows(c, "SELECT feature_key FROM feature_settings WHERE business_id = ?1 AND is_enabled = 1", [biz])?.into_iter().map(|r| r["feature_key"].clone()).collect();
    Ok(json!({
        "business": b, "features": feats, "custom": crate::license::custom(c, ctx.dirs), "pro": crate::license::pro(c, ctx.dirs), "settings": settings, "today": today(c),
        "profiles": rows(c, "SELECT code, display_name, display_name_si, description, default_units_json, default_template_type, service_billing_enabled FROM business_profiles ORDER BY id", [])?,
        "units": rows(c, "SELECT id, code, name, symbol, dimension, decimal_places, allow_fraction FROM units ORDER BY id", [])?,
        "printers": rows(c, "SELECT role, printer_name, paper_size, copies, auto_print FROM printer_settings WHERE business_id = ?1", [biz])?,
        "invoice_templates": rows(c, "SELECT id, name, paper_format, config_json, is_default FROM invoice_templates WHERE business_id = ?1", [biz])?,
        "barcode_templates": rows(c, "SELECT id, name, columns, width_mm, height_mm, gap_h_mm, gap_v_mm, config_json, is_default FROM barcode_templates WHERE business_id = ?1", [biz])?,
        "logo": logo(ctx.dirs),
        "session": ctx.me,
        "data_dir": ctx.dirs.root,
    }))
}

fn logo(d: &crate::db::DataDirectories) -> Option<String> {
    use base64::Engine;
    for (f, m) in [("logo.png", "image/png"), ("logo.jpg", "image/jpeg")] {
        if let Ok(b) = std::fs::read(d.logos_dir.join(f)) {
            return Some(format!("data:{m};base64,{}", base64::engine::general_purpose::STANDARD.encode(b)));
        }
    }
    None
}

pub fn save_logo(ctx: &mut Ctx, data: Option<Vec<u8>>) -> AppResult<Value> {
    if let Some(b) = &data {
        let name = if b.starts_with(&[0x89, b'P', b'N', b'G']) { "logo.png" } else if b.starts_with(&[0xFF, 0xD8, 0xFF]) { "logo.jpg" } else { return invalid("Use a PNG or JPG image") };
        if b.len() > 1_000_000 {
            return invalid("Use a logo smaller than 1 MB");
        }
        for f in ["logo.png", "logo.jpg"] {
            let _ = std::fs::remove_file(ctx.dirs.logos_dir.join(f));
        }
        std::fs::write(ctx.dirs.logos_dir.join(name), b)?;
    } else {
        for f in ["logo.png", "logo.jpg"] {
            let _ = std::fs::remove_file(ctx.dirs.logos_dir.join(f));
        }
    }
    config(ctx)
}

#[derive(Deserialize)]
pub struct SaveConfig {
    pub business: Option<BusinessIn>,
    pub features: Option<Vec<String>>,
    pub printers: Option<Vec<PrinterIn>>,
    pub settings: Option<serde_json::Map<String, Value>>,
}

pub fn save_config(ctx: &mut Ctx, s: SaveConfig) -> AppResult<Value> {
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    let tx = ctx.conn.transaction_with_behavior(Immediate)?;
    if let Some(b) = &s.business {
        let (name, prefix, cur) = check_business(b)?;
        let before = row(&tx, "SELECT * FROM businesses WHERE id = ?1", [biz])?;
        activate_profile(&tx, &b.business_type)?; // only a pointer moves: products, sales and ledgers are untouched
        tx.execute(
            "UPDATE businesses SET store_name=?1, registration_name=?2, business_type=?3, address=?4, phone=?5, email=?6, currency_code=?7, currency_symbol=?8, timezone=?9, tax_registration_no=?10, invoice_prefix=?11, invoice_start_number=?12, language=?13, updated_at=datetime('now') WHERE id=?14",
            params![name, opt_text(&b.registration_name, 160), b.business_type, opt_text(&b.address, 300), opt_text(&b.phone, 60), opt_text(&b.email, 120), cur, if cur == "LKR" { "Rs." } else { &cur }, b.timezone, opt_text(&b.tax_registration_no, 60), prefix, b.invoice_start_number, b.language, biz],
        )?;
        audit(&tx, biz, Some(user), "BUSINESS_UPDATED", "business", biz, before.as_ref(), None)?;
    }
    if let Some(f) = &s.features {
        save_features(&tx, biz, f)?;
        audit(&tx, biz, Some(user), "MODULES_UPDATED", "business", biz, None, Some(&json!(f)))?;
    }
    for p in s.printers.iter().flatten() {
        save_printer(&tx, biz, p)?;
    }
    if let Some(m) = &s.settings {
        save_kv(&tx, m)?;
        audit(&tx, biz, Some(user), "SETTINGS_UPDATED", "settings", biz, None, Some(&Value::Object(m.clone())))?;
    }
    tx.commit()?;
    config(ctx)
}

pub fn save_template(ctx: &mut Ctx, kind: &str, t: Value) -> AppResult<Value> {
    let biz = ctx.me.business_id;
    let name = text(t["name"].as_str().unwrap_or("Default"), "Template name", 60)?;
    let cfg = t["config"].to_string();
    if !t["config"].is_object() || cfg.len() > 20_000 {
        return invalid("Invalid template");
    }
    let tx = ctx.conn.transaction()?;
    if kind == "invoice" {
        let f = t["paper_format"].as_str().unwrap_or("");
        if !["THERMAL_58MM", "THERMAL_80MM", "A4", "A5"].contains(&f) {
            return invalid("Unknown paper format");
        }
        tx.execute("DELETE FROM invoice_templates WHERE business_id = ?1 AND paper_format = ?2", params![biz, f])?;
        tx.execute("UPDATE invoice_templates SET is_default = 0 WHERE business_id = ?1", [biz])?;
        tx.execute("INSERT INTO invoice_templates (business_id, name, paper_format, config_json, is_default) VALUES (?1,?2,?3,?4,1)", params![biz, name, f, cfg])?;
    } else {
        let n = |k: &str, lo: i64, hi: i64| t[k].as_i64().filter(|v| (lo..=hi).contains(v)).ok_or_else(|| AppError::Validation(format!("Check the label {}", k.replace('_', " "))));
        tx.execute("DELETE FROM barcode_templates WHERE business_id = ?1", [biz])?;
        tx.execute("INSERT INTO barcode_templates (business_id, name, columns, width_mm, height_mm, gap_h_mm, gap_v_mm, config_json, is_default) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,1)", params![biz, name, n("columns", 1, 3)?, n("width_mm", 15, 110)?, n("height_mm", 10, 150)?, n("gap_h_mm", 0, 20)?, n("gap_v_mm", 0, 20)?, cfg])?;
    }
    tx.commit()?;
    config(ctx)
}

#[derive(Deserialize)]
pub struct UserIn {
    pub id: Option<i64>,
    pub full_name: String,
    pub username: String,
    pub password: Option<String>,
    pub pin: Option<String>,
    pub roles: Vec<String>,
    pub active: bool,
}

pub fn users(ctx: &Ctx) -> AppResult<Value> {
    Ok(json!({
        "users": rows(ctx.conn, "SELECT u.id, u.full_name, u.username, u.is_active, u.last_login_at, u.locked_until, (SELECT group_concat(r.code) FROM user_roles x JOIN roles r ON r.id = x.role_id WHERE x.user_id = u.id) AS roles FROM users u WHERE u.business_id = ?1 ORDER BY u.id", [ctx.me.business_id])?,
        "roles": rows(ctx.conn, "SELECT code, name, description FROM roles ORDER BY id", [])?,
        "events": rows(ctx.conn, "SELECT username, event_type, success, reason, created_at FROM authentication_events ORDER BY id DESC LIMIT 100", [])?,
    }))
}

pub fn save_user(ctx: &mut Ctx, u: UserIn) -> AppResult<Value> {
    let biz = ctx.me.business_id;
    let (name, uname) = (text(&u.full_name, "Name", 120)?, clean_username(&u.username)?);
    let owner = ctx.me.roles.iter().any(|r| r == "OWNER");
    let pw = u.password.as_deref().filter(|p| !p.is_empty());
    let pin = u.pin.as_deref().filter(|p| !p.is_empty());
    if let Some(p) = pw { check_password_rules(p)? }
    if let Some(p) = pin { check_pin_rules(p)? }
    let tx = ctx.conn.transaction_with_behavior(Immediate)?;
    let target_owner = match u.id {
        Some(id) => scalar(&tx, "SELECT COUNT(*) FROM user_roles x JOIN roles r ON r.id = x.role_id WHERE x.user_id = ?1 AND r.code = 'OWNER'", [id])? > 0,
        None => false,
    };
    if !owner && (target_owner || u.roles.iter().any(|r| r == "OWNER")) {
        return Err(AppError::Forbidden("Only an owner can change an owner account".into()));
    }
    if opt_scalar(&tx, "SELECT id FROM users WHERE lower(username) = lower(?1) AND id IS NOT ?2", params![uname, u.id])?.is_some() {
        return rule("That username is taken");
    }
    let id = match u.id {
        Some(id) => {
            if tx.execute("UPDATE users SET full_name=?1, username=?2, is_active=?3, failed_login_attempts=0, locked_until=NULL, updated_at=datetime('now') WHERE id=?4 AND business_id=?5", params![name, uname, u.active as i64, id, biz])? != 1 {
                return invalid("Unknown user");
            }
            id
        }
        None => {
            let p = pw.ok_or_else(|| AppError::Validation("Set a password for the new user".into()))?;
            tx.execute("INSERT INTO users (business_id, full_name, username, password_hash) VALUES (?1,?2,?3,?4)", params![biz, name, uname, hash_secret(p)?])?;
            tx.last_insert_rowid()
        }
    };
    if let Some(p) = pw { tx.execute("UPDATE users SET password_hash = ?1 WHERE id = ?2", params![hash_secret(p)?, id])?; }
    if let Some(p) = pin { tx.execute("UPDATE users SET pin_hash = ?1 WHERE id = ?2", params![hash_secret(p)?, id])?; }
    set_roles(&tx, id, &u.roles)?;
    if scalar(&tx, "SELECT COUNT(*) FROM users u JOIN user_roles x ON x.user_id = u.id JOIN roles r ON r.id = x.role_id WHERE r.code = 'OWNER' AND u.is_active = 1 AND u.business_id = ?1", [biz])? == 0 {
        return rule("The store must keep at least one active owner");
    }
    audit(&tx, biz, Some(ctx.me.user_id), "USER_SAVED", "user", id, None, Some(&json!({"username": uname, "roles": u.roles, "active": u.active, "password_changed": pw.is_some()})))?;
    tx.commit()?;
    users(ctx)
}
