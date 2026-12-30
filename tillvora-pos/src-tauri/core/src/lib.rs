//! One engine, one entry point. The Tauri shell, the UI tests and the Rust tests all go through [`Core::invoke`],
//! so authorisation cannot be skipped by any caller.
pub mod admin;
pub mod auth;
pub mod billing;
pub mod catalog;
pub mod ctx;
pub mod db;
pub mod error;
pub mod license;
pub mod printing;
pub mod reports;
pub mod trade;
pub mod units;
pub mod util;

use auth::Kind;
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use ctx::{Approvals, Ctx};
use db::{backup, DataDirectories};
use error::{invalid, AppError, AppResult};
use rusqlite::{params, Connection};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};
use util::*;

struct Inner {
    conn: Connection,
    user: Option<i64>,
    locked: bool,
    last_active: Instant,
    approvals: Approvals,
}

pub struct Core {
    inner: Mutex<Inner>,
    pub dirs: DataDirectories,
}

/// Who may run a command. Anything not listed here does not exist.
enum Access {
    Public,
    /// Any signed-in, unlocked user
    Session,
    /// Any one of these permissions
    Any(&'static [&'static str]),
}

fn access(cmd: &str) -> Option<Access> {
    use Access::*;
    Some(match cmd {
        "update_check" | "boot" | "setup" | "login" | "logout" | "lock" | "recover" | "setup_restore" | "setup_verify" | "printers" => Public,
        "config" | "session" | "approve" | "draft_save" | "draft_load" | "license_status" | "custom_sample" | "print_raster" | "save_file" => Session,
        "scan" | "product_list" | "service_list" => Any(&["pos.bill", "inventory.view", "inventory.manage"]),
        "sale_quote" | "sale_finalize" | "hold" | "held_list" | "recall" => Any(&["pos.bill"]),
        "sale_search" | "sale_get" | "sale_printed" => Any(&["sales.view", "pos.bill"]),
        // The permission itself is checked inside, where a manager approval can stand in for it
        "sale_void" | "sale_revise" | "sale_return" => Any(&["pos.bill", "pos.void_or_revise", "pos.return"]),
        "product_get" => Any(&["inventory.view", "inventory.manage"]),
        "product_save" | "product_import" | "batch_status" | "special_price" | "service_save" | "promo_save" | "promo_list" => Any(&["inventory.manage"]),
        "stock_opening" | "stock_adjust" => Any(&["inventory.adjust"]),
        "customer_list" => Any(&["customers.view", "customers.manage", "pos.bill"]),
        "customer_save" | "customer_receipt" | "customer_ledger" => Any(&["customers.manage"]),
        "supplier_list" | "supplier_save" | "supplier_payment" | "supplier_ledger" => Any(&["suppliers.manage", "purchases.manage"]),
        "purchase_list" | "po_create" | "po_get" | "grn_create" | "grn_get" | "purchase_return" => Any(&["purchases.manage"]),
        "shift_status" | "shift_report" | "shift_open" | "shift_close" | "drawer_move" => Any(&["shift.manage"]),
        "money_record" | "money_list" => Any(&["expenses.manage"]),
        "quote_save" | "quote_get" | "document_list" | "delivery_create" | "delivery_get" | "document_status" => Any(&["quotes.manage"]),
        "repair_list" | "repair_save" | "warranty_check" => Any(&["repairs.manage"]),
        "report_summary" | "report_table" | "report_export" | "dashboard" | "insights" | "layout_save" => Any(&["reports.financial"]),
        "config_save" | "template_save" | "logo_save" | "license_request" | "license_install" | "license_activate" | "license_refresh" => Any(&["settings.manage"]),
        "backup_create" | "backup_list" | "backup_password" | "backup_protection" | "backup_verify" | "backup_restore" => Any(&["backup.manage"]),
        "user_list" | "user_save" => Any(&["users.manage"]),
        _ => return None,
    })
}

/// Commands of functions made for one customer, and the name the licence must carry. See docs/CUSTOM_FUNCTIONS.md.
fn custom_function(cmd: &str) -> Option<&'static str> {
    match cmd {
        "custom_sample" => Some("x_sample"),
        _ => None,
    }
}

/// Commands that need the Professional package. Everything Standard had before 1.7 stays in Standard.
fn professional(cmd: &str) -> bool {
    matches!(cmd, "insights" | "layout_save")
}

fn s(a: &Value, k: &str) -> String {
    a[k].as_str().unwrap_or_default().to_string()
}
fn id(a: &Value) -> AppResult<i64> {
    a["id"].as_i64().ok_or_else(|| AppError::Validation("Missing id".into()))
}
fn bytes(a: &Value, k: &str) -> AppResult<Vec<u8>> {
    B64.decode(a[k].as_str().unwrap_or("")).map_err(|_| AppError::Validation("Invalid file data".into()))
}
fn tokens(a: &Value) -> Vec<String> {
    a["approvals"].as_array().map(|v| v.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default()
}
fn pass(a: &Value) -> Option<String> {
    a["passphrase"].as_str().filter(|p| !p.is_empty()).map(String::from)
}

impl Core {
    pub fn open(dirs: DataDirectories) -> AppResult<Self> {
        // Leftovers from an interrupted backup or restore check
        for e in std::fs::read_dir(&dirs.root)?.flatten().chain(std::fs::read_dir(&dirs.database_dir)?.flatten()) {
            let n = e.file_name().to_string_lossy().into_owned();
            if n.starts_with("restore-stage-") {
                let _ = std::fs::remove_dir_all(e.path());
            } else if n.starts_with("backup-stage-") {
                let _ = std::fs::remove_file(e.path());
            }
        }
        recover_interrupted_restore(&dirs)?;
        db::crypt::settle(&dirs)?;
        let mut conn = db::crypt::open_live(&dirs)?;
        let plain = !db::crypt::is_encrypted(&dirs) && admin::initialized(&conn)?;
        if plain || db::needs_upgrade(&conn)? {
            pre_upgrade_copy(&conn, &dirs)?;
        }
        db::run_migrations(&mut conn)?;
        let conn = db::crypt::protect_existing(conn, &dirs)?;
        Ok(Self { inner: Mutex::new(Inner { conn, user: None, locked: false, last_active: Instant::now(), approvals: Approvals::new() }), dirs })
    }

    fn guard(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub fn scheduled_backup(&self, kind: &str) -> AppResult<Option<Value>> {
        backup::scheduled(&self.guard().conn, &self.dirs, kind)
    }

    pub fn invoke(&self, cmd: &str, a: Value) -> AppResult<Value> {
        let need = access(cmd).ok_or_else(|| AppError::Forbidden("Unknown command".into()))?;
        // Before the database lock: billing never waits for the internet
        if cmd == "update_check" {
            return Ok(license::newer());
        }
        let mut g = self.guard();
        let g = &mut *g;
        if let Access::Public = need {
            return self.public(g, cmd, a);
        }
        let idle = setting_i64(&g.conn, "idle_lock_minutes", 10);
        if idle > 0 && g.last_active.elapsed() > Duration::from_secs(idle as u64 * 60) {
            g.locked = true;
        }
        let user = g.user.filter(|_| !g.locked).ok_or_else(|| AppError::Auth("Sign in to continue".into()))?;
        // Read on every call, so disabling a user or changing a role takes effect at once
        let Some(me) = auth::load_session(&g.conn, user)? else {
            g.user = None;
            return Err(AppError::Auth("This account is no longer active".into()));
        };
        if let Access::Any(p) = need {
            if !p.iter().any(|x| me.can(x)) {
                return Err(AppError::Forbidden("Your role does not allow this".into()));
            }
        }
        if let Some(f) = custom_function(cmd) {
            if !license::custom(&g.conn, &self.dirs).iter().any(|x| x == f) {
                return Err(AppError::License("This function is not part of your licence".into()));
            }
        }
        if professional(cmd) && !license::pro(&g.conn, &self.dirs) {
            return Err(AppError::License("This is part of the Professional package".into()));
        }
        if cmd != "session" {
            g.last_active = Instant::now();
        }
        let restored = cmd == "backup_restore";
        let mut ctx = Ctx { conn: &mut g.conn, dirs: &self.dirs, me, approvals: &mut g.approvals };
        let out = run(&mut ctx, cmd, a)?;
        if restored {
            g.user = None; // accounts may differ in the restored store
            g.approvals.clear();
        }
        Ok(out)
    }

    fn public(&self, g: &mut Inner, cmd: &str, a: Value) -> AppResult<Value> {
        let fresh = |g: &Inner| -> AppResult<()> {
            if admin::initialized(&g.conn)? {
                return Err(AppError::Forbidden("This store is already set up. Sign in as an administrator.".into()));
            }
            Ok(())
        };
        match cmd {
            "boot" => {
                let mut b = admin::boot(&g.conn)?;
                b["signed_in"] = (g.user.is_some() && !g.locked).into();
                Ok(b)
            }
            "setup" => {
                fresh(g)?;
                let (uid, key) = admin::setup(&mut g.conn, parse(a)?)?;
                self.sign_in(g, uid);
                Ok(json!({ "offline_recovery_key": key }))
            }
            "setup_verify" => {
                fresh(g)?;
                backup::verify(&self.dirs, Path::new(&s(&a, "path")), pass(&a).as_deref())
            }
            "setup_restore" => {
                fresh(g)?;
                backup::restore(&mut g.conn, &self.dirs, Path::new(&s(&a, "path")), pass(&a).as_deref(), None)
            }
            "login" => {
                let kind = if a["pin"] == true { Kind::Pin } else { Kind::Password };
                let event = if kind == Kind::Pin { "LOGIN_PIN" } else { "LOGIN_PASSWORD" };
                g.user = None;
                let uid = auth::verify_user(&g.conn, &s(&a, "username"), &s(&a, "secret"), kind, event)?;
                self.sign_in(g, uid);
                Ok(json!({ "ok": true }))
            }
            "logout" => {
                if let Some(u) = g.user.take() {
                    auth::log(&g.conn, Some(u), "", "LOGOUT", true, None)?;
                }
                g.approvals.clear();
                Ok(json!({ "ok": true }))
            }
            "lock" => {
                g.locked = true;
                Ok(json!({ "ok": true }))
            }
            "recover" => {
                let key = auth::recover(&mut g.conn, &s(&a, "username"), &s(&a, "recovery_key"), &s(&a, "new_password"))?;
                g.user = None;
                g.approvals.clear();
                Ok(json!({ "offline_recovery_key": key }))
            }
            _ => Ok(serde_json::to_value(printing::list_installed_printers()?)?),
        }
    }

    fn sign_in(&self, g: &mut Inner, uid: i64) {
        g.user = Some(uid);
        g.locked = false;
        g.last_active = Instant::now();
        g.approvals.clear();
    }
}

/// A crash between the two renames of a restore leaves the old database in restore-previous-*. Put it back.
fn recover_interrupted_restore(d: &DataDirectories) -> AppResult<()> {
    for e in std::fs::read_dir(&d.root)?.flatten() {
        if e.file_name().to_string_lossy().starts_with("restore-previous-") {
            let old = e.path().join("tillvora.db");
            if !d.database_path.exists() && old.exists() {
                std::fs::rename(old, &d.database_path)?;
                for x in db::ASSET_DIRS {
                    if e.path().join(x).exists() {
                        let _ = std::fs::remove_dir_all(d.root.join(x));
                        std::fs::rename(e.path().join(x), d.root.join(x))?;
                    }
                }
            }
            // Otherwise the folder is kept: it holds the previous store and is only removed after a clean restore.
        }
    }
    Ok(())
}

fn pre_upgrade_copy(conn: &Connection, d: &DataDirectories) -> AppResult<PathBuf> {
    let v = backup::create(conn, d, None, "PRE_UPDATE", None, None)?;
    Ok(PathBuf::from(v["backup_path"].as_str().unwrap_or_default()))
}

fn run(c: &mut Ctx, cmd: &str, a: Value) -> AppResult<Value> {
    let biz = c.me.business_id;
    match cmd {
        "session" => Ok(serde_json::to_value(&c.me)?),
        "config" => admin::config(c),
        "config_save" => admin::save_config(c, parse(a)?),
        "template_save" => admin::save_template(c, &s(&a, "kind"), a["template"].clone()),
        "logo_save" => {
            let d = if a["data"].is_string() { Some(bytes(&a, "data")?) } else { None };
            admin::save_logo(c, d)
        }
        "user_list" => admin::users(c),
        "user_save" => admin::save_user(c, parse(a)?),
        "approve" => {
            let k = if a["pin"] == true { Kind::Pin } else { Kind::Password };
            Ok(json!({ "token": c.grant(&s(&a, "username"), &s(&a, "secret"), k, &s(&a, "permission"))? }))
        }
        // Billing
        "sale_quote" => billing::quote(c, parse(a)?),
        "sale_finalize" => billing::finalize(c, parse(a)?),
        "sale_search" => billing::search(c.conn, biz, parse(a)?),
        "sale_get" => billing::receipt(c.conn, biz, id(&a)?),
        "sale_printed" => {
            c.conn.execute("UPDATE sales SET print_count = print_count + 1 WHERE id = ?1 AND business_id = ?2", params![id(&a)?, biz])?;
            billing::receipt(c.conn, biz, id(&a)?)
        }
        "sale_void" => billing::corrections::void(c, id(&a)?, &s(&a, "reason"), &tokens(&a)),
        "sale_revise" => billing::corrections::revise(c, id(&a)?, &s(&a, "reason"), parse(a["sale"].clone())?),
        "sale_return" => billing::corrections::process_return(c, parse(a)?),
        "hold" => billing::hold(c, a["label"].as_str().map(String::from), a["payload"].clone(), "HOLD"),
        "held_list" => billing::held(c),
        "recall" => billing::recall(c, Some(id(&a)?)),
        "draft_save" => billing::hold(c, None, a["payload"].clone(), "DRAFT"),
        "draft_load" => billing::recall(c, None),
        // Catalogue and stock
        "scan" => catalog::scan(c, &s(&a, "code")),
        "product_list" => catalog::list(c, parse(a)?),
        "product_get" => {
            let mut p = catalog::get(c.conn, biz, id(&a)?)?;
            if !c.me.can("inventory.manage") {
                p.as_object_mut().unwrap().remove("cost_per_base_cents");
                p.as_object_mut().unwrap().remove("movements");
            }
            Ok(p)
        }
        "product_save" => catalog::save(c, parse(a)?),
        "product_import" => catalog::import(c, &s(&a, "file"), &bytes(&a, "data")?, a["commit"] == true),
        "batch_status" => catalog::batch_status(c, id(&a)?, &s(&a, "status"), &s(&a, "reason")),
        "special_price" => catalog::special_price(c, parse(a)?),
        "stock_opening" => catalog::opening(c, parse(a)?),
        "stock_adjust" => catalog::adjust(c, parse(a)?),
        "service_list" => catalog::services(c.conn, biz, a["all"] == true),
        "service_save" => catalog::save_service(c, parse(a)?),
        "promo_list" => catalog::promos(c.conn, biz),
        "promo_save" => catalog::save_promo(c, parse(a)?),
        // Trade
        "customer_list" => trade::customers(c.conn, biz, &s(&a, "query")),
        "customer_save" => trade::save_customer(c, parse(a)?),
        "customer_receipt" => trade::customer_receipt(c, parse(a)?),
        "customer_ledger" => trade::ledger(c.conn, biz, "customer", id(&a)?),
        "supplier_list" => trade::suppliers(c.conn, biz, &s(&a, "query")),
        "supplier_save" => trade::save_supplier(c, parse(a)?),
        "supplier_payment" => trade::supplier_payment(c, parse(a)?),
        "supplier_ledger" => trade::ledger(c.conn, biz, "supplier", id(&a)?),
        "purchase_list" => trade::purchases(c.conn, biz),
        "po_create" => trade::create_po(c, parse(a)?),
        "po_get" => trade::po(c.conn, biz, id(&a)?),
        "grn_create" => trade::create_grn(c, parse(a)?),
        "grn_get" => trade::grn(c.conn, biz, id(&a)?),
        "purchase_return" => trade::purchase_return(c, parse(a)?),
        "shift_status" => trade::shift_status(c),
        "shift_report" => trade::shift_report(c, id(&a)?),
        "shift_open" => trade::shift_open(c, a["opening_cents"].as_i64().unwrap_or(-1)),
        "shift_close" => trade::shift_close(c, a["denominations"].clone(), a["notes"].as_str().map(String::from)),
        "drawer_move" => trade::drawer(c, a["amount_cents"].as_i64().unwrap_or(0), &s(&a, "direction"), &s(&a, "note")),
        "money_record" => trade::record_money(c, parse(a)?),
        "money_list" => trade::money_list(c.conn, biz),
        "quote_save" => trade::quote_save(c, parse(a["sale"].clone())?, a["valid_until"].as_str().filter(|x| !x.is_empty()).map(String::from)),
        "quote_get" => trade::quotation(c.conn, biz, id(&a)?),
        "document_list" => trade::documents(c.conn, biz),
        "delivery_create" => trade::delivery_create(c, parse(a)?),
        "delivery_get" => trade::delivery(c.conn, biz, id(&a)?),
        "document_status" => trade::set_status(c, &s(&a, "entity"), id(&a)?, &s(&a, "status")),
        "repair_list" => trade::repairs(c.conn, biz),
        "repair_save" => trade::save_repair(c, parse(a)?),
        "warranty_check" => trade::warranty(c.conn, biz, &s(&a, "serial")),
        // Reports
        "dashboard" => reports::dashboard(c.conn, biz),
        "insights" => reports::insights(c.conn, biz, &s(&a, "from"), &s(&a, "to")),
        "layout_save" => reports::save_layout(c.conn, &a["layout"]),
        "report_summary" => reports::summary(c.conn, biz, &s(&a, "from"), &s(&a, "to")),
        "report_table" => Ok(reports::table(c.conn, biz, &s(&a, "kind"), &s(&a, "from"), &s(&a, "to"))?.into()),
        "report_export" => {
            let (kind, from, to) = (s(&a, "kind"), s(&a, "from"), s(&a, "to"));
            let data = if kind == "summary" {
                let v = reports::summary(c.conn, biz, &from, &to)?;
                v.as_object().unwrap().iter().filter(|(k, _)| k.ends_with("_cents")).map(|(k, v)| json!({ "measure": reports::title(k), "value_cents": v })).collect()
            } else {
                reports::table(c.conn, biz, &kind, &from, &to)?
            };
            let ext = if a["format"] == "csv" { "csv" } else { "xlsx" };
            let body = reports::export(&data, &kind, ext)?;
            write_out(c, a["path"].as_str(), &format!("Tillvora_{kind}_{from}_{to}.{ext}"), &body)
        }
        "save_file" => write_out(c, a["path"].as_str(), &s(&a, "name"), &bytes(&a, "data")?),
        "print_raster" => {
            let r: printing::Raster = parse(a)?;
            printing::print(&r)?;
            Ok(json!({ "ok": true }))
        }
        // Backup
        "backup_create" => backup::create(c.conn, c.dirs, a["dir"].as_str().filter(|x| !x.is_empty()).map(Path::new), "MANUAL", Some(c.me.user_id), pass(&a).as_deref()),
        "backup_list" => {
            let mut v = rows(c.conn, "SELECT id, backup_path, backup_type, file_size_bytes, sha256_checksum, is_encrypted, created_at FROM backup_history WHERE business_id = ?1 ORDER BY id DESC LIMIT 100", [biz])?;
            for b in &mut v {
                b["exists"] = Path::new(b["backup_path"].as_str().unwrap_or("")).exists().into();
            }
            Ok(v.into())
        }
        "backup_protection" => Ok(json!({ "password_set": db::crypt::backup_password(c.dirs).is_some(), "database_encrypted": db::crypt::is_encrypted(c.dirs) })),
        "backup_password" => {
            c.reauth(&s(&a, "admin_password"))?;
            let p = pass(&a);
            if p.as_ref().is_some_and(|p| p.chars().count() < 8) {
                return invalid("Use a backup password of at least 8 characters");
            }
            db::crypt::set_backup_password(c.dirs, p.as_deref())?;
            let n = match &p { Some(p) => backup::protect_old(c.conn, c.dirs, p)?, None => 0 };
            audit(c.conn, biz, Some(c.me.user_id), if p.is_some() { "BACKUP_PASSWORD_SET" } else { "BACKUP_PASSWORD_REMOVED" }, "backup", "password", None, None)?;
            Ok(json!({ "protected": n }))
        }
        "backup_verify" => {
            let p = s(&a, "path");
            // This computer's own password is tried first; a file from elsewhere asks for its own
            if backup::is_encrypted(Path::new(&p)) && pass(&a).is_none() {
                if let Some(v) = db::crypt::backup_password(c.dirs).and_then(|own| backup::verify(c.dirs, Path::new(&p), Some(&own)).ok()) {
                    return Ok(v);
                }
                return Ok(json!({ "encrypted": true }));
            }
            backup::verify(c.dirs, Path::new(&p), pass(&a).as_deref())
        }
        "backup_restore" => {
            c.reauth(&s(&a, "admin_password"))?;
            let pw = pass(&a).or_else(|| db::crypt::backup_password(c.dirs));
            backup::restore(c.conn, c.dirs, Path::new(&s(&a, "path")), pw.as_deref(), Some(c.me.user_id))
        }
        // Licence
        "license_status" => license::status(c.conn, c.dirs),
        "license_refresh" => { license::refresh(c.conn, c.dirs, &s(&a, "label"))?; license::status(c.conn, c.dirs) }
        "custom_sample" => Ok(json!({ "ok": true })),
        "license_request" => Ok(serde_json::to_value(license::Device::load(c.dirs)?.request(&s(&a, "label"))?)?),
        "license_install" => {
            license::install(c.dirs, &s(&a, "body"))?;
            license::status(c.conn, c.dirs)
        }
        "license_activate" => {
            license::activate_online(c.dirs, &s(&a, "token"), &s(&a, "label"))?;
            license::status(c.conn, c.dirs)
        }
        _ => Err(AppError::Forbidden("Unknown command".into())),
    }
}

/// Saves to the path chosen in the system dialog, or to the store's Reports folder.
fn write_out(c: &Ctx, path: Option<&str>, name: &str, body: &[u8]) -> AppResult<Value> {
    let ext_ok = |p: &Path| p.extension().and_then(|e| e.to_str()).is_some_and(|e| ["pdf", "xlsx", "csv", "png", "tillvora-request"].contains(&e.to_lowercase().as_str()));
    let target = match path.filter(|p| !p.is_empty()) {
        Some(p) => PathBuf::from(p),
        None => {
            if name.is_empty() || !name.chars().all(|ch| ch.is_ascii_alphanumeric() || "._- ".contains(ch)) || name.contains("..") {
                return invalid("Invalid file name");
            }
            c.dirs.reports_dir.join(name)
        }
    };
    if !target.is_absolute() || !ext_ok(&target) {
        return invalid("Choose a PDF, Excel, CSV or image file name");
    }
    std::fs::write(&target, body)?;
    Ok(json!({ "path": target }))
}
