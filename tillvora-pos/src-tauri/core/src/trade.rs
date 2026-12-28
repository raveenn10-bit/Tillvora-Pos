//! Customers, suppliers, purchasing, shifts, expenses, quotations, delivery notes and repairs.
use crate::billing::{cash_move, customer_entry, move_stock, open_shift, pricing, SaleRequest};
use crate::catalog::{receive, ReceiveLine};
use crate::ctx::Ctx;
use crate::error::{invalid, rule, AppError, AppResult};
use crate::units;
use crate::util::*;
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior::Immediate};
use serde::Deserialize;
use serde_json::{json, Value};

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct PartyIn {
    pub id: Option<i64>,
    pub name: String,
    pub code: String,
    pub kind: String,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub address: Option<String>,
    pub tax_no: Option<String>,
    pub contact_person: Option<String>,
    pub credit_limit_cents: i64,
    pub discount_bps: i64,
    pub terms_days: i64,
    pub opening_balance_cents: i64,
    pub active: Option<bool>,
}

pub fn customers(conn: &Connection, biz: i64, q: &str) -> AppResult<Value> {
    let like = format!("%{}%", q.trim().replace(['%', '_'], ""));
    Ok(rows(conn, "SELECT * FROM customers WHERE business_id = ?1 AND (full_name LIKE ?2 OR COALESCE(phone,'') LIKE ?2 OR customer_code LIKE ?2) ORDER BY is_active DESC, full_name LIMIT 200", params![biz, like])?.into())
}

pub fn suppliers(conn: &Connection, biz: i64, q: &str) -> AppResult<Value> {
    let like = format!("%{}%", q.trim().replace(['%', '_'], ""));
    Ok(rows(conn, "SELECT * FROM suppliers WHERE business_id = ?1 AND (name LIKE ?2 OR COALESCE(phone,'') LIKE ?2 OR supplier_code LIKE ?2) ORDER BY is_active DESC, name LIMIT 200", params![biz, like])?.into())
}

pub fn save_customer(ctx: &mut Ctx, p: PartyIn) -> AppResult<Value> {
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    let name = text(&p.name, "Customer name", 120)?;
    let kind = if p.kind.is_empty() { "RETAIL" } else { p.kind.as_str() };
    if !["RETAIL", "WHOLESALE", "CONTRACTOR", "PAINTER", "SPECIAL"].contains(&kind) || !(0..=10_000).contains(&p.discount_bps) {
        return invalid("Check the customer type and discount");
    }
    nonneg(p.credit_limit_cents, "Credit limit")?;
    let tx = ctx.conn.transaction_with_behavior(Immediate)?;
    let vals = (name, kind, opt_text(&p.phone, 40), opt_text(&p.email, 120), opt_text(&p.address, 300), opt_text(&p.tax_no, 60), p.credit_limit_cents, p.discount_bps, p.active.unwrap_or(true) as i64);
    let id = match p.id {
        Some(id) => {
            let before = row(&tx, "SELECT * FROM customers WHERE id = ?1 AND business_id = ?2", params![id, biz])?.ok_or_else(|| AppError::Validation("Unknown customer".into()))?;
            tx.execute("UPDATE customers SET full_name=?1, customer_type=?2, phone=?3, email=?4, address=?5, tax_no=?6, credit_limit_cents=?7, custom_discount_bps=?8, is_active=?9, updated_at=datetime('now') WHERE id=?10", params![vals.0, vals.1, vals.2, vals.3, vals.4, vals.5, vals.6, vals.7, vals.8, id])?;
            audit(&tx, biz, Some(user), "CUSTOMER_UPDATED", "customer", id, Some(&before), None)?;
            id
        }
        None => {
            let code = if p.code.trim().is_empty() { next_code(&tx, "customers", "customer_code", "C")? } else { text(&p.code, "Code", 30)? };
            tx.execute("INSERT INTO customers (business_id, customer_code, full_name, customer_type, phone, email, address, tax_no, credit_limit_cents, custom_discount_bps, is_active, opening_balance_cents) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)", params![biz, code, vals.0, vals.1, vals.2, vals.3, vals.4, vals.5, vals.6, vals.7, vals.8, p.opening_balance_cents])?;
            let id = tx.last_insert_rowid();
            if p.opening_balance_cents != 0 {
                customer_entry(&tx, biz, id, "OPENING", p.opening_balance_cents, "CUSTOMER", id, "Opening balance", user)?;
            }
            audit(&tx, biz, Some(user), "CUSTOMER_CREATED", "customer", id, None, None)?;
            id
        }
    };
    let out = row(&tx, "SELECT * FROM customers WHERE id = ?1", [id])?.unwrap();
    tx.commit()?;
    Ok(out)
}

pub fn save_supplier(ctx: &mut Ctx, p: PartyIn) -> AppResult<Value> {
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    let name = text(&p.name, "Supplier name", 120)?;
    if !(0..=3650).contains(&p.terms_days) {
        return invalid("Payment terms are out of range");
    }
    let tx = ctx.conn.transaction_with_behavior(Immediate)?;
    let id = match p.id {
        Some(id) => {
            if tx.execute("UPDATE suppliers SET name=?1, contact_person=?2, phone=?3, email=?4, address=?5, payment_terms_days=?6, is_active=?7, updated_at=datetime('now') WHERE id=?8 AND business_id=?9", params![name, opt_text(&p.contact_person, 120), opt_text(&p.phone, 40), opt_text(&p.email, 120), opt_text(&p.address, 300), p.terms_days, p.active.unwrap_or(true) as i64, id, biz])? != 1 {
                return invalid("Unknown supplier");
            }
            id
        }
        None => {
            let code = if p.code.trim().is_empty() { next_code(&tx, "suppliers", "supplier_code", "S")? } else { text(&p.code, "Code", 30)? };
            tx.execute("INSERT INTO suppliers (business_id, supplier_code, name, contact_person, phone, email, address, payment_terms_days, opening_balance_cents) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)", params![biz, code, name, opt_text(&p.contact_person, 120), opt_text(&p.phone, 40), opt_text(&p.email, 120), opt_text(&p.address, 300), p.terms_days, p.opening_balance_cents])?;
            let id = tx.last_insert_rowid();
            if p.opening_balance_cents != 0 {
                supplier_entry(&tx, biz, id, "OPENING", p.opening_balance_cents, "SUPPLIER", id, "Opening balance", user)?;
            }
            id
        }
    };
    audit(&tx, biz, Some(user), "SUPPLIER_SAVED", "supplier", id, None, None)?;
    let out = row(&tx, "SELECT * FROM suppliers WHERE id = ?1", [id])?.unwrap();
    tx.commit()?;
    Ok(out)
}

/// Positive amounts increase what the shop owes the supplier.
#[allow(clippy::too_many_arguments)]
fn supplier_entry(tx: &Connection, biz: i64, id: i64, kind: &str, delta: i64, rtype: &str, rid: i64, notes: &str, user: i64) -> AppResult<()> {
    let cur = opt_scalar(tx, "SELECT current_balance_cents FROM suppliers WHERE id = ?1 AND business_id = ?2", params![id, biz])?.ok_or_else(|| AppError::Validation("Unknown supplier".into()))?;
    let bal = add(cur, delta)?;
    tx.execute("UPDATE suppliers SET current_balance_cents = ?1, updated_at = datetime('now') WHERE id = ?2", params![bal, id])?;
    tx.execute("INSERT INTO supplier_ledger (business_id, supplier_id, entry_type, debit_cents, credit_cents, balance_after_cents, reference_type, reference_id, notes, created_by) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)", params![biz, id, kind, (-delta).max(0), delta.max(0), bal, rtype, rid, notes, user])?;
    Ok(())
}

pub fn ledger(conn: &Connection, biz: i64, kind: &str, id: i64) -> AppResult<Value> {
    let (t, l, k) = if kind == "supplier" { ("suppliers", "supplier_ledger", "supplier_id") } else { ("customers", "customer_ledger", "customer_id") };
    let mut p = row(conn, &format!("SELECT * FROM {t} WHERE id = ?1 AND business_id = ?2"), params![id, biz])?.ok_or_else(|| AppError::Validation("Unknown account".into()))?;
    p["entries"] = rows(conn, &format!("SELECT l.*, u.full_name AS user_name FROM {l} l LEFT JOIN users u ON u.id = l.created_by WHERE l.{k} = ?1 ORDER BY l.id DESC LIMIT 300"), [id])?.into();
    Ok(p)
}

#[derive(Deserialize)]
pub struct PartyPayment {
    pub id: i64,
    pub amount_cents: i64,
    pub method: String,
    pub reference: Option<String>,
    #[serde(default)]
    pub from_drawer: bool,
}

pub fn customer_receipt(ctx: &mut Ctx, p: PartyPayment) -> AppResult<Value> {
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    if p.amount_cents <= 0 {
        return invalid("Enter the amount received");
    }
    nonneg(p.amount_cents, "Amount")?;
    let tx = ctx.conn.transaction_with_behavior(Immediate)?;
    let note = format!("Received by {}{}", p.method, opt_text(&p.reference, 80).map(|r| format!(" ref {r}")).unwrap_or_default());
    customer_entry(&tx, biz, p.id, "PAYMENT_RECEIPT", -p.amount_cents, "CUSTOMER", p.id, &note, user)?;
    if p.method == "CASH" {
        cash_move(&tx, open_shift(&tx, user)?, "CASH_IN", p.amount_cents, "Customer account receipt", user)?;
    }
    audit(&tx, biz, Some(user), "CUSTOMER_RECEIPT", "customer", p.id, None, Some(&json!({"amount_cents": p.amount_cents, "method": p.method})))?;
    let out = ledger(&tx, biz, "customer", p.id)?;
    tx.commit()?;
    Ok(out)
}

pub fn supplier_payment(ctx: &mut Ctx, p: PartyPayment) -> AppResult<Value> {
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    if p.amount_cents <= 0 {
        return invalid("Enter the amount paid");
    }
    let tx = ctx.conn.transaction_with_behavior(Immediate)?;
    let note = format!("Paid by {}{}", p.method, opt_text(&p.reference, 80).map(|r| format!(" ref {r}")).unwrap_or_default());
    supplier_entry(&tx, biz, p.id, "PAYMENT", -nonneg(p.amount_cents, "Amount")?, "SUPPLIER", p.id, &note, user)?;
    if p.from_drawer && p.method == "CASH" {
        cash_move(&tx, open_shift(&tx, user)?, "CASH_OUT", -p.amount_cents, "Supplier payment", user)?;
    }
    audit(&tx, biz, Some(user), "SUPPLIER_PAYMENT", "supplier", p.id, None, Some(&json!({"amount_cents": p.amount_cents, "method": p.method})))?;
    let out = ledger(&tx, biz, "supplier", p.id)?;
    tx.commit()?;
    Ok(out)
}

// Purchasing ------------------------------------------------------------------------------
#[derive(Deserialize)]
pub struct PoIn {
    pub supplier_id: i64,
    pub expected_date: Option<String>,
    pub notes: Option<String>,
    pub items: Vec<PoLine>,
}
#[derive(Deserialize)]
pub struct PoLine {
    pub product_id: i64,
    pub unit_id: i64,
    pub qty_micro: i64,
    #[serde(default)]
    pub unit_cost_cents: i64,
}

pub fn create_po(ctx: &mut Ctx, p: PoIn) -> AppResult<Value> {
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    if p.items.is_empty() {
        return invalid("Add at least one product");
    }
    if let Some(d) = &p.expected_date {
        date(d, "Expected date")?;
    }
    let tx = ctx.conn.transaction_with_behavior(Immediate)?;
    let no = next_code(&tx, "purchase_orders", "po_number", "PO")?;
    tx.execute("INSERT INTO purchase_orders (business_id, po_number, supplier_id, status, expected_date, notes, created_by) VALUES (?1,?2,?3,'SENT',?4,?5,?6)", params![biz, no, p.supplier_id, p.expected_date, opt_text(&p.notes, 500), user])?;
    let id = tx.last_insert_rowid();
    let mut total = 0;
    for l in &p.items {
        let base = units::to_base(&tx, l.product_id, l.unit_id, l.qty_micro)?;
        total = add(total, mul_micro(l.qty_micro, nonneg(l.unit_cost_cents, "Cost")?)?)?;
        tx.execute("INSERT INTO purchase_order_items (po_id, product_id, unit_id, qty_micro, base_qty_micro, unit_cost_cents) VALUES (?1,?2,?3,?4,?5,?6)", params![id, l.product_id, l.unit_id, l.qty_micro, base, l.unit_cost_cents])?;
    }
    tx.execute("UPDATE purchase_orders SET total_cents = ?1 WHERE id = ?2", params![total, id])?;
    let out = po(&tx, biz, id)?;
    tx.commit()?;
    Ok(out)
}

pub fn po(conn: &Connection, biz: i64, id: i64) -> AppResult<Value> {
    let mut v = row(conn, "SELECT o.*, s.name AS supplier_name, s.address AS supplier_address, s.phone AS supplier_phone FROM purchase_orders o JOIN suppliers s ON s.id = o.supplier_id WHERE o.id = ?1 AND o.business_id = ?2", params![id, biz])?.ok_or_else(|| AppError::Validation("Unknown order".into()))?;
    v["items"] = rows(conn, "SELECT i.*, p.name, p.product_code, p.track_batches, p.track_serials, u.symbol AS unit_symbol FROM purchase_order_items i JOIN products p ON p.id = i.product_id JOIN units u ON u.id = i.unit_id WHERE i.po_id = ?1", [id])?.into();
    Ok(v)
}

#[derive(Deserialize)]
pub struct GrnIn {
    pub client_request_id: String,
    pub supplier_id: i64,
    pub po_id: Option<i64>,
    pub supplier_invoice_no: Option<String>,
    pub purchase_date: String,
    #[serde(default)]
    pub discount_cents: i64,
    #[serde(default)]
    pub tax_cents: i64,
    #[serde(default)]
    pub paid_cents: i64,
    #[serde(default)]
    pub paid_from_drawer: bool,
    pub items: Vec<ReceiveLine>,
}

pub fn create_grn(ctx: &mut Ctx, g: GrnIn) -> AppResult<Value> {
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    if g.client_request_id.len() < 8 {
        return invalid("Missing request identifier");
    }
    if let Some(id) = opt_scalar(ctx.conn, "SELECT id FROM purchases WHERE business_id = ?1 AND client_request_id = ?2", params![biz, g.client_request_id])? {
        return grn(ctx.conn, biz, id);
    }
    if g.items.is_empty() {
        return invalid("Add at least one product");
    }
    let day = date(&g.purchase_date, "Purchase date")?;
    for (v, w) in [(g.discount_cents, "Discount"), (g.tax_cents, "Tax"), (g.paid_cents, "Paid amount")] {
        nonneg(v, w)?;
    }
    let tx = ctx.conn.transaction_with_behavior(Immediate)?;
    let terms = opt_scalar(&tx, "SELECT payment_terms_days FROM suppliers WHERE id = ?1 AND business_id = ?2", params![g.supplier_id, biz])?.ok_or_else(|| AppError::Validation("Choose the supplier".into()))?;
    let no = next_code(&tx, "purchases", "grn_number", "GRN")?;
    tx.execute("INSERT INTO purchases (business_id, grn_number, po_id, supplier_id, supplier_invoice_no, purchase_date, due_date, discount_cents, tax_cents, paid_cents, created_by, client_request_id) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)", params![biz, no, g.po_id, g.supplier_id, opt_text(&g.supplier_invoice_no, 60), g.purchase_date, (day + chrono::Duration::days(terms)).to_string(), g.discount_cents, g.tax_cents, g.paid_cents, user, g.client_request_id])?;
    let id = tx.last_insert_rowid();
    let mut sub = 0;
    for l in &g.items {
        let r = receive(&tx, biz, user, l, Some(g.supplier_id), "PURCHASE", "PURCHASE", id)?;
        sub = add(sub, r.total)?;
        tx.execute("INSERT INTO purchase_items (purchase_id, product_id, unit_id, batch_id, qty_micro, base_qty_micro, unit_cost_cents, line_total_cents) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)", params![id, l.product_id, l.unit_id, r.batch, l.qty_micro, r.base, l.unit_cost_cents, r.total])?;
        if let Some(poid) = g.po_id {
            tx.execute("UPDATE purchase_order_items SET received_base_micro = received_base_micro + ?1 WHERE id = (SELECT id FROM purchase_order_items WHERE po_id = ?2 AND product_id = ?3 ORDER BY received_base_micro >= base_qty_micro, id LIMIT 1)", params![r.base, poid, l.product_id])?;
        }
    }
    if g.discount_cents > sub {
        return invalid("The discount is more than the goods value");
    }
    let total = add(sub - g.discount_cents, g.tax_cents)?;
    if g.paid_cents > total {
        return invalid("The paid amount is more than the purchase total");
    }
    tx.execute("UPDATE purchases SET subtotal_cents = ?1, total_cents = ?2, balance_cents = ?3 WHERE id = ?4", params![sub, total, total - g.paid_cents, id])?;
    supplier_entry(&tx, biz, g.supplier_id, "PURCHASE", total, "PURCHASE", id, &no, user)?;
    if g.paid_cents > 0 {
        supplier_entry(&tx, biz, g.supplier_id, "PAYMENT", -g.paid_cents, "PURCHASE", id, &format!("Paid with {no}"), user)?;
        if g.paid_from_drawer {
            cash_move(&tx, open_shift(&tx, user)?, "CASH_OUT", -g.paid_cents, &format!("Purchase {no}"), user)?;
        }
    }
    if let Some(p) = g.po_id {
        let left = scalar(&tx, "SELECT COUNT(*) FROM purchase_order_items WHERE po_id = ?1 AND received_base_micro < base_qty_micro", [p])?;
        if tx.execute("UPDATE purchase_orders SET status = ?1 WHERE id = ?2 AND business_id = ?3 AND supplier_id = ?4 AND status IN ('SENT','PARTIAL')", params![if left == 0 { "RECEIVED" } else { "PARTIAL" }, p, biz, g.supplier_id])? != 1 {
            return rule("This purchase order is closed or belongs to another supplier");
        }
    }
    audit(&tx, biz, Some(user), "GRN_CREATED", "purchase", id, None, Some(&json!({"grn": no, "total_cents": total})))?;
    let out = grn(&tx, biz, id)?;
    tx.commit()?;
    Ok(out)
}

pub fn grn(conn: &Connection, biz: i64, id: i64) -> AppResult<Value> {
    let mut v = row(conn, "SELECT g.*, s.name AS supplier_name FROM purchases g JOIN suppliers s ON s.id = g.supplier_id WHERE g.id = ?1 AND g.business_id = ?2", params![id, biz])?.ok_or_else(|| AppError::Validation("Unknown purchase".into()))?;
    v["items"] = rows(conn, "SELECT i.*, p.name, p.product_code, p.base_unit_id, u.symbol AS unit_symbol, b.batch_number, b.expiry_date FROM purchase_items i JOIN products p ON p.id = i.product_id JOIN units u ON u.id = i.unit_id LEFT JOIN product_batches b ON b.id = i.batch_id WHERE i.purchase_id = ?1", [id])?.into();
    Ok(v)
}

pub fn purchases(conn: &Connection, biz: i64) -> AppResult<Value> {
    Ok(json!({
        "grns": rows(conn, "SELECT g.id, g.grn_number, g.purchase_date, g.due_date, g.supplier_invoice_no, g.total_cents, g.paid_cents, g.balance_cents, s.name AS supplier_name FROM purchases g JOIN suppliers s ON s.id = g.supplier_id WHERE g.business_id = ?1 ORDER BY g.id DESC LIMIT 200", [biz])?,
        "orders": rows(conn, "SELECT o.id, o.po_number, o.status, o.expected_date, o.total_cents, o.created_at, o.supplier_id, s.name AS supplier_name FROM purchase_orders o JOIN suppliers s ON s.id = o.supplier_id WHERE o.business_id = ?1 ORDER BY o.id DESC LIMIT 200", [biz])?,
        "returns": rows(conn, "SELECT r.*, s.name AS supplier_name, p.name AS product_name FROM purchase_returns r JOIN suppliers s ON s.id = r.supplier_id JOIN products p ON p.id = r.product_id WHERE r.business_id = ?1 ORDER BY r.id DESC LIMIT 200", [biz])?,
    }))
}

#[derive(Deserialize)]
pub struct PurchaseReturnIn {
    pub purchase_id: i64,
    pub product_id: i64,
    pub batch_id: Option<i64>,
    pub serial_id: Option<i64>,
    pub variant_id: Option<i64>,
    pub unit_id: i64,
    pub qty_micro: i64,
    pub refund_cents: i64,
    pub reason: String,
}

pub fn purchase_return(ctx: &mut Ctx, r: PurchaseReturnIn) -> AppResult<Value> {
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    let reason = text(&r.reason, "Reason", 300)?;
    nonneg(r.refund_cents, "Refund")?;
    let tx = ctx.conn.transaction_with_behavior(Immediate)?;
    let g = grn(&tx, biz, r.purchase_id)?;
    let base = units::to_base(&tx, r.product_id, r.unit_id, r.qty_micro)?;
    let bought: i64 = g["items"].as_array().unwrap().iter().filter(|i| i["product_id"] == r.product_id && (r.batch_id.is_none() || i["batch_id"].as_i64() == r.batch_id)).map(|i| i["base_qty_micro"].as_i64().unwrap()).sum();
    let back = scalar(&tx, "SELECT COALESCE(SUM(qty_base_micro), 0) FROM purchase_returns WHERE purchase_id = ?1 AND product_id = ?2 AND (?3 IS NULL OR batch_id = ?3)", params![r.purchase_id, r.product_id, r.batch_id])?;
    if base > bought - back {
        return rule("The return is more than what was received on this purchase");
    }
    let (tb, ts, cost): (i64, i64, i64) = tx.query_row("SELECT track_batches, track_serials, cost_per_base_cents FROM products WHERE id = ?1", [r.product_id], |x| Ok((x.get(0)?, x.get(1)?, x.get(2)?)))?;
    if tb == 1 {
        let b = r.batch_id.ok_or_else(|| AppError::Validation("Choose the batch to return".into()))?;
        if tx.execute("UPDATE product_batches SET qty_remaining_micro = qty_remaining_micro - ?1, status = CASE WHEN qty_remaining_micro - ?1 = 0 THEN 'DEPLETED' ELSE status END WHERE id = ?2 AND product_id = ?3 AND qty_remaining_micro >= ?1", params![base, b, r.product_id])? != 1 {
            return rule("Not enough stock left in this batch");
        }
    }
    if ts == 1 {
        let s = r.serial_id.ok_or_else(|| AppError::Validation("Choose the serial to return".into()))?;
        if base != 1_000_000 || tx.execute("UPDATE serial_numbers SET status = 'TRADE_IN' WHERE id = ?1 AND product_id = ?2 AND purchase_id = ?3 AND status = 'IN_STOCK'", params![s, r.product_id, r.purchase_id])? != 1 {
            return rule("This serial cannot be returned to the supplier");
        }
    }
    if let Some(v) = r.variant_id {
        if tx.execute("UPDATE product_variants SET stock_micro = stock_micro - ?1 WHERE id = ?2 AND product_id = ?3 AND stock_micro >= ?1", params![base, v, r.product_id])? != 1 {
            return rule("Not enough stock of this variant");
        }
    } else if scalar(&tx, "SELECT COUNT(*) FROM product_variants WHERE product_id = ?1 AND is_active = 1", [r.product_id])? > 0 {
        return invalid("Choose the size / colour");
    }
    let no = next_code(&tx, "purchase_returns", "return_number", "PRT")?;
    let sup = g["supplier_id"].as_i64().unwrap();
    tx.execute("INSERT INTO purchase_returns (business_id, return_number, purchase_id, supplier_id, product_id, batch_id, qty_base_micro, refund_cents, reason, created_by) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)", params![biz, no, r.purchase_id, sup, r.product_id, r.batch_id, base, r.refund_cents, reason, user])?;
    let id = tx.last_insert_rowid();
    move_stock(&tx, biz, r.product_id, r.batch_id, r.serial_id, "PURCHASE_RETURN", -base, cost, "PURCHASE_RETURN", id, Some(&reason), user)?;
    supplier_entry(&tx, biz, sup, "RETURN", -r.refund_cents, "PURCHASE_RETURN", id, &no, user)?;
    audit(&tx, biz, Some(user), "PURCHASE_RETURN", "purchase_return", id, None, Some(&json!({"number": no, "refund_cents": r.refund_cents})))?;
    let out = purchases(&tx, biz)?;
    tx.commit()?;
    Ok(out)
}

// Shifts and cash --------------------------------------------------------------------------
pub fn shift_status(ctx: &Ctx) -> AppResult<Value> {
    let c = &*ctx.conn;
    let mut cur = row(c, "SELECT * FROM cashier_shifts WHERE cashier_id = ?1 AND status = 'OPEN' ORDER BY id DESC LIMIT 1", [ctx.me.user_id])?;
    if let Some(s) = &mut cur {
        s["movements"] = rows(c, "SELECT * FROM cash_movements WHERE shift_id = ?1 ORDER BY id DESC LIMIT 200", [s["id"].as_i64()])?.into();
    }
    let all = ctx.me.can("reports.financial");
    Ok(json!({ "current": cur, "history": rows(c, "SELECT s.*, u.full_name AS cashier_name FROM cashier_shifts s JOIN users u ON u.id = s.cashier_id WHERE s.business_id = ?1 AND s.status = 'CLOSED' AND (?2 = 1 OR s.cashier_id = ?3) ORDER BY s.id DESC LIMIT 60", params![ctx.me.business_id, all as i64, ctx.me.user_id])? }))
}

/// Everything a shift report prints. A cashier sees their own shifts; managers see all of them.
pub fn shift_report(ctx: &Ctx, id: i64) -> AppResult<Value> {
    let c = &*ctx.conn;
    let mut s = row(
        c,
        "SELECT s.*, u.full_name AS cashier_name FROM cashier_shifts s JOIN users u ON u.id = s.cashier_id WHERE s.id = ?1 AND s.business_id = ?2 AND (?3 = 1 OR s.cashier_id = ?4)",
        params![id, ctx.me.business_id, ctx.me.can("reports.financial") as i64, ctx.me.user_id],
    )?
    .ok_or_else(|| AppError::Validation("Unknown shift".into()))?;
    s["sales"] = row(c, "SELECT COUNT(*) AS invoices, COALESCE(SUM(net_total_cents), 0) AS net_cents, COALESCE(SUM(line_discount_cents + invoice_discount_cents), 0) AS discount_cents FROM sales WHERE shift_id = ?1 AND status NOT IN ('VOIDED','REVISED')", [id])?.unwrap();
    s["voided"] = scalar(c, "SELECT COUNT(*) FROM sales WHERE shift_id = ?1 AND status = 'VOIDED'", [id])?.into();
    s["payments"] = rows(c, "SELECT x.payment_method AS method, COUNT(*) AS n, SUM(x.amount_cents) AS amount_cents FROM sale_payments x JOIN sales s ON s.id = x.sale_id WHERE s.shift_id = ?1 AND s.status NOT IN ('VOIDED','REVISED') GROUP BY x.payment_method ORDER BY amount_cents DESC", [id])?.into();
    s["moves"] = rows(c, "SELECT movement_type AS kind, SUM(amount_cents) AS amount_cents FROM cash_movements WHERE shift_id = ?1 GROUP BY movement_type ORDER BY MIN(id)", [id])?.into();
    Ok(s)
}

pub fn shift_open(ctx: &mut Ctx, opening: i64) -> AppResult<Value> {
    nonneg(opening, "Opening cash")?;
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    let tx = ctx.conn.transaction_with_behavior(Immediate)?;
    if open_shift(&tx, user)?.is_some() {
        return rule("You already have an open shift");
    }
    let reg = opt_scalar(&tx, "SELECT id FROM cash_registers WHERE business_id = ?1 AND is_active = 1 ORDER BY id LIMIT 1", [biz])?.ok_or_else(|| AppError::BusinessRule("No cash register is configured".into()))?;
    tx.execute("INSERT INTO cashier_shifts (business_id, register_id, cashier_id, opening_cash_cents, expected_cash_cents) VALUES (?1,?2,?3,?4,?4)", params![biz, reg, user, opening])?;
    let id = tx.last_insert_rowid();
    tx.execute("INSERT INTO cash_movements (shift_id, movement_type, amount_cents, description, created_by) VALUES (?1,'OPENING',?2,'Opening float',?3)", params![id, opening, user])?;
    tx.commit()?;
    shift_status(ctx)
}

/// Denominations are {"5000": 2, ...} in rupees; the counted total is worked out here.
pub fn shift_close(ctx: &mut Ctx, denominations: Value, notes: Option<String>) -> AppResult<Value> {
    let user = ctx.me.user_id;
    let mut counted = 0i64;
    for (k, v) in denominations.as_object().ok_or_else(|| AppError::Validation("Enter the cash count".into()))? {
        let (d, n) = (k.parse::<i64>().unwrap_or(0), v.as_i64().unwrap_or(-1));
        if ![5000, 2000, 1000, 500, 100, 50, 20, 10, 5, 2, 1].contains(&d) || !(0..=1_000_000).contains(&n) {
            return invalid("Check the cash count");
        }
        counted = add(counted, d * n * 100)?;
    }
    let tx = ctx.conn.transaction_with_behavior(Immediate)?;
    let id = open_shift(&tx, user)?.ok_or_else(|| AppError::BusinessRule("There is no open shift".into()))?;
    tx.execute("UPDATE cashier_shifts SET status = 'CLOSED', closed_at = datetime('now'), actual_cash_cents = ?1, discrepancy_cents = ?1 - expected_cash_cents, denominations_json = ?2, notes = ?3 WHERE id = ?4", params![counted, denominations.to_string(), opt_text(&notes, 300), id])?;
    audit(&tx, ctx.me.business_id, Some(user), "SHIFT_CLOSED", "shift", id, None, Some(&json!({"counted_cents": counted})))?;
    let out = row(&tx, "SELECT s.*, u.full_name AS cashier_name FROM cashier_shifts s JOIN users u ON u.id = s.cashier_id WHERE s.id = ?1", [id])?.unwrap();
    tx.commit()?;
    Ok(out)
}

pub fn drawer(ctx: &mut Ctx, amount: i64, direction: &str, note: &str) -> AppResult<Value> {
    let note = text(note, "Reason", 200)?;
    if amount <= 0 {
        return invalid("Enter an amount");
    }
    nonneg(amount, "Amount")?;
    let user = ctx.me.user_id;
    let tx = ctx.conn.transaction_with_behavior(Immediate)?;
    let s = open_shift(&tx, user)?;
    if s.is_none() {
        return rule("Open a shift first");
    }
    if direction == "IN" { cash_move(&tx, s, "CASH_IN", amount, &note, user)? } else { cash_move(&tx, s, "CASH_OUT", -amount, &note, user)? }
    tx.commit()?;
    shift_status(ctx)
}

#[derive(Deserialize)]
pub struct MoneyIn {
    pub kind: String,
    pub category: String,
    pub description: String,
    pub amount_cents: i64,
    pub date: String,
    #[serde(default)]
    pub from_drawer: bool,
}

pub fn record_money(ctx: &mut Ctx, m: MoneyIn) -> AppResult<Value> {
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    let (cat, desc) = (text(&m.category, "Category", 60)?, text(&m.description, "Description", 200)?);
    date(&m.date, "Date")?;
    if m.amount_cents <= 0 {
        return invalid("Enter an amount");
    }
    nonneg(m.amount_cents, "Amount")?;
    let tx = ctx.conn.transaction_with_behavior(Immediate)?;
    let shift = if m.from_drawer { open_shift(&tx, user)? } else { None };
    if m.from_drawer && shift.is_none() {
        return rule("Open a shift before using drawer cash");
    }
    if m.kind == "INCOME" {
        tx.execute("INSERT INTO incomes (business_id, shift_id, category, description, amount_cents, income_date, created_by) VALUES (?1,?2,?3,?4,?5,?6,?7)", params![biz, shift, cat, desc, m.amount_cents, m.date, user])?;
        cash_move(&tx, shift, "CASH_IN", m.amount_cents, &desc, user)?;
    } else {
        tx.execute("INSERT INTO expenses (business_id, shift_id, category, description, amount_cents, payment_method, expense_date, created_by) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)", params![biz, shift, cat, desc, m.amount_cents, if m.from_drawer { "CASH" } else { "OTHER" }, m.date, user])?;
        cash_move(&tx, shift, "PETTY_CASH", -m.amount_cents, &desc, user)?;
    }
    audit(&tx, biz, Some(user), "MONEY_RECORDED", &m.kind.to_lowercase(), tx.last_insert_rowid(), None, Some(&json!({"amount_cents": m.amount_cents, "category": cat})))?;
    tx.commit()?;
    money_list(ctx.conn, biz)
}

pub fn money_list(conn: &Connection, biz: i64) -> AppResult<Value> {
    Ok(rows(conn, "SELECT * FROM (SELECT 'EXPENSE' AS kind, id, category, description, amount_cents, expense_date AS date, created_at FROM expenses WHERE business_id = ?1 UNION ALL SELECT 'INCOME', id, category, description, amount_cents, income_date, created_at FROM incomes WHERE business_id = ?1) ORDER BY date DESC, created_at DESC LIMIT 200", [biz])?.into())
}

// Quotations and delivery notes --------------------------------------------------------------
pub fn quote_save(ctx: &mut Ctx, req: SaleRequest, valid_until: Option<String>) -> AppResult<Value> {
    if let Some(d) = &valid_until {
        date(d, "Valid until")?;
    }
    crate::billing::authorise(ctx, &SaleRequest { payments: vec![], prescription: Some(crate::billing::Prescription { patient_ref: "quotation".into(), prescriber_name: None }), ..req.clone() })?;
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    let tx = ctx.conn.transaction_with_behavior(Immediate)?;
    let p = pricing::price_request(&tx, biz, &req)?;
    let no = next_code(&tx, "quotations", "quote_number", "QT")?;
    tx.execute("INSERT INTO quotations (business_id, quote_number, customer_id, valid_until, subtotal_cents, discount_cents, total_cents, notes, created_by) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)", params![biz, no, req.customer_id, valid_until, p.subtotal_cents, p.line_discount_cents + req.invoice_discount_cents, p.net_total_cents, opt_text(&req.notes, 500), user])?;
    let id = tx.last_insert_rowid();
    for l in &p.lines {
        tx.execute("INSERT INTO quotation_items (quotation_id, product_id, variant_id, service_id, unit_id, description, qty_micro, unit_price_cents, line_total_cents) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)", params![id, l.product_id, l.variant_id, l.service_id, l.unit_id, l.description, l.qty_micro, l.unit_price_cents, l.line_total_cents - l.alloc_discount_cents])?;
    }
    audit(&tx, biz, Some(user), "QUOTATION_CREATED", "quotation", id, None, None)?;
    let out = quotation(&tx, biz, id)?;
    tx.commit()?;
    Ok(out)
}

pub fn quotation(conn: &Connection, biz: i64, id: i64) -> AppResult<Value> {
    let mut v = row(conn, "SELECT q.*, c.full_name AS customer_name, c.address AS customer_address, c.phone AS customer_phone FROM quotations q LEFT JOIN customers c ON c.id = q.customer_id WHERE q.id = ?1 AND q.business_id = ?2", params![id, biz])?.ok_or_else(|| AppError::Validation("Unknown quotation".into()))?;
    v["items"] = rows(conn, "SELECT i.*, u.symbol AS unit_symbol FROM quotation_items i LEFT JOIN units u ON u.id = i.unit_id WHERE i.quotation_id = ?1 ORDER BY i.id", [id])?.into();
    Ok(v)
}

pub fn documents(conn: &Connection, biz: i64) -> AppResult<Value> {
    conn.execute("UPDATE quotations SET status = 'EXPIRED' WHERE business_id = ?1 AND status = 'OPEN' AND valid_until < ?2", params![biz, today(conn)])?;
    Ok(json!({
        "quotations": rows(conn, "SELECT q.*, c.full_name AS customer_name, s.invoice_number FROM quotations q LEFT JOIN customers c ON c.id = q.customer_id LEFT JOIN sales s ON s.id = q.sale_id WHERE q.business_id = ?1 ORDER BY q.id DESC LIMIT 200", [biz])?,
        "delivery_notes": rows(conn, "SELECT d.*, c.full_name AS customer_name, s.invoice_number FROM delivery_notes d LEFT JOIN customers c ON c.id = d.customer_id LEFT JOIN sales s ON s.id = d.sale_id WHERE d.business_id = ?1 ORDER BY d.id DESC LIMIT 200", [biz])?,
    }))
}

#[derive(Deserialize)]
pub struct DeliveryIn {
    pub sale_id: i64,
    pub address: Option<String>,
    pub items: Vec<DeliveryLine>,
}
#[derive(Deserialize)]
pub struct DeliveryLine {
    pub sale_item_id: i64,
    pub qty_micro: i64,
}

/// A delivery note never moves stock (the invoice did); it tracks what is still to be delivered.
pub fn delivery_create(ctx: &mut Ctx, d: DeliveryIn) -> AppResult<Value> {
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    let tx = ctx.conn.transaction_with_behavior(Immediate)?;
    let sale = crate::billing::receipt(&tx, biz, d.sale_id)?;
    if ["VOIDED", "REVISED", "RETURNED"].contains(&sale["status"].as_str().unwrap_or("")) {
        return rule("This invoice is not active");
    }
    let mut lines = vec![];
    let mut partial = false;
    for it in sale["items"].as_array().unwrap() {
        if it["item_kind"] != "PRODUCT" {
            continue;
        }
        let id = it["id"].as_i64().unwrap();
        let done = scalar(&tx, "SELECT COALESCE(SUM(json_extract(j.value, '$.qty_micro')), 0) FROM delivery_notes n, json_each(n.items_json) j WHERE n.sale_id = ?1 AND json_extract(j.value, '$.sale_item_id') = ?2", params![d.sale_id, id])?;
        let left = it["qty_micro"].as_i64().unwrap() - it["returned_micro"].as_i64().unwrap() - done;
        let q: i64 = d.items.iter().filter(|x| x.sale_item_id == id).map(|x| x.qty_micro).sum();
        if q < 0 || q > left {
            return rule(format!("Delivery quantity for {} is more than what is left to deliver", it["description"].as_str().unwrap_or("item")));
        }
        partial |= q < left;
        if q > 0 {
            lines.push(json!({"sale_item_id": id, "description": it["description"], "qty_micro": q, "unit_symbol": it["unit_symbol"]}));
        }
    }
    if lines.is_empty() {
        return invalid("Choose what is being delivered");
    }
    let no = next_code(&tx, "delivery_notes", "dn_number", "DN")?;
    let addr = opt_text(&d.address, 300).or_else(|| sale["customer_address"].as_str().map(String::from));
    tx.execute("INSERT INTO delivery_notes (business_id, dn_number, sale_id, customer_id, delivery_address, items_json, is_partial, created_by) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)", params![biz, no, d.sale_id, sale["customer_id"].as_i64(), addr, Value::from(lines).to_string(), partial as i64, user])?;
    let id = tx.last_insert_rowid();
    let out = delivery(&tx, biz, id)?;
    tx.commit()?;
    Ok(out)
}

pub fn delivery(conn: &Connection, biz: i64, id: i64) -> AppResult<Value> {
    let mut v = row(conn, "SELECT d.*, c.full_name AS customer_name, c.phone AS customer_phone, s.invoice_number FROM delivery_notes d LEFT JOIN customers c ON c.id = d.customer_id LEFT JOIN sales s ON s.id = d.sale_id WHERE d.id = ?1 AND d.business_id = ?2", params![id, biz])?.ok_or_else(|| AppError::Validation("Unknown delivery note".into()))?;
    v["items"] = serde_json::from_str(v["items_json"].as_str().unwrap_or("[]"))?;
    Ok(v)
}

pub fn set_status(ctx: &mut Ctx, entity: &str, id: i64, status: &str) -> AppResult<Value> {
    let (table, ok): (&str, &[&str]) = match entity {
        "delivery" => ("delivery_notes", &["DISPATCHED", "DELIVERED"]),
        "quotation" => ("quotations", &["CANCELLED"]),
        "po" => ("purchase_orders", &["CANCELLED"]),
        _ => return invalid("Unknown document"),
    };
    if !ok.contains(&status) {
        return invalid("Unknown status");
    }
    let guard = match entity { "quotation" => " AND status IN ('OPEN','EXPIRED')", "po" => " AND status = 'SENT'", _ => "" };
    if ctx.conn.execute(&format!("UPDATE {table} SET status = ?1 WHERE id = ?2 AND business_id = ?3{guard}"), params![status, id, ctx.me.business_id])? != 1 {
        return rule("This document cannot be changed any more");
    }
    audit(ctx.conn, ctx.me.business_id, Some(ctx.me.user_id), "DOCUMENT_STATUS", entity, id, None, Some(&json!({ "status": status })))?;
    Ok(json!({ "ok": true }))
}

// Repairs -------------------------------------------------------------------------------------
#[derive(Deserialize)]
pub struct RepairIn {
    pub id: Option<i64>,
    pub customer_id: Option<i64>,
    pub device_model: String,
    pub serial_or_imei: Option<String>,
    pub issue: String,
    #[serde(default)]
    pub estimated_cents: i64,
    pub status: Option<String>,
    pub notes: Option<String>,
}

pub fn repairs(conn: &Connection, biz: i64) -> AppResult<Value> {
    Ok(rows(conn, "SELECT r.*, c.full_name AS customer_name, c.phone AS customer_phone FROM repair_jobs r LEFT JOIN customers c ON c.id = r.customer_id WHERE r.business_id = ?1 ORDER BY r.status IN ('DELIVERED','CANCELLED'), r.id DESC LIMIT 300", [biz])?.into())
}

pub fn save_repair(ctx: &mut Ctx, r: RepairIn) -> AppResult<Value> {
    let biz = ctx.me.business_id;
    let (dev, issue) = (text(&r.device_model, "Device", 120)?, text(&r.issue, "Problem", 500)?);
    nonneg(r.estimated_cents, "Estimate")?;
    let status = r.status.unwrap_or_else(|| "RECEIVED".into());
    if !["RECEIVED", "IN_PROGRESS", "READY", "DELIVERED", "CANCELLED"].contains(&status.as_str()) {
        return invalid("Unknown status");
    }
    let tx = ctx.conn.transaction_with_behavior(Immediate)?;
    if let Some(id) = r.id {
        tx.execute("UPDATE repair_jobs SET customer_id=?1, device_model=?2, serial_or_imei=?3, issue_description=?4, estimated_cents=?5, status=?6, notes=?7, updated_at=datetime('now') WHERE id=?8 AND business_id=?9", params![r.customer_id, dev, opt_text(&r.serial_or_imei, 60), issue, r.estimated_cents, status, opt_text(&r.notes, 500), id, biz])?;
    } else {
        let no = next_code(&tx, "repair_jobs", "job_number", "JOB")?;
        tx.execute("INSERT INTO repair_jobs (business_id, job_number, customer_id, device_model, serial_or_imei, issue_description, estimated_cents, status, notes) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)", params![biz, no, r.customer_id, dev, opt_text(&r.serial_or_imei, 60), issue, r.estimated_cents, status, opt_text(&r.notes, 500)])?;
    }
    tx.commit()?;
    repairs(ctx.conn, biz)
}

/// Warranty lookup by serial or IMEI, from the saved sale.
pub fn warranty(conn: &Connection, biz: i64, q: &str) -> AppResult<Value> {
    let v = conn
        .query_row("SELECT s.id FROM serial_numbers s JOIN products p ON p.id = s.product_id WHERE (s.serial_no = ?1 OR s.imei_no = ?1) AND p.business_id = ?2", params![q.trim(), biz], |r| r.get::<_, i64>(0))
        .optional()?;
    let Some(id) = v else { return Ok(Value::Null) };
    let mut r = row(conn, "SELECT s.serial_no, s.imei_no, s.status, s.warranty_months, p.name, x.invoice_number, x.created_at AS sold_at, c.full_name AS customer_name FROM serial_numbers s JOIN products p ON p.id = s.product_id LEFT JOIN sales x ON x.id = s.sale_id LEFT JOIN customers c ON c.id = x.customer_id WHERE s.id = ?1", [id])?.unwrap();
    if let (Some(at), Some(m)) = (r["sold_at"].as_str().map(|s| local_date(conn, s)), r["warranty_months"].as_i64()) {
        if let Some(end) = date(&at, "Sale date")?.checked_add_months(chrono::Months::new(m.max(0) as u32)) {
            r["warranty_until"] = end.to_string().into();
            r["in_warranty"] = (m > 0 && end.to_string() >= today(conn)).into();
        }
    }
    Ok(r)
}
