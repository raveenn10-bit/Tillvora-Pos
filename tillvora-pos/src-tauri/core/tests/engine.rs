//! Exercises the same `Core::invoke` entry point the desktop shell uses, on real SQLite files.
use rusqlite::Connection;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicU32, Ordering};
use tempfile::TempDir;
use tillvora_core::{db::DataDirectories, Core};

const M: i64 = 1_000_000;
static N: AtomicU32 = AtomicU32::new(1);
fn rid() -> String {
    format!("request-{:06}", N.fetch_add(1, Ordering::Relaxed))
}

struct T {
    dir: TempDir,
    core: Core,
}

impl T {
    fn blank() -> T {
        let dir = tempfile::tempdir().unwrap();
        let core = Core::open(DataDirectories::at(dir.path()).unwrap()).unwrap();
        T { dir, core }
    }
    fn setup(kind: &str, features: &[&str], demo: bool) -> T {
        let t = T::blank();
        t.ok("setup", json!({"business": {"store_name": "Test Store", "business_type": kind, "currency_code": "LKR", "timezone": "Asia/Colombo", "invoice_prefix": "INV", "invoice_start_number": 1, "language": "en"},
            "admin_full_name": "Owner", "admin_username": "owner", "admin_password": "correct-horse", "admin_pin": "1357", "enabled_features": features, "load_demo_data": demo}));
        t
    }
    fn new() -> T {
        T::setup("GENERAL_RETAIL", &[], false)
    }
    fn ok(&self, c: &str, a: Value) -> Value {
        self.core.invoke(c, a.clone()).unwrap_or_else(|e| panic!("{c} {a} failed: {e}"))
    }
    fn err(&self, c: &str, a: Value) -> (String, String) {
        match self.core.invoke(c, a.clone()) {
            Ok(v) => panic!("{c} {a} should have failed, got {v}"),
            Err(e) => (e.code().into(), e.to_string()),
        }
    }
    fn db(&self) -> Connection {
        tillvora_core::db::crypt::open_live(&DataDirectories::at(self.dir.path()).unwrap()).unwrap()
    }
    fn num(&self, q: &str) -> i64 {
        self.db().query_row(q, [], |r| r.get(0)).unwrap()
    }
    fn unit(&self, code: &str) -> i64 {
        self.num(&format!("SELECT id FROM units WHERE code = '{code}'"))
    }
    fn product(&self, unit: &str, retail: i64, stock: i64, extra: Value) -> i64 {
        let mut p = json!({"name": format!("Item {}", rid()), "base_unit_id": self.unit(unit), "cost_cents": retail / 2, "retail_cents": retail, "opening_stock_micro": stock, "allow_fraction": unit != "PCS" && unit != "TAB"});
        for (k, v) in extra.as_object().unwrap() {
            p[k] = v.clone();
        }
        self.ok("product_save", p)["id"].as_i64().unwrap()
    }
    fn stock(&self, id: i64) -> i64 {
        self.num(&format!("SELECT current_stock_micro FROM products WHERE id = {id}"))
    }
    fn login(&self, u: &str, p: &str) {
        self.ok("login", json!({"username": u, "secret": p}));
    }
    fn cashier(&self) {
        self.login("owner", "correct-horse");
        self.ok("user_save", json!({"full_name": "Cashier", "username": "cash", "password": "cashier-pass", "pin": "2468", "roles": ["CASHIER"], "active": true}));
        self.login("cash", "cashier-pass");
    }
    /// Rebuilds every balance from its ledger.
    fn reconcile(&self) {
        assert_eq!(self.num("SELECT COUNT(*) FROM products p WHERE current_stock_micro <> COALESCE((SELECT SUM(qty_delta_micro) FROM stock_movements m WHERE m.product_id = p.id), 0)"), 0, "stock ledger");
        assert_eq!(self.num("SELECT COUNT(*) FROM products p WHERE track_batches = 1 AND current_stock_micro <> COALESCE((SELECT SUM(qty_remaining_micro) FROM product_batches b WHERE b.product_id = p.id), 0)"), 0, "batch stock");
        assert_eq!(self.num("SELECT COUNT(*) FROM products p WHERE track_serials = 1 AND current_stock_micro <> 1000000 * (SELECT COUNT(*) FROM serial_numbers s WHERE s.product_id = p.id AND s.status IN ('IN_STOCK','RETURNED'))"), 0, "serial stock");
        assert_eq!(self.num("SELECT COUNT(*) FROM customers c WHERE current_balance_cents <> COALESCE((SELECT SUM(debit_cents - credit_cents) FROM customer_ledger l WHERE l.customer_id = c.id), 0)"), 0, "customer ledger");
        assert_eq!(self.num("SELECT COUNT(*) FROM suppliers c WHERE current_balance_cents <> COALESCE((SELECT SUM(credit_cents - debit_cents) FROM supplier_ledger l WHERE l.supplier_id = c.id), 0)"), 0, "supplier ledger");
        assert_eq!(self.num("SELECT COUNT(*) FROM cashier_shifts s WHERE expected_cash_cents <> (SELECT SUM(amount_cents) FROM cash_movements m WHERE m.shift_id = s.id)"), 0, "drawer");
        assert_eq!(self.num("SELECT COUNT(*) FROM sales s WHERE net_total_cents <> paid_cents + credit_cents"), 0, "payments cover totals");
        assert_eq!(self.num("SELECT COUNT(*) FROM sales s WHERE net_total_cents <> extra_charges_cents + (SELECT SUM(line_total_cents - alloc_discount_cents) FROM sale_items i WHERE i.sale_id = s.id)"), 0, "lines add up");
        assert_eq!(self.num("SELECT COUNT(*) FROM pragma_foreign_key_check"), 0);
    }
}

fn line(p: i64, unit: i64, qty: i64) -> Value {
    json!({"item_kind": "PRODUCT", "product_id": p, "unit_id": unit, "qty_micro": qty})
}
fn sale(items: Vec<Value>, pays: Value) -> Value {
    json!({"client_request_id": rid(), "items": items, "payments": pays})
}
fn cash(c: i64) -> Value {
    json!([{"method": "CASH", "amount_cents": c}])
}

// Onboarding and persistence ------------------------------------------------------------------
#[test]
fn clean_store_is_empty_then_create_scan_sell_restart_reconcile() {
    let t = T::new();
    assert_eq!(t.ok("product_list", json!({}))["total"], 0);
    let d = t.ok("dashboard", json!({}));
    for k in ["net_sales_cents", "gross_profit_cents", "operating_profit_cents"] {
        assert_eq!(d["today"][k], 0);
    }
    let kg = t.unit("KG");
    let p = t.product("KG", 24_000, 10 * M, json!({"product_code": "RICE", "barcodes": ["8901001000018"]}));
    assert_eq!(t.ok("scan", json!({"code": "8901001000018"}))["product"]["id"], p);
    let r = t.ok("sale_finalize", sale(vec![line(p, t.unit("G"), 250 * M)], cash(10_000)));
    assert_eq!((r["net_total_cents"].as_i64(), r["change_cents"].as_i64()), (Some(6_000), Some(4_000)), "250 g at 240/kg is 60.00");
    assert_eq!(r["invoice_number"], "INV-000001");
    let T { dir, core } = t;
    drop(core);
    let core = Core::open(DataDirectories::at(dir.path()).unwrap()).unwrap();
    let t = T { dir, core };
    assert_eq!(t.ok("boot", json!({}))["store_name"], "Test Store");
    assert_eq!(t.err("product_list", json!({})).0, "AUTH", "a restart signs everyone out");
    t.login("owner", "correct-horse");
    assert_eq!(t.stock(p), 9_750_000);
    let r = t.ok("sale_finalize", sale(vec![line(p, kg, M)], cash(24_000)));
    assert_eq!(r["invoice_number"], "INV-000002");
    t.reconcile();
}

#[test]
fn setup_runs_once_and_settings_persist() {
    let t = T::new();
    let again = json!({"business": {"store_name": "X", "business_type": "GROCERY", "currency_code": "LKR", "timezone": "Asia/Colombo", "invoice_prefix": "A", "invoice_start_number": 1, "language": "en"}, "admin_full_name": "E", "admin_username": "evil", "admin_password": "password123", "admin_pin": "0000"});
    assert_eq!(t.err("setup", again).0, "FORBIDDEN");
    t.ok("config_save", json!({"features": ["loyalty"], "printers": [{"role": "RECEIPT", "printer_name": "XP-80", "paper_size": "THERMAL_80MM"}], "settings": {"backup_retention_days": 45}}));
    let core = Core::open(DataDirectories::at(t.dir.path()).unwrap()).unwrap();
    core.invoke("login", json!({"username": "owner", "secret": "correct-horse"})).unwrap();
    let c = core.invoke("config", json!({})).unwrap();
    assert_eq!((c["features"][0].as_str(), c["printers"][0]["printer_name"].as_str(), c["settings"]["backup_retention_days"].as_str()), (Some("loyalty"), Some("XP-80"), Some("45")));
    assert_eq!(c["profiles"].as_array().unwrap().len(), 13);
    assert!(t.core.invoke("config_save", json!({"settings": {"installed_at": "2099-01-01"}})).is_err(), "protected settings are refused");
}

#[test]
fn profile_switch_keeps_records() {
    let t = T::setup("GROCERY", &[], true);
    let before = t.num("SELECT COUNT(*) FROM products");
    let mut b = t.ok("config", json!({}))["business"].clone();
    for code in ["HARDWARE", "COMMUNICATION", "PHARMACY", "CUSTOM"] {
        b["business_type"] = code.into();
        t.ok("config_save", json!({"business": {"store_name": b["store_name"], "business_type": code, "currency_code": "LKR", "timezone": "Asia/Colombo", "invoice_prefix": "INV", "invoice_start_number": 1, "language": "si"}}));
    }
    assert_eq!(t.num("SELECT COUNT(*) FROM products"), before);
    t.reconcile();
}

// Authorisation -------------------------------------------------------------------------------
#[test]
fn every_protected_command_refuses_without_a_session() {
    let t = T::new();
    t.ok("logout", json!({}));
    let src = include_str!("../src/lib.rs");
    let table = &src[src.find("fn access(").unwrap()..src.find("fn s(a: &Value").unwrap()];
    let mut n = 0;
    for l in table.lines().filter(|l| l.contains("=> Session") || l.contains("=> Any(")) {
        for c in l.split("=>").next().unwrap().split('|') {
            let c = c.trim().trim_matches('"');
            assert_eq!(t.err(c, json!({})).0, "AUTH", "{c}");
            n += 1;
        }
    }
    assert!(n > 60, "only {n} commands found");
    assert_eq!(t.err("drop_everything", json!({})).0, "FORBIDDEN");
}

#[test]
fn a_custom_function_needs_a_licence_that_names_it() {
    let t = T::new();
    assert_eq!(t.err("custom_sample", json!({})).0, "LICENSE");
    assert_eq!(t.ok("config", json!({}))["custom"], json!([]));
    // Nothing the shop can type or save switches it on
    t.ok("config_save", json!({ "features": ["x_sample"] }));
    assert_eq!(t.err("custom_sample", json!({})).0, "LICENSE");
}

#[test]
fn cashier_cannot_reach_management_commands() {
    let t = T::new();
    t.cashier();
    for c in ["product_save", "stock_adjust", "report_summary", "dashboard", "backup_create", "backup_restore", "config_save", "user_save", "user_list", "grn_create", "money_record", "customer_receipt", "license_install"] {
        assert_eq!(t.err(c, json!({})).0, "FORBIDDEN", "{c}");
    }
    t.ok("lock", json!({}));
    assert_eq!(t.err("sale_search", json!({})).0, "AUTH");
    t.ok("login", json!({"username": "cash", "secret": "2468", "pin": true}));
    t.ok("sale_search", json!({}));
}

#[test]
fn disabling_a_user_ends_their_session_immediately() {
    let t = T::new();
    t.cashier();
    t.db().execute("UPDATE users SET is_active = 0 WHERE username = 'cash'", []).unwrap();
    assert_eq!(t.err("config", json!({})).0, "AUTH");
}

#[test]
fn lockout_covers_password_pin_and_recovery() {
    let t = T::new();
    for i in 0..5 {
        let c = [json!({"username": "owner", "secret": "bad"}), json!({"username": "owner", "secret": "0000", "pin": true})][i % 2].clone();
        assert_eq!(t.err("login", c).0, "AUTH");
    }
    assert!(t.err("login", json!({"username": "owner", "secret": "correct-horse"})).1.contains("locked"));
    assert!(t.err("recover", json!({"username": "owner", "recovery_key": "X", "new_password": "new-password"})).1.contains("locked"));
}

#[test]
fn recovery_key_works_once_and_rotates() {
    let t = T::blank();
    let key = t.ok("setup", json!({"business": {"store_name": "S", "business_type": "GROCERY", "currency_code": "LKR", "timezone": "Asia/Colombo", "invoice_prefix": "A", "invoice_start_number": 1, "language": "en"}, "admin_full_name": "E", "admin_username": "boss", "admin_password": "password123", "admin_pin": "0000"}))["offline_recovery_key"].clone();
    let new = t.ok("recover", json!({"username": "boss", "recovery_key": key, "new_password": "another-pass"}))["offline_recovery_key"].clone();
    assert_ne!(new, key);
    assert_eq!(t.err("recover", json!({"username": "boss", "recovery_key": key, "new_password": "third-pass-x"})).0, "AUTH");
    t.login("boss", "another-pass");
}

#[test]
fn manager_approval_is_single_use_and_bound_to_one_permission() {
    let t = T::new();
    let p = t.product("PCS", 10_000, 50 * M, json!({}));
    let u = t.unit("PCS");
    t.cashier();
    let mut s = sale(vec![line(p, u, M)], cash(9_000));
    s["items"][0]["discount_cents"] = 1_000.into();
    assert_eq!(t.err("sale_finalize", s.clone()), ("NEEDS_APPROVAL".into(), "Approval required: pos.discount.line".into()));
    assert_eq!(t.err("approve", json!({"username": "cash", "secret": "cashier-pass", "permission": "pos.discount.line"})).0, "FORBIDDEN", "no self approval");
    assert_eq!(t.err("approve", json!({"username": "owner", "secret": "correct-horse", "permission": "users.manage"})).0, "FORBIDDEN");
    let wrong = t.ok("approve", json!({"username": "owner", "secret": "1357", "pin": true, "permission": "pos.return"}))["token"].clone();
    s["approvals"] = json!([wrong]);
    assert_eq!(t.err("sale_finalize", s.clone()).0, "NEEDS_APPROVAL");
    let tok = t.ok("approve", json!({"username": "owner", "secret": "1357", "pin": true, "permission": "pos.discount.line"}))["token"].clone();
    s["approvals"] = json!([tok]);
    t.ok("sale_finalize", s.clone());
    s["client_request_id"] = rid().into();
    assert_eq!(t.err("sale_finalize", s).0, "NEEDS_APPROVAL", "a token cannot be reused");
}

#[test]
fn client_cannot_supply_identity_or_prices() {
    let t = T::new();
    let p = t.product("PCS", 10_000, 5 * M, json!({}));
    let mut s = sale(vec![line(p, t.unit("PCS"), M)], cash(1));
    s["cashier_id"] = 99.into();
    assert_eq!(t.err("sale_finalize", s).0, "VALIDATION");
    let mut l = line(p, t.unit("PCS"), M);
    l["unit_price_cents"] = 1.into();
    assert_eq!(t.err("sale_finalize", sale(vec![l], cash(1))).0, "VALIDATION");
    t.cashier();
    let mut l = line(p, t.unit("PCS"), M);
    l["price_override_cents"] = 1.into();
    assert_eq!(t.err("sale_finalize", sale(vec![l], cash(1))).0, "NEEDS_APPROVAL");
}

// Sale integrity ------------------------------------------------------------------------------
#[test]
fn repeated_submission_creates_one_invoice() {
    let t = T::new();
    let p = t.product("PCS", 10_000, 5 * M, json!({}));
    let s = sale(vec![line(p, t.unit("PCS"), M)], cash(10_000));
    let a = t.ok("sale_finalize", s.clone());
    let b = t.ok("sale_finalize", s.clone());
    assert_eq!(a["id"], b["id"]);
    assert_eq!((t.num("SELECT COUNT(*) FROM sales"), t.stock(p)), (1, 4 * M));
    let mut other = s;
    other["items"][0]["qty_micro"] = (2 * M).into();
    assert_eq!(t.err("sale_finalize", other).0, "BUSINESS_RULE");
}

#[test]
fn concurrent_submission_creates_one_invoice() {
    let t = T::new();
    let p = t.product("PCS", 10_000, 5 * M, json!({}));
    let s = sale(vec![line(p, t.unit("PCS"), M)], cash(10_000));
    std::thread::scope(|x| {
        for _ in 0..8 {
            x.spawn(|| t.core.invoke("sale_finalize", s.clone()).unwrap());
        }
    });
    assert_eq!((t.num("SELECT COUNT(*) FROM sales"), t.stock(p)), (1, 4 * M));
}

#[test]
fn stock_cannot_go_negative_even_across_lines() {
    let t = T::new();
    let p = t.product("PCS", 1_000, 5 * M, json!({}));
    let u = t.unit("PCS");
    assert!(t.err("sale_finalize", sale(vec![line(p, u, 3 * M), line(p, u, 3 * M)], cash(6_000))).1.contains("Not enough stock"));
    assert_eq!((t.stock(p), t.num("SELECT COUNT(*) FROM sales"), t.num("SELECT COUNT(*) FROM sale_items")), (5 * M, 0, 0), "nothing is left behind");
    assert!(t.db().execute("UPDATE products SET current_stock_micro = -1", []).is_err());
    t.ok("sale_finalize", sale(vec![line(p, u, 5 * M)], cash(5_000)));
    t.reconcile();
}

#[test]
fn batches_are_fefo_split_and_never_overrun_or_expired() {
    let t = T::setup("PHARMACY", &[], false);
    let u = t.unit("TAB");
    let p = t.product("TAB", 650, 0, json!({"track_batches": true}));
    for (b, e, q) in [("LATE", "2090-01-01", 10), ("OLD", "2020-01-01", 50), ("SOON", "2080-01-01", 4)] {
        t.ok("stock_opening", json!({"product_id": p, "unit_id": u, "qty_micro": q * M, "unit_cost_cents": 400, "batch_number": b, "expiry_date": e}));
    }
    let r = t.ok("sale_finalize", sale(vec![line(p, u, 3 * M), line(p, u, 3 * M)], cash(3_900)));
    assert!(r["items"][0]["batches"].as_str().unwrap().starts_with("SOON"));
    let second = r["items"][1]["batches"].as_str().unwrap();
    assert!(second.contains("SOON") && second.contains("LATE"), "{second}");
    assert!(t.err("sale_finalize", sale(vec![line(p, u, 9 * M)], cash(5_850))).1.contains("unexpired"));
    let old = t.num("SELECT id FROM product_batches WHERE batch_number = 'OLD'");
    let mut l = line(p, u, M);
    l["batch_id"] = old.into();
    assert_eq!(t.err("sale_finalize", sale(vec![l], cash(650))).0, "BUSINESS_RULE");
    let late = t.num("SELECT id FROM product_batches WHERE batch_number = 'LATE'");
    t.ok("batch_status", json!({"id": late, "status": "QUARANTINED", "reason": "Recall"}));
    assert_eq!(t.err("sale_finalize", sale(vec![line(p, u, M)], cash(650))).0, "BUSINESS_RULE");
    // Returning the split line puts each tablet back in the batch it came from
    t.ok("sale_return", json!({"client_request_id": rid(), "sale_id": r["id"], "method": "CASH", "reason": "Wrong item", "items": [{"sale_item_id": r["items"][1]["id"], "qty_micro": 3 * M}]}));
    assert_eq!(t.num("SELECT qty_remaining_micro FROM product_batches WHERE batch_number = 'SOON'"), M);
    t.reconcile();
}

#[test]
fn serial_items_sell_once_one_at_a_time() {
    let t = T::setup("ELECTRONICS", &[], false);
    let u = t.unit("PCS");
    let p = t.product("PCS", 5_000_000, 0, json!({"track_serials": true, "warranty_months": 12}));
    t.ok("stock_opening", json!({"product_id": p, "unit_id": u, "qty_micro": 2 * M, "serials": ["356938035643809", "SN-2"]}));
    assert!(t.core.invoke("stock_opening", json!({"product_id": p, "unit_id": u, "qty_micro": M, "serials": ["SN-2"]})).is_err());
    let s1 = t.ok("scan", json!({"code": "356938035643809"}))["serial_id"].clone();
    let mut l = line(p, u, M);
    assert!(t.err("sale_finalize", sale(vec![l.clone()], cash(5_000_000))).1.contains("serial"));
    l["serial_id"] = s1;
    assert_eq!(t.err("sale_finalize", sale(vec![l.clone(), l.clone()], cash(10_000_000))).0, "BUSINESS_RULE", "same serial twice on one bill");
    let mut two = l.clone();
    two["qty_micro"] = (2 * M).into();
    assert_eq!(t.err("sale_finalize", sale(vec![two], cash(10_000_000))).0, "BUSINESS_RULE");
    let r = t.ok("sale_finalize", sale(vec![l.clone()], cash(5_000_000)));
    assert_eq!(t.err("sale_finalize", sale(vec![l], cash(5_000_000))).0, "BUSINESS_RULE");
    assert_eq!(t.ok("warranty_check", json!({"serial": "356938035643809"}))["in_warranty"], true);
    t.reconcile();
    t.ok("sale_void", json!({"id": r["id"], "reason": "Test"}));
    t.reconcile();
}

#[test]
fn payment_rules() {
    let t = T::new();
    let p = t.product("PCS", 10_000, 99 * M, json!({}));
    let u = t.unit("PCS");
    let go = |pays: Value| t.core.invoke("sale_finalize", sale(vec![line(p, u, M)], pays));
    assert!(go(json!([])).unwrap_err().to_string().contains("short by 100.00"));
    assert!(go(cash(9_999)).is_err());
    assert!(go(cash(-10_000)).is_err());
    assert!(go(json!([{"method": "CARD_RECORDED", "amount_cents": 10_001}])).is_err(), "a card cannot give change");
    assert!(go(json!([{"method": "BITCOIN", "amount_cents": 10_000}])).is_err());
    assert!(go(json!([{"method": "CREDIT", "amount_cents": 10_000}])).unwrap_err().to_string().contains("customer") );
    let r = go(json!([{"method": "CARD_RECORDED", "amount_cents": 6_000, "reference_no": "A1"}, {"method": "CASH", "amount_cents": 5_000}])).unwrap();
    assert_eq!((r["paid_cents"].as_i64(), r["change_cents"].as_i64(), r["payments"][1]["amount_cents"].as_i64()), (Some(10_000), Some(1_000), Some(4_000)));
    t.reconcile();
}

#[test]
fn credit_limit_needs_override_and_ledgers_agree() {
    let t = T::new();
    let p = t.product("PCS", 10_000, 99 * M, json!({}));
    let u = t.unit("PCS");
    let c = t.ok("customer_save", json!({"name": "Perera", "credit_limit_cents": 15_000}))["id"].clone();
    t.cashier();
    let mk = || { let mut s = sale(vec![line(p, u, M)], json!([{"method": "CREDIT", "amount_cents": 10_000}])); s["customer_id"] = c.clone(); s };
    let first = t.ok("sale_finalize", mk());
    assert_eq!(t.err("sale_finalize", mk()).1, "Approval required: pos.credit_override");
    t.login("owner", "correct-horse");
    t.ok("sale_finalize", mk());
    t.ok("customer_receipt", json!({"id": c, "amount_cents": 5_000, "method": "CASH"}));
    t.ok("sale_return", json!({"client_request_id": rid(), "sale_id": first["id"], "method": "CREDIT_NOTE", "reason": "Faulty", "items": [{"sale_item_id": first["items"][0]["id"], "qty_micro": M, "condition": "DAMAGED"}]}));
    assert_eq!(t.num("SELECT current_balance_cents FROM customers"), 5_000);
    assert_eq!(t.stock(p), 97 * M, "damaged goods do not come back into stock");
    t.reconcile();
}

#[test]
fn overflow_and_absurd_values_are_rejected() {
    let t = T::new();
    let p = t.product("PCS", 9_000_000_000_000, 1_000_000 * M, json!({}));
    let u = t.unit("PCS");
    assert_eq!(t.err("sale_quote", sale(vec![line(p, u, 999_999 * M)], json!([]))).0, "VALIDATION");
    for q in [0, -M, i64::MAX, i64::MIN] {
        assert_eq!(t.err("sale_quote", sale(vec![line(p, u, q)], json!([]))).0, "VALIDATION", "{q}");
    }
    let mut s = sale(vec![line(p, u, M)], json!([]));
    s["invoice_discount_cents"] = i64::MAX.into();
    assert_eq!(t.err("sale_quote", s).0, "VALIDATION");
}

// Units and prices ------------------------------------------------------------------------------
#[test]
fn units_convert_exactly_and_reject_nonsense() {
    let t = T::new();
    let paint = t.product("L", 320_000, 20 * M, json!({}));
    let r = t.ok("sale_finalize", sale(vec![line(paint, t.unit("ML"), 750 * M)], cash(240_000)));
    assert_eq!((r["net_total_cents"].as_i64(), t.stock(paint)), (Some(240_000), 19_250_000), "750 ml from 20 L leaves 19.25 L");
    let sugar = t.product("KG", 32_550, 10 * M, json!({}));
    let q = t.ok("sale_quote", sale(vec![line(sugar, t.unit("G"), 333 * M)], json!([])));
    assert_eq!(q["net_total_cents"], 10_839, "333 g at 325.50/kg is 108.39, not 333 x a rounded 0.33");
    let cable = t.product("M", 36_000, 100 * M, json!({}));
    t.ok("sale_finalize", sale(vec![line(cable, t.unit("FT"), 10 * M)], cash(200_000)));
    assert_eq!(t.stock(cable), 100 * M - 3_048_000);
    let ft = t.product("FT", 14_000, 60 * M, json!({}));
    t.ok("sale_quote", sale(vec![line(ft, t.unit("M"), M)], json!([])));
    assert!(t.err("sale_quote", sale(vec![line(paint, t.unit("KG"), M)], json!([]))).1.contains("unrelated dimensions"));
    assert!(t.err("sale_quote", sale(vec![line(paint, t.unit("ML"), 500_000)], json!([]))).1.contains("decimal"));
    let pcs = t.product("PCS", 100, 10 * M, json!({}));
    assert!(t.core.invoke("sale_quote", sale(vec![line(pcs, t.unit("PCS"), M / 2)], json!([]))).is_err());
    assert!(t.core.invoke("sale_quote", sale(vec![line(pcs, t.unit("DOZ"), 330_000)], json!([]))).is_err());
}

#[test]
fn packs_tiers_customer_prices_variants_and_promotions() {
    let t = T::setup("WHOLESALE", &["promotions"], false);
    let (pc, ctn) = (t.unit("PCS"), t.unit("CTN"));
    let p = t.product("PCS", 10_000, 100 * M, json!({"wholesale_cents": 9_000, "units": [{"unit_id": ctn, "conversion_micro": 24 * M, "price_cents": 220_000}]}));
    let net = |s: Value| t.ok("sale_quote", s)["net_total_cents"].as_i64().unwrap();
    assert_eq!(net(sale(vec![line(p, ctn, M)], json!([]))), 220_000);
    let mut w = sale(vec![line(p, pc, M)], json!([]));
    w["pricing_mode"] = "WHOLESALE".into();
    assert_eq!(net(w), 9_000);
    let c = t.ok("customer_save", json!({"name": "VIP", "discount_bps": 500}))["id"].clone();
    let mut s = sale(vec![line(p, pc, M)], json!([]));
    s["customer_id"] = c.clone();
    assert_eq!(net(s.clone()), 9_500);
    t.ok("special_price", json!({"product_id": p, "tier": "CUSTOMER", "customer_id": c, "price_cents": 8_000}));
    assert_eq!(net(s), 8_000);
    t.ok("promo_save", json!({"name": "Buy 2 get 1", "promo_type": "BOGO", "rules": {"product_id": p, "buy": 2, "get": 1}, "active": true}));
    assert_eq!(net(sale(vec![line(p, pc, 7 * M)], json!([]))), 50_000);
    t.ok("sale_finalize", sale(vec![line(p, ctn, 2 * M)], cash(440_000)));
    assert_eq!(t.stock(p), 52 * M);

    let v = t.ok("product_save", json!({"name": "Shirt", "base_unit_id": pc, "retail_cents": 200_000, "variants": [{"name": "M / Blue"}, {"name": "XL / Red", "price_delta_cents": 20_000}]}));
    let (id, xl) = (v["id"].as_i64().unwrap(), v["variants"][1]["id"].clone());
    t.ok("stock_opening", json!({"product_id": id, "variant_id": xl, "unit_id": pc, "qty_micro": 2 * M}));
    assert!(t.core.invoke("sale_quote", sale(vec![line(id, pc, M)], json!([]))).is_err());
    let mut l = line(id, pc, 2 * M);
    l["variant_id"] = xl;
    let r = t.ok("sale_finalize", sale(vec![l.clone()], cash(440_000)));
    assert_eq!(r["net_total_cents"], 440_000);
    assert!(t.core.invoke("sale_finalize", sale(vec![l], cash(440_000))).is_err());
    t.reconcile();
}

#[test]
fn discounts_and_tax_allocate_to_the_cent() {
    for inclusive in [0, 1] {
        let t = T::new();
        t.ok("config_save", json!({"settings": {"prices_include_tax": inclusive}}));
        let ps: Vec<i64> = [333, 777, 1_001].iter().map(|r| t.product("PCS", *r, 9 * M, json!({"tax_bps": 1_800}))).collect();
        let mut s = sale(ps.iter().map(|p| line(*p, t.unit("PCS"), M)).collect(), cash(100_000));
        s["invoice_discount_cents"] = 100.into();
        let r = t.ok("sale_finalize", s);
        let alloc: i64 = r["items"].as_array().unwrap().iter().map(|i| i["alloc_discount_cents"].as_i64().unwrap()).sum();
        assert_eq!(alloc, 100);
        assert_eq!(r["net_total_cents"].as_i64().unwrap(), if inclusive == 1 { 2_011 } else { 2_011 + r["tax_cents"].as_i64().unwrap() });
        t.reconcile();
        // Return everything in pieces: the refund equals the payment exactly
        for i in r["items"].as_array().unwrap() {
            t.ok("sale_return", json!({"client_request_id": rid(), "sale_id": r["id"], "method": "CASH", "reason": "All back", "items": [{"sale_item_id": i["id"], "qty_micro": M}]}));
        }
        assert_eq!(t.num("SELECT SUM(refund_total_cents) FROM sales_returns"), r["net_total_cents"].as_i64().unwrap());
        assert_eq!(t.num("SELECT COUNT(*) FROM sales WHERE status = 'RETURNED'"), 1);
        let d = t.ok("dashboard", json!({}));
        assert_eq!((d["today"]["net_sales_cents"].as_i64(), d["today"]["cogs_cents"].as_i64(), d["today"]["tax_cents"].as_i64()), (Some(0), Some(0), Some(0)));
    }
}

#[test]
fn scale_labels() {
    let t = T::new();
    t.ok("config_save", json!({"settings": {"scale_prefix": "20"}}));
    let p = t.product("KG", 24_000, 10 * M, json!({"product_code": "00123"}));
    let body = "200012301250";
    let sum: u32 = body.bytes().enumerate().map(|(i, b)| (b - b'0') as u32 * if i % 2 == 0 { 1 } else { 3 }).sum();
    let r = t.ok("scan", json!({"code": format!("{body}{}", (10 - sum % 10) % 10)}));
    assert_eq!((r["product"]["id"].as_i64(), r["qty_micro"].as_i64()), (Some(p), Some(1_250_000)));
}

// Services ----------------------------------------------------------------------------------------
#[test]
fn print_services_use_stored_rates_and_consume_paper() {
    let t = T::setup("COMMUNICATION", &["service_billing"], false);
    let paper = t.product("PCS", 600, 100 * M, json!({"cost_cents": 350}));
    let v = t.ok("service_save", json!({"name": "Printing", "category": "PRINTING", "price_cents": 2_000, "consumes_product_id": paper, "consume_micro": M, "rules": [
        {"paper_size": "A4", "color_mode": "BW", "print_side": "DOUBLE", "min_qty": 1, "unit_price_cents": 800},
        {"paper_size": "A4", "color_mode": "BW", "min_qty": 1, "max_qty": 49, "unit_price_cents": 1_200}, {"paper_size": "A4", "color_mode": "BW", "min_qty": 50, "unit_price_cents": 1_000}]}));
    let id = v[0]["id"].clone();
    let l = |side: &str, pages: i64, copies: i64| json!({"item_kind": "SERVICE", "service_id": id, "service": {"paper_size": "A4", "color_mode": "BW", "print_side": side, "pages": pages, "copies": copies}});
    let net = |x: Value| t.ok("sale_quote", sale(vec![x], json!([])))["net_total_cents"].as_i64().unwrap();
    assert_eq!((net(l("SINGLE", 10, 1)), net(l("SINGLE", 25, 2)), net(l("DOUBLE", 5, 3))), (12_000, 50_000, 12_000));
    let pen = t.product("PCS", 5_000, 10 * M, json!({}));
    let r = t.ok("sale_finalize", sale(vec![l("DOUBLE", 5, 3), line(pen, t.unit("PCS"), M)], cash(17_000)));
    assert_eq!(t.stock(paper), 91 * M, "5 pages two-sided is 3 sheets, times 3 copies");
    let s = t.ok("dashboard", json!({}))["today"].clone();
    assert_eq!((s["service_revenue_cents"].as_i64(), s["cogs_cents"].as_i64()), (Some(12_000), Some(9 * 350 + 2_500)));
    t.ok("sale_void", json!({"id": r["id"], "reason": "Jam"}));
    assert_eq!(t.stock(paper), 100 * M);
    assert!(t.err("sale_finalize", sale(vec![l("SINGLE", 101, 1)], cash(200_000))).1.contains("Not enough stock"));
    t.reconcile();
}

// Corrections ---------------------------------------------------------------------------------------
#[test]
fn void_and_revise_are_compensating_and_history_is_immutable() {
    let t = T::setup("GENERAL_RETAIL", &["cashier_shifts", "loyalty"], false);
    let p = t.product("PCS", 100_000, 10 * M, json!({}));
    let u = t.unit("PCS");
    assert!(t.err("sale_finalize", sale(vec![line(p, u, M)], cash(100_000))).1.contains("shift"));
    t.ok("shift_open", json!({"opening_cents": 500_000}));
    let c = t.ok("customer_save", json!({"name": "Loyal"}))["id"].clone();
    let mut s = sale(vec![line(p, u, 2 * M)], cash(200_000));
    s["customer_id"] = c;
    let a = t.ok("sale_finalize", s);
    assert_eq!(t.num("SELECT loyalty_points FROM customers"), 20);
    let b = t.ok("sale_revise", json!({"id": a["id"], "reason": "Wrong quantity", "sale": sale(vec![line(p, u, M)], cash(100_000))}));
    assert_eq!((b["replaces_invoice"].as_str(), t.stock(p)), (Some("INV-000001"), 9 * M));
    assert_eq!(t.num("SELECT loyalty_points FROM customers"), 0);
    assert_eq!(t.err("sale_void", json!({"id": a["id"], "reason": "again"})).0, "BUSINESS_RULE");
    assert_eq!(t.ok("dashboard", json!({}))["today"]["total_sales_cents"], 100_000);
    t.ok("sale_void", json!({"id": b["id"], "reason": "Customer left"}));
    assert_eq!((t.stock(p), t.num("SELECT expected_cash_cents FROM cashier_shifts")), (10 * M, 500_000));
    let d = t.db();
    for q in ["UPDATE stock_movements SET qty_delta_micro = 0", "DELETE FROM stock_movements", "DELETE FROM sales", "UPDATE sales SET net_total_cents = 1", "UPDATE sale_items SET qty_micro = 1", "DELETE FROM audit_logs", "UPDATE sale_payments SET amount_cents = 1", "DELETE FROM sale_revisions", "UPDATE cash_movements SET amount_cents = 0"] {
        assert!(d.execute(q, []).is_err(), "{q}");
    }
    t.reconcile();
}

#[test]
fn return_limits() {
    let t = T::new();
    let p = t.product("PCS", 1_000, 10 * M, json!({}));
    let r = t.ok("sale_finalize", sale(vec![line(p, t.unit("PCS"), 3 * M)], cash(3_000)));
    let it = r["items"][0]["id"].clone();
    let ret = |q: i64| json!({"client_request_id": rid(), "sale_id": r["id"], "method": "CASH", "reason": "x", "items": [{"sale_item_id": it, "qty_micro": q}]});
    let twice = json!({"client_request_id": rid(), "sale_id": r["id"], "method": "CASH", "reason": "x", "items": [{"sale_item_id": it, "qty_micro": 2 * M}, {"sale_item_id": it, "qty_micro": 2 * M}]});
    assert_eq!(t.err("sale_return", twice).0, "BUSINESS_RULE");
    let one = ret(2 * M);
    t.ok("sale_return", one.clone());
    t.ok("sale_return", one);
    assert_eq!(t.stock(p), 9 * M, "resubmitting a return changes nothing");
    assert_eq!(t.err("sale_return", ret(2 * M)).0, "BUSINESS_RULE");
    assert_eq!(t.err("sale_void", json!({"id": r["id"], "reason": "x"})).0, "BUSINESS_RULE");
    t.reconcile();
}

// Trade and reports -----------------------------------------------------------------------------------
#[test]
fn purchasing_updates_stock_cost_and_supplier_balance() {
    let t = T::new();
    let (pc, bx) = (t.unit("PCS"), t.unit("BOX"));
    let p = t.product("PCS", 2_000, 10 * M, json!({"cost_cents": 1_000, "units": [{"unit_id": bx, "conversion_micro": 10 * M}]}));
    let s = t.ok("supplier_save", json!({"name": "Lanka Traders", "terms_days": 30}))["id"].clone();
    let po = t.ok("po_create", json!({"supplier_id": s, "items": [{"product_id": p, "unit_id": bx, "qty_micro": 2 * M, "unit_cost_cents": 13_000}]}))["id"].clone();
    let g = json!({"client_request_id": rid(), "supplier_id": s, "po_id": po, "purchase_date": "2026-12-28", "paid_cents": 5_000, "items": [{"product_id": p, "unit_id": bx, "qty_micro": M, "unit_cost_cents": 13_000}]});
    let r = t.ok("grn_create", g.clone());
    assert_eq!(t.ok("grn_create", g)["id"], r["id"]);
    assert_eq!((t.stock(p), t.num("SELECT cost_per_base_cents FROM products"), t.num("SELECT current_balance_cents FROM suppliers")), (20 * M, 1_150, 8_000));
    assert_eq!(t.ok("po_get", json!({"id": po}))["status"], "PARTIAL");
    t.ok("purchase_return", json!({"purchase_id": r["id"], "product_id": p, "unit_id": pc, "qty_micro": 4 * M, "refund_cents": 5_200, "reason": "Damaged"}));
    assert!(t.core.invoke("purchase_return", json!({"purchase_id": r["id"], "product_id": p, "unit_id": pc, "qty_micro": 7 * M, "refund_cents": 1, "reason": "x"})).is_err());
    t.ok("supplier_payment", json!({"id": s, "amount_cents": 2_800, "method": "BANK"}));
    assert_eq!(t.num("SELECT current_balance_cents FROM suppliers"), 0);
    t.reconcile();
}

#[test]
fn report_matches_an_independent_calculation() {
    let t = T::new();
    let (a, b) = (t.product("PCS", 12_345, 500 * M, json!({"cost_cents": 7_001})), t.product("KG", 9_990, 500 * M, json!({"cost_cents": 4_321})));
    let (mut net, mut cogs) = (0i64, 0i64);
    for i in 1..=25i64 {
        let grams = i * 37;
        let r = t.ok("sale_finalize", sale(vec![line(a, t.unit("PCS"), i * M), line(b, t.unit("G"), grams * M)], cash(100_000_000)));
        net += 12_345 * i + (9_990 * grams + 500) / 1_000;
        cogs += 7_001 * i + (4_321 * grams + 500) / 1_000;
        assert_eq!(r["net_total_cents"].as_i64().unwrap(), 12_345 * i + (9_990 * grams + 500) / 1_000);
    }
    let day = t.ok("config", json!({}))["today"].clone();
    t.ok("money_record", json!({"kind": "EXPENSE", "category": "Rent", "description": "Shop", "amount_cents": 50_000, "date": day}));
    t.ok("money_record", json!({"kind": "INCOME", "category": "Other", "description": "Scrap", "amount_cents": 7_000, "date": day}));
    let r = t.ok("report_summary", json!({"from": day, "to": day}));
    assert_eq!((r["net_sales_cents"].as_i64(), r["cogs_cents"].as_i64(), r["operating_profit_cents"].as_i64()), (Some(net), Some(cogs), Some(net - cogs + 7_000 - 50_000)));
    assert_eq!(t.ok("report_summary", json!({"from": "2020-01-01", "to": "2020-01-31"}))["net_sales_cents"], 0, "other dates show other numbers");
    for k in ["daily", "products", "categories", "cashiers", "payments", "returns", "stock", "low_stock", "expiry", "receivables", "payables", "expenses", "audit"] {
        t.ok("report_table", json!({"kind": k, "from": day, "to": day}));
        for f in ["csv", "xlsx"] {
            let e = t.ok("report_export", json!({"kind": k, "format": f, "from": day, "to": day}));
            assert!(std::fs::metadata(e["path"].as_str().unwrap()).is_ok());
        }
    }
}

#[test]
fn colombo_midnight_decides_the_day() {
    let t = T::new();
    let p = t.product("PCS", 1_000, 10 * M, json!({}));
    t.ok("sale_finalize", sale(vec![line(p, t.unit("PCS"), M)], cash(1_000)));
    let d = t.db();
    d.execute_batch("DROP TRIGGER trg_sales_money_locked; UPDATE sales SET created_at = '2026-06-30 18:29:59';").unwrap();
    let q = |f: &str| t.ok("report_summary", json!({"from": f, "to": f}))["net_sales_cents"].as_i64().unwrap();
    assert_eq!((q("2026-06-30"), q("2026-07-01")), (1_000, 0));
    d.execute_batch("UPDATE sales SET created_at = '2026-06-30 18:30:00'").unwrap();
    assert_eq!((q("2026-06-30"), q("2026-07-01")), (0, 1_000));
}

#[test]
fn shifts_hold_quotes_deliveries_and_import() {
    let t = T::new();
    let p = t.product("PCS", 1_000, 10 * M, json!({}));
    let u = t.unit("PCS");
    t.ok("shift_open", json!({"opening_cents": 10_000}));
    let h = t.ok("hold", json!({"label": "Table 1", "payload": {"cart": [1, 2]}}))["id"].clone();
    assert_eq!(t.ok("held_list", json!({}))[0]["line_count"], 2);
    t.ok("recall", json!({"id": h}));
    assert_eq!(t.err("recall", json!({"id": h})).0, "BUSINESS_RULE");
    let q = t.ok("quote_save", json!({"sale": sale(vec![line(p, u, 4 * M)], json!([])), "valid_until": "2099-01-01"}));
    let mut s = sale(vec![line(p, u, 4 * M)], cash(4_000));
    s["quotation_id"] = q["id"].clone();
    let r = t.ok("sale_finalize", s.clone());
    s["client_request_id"] = rid().into();
    assert_eq!(t.err("sale_finalize", s).0, "BUSINESS_RULE", "a quotation converts once");
    let dn = |n: i64| json!({"sale_id": r["id"], "items": [{"sale_item_id": r["items"][0]["id"], "qty_micro": n * M}]});
    assert_eq!(t.ok("delivery_create", dn(3))["is_partial"], 1);
    assert_eq!(t.err("delivery_create", dn(2)).0, "BUSINESS_RULE");
    assert_eq!(t.ok("delivery_create", dn(1))["is_partial"], 0);
    let z = t.ok("shift_close", json!({"denominations": {"100": 1, "20": 1, "10": 1}}));
    assert_eq!((z["expected_cash_cents"].as_i64(), z["discrepancy_cents"].as_i64()), (Some(14_000), Some(-1_000)));
    let rep = t.ok("shift_report", json!({"id": z["id"]}));
    assert_eq!((rep["sales"]["invoices"].as_i64(), rep["sales"]["net_cents"].as_i64(), rep["voided"].as_i64()), (Some(1), Some(4_000), Some(0)));
    assert_eq!((rep["payments"][0]["method"].as_str(), rep["payments"][0]["amount_cents"].as_i64()), (Some("CASH"), Some(4_000)));
    assert_eq!(rep["moves"].as_array().unwrap().iter().map(|m| m["amount_cents"].as_i64().unwrap()).sum::<i64>(), 14_000);
    assert_eq!(t.err("shift_report", json!({"id": 999})).0, "VALIDATION");
    use base64::Engine;
    let imp = |csv: &str, commit: bool| t.ok("product_import", json!({"file": "a.csv", "commit": commit, "data": base64::engine::general_purpose::STANDARD.encode(csv)}));
    let good = "code,name,unit,retail_price,cost,opening_stock,name_si\nA1,Sugar,kg,\"1,250.50\",1100,12.5,සීනි\nA2,Soap,pcs,120,90,5,\n";
    assert_eq!(imp(good, false)["committed"], false);
    assert_eq!(t.num("SELECT COUNT(*) FROM products"), 1);
    let bad = imp("name,unit,retail_price\nX,parsec,1\nY,pcs,abc\nZ,pcs,1\n", true);
    assert_eq!((bad["errors"].as_array().unwrap().len(), bad["committed"].as_bool()), (2, Some(false)));
    assert_eq!(imp(good, true)["committed"], true);
    assert_eq!(t.num("SELECT retail_price_cents FROM products WHERE product_code = 'A1'"), 125_050);
    t.reconcile();
}

#[test]
fn quick_items_put_best_sellers_first_and_filter_by_category() {
    let t = T::new();
    let a = t.product("PCS", 1_000, 10 * M, json!({"name": "Aaa", "category": "Soap"}));
    let b = t.product("PCS", 1_000, 10 * M, json!({"name": "Bbb", "category": "Rice"}));
    t.ok("sale_finalize", sale(vec![line(b, t.unit("PCS"), M)], cash(1_000)));
    let ids = |v: &Value| v["items"].as_array().unwrap().iter().map(|p| p["id"].as_i64().unwrap()).collect::<Vec<_>>();
    let top = t.ok("product_list", json!({"filter": "top"}));
    assert_eq!(ids(&top), vec![b, a]);
    assert_eq!(top["categories"], json!([{"name": "Rice"}, {"name": "Soap"}]));
    assert_eq!(ids(&t.ok("product_list", json!({}))), vec![a, b], "the normal list stays in name order");
    let soap = t.ok("product_list", json!({"filter": "top", "category": "Soap"}));
    assert_eq!((ids(&soap), soap["total"].as_i64()), (vec![a], Some(1)));
    t.cashier();
    let other = t.num("SELECT COALESCE(MAX(id), 0) FROM cashier_shifts") + 1;
    assert_eq!(t.err("shift_report", json!({"id": other})).0, "VALIDATION");
}

#[test]
fn stock_count_adjust_and_repairs() {
    let t = T::new();
    let p = t.product("PCS", 1_000, 10 * M, json!({}));
    let u = t.unit("PCS");
    let adj = |k: &str, q: i64| t.core.invoke("stock_adjust", json!({"product_id": p, "unit_id": u, "kind": k, "qty_micro": q, "reason": "Count"}));
    adj("COUNT", 8 * M).unwrap();
    adj("DAMAGED", M).unwrap();
    assert!(adj("ADJUSTMENT_OUT", 8 * M).is_err());
    assert_eq!(t.stock(p), 7 * M);
    let r = t.ok("repair_save", json!({"device_model": "Galaxy", "issue": "Screen", "estimated_cents": 100}));
    assert_eq!(r[0]["job_number"], "JOB-000001");
    t.reconcile();
}

#[test]
fn insights_agree_with_the_profit_report() {
    let t = T::new();
    let u = t.unit("PCS");
    let p = t.product("PCS", 50_000, 10_000_000, json!({}));
    let sold = t.ok("sale_finalize", sale(vec![line(p, u, 3_000_000)], cash(150_000)));
    t.ok("sale_finalize", sale(vec![line(p, u, 1_000_000)], cash(50_000)));
    // One bill moves into the period before
    let db = t.db();
    let guard: String = db.query_row("SELECT name FROM sqlite_master WHERE type = 'trigger' AND sql LIKE '%Saved invoice amounts cannot be edited%' AND tbl_name = 'sales'", [], |r| r.get(0)).unwrap();
    db.execute_batch(&format!("DROP TRIGGER {guard}; UPDATE sales SET created_at = datetime(created_at, '-7 days') WHERE id = {}", sold["id"])).unwrap();
    // and one of its items comes back today
    t.ok("sale_return", json!({"client_request_id": rid(), "sale_id": sold["id"], "method": "CASH", "reason": "Wrong item", "items": [{"sale_item_id": sold["items"][0]["id"], "qty_micro": 1_000_000}]}));
    let day = t.ok("config", json!({}))["today"].as_str().unwrap().to_string();
    let from = (chrono::NaiveDate::parse_from_str(&day, "%Y-%m-%d").unwrap() - chrono::Duration::days(6)).to_string();
    let i = t.ok("insights", json!({"from": from, "to": day}));
    for (k, days) in [("now", "daily"), ("before", "daily_before")] {
        let sum = |c: &str| i[days].as_array().unwrap().iter().map(|d| d[c].as_i64().unwrap()).sum::<i64>();
        assert_eq!(sum("net_cents"), i[k]["net_sales_cents"].as_i64().unwrap(), "{k}");
        assert_eq!(sum("profit_cents"), i[k]["gross_profit_cents"].as_i64().unwrap(), "{k}");
        assert_eq!(sum("bills"), i[k]["invoice_count"].as_i64().unwrap(), "{k}");
    }
    assert_eq!((i["now"]["net_sales_cents"].as_i64(), i["before"]["net_sales_cents"].as_i64()), (Some(0), Some(150_000)));
    assert_eq!(i["hours"].as_array().unwrap().iter().map(|h| h["net_cents"].as_i64().unwrap()).sum::<i64>(), 50_000);
    t.err("insights", json!({"from": "2024-01-01", "to": "2026-01-01"}));
    t.ok("layout_save", json!({"layout": [{"id": "net", "w": 2, "h": 1}]}));
    t.err("layout_save", json!({"layout": [{"id": "<b>", "w": 2, "h": 1}]}));
    t.err("layout_save", json!({"layout": [{"id": "net", "w": 9, "h": 1}]}));
}
