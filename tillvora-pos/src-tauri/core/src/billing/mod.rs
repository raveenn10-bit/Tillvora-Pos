//! Sales. Every amount is computed here from stored rates; the UI only says what was scanned and tendered.
pub mod corrections;
pub mod pricing;

use crate::ctx::Ctx;
use crate::error::{invalid, rule, AppError, AppResult};
use crate::util::*;
use pricing::{price_request, Priced};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ServiceOptions {
    pub paper_size: Option<String>,
    pub print_side: Option<String>,
    pub color_mode: Option<String>,
    pub pages: Option<i64>,
    pub copies: Option<i64>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SaleLine {
    pub item_kind: String,
    pub product_id: Option<i64>,
    pub variant_id: Option<i64>,
    pub service_id: Option<i64>,
    pub batch_id: Option<i64>,
    pub serial_id: Option<i64>,
    pub unit_id: Option<i64>,
    #[serde(default)]
    pub qty_micro: i64,
    pub price_override_cents: Option<i64>,
    #[serde(default)]
    pub discount_cents: i64,
    #[serde(default)]
    pub discount_bps: i64,
    pub service: Option<ServiceOptions>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Payment {
    pub method: String,
    /// Cash: amount tendered. Other methods: exact amount recorded.
    pub amount_cents: i64,
    pub reference_no: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Prescription {
    pub patient_ref: String,
    pub prescriber_name: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SaleRequest {
    #[serde(default)]
    pub client_request_id: String,
    pub customer_id: Option<i64>,
    #[serde(default)]
    pub pricing_mode: String,
    pub items: Vec<SaleLine>,
    #[serde(default)]
    pub invoice_discount_cents: i64,
    #[serde(default)]
    pub extra_charges_cents: i64,
    #[serde(default)]
    pub payments: Vec<Payment>,
    pub notes: Option<String>,
    pub prescription: Option<Prescription>,
    pub quotation_id: Option<i64>,
    #[serde(default)]
    pub approvals: Vec<String>,
}

impl SaleRequest {
    /// Identity of the sale itself: approvals are excluded so a retry after approval is not a "different" sale.
    fn fingerprint(&self) -> AppResult<String> {
        let mut c = self.clone();
        c.approvals.clear();
        Ok(hex::encode(Sha256::digest(serde_json::to_vec(&c)?)))
    }
}

pub fn quote(ctx: &mut Ctx, req: SaleRequest) -> AppResult<Value> {
    let p = price_request(ctx.conn, ctx.me.business_id, &req)?;
    Ok(serde_json::to_value(p)?)
}

pub fn finalize(ctx: &mut Ctx, req: SaleRequest) -> AppResult<Value> {
    if !(8..=80).contains(&req.client_request_id.len()) {
        return invalid("Missing sale request identifier");
    }
    let hash = req.fingerprint()?;
    let biz = ctx.me.business_id;
    if let Some((id, h)) = ctx
        .conn
        .query_row("SELECT id, request_hash FROM sales WHERE business_id = ?1 AND client_request_id = ?2", params![biz, req.client_request_id], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, Option<String>>(1)?))
        })
        .optional()?
    {
        if h.as_deref() != Some(&hash) {
            return rule("This request identifier was already used for a different sale");
        }
        return receipt(ctx.conn, biz, id); // resubmission: same invoice, nothing posted twice
    }
    crate::license::require_billing(ctx.conn, ctx.dirs)?;
    let auth = authorise(ctx, &req)?;
    let tx = ctx.conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let id = post_sale(&tx, biz, ctx.me.user_id, &req, &hash, &auth)?;
    let out = receipt(&tx, biz, id)?;
    tx.commit()?;
    Ok(out)
}

#[derive(Default)]
pub struct SaleAuth {
    pub credit_override: bool,
    pub approvers: Vec<i64>,
}

/// Permission checks that depend on what the bill contains.
pub fn authorise(ctx: &mut Ctx, req: &SaleRequest) -> AppResult<SaleAuth> {
    let mut a = SaleAuth::default();
    let mut need = |ctx: &mut Ctx, perm: &str| -> AppResult<()> {
        if let Some(u) = ctx.authorise(perm, &req.approvals)? {
            a.approvers.push(u);
        }
        Ok(())
    };
    if req.items.iter().any(|i| i.price_override_cents.is_some()) {
        need(ctx, "pos.price_override")?;
    }
    if req.items.iter().any(|i| i.discount_cents != 0 || i.discount_bps != 0) {
        need(ctx, "pos.discount.line")?;
    }
    if req.invoice_discount_cents != 0 {
        need(ctx, "pos.discount.invoice")?;
    }
    let mut restricted = false;
    for i in &req.items {
        if let Some(p) = i.product_id {
            restricted |= opt_scalar(ctx.conn, "SELECT is_restricted_sale FROM products WHERE id = ?1", [p])? == Some(1);
        }
    }
    if restricted {
        if req.prescription.as_ref().map_or(true, |p| p.patient_ref.trim().is_empty()) {
            return rule("A restricted product needs a recorded prescription or patient reference");
        }
        need(ctx, "pos.restricted_sale")?;
    }
    let credit: i64 = req.payments.iter().filter(|p| p.method == "CREDIT").map(|p| p.amount_cents.max(0)).fold(0, i64::saturating_add);
    if credit > 0 {
        need(ctx, "pos.credit_sale")?;
        if let Some(c) = req.customer_id {
            let (limit, bal) = customer_credit(ctx.conn, ctx.me.business_id, c)?;
            if bal.saturating_add(credit) > limit {
                need(ctx, "pos.credit_override")?;
                a.credit_override = true;
            }
        }
    }
    Ok(a)
}

fn customer_credit(conn: &Connection, biz: i64, id: i64) -> AppResult<(i64, i64)> {
    conn.query_row(
        "SELECT credit_limit_cents, current_balance_cents FROM customers WHERE id = ?1 AND business_id = ?2 AND is_active = 1",
        params![id, biz],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()?
    .ok_or_else(|| AppError::Validation("Unknown or inactive customer".into()))
}

pub struct Settled {
    pub paid: i64,
    pub change: i64,
    pub credit: i64,
    /// (method, applied, tendered, reference)
    pub lines: Vec<(String, i64, i64, Option<String>)>,
}

/// Allocates tendered money. Only cash can produce change, and any shortfall must be an explicit CREDIT line.
pub fn settle(net: i64, payments: &[Payment]) -> AppResult<Settled> {
    const METHODS: [&str; 7] = ["CASH", "CREDIT", "CARD_RECORDED", "BANK_TRANSFER", "QR_RECORDED", "ADVANCE", "LOYALTY"];
    let (mut cash, mut other, mut credit) = (0i64, 0i64, 0i64);
    for p in payments {
        if !METHODS.contains(&p.method.as_str()) {
            return invalid("Unknown payment method");
        }
        if p.amount_cents <= 0 {
            return invalid("Each payment must be greater than zero");
        }
        nonneg(p.amount_cents, "Payment")?;
        match p.method.as_str() {
            "CASH" => cash = add(cash, p.amount_cents)?,
            "CREDIT" => credit = add(credit, p.amount_cents)?,
            _ => other = add(other, p.amount_cents)?,
        }
    }
    if add(other, credit)? > net {
        return invalid("Card, transfer and credit amounts exceed the bill total");
    }
    let due_cash = net - other - credit;
    if cash < due_cash {
        return invalid(format!("Payment is short by {}", money(due_cash - cash)));
    }
    let change = cash - due_cash;
    let mut left = due_cash;
    let mut lines = Vec::new();
    for p in payments {
        let applied = if p.method == "CASH" { p.amount_cents.min(left) } else { p.amount_cents };
        if p.method == "CASH" {
            left -= applied;
        }
        lines.push((p.method.clone(), applied, p.amount_cents, opt_text(&p.reference_no, 80)));
    }
    Ok(Settled { paid: other + due_cash, change, credit, lines })
}

pub fn money(c: i64) -> String {
    format!("{}{}.{:02}", if c < 0 { "-" } else { "" }, c.abs() / 100, c.abs() % 100)
}

pub fn open_shift(conn: &Connection, user: i64) -> AppResult<Option<i64>> {
    opt_scalar(conn, "SELECT id FROM cashier_shifts WHERE cashier_id = ?1 AND status = 'OPEN' ORDER BY id DESC LIMIT 1", [user])
}

/// Posts a priced sale. Runs inside the caller's IMMEDIATE transaction.
pub fn post_sale(tx: &Connection, biz: i64, user: i64, req: &SaleRequest, hash: &str, auth: &SaleAuth) -> AppResult<i64> {
    let priced: Priced = price_request(tx, biz, req)?;
    let net = priced.net_total_cents;
    let pay = settle(net, &req.payments)?;
    let shift = open_shift(tx, user)?;
    if shift.is_none() && feature(tx, "cashier_shifts") {
        return rule("Open a cashier shift before billing");
    }

    if pay.credit > 0 || pay.lines.iter().any(|l| l.0 == "ADVANCE" || l.0 == "LOYALTY") {
        let c = req.customer_id.ok_or_else(|| AppError::BusinessRule("Select a registered customer for credit, advance or loyalty payment".into()))?;
        let (limit, bal) = customer_credit(tx, biz, c)?;
        if pay.credit > 0 && add(bal, pay.credit)? > limit && !auth.credit_override {
            return Err(AppError::NeedsApproval("pos.credit_override".into()));
        }
        let adv: i64 = pay.lines.iter().filter(|l| l.0 == "ADVANCE").map(|l| l.1).sum();
        if adv > 0 && adv > (-bal).max(0) {
            return rule("The customer does not have enough advance balance");
        }
    }

    let (prefix, start): (String, i64) = tx.query_row("SELECT invoice_prefix, invoice_start_number FROM businesses WHERE id = ?1", [biz], |r| Ok((r.get(0)?, r.get(1)?)))?;
    let seq = scalar(tx, "SELECT COALESCE(MAX(serial_seq), 0) + 1 FROM sales WHERE business_id = ?1", [biz])?.max(start);
    let number = format!("{prefix}-{seq:06}");
    tx.execute(
        "INSERT INTO sales (business_id, invoice_number, serial_seq, shift_id, cashier_id, customer_id, pricing_mode,
            subtotal_cents, line_discount_cents, invoice_discount_cents, tax_cents, extra_charges_cents, net_total_cents,
            paid_cents, change_cents, credit_cents, notes, client_request_id, request_hash, tax_inclusive)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20)",
        params![
            biz, number, seq, shift, user, req.customer_id, priced.pricing_mode, priced.subtotal_cents, priced.line_discount_cents,
            req.invoice_discount_cents, priced.tax_cents, req.extra_charges_cents, net, pay.paid, pay.change, pay.credit,
            opt_text(&req.notes, 500), req.client_request_id, hash, priced.tax_inclusive as i64
        ],
    )?;
    let sale = tx.last_insert_rowid();
    let today = today(tx);

    for (i, l) in priced.lines.iter().enumerate() {
        // Stock is taken line by line with conditional updates, so two lines can never share the same batch or serial stock.
        let taken = if let Some(pid) = l.product_id {
            take_product(tx, biz, l, pid, &today)?
        } else {
            Taken { cost: 0, batches: vec![] }
        };
        let consumption = match l.consumes {
            Some((pid, q)) => {
                let c = scalar(tx, "SELECT cost_per_base_cents FROM products WHERE id = ?1", [pid])?;
                Some((pid, q, c, mul_micro(q, c)?))
            }
            None => None,
        };
        let cost_total = add(taken.cost, consumption.map_or(0, |c| c.3))?;
        let unit_cost = if l.base_qty_micro > 0 { round_div(cost_total as i128 * MICRO, l.base_qty_micro as i128) as i64 } else { 0 };
        tx.execute(
            "INSERT INTO sale_items (sale_id, line_no, item_kind, product_id, variant_id, service_id, batch_id, serial_id, unit_id, description,
                qty_micro, base_qty_micro, unit_cost_cents, unit_price_cents, discount_cents, tax_cents, line_total_cents, metadata_json,
                price_basis, basis_price_cents, alloc_discount_cents, cost_total_cents)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22)",
            params![
                sale, i as i64 + 1, l.item_kind, l.product_id, l.variant_id, l.service_id,
                if taken.batches.len() == 1 { Some(taken.batches[0].0) } else { None },
                l.serial_id, l.unit_id, l.description, l.qty_micro, l.base_qty_micro, unit_cost, l.unit_price_cents,
                l.discount_cents, l.tax_cents, l.line_total_cents, l.metadata.as_ref().map(Value::to_string),
                l.price_basis, l.basis_price_cents, l.alloc_discount_cents, cost_total
            ],
        )?;
        let item = tx.last_insert_rowid();
        if let Some(pid) = l.product_id {
            for (b, q, c) in &taken.batches {
                tx.execute("INSERT INTO sale_item_batches (sale_item_id, batch_id, base_qty_micro, cost_cents) VALUES (?1,?2,?3,?4)", params![item, b, q, c])?;
            }
            if let Some(s) = l.serial_id {
                tx.execute("UPDATE serial_numbers SET sale_id = ?1 WHERE id = ?2", params![sale, s])?;
            }
            if taken.batches.is_empty() {
                move_stock(tx, biz, pid, None, l.serial_id, "SALE", -l.base_qty_micro, unit_cost, "SALE", sale, None, user)?;
            } else {
                for (b, q, _) in &taken.batches {
                    move_stock(tx, biz, pid, Some(*b), None, "SALE", -q, unit_cost, "SALE", sale, None, user)?;
                }
            }
        }
        if let Some((pid, q, unit, total)) = consumption {
            move_stock(tx, biz, pid, None, None, "SERVICE_CONSUMPTION", -q, unit, "SALE", sale, Some(&l.description), user)?;
            tx.execute("INSERT INTO sale_item_consumptions (sale_item_id, product_id, base_qty_micro, cost_cents) VALUES (?1,?2,?3,?4)", params![item, pid, q, total])?;
        }
    }

    for (m, applied, tendered, reference) in &pay.lines {
        tx.execute(
            "INSERT INTO sale_payments (sale_id, payment_method, amount_cents, reference_no, is_externally_recorded, tendered_cents) VALUES (?1,?2,?3,?4,?5,?6)",
            params![sale, m, applied, reference, matches!(m.as_str(), "CARD_RECORDED" | "QR_RECORDED" | "BANK_TRANSFER") as i64, tendered],
        )?;
        match m.as_str() {
            "CASH" => cash_move(tx, shift, "SALE_CASH", *applied, &format!("Sale {number}"), user)?,
            "CREDIT" => customer_entry(tx, biz, req.customer_id.unwrap(), "CREDIT_SALE", *applied, "SALE", sale, &format!("Credit on {number}"), user)?,
            "ADVANCE" => customer_entry(tx, biz, req.customer_id.unwrap(), "ADJUSTMENT", *applied, "SALE", sale, &format!("Advance used on {number}"), user)?,
            "LOYALTY" => {
                let value = setting_i64(tx, "loyalty_point_value_cents", 100).max(1);
                if applied % value != 0 {
                    return invalid("Loyalty payment must be a whole number of points");
                }
                loyalty(tx, req.customer_id.unwrap(), sale, -(applied / value), &format!("Redeemed on {number}"))?;
            }
            _ => {}
        }
    }
    if let (Some(c), true) = (req.customer_id, feature(tx, "loyalty")) {
        let per = setting_i64(tx, "loyalty_cents_per_point", 10_000).max(1);
        let redeemed: i64 = pay.lines.iter().filter(|l| l.0 == "LOYALTY").map(|l| l.1).sum();
        let pts = (net - redeemed) / per;
        if pts > 0 {
            loyalty(tx, c, sale, pts, &format!("Earned on {number}"))?;
            tx.execute("UPDATE sales SET loyalty_earned = ?1 WHERE id = ?2", params![pts, sale])?;
        }
    }
    if let Some(p) = &req.prescription {
        if !p.patient_ref.trim().is_empty() {
            tx.execute(
                "INSERT INTO prescription_records (business_id, sale_id, patient_ref, prescriber_name, dispensed_by) VALUES (?1,?2,?3,?4,?5)",
                params![biz, sale, text(&p.patient_ref, "Patient reference", 80)?, opt_text(&p.prescriber_name, 120), user],
            )?;
        }
    }
    if let Some(q) = req.quotation_id {
        if tx.execute("UPDATE quotations SET status = 'CONVERTED', sale_id = ?1 WHERE id = ?2 AND business_id = ?3 AND status = 'OPEN'", params![sale, q, biz])? != 1 {
            return rule("This quotation is no longer open");
        }
    }
    audit(tx, biz, Some(user), "SALE_CREATED", "sale", sale, None, Some(&json!({"invoice": number, "net_total_cents": net, "approved_by": auth.approvers})))?;
    Ok(sale)
}

struct Taken {
    cost: i64,
    batches: Vec<(i64, i64, i64)>,
}

fn take_product(tx: &Connection, _biz: i64, l: &pricing::PricedLine, pid: i64, today: &str) -> AppResult<Taken> {
    let (cost, tb, ts): (i64, i64, i64) = tx.query_row("SELECT cost_per_base_cents, track_batches, track_serials FROM products WHERE id = ?1", [pid], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
    let mut need = l.base_qty_micro;
    if let Some(v) = l.variant_id {
        if tx.execute("UPDATE product_variants SET stock_micro = stock_micro - ?1 WHERE id = ?2 AND stock_micro >= ?1", params![need, v])? != 1 {
            return rule(format!("Not enough stock of {}", l.description));
        }
    }
    if ts == 1 {
        let s = l.serial_id.ok_or_else(|| AppError::BusinessRule(format!("Select a serial / IMEI number for {}", l.description)))?;
        if tx.execute("UPDATE serial_numbers SET status = 'SOLD' WHERE id = ?1 AND product_id = ?2 AND status IN ('IN_STOCK', 'RETURNED')", params![s, pid])? != 1 {
            return rule("This serial / IMEI number is not available for sale");
        }
    }
    if tb == 0 {
        return Ok(Taken { cost: mul_micro(need, cost)?, batches: vec![] });
    }
    // First-expiry-first-out across as many batches as needed; a cashier-selected batch is used alone.
    let mut s = tx.prepare_cached(
        "SELECT id, qty_remaining_micro, cost_cents FROM product_batches
         WHERE product_id = ?1 AND status = 'ACTIVE' AND qty_remaining_micro > 0 AND (expiry_date IS NULL OR expiry_date >= ?2) AND (?3 IS NULL OR id = ?3)
         ORDER BY COALESCE(expiry_date, '9999-12-31'), id",
    )?;
    let avail: Vec<(i64, i64, i64)> = s.query_map(params![pid, today, l.batch_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<Result<_, _>>()?;
    let mut out = Taken { cost: 0, batches: vec![] };
    for (b, have, bcost) in avail {
        if need == 0 {
            break;
        }
        let q = have.min(need);
        tx.execute(
            "UPDATE product_batches SET qty_remaining_micro = qty_remaining_micro - ?1,
                status = CASE WHEN qty_remaining_micro - ?1 = 0 THEN 'DEPLETED' ELSE status END WHERE id = ?2",
            params![q, b],
        )?;
        let c = mul_micro(q, if bcost > 0 { bcost } else { cost })?;
        out.cost = add(out.cost, c)?;
        out.batches.push((b, q, c));
        need -= q;
    }
    if need > 0 {
        return rule(format!("Not enough unexpired batch stock of {}", l.description));
    }
    Ok(out)
}

/// The only place product stock changes: a conditional update plus one ledger row carrying the resulting balance.
#[allow(clippy::too_many_arguments)]
pub fn move_stock(tx: &Connection, biz: i64, pid: i64, batch: Option<i64>, serial: Option<i64>, kind: &str, delta: i64, cost: i64, rtype: &str, rid: i64, notes: Option<&str>, user: i64) -> AppResult<()> {
    let n = tx.execute(
        "UPDATE products SET current_stock_micro = current_stock_micro + ?1, updated_at = datetime('now')
         WHERE id = ?2 AND business_id = ?3 AND (?1 > 0 OR current_stock_micro + ?1 >= 0) AND current_stock_micro + ?1 <= ?4",
        params![delta, pid, biz, MAX_QTY_MICRO],
    )?;
    let (name, bal): (String, i64) = tx
        .query_row("SELECT name, current_stock_micro FROM products WHERE id = ?1 AND business_id = ?2", params![pid, biz], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?
        .ok_or_else(|| AppError::Validation("Unknown product".into()))?;
    if n != 1 {
        return rule(format!("Not enough stock of {name}"));
    }
    tx.execute(
        "INSERT INTO stock_movements (business_id, product_id, batch_id, serial_id, movement_type, qty_delta_micro, balance_after_micro, unit_cost_cents, reference_type, reference_id, notes, created_by)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
        params![biz, pid, batch, serial, kind, delta, bal, cost, rtype, rid, notes, user],
    )?;
    Ok(())
}

/// Positive amounts increase what the customer owes.
#[allow(clippy::too_many_arguments)]
pub fn customer_entry(tx: &Connection, biz: i64, cust: i64, kind: &str, delta: i64, rtype: &str, rid: i64, notes: &str, user: i64) -> AppResult<()> {
    let bal = add(customer_balance(tx, biz, cust)?, delta)?;
    tx.execute("UPDATE customers SET current_balance_cents = ?1, updated_at = datetime('now') WHERE id = ?2", params![bal, cust])?;
    tx.execute(
        "INSERT INTO customer_ledger (business_id, customer_id, entry_type, debit_cents, credit_cents, balance_after_cents, reference_type, reference_id, notes, created_by) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)",
        params![biz, cust, kind, delta.max(0), (-delta).max(0), bal, rtype, rid, notes, user],
    )?;
    Ok(())
}

pub fn customer_balance(conn: &Connection, biz: i64, cust: i64) -> AppResult<i64> {
    opt_scalar(conn, "SELECT current_balance_cents FROM customers WHERE id = ?1 AND business_id = ?2", params![cust, biz])?.ok_or_else(|| AppError::Validation("Unknown customer".into()))
}

/// Signed drawer movement. Without an open shift the cash is still on the invoice, just not in a drawer count.
pub fn cash_move(tx: &Connection, shift: Option<i64>, kind: &str, delta: i64, desc: &str, user: i64) -> AppResult<()> {
    let Some(s) = shift else { return Ok(()) };
    if delta == 0 {
        return Ok(());
    }
    if tx.execute("UPDATE cashier_shifts SET expected_cash_cents = expected_cash_cents + ?1 WHERE id = ?2 AND status = 'OPEN'", params![delta, s])? != 1 {
        return rule("The cashier shift is closed");
    }
    tx.execute("INSERT INTO cash_movements (shift_id, movement_type, amount_cents, description, created_by) VALUES (?1,?2,?3,?4,?5)", params![s, kind, delta, desc, user])?;
    Ok(())
}

pub fn loyalty(tx: &Connection, cust: i64, sale: i64, delta: i64, notes: &str) -> AppResult<()> {
    if tx.execute("UPDATE customers SET loyalty_points = loyalty_points + ?1 WHERE id = ?2 AND loyalty_points + ?1 >= 0", params![delta, cust])? != 1 {
        return rule("Not enough loyalty points");
    }
    tx.execute(
        "INSERT INTO loyalty_transactions (customer_id, sale_id, points_delta, balance_after, notes) SELECT ?1, ?2, ?3, loyalty_points, ?4 FROM customers WHERE id = ?1",
        params![cust, sale, delta, notes],
    )?;
    Ok(())
}

/// The saved invoice exactly as stored. Printing and reprinting only ever use this.
pub fn receipt(conn: &Connection, biz: i64, id: i64) -> AppResult<Value> {
    let mut s = row(
        conn,
        "SELECT s.*, u.full_name AS cashier_name, c.full_name AS customer_name, c.phone AS customer_phone, c.address AS customer_address, c.tax_no AS customer_tax_no,
                r.invoice_number AS replaces_invoice, n.invoice_number AS replaced_by_invoice
         FROM sales s JOIN users u ON u.id = s.cashier_id LEFT JOIN customers c ON c.id = s.customer_id
         LEFT JOIN sales r ON r.id = s.replaces_sale_id LEFT JOIN sales n ON n.id = s.replaced_by_sale_id
         WHERE s.id = ?1 AND s.business_id = ?2",
        params![id, biz],
    )?
    .ok_or_else(|| AppError::Validation("Invoice not found".into()))?;
    s["items"] = rows(
        conn,
        "SELECT i.*, un.code AS unit_code, un.symbol AS unit_symbol, p.product_code, p.name_si, p.warranty_months, sn.serial_no, sn.imei_no, v.variant_name,
                (SELECT group_concat(b.batch_number || CASE WHEN b.expiry_date IS NULL THEN '' ELSE ' exp ' || b.expiry_date END, ', ')
                 FROM sale_item_batches x JOIN product_batches b ON b.id = x.batch_id WHERE x.sale_item_id = i.id) AS batches,
                COALESCE((SELECT SUM(qty_returned_micro) FROM return_items ri WHERE ri.sale_item_id = i.id), 0) AS returned_micro
         FROM sale_items i LEFT JOIN units un ON un.id = i.unit_id LEFT JOIN products p ON p.id = i.product_id
         LEFT JOIN serial_numbers sn ON sn.id = i.serial_id LEFT JOIN product_variants v ON v.id = i.variant_id WHERE i.sale_id = ?1 ORDER BY i.line_no",
        [id],
    )?
    .into();
    s["payments"] = rows(conn, "SELECT payment_method, amount_cents, tendered_cents, reference_no FROM sale_payments WHERE sale_id = ?1 ORDER BY id", [id])?.into();
    s["returns"] = rows(conn, "SELECT return_number, refund_total_cents, refund_method, reason, created_at FROM sales_returns WHERE original_sale_id = ?1 ORDER BY id", [id])?.into();
    // Points as they stood on this bill, so a reprint shows the same figures
    let moves = rows(conn, "SELECT points_delta, balance_after FROM loyalty_transactions WHERE sale_id = ?1 AND (notes LIKE 'Earned on %' OR notes LIKE 'Redeemed on %') ORDER BY id", [id])?;
    if let Some(last) = moves.last() {
        let sum = |plus: bool| moves.iter().filter_map(|m| m["points_delta"].as_i64()).filter(|d| (*d > 0) == plus).sum::<i64>().abs();
        let (earned, used, after) = (sum(true), sum(false), last["balance_after"].as_i64().unwrap_or(0));
        s["loyalty"] = json!({ "before": after - earned + used, "earned": earned, "used": used, "after": after });
    }
    s["local_date"] = local_date(conn, s["created_at"].as_str().unwrap_or_default()).into();
    // Cost is management information, not part of a customer document
    if let Some(items) = s["items"].as_array_mut() {
        for i in items {
            if let Some(o) = i.as_object_mut() {
                o.remove("unit_cost_cents");
                o.remove("cost_total_cents");
            }
        }
    }
    if let Some(o) = s.as_object_mut() {
        o.remove("request_hash");
    }
    Ok(s)
}

#[derive(Deserialize)]
pub struct Search {
    #[serde(default)]
    pub query: String,
    pub from: Option<String>,
    pub to: Option<String>,
    pub customer_id: Option<i64>,
    #[serde(default)]
    pub offset: i64,
}

pub fn search(conn: &Connection, biz: i64, q: Search) -> AppResult<Value> {
    let (f, t) = match (&q.from, &q.to) {
        (Some(f), Some(t)) => utc_range(conn, f, t)?,
        _ => ("0000".into(), "9999".into()),
    };
    let like = format!("%{}%", q.query.trim().replace(['%', '_'], ""));
    Ok(rows(
        conn,
        "SELECT s.id, s.invoice_number, s.created_at, s.net_total_cents, s.paid_cents, s.credit_cents, s.status, s.print_count, u.full_name AS cashier_name, c.full_name AS customer_name
         FROM sales s JOIN users u ON u.id = s.cashier_id LEFT JOIN customers c ON c.id = s.customer_id
         WHERE s.business_id = ?1 AND s.created_at >= ?2 AND s.created_at < ?3 AND (s.invoice_number LIKE ?4 OR COALESCE(c.full_name, '') LIKE ?4 OR COALESCE(c.phone, '') LIKE ?4)
           AND (?5 IS NULL OR s.customer_id = ?5) ORDER BY s.id DESC LIMIT 100 OFFSET ?6",
        params![biz, f, t, like, q.customer_id, q.offset.max(0)],
    )?
    .into())
}

pub fn hold(ctx: &mut Ctx, label: Option<String>, payload: Value, kind: &str) -> AppResult<Value> {
    let body = payload.to_string();
    if body.len() > 1_000_000 {
        return invalid("Bill is too large to hold");
    }
    let tx = ctx.conn.transaction()?;
    if kind == "DRAFT" {
        tx.execute("DELETE FROM held_invoices WHERE cashier_id = ?1 AND kind = 'DRAFT'", [ctx.me.user_id])?;
        if payload.is_null() {
            tx.commit()?;
            return Ok(Value::Null);
        }
    }
    let label = opt_text(&label, 60).unwrap_or_else(|| "Held bill".into());
    tx.execute("INSERT INTO held_invoices (business_id, hold_label, cashier_id, payload_json, kind) VALUES (?1,?2,?3,?4,?5)", params![ctx.me.business_id, label, ctx.me.user_id, body, kind])?;
    let id = tx.last_insert_rowid();
    tx.commit()?;
    Ok(json!({ "id": id }))
}

pub fn held(ctx: &Ctx) -> AppResult<Value> {
    Ok(rows(ctx.conn, "SELECT h.id, h.hold_label, h.created_at, u.full_name AS cashier_name, json_array_length(h.payload_json, '$.cart') AS line_count FROM held_invoices h JOIN users u ON u.id = h.cashier_id WHERE h.business_id = ?1 AND h.kind = 'HOLD' ORDER BY h.id", [ctx.me.business_id])?.into())
}

/// Removes and returns a held bill in one step, so two recalls cannot both bill it.
pub fn recall(ctx: &mut Ctx, id: Option<i64>) -> AppResult<Value> {
    let got: Option<String> = match id {
        Some(i) => ctx.conn.query_row("DELETE FROM held_invoices WHERE id = ?1 AND business_id = ?2 AND kind = 'HOLD' RETURNING payload_json", params![i, ctx.me.business_id], |r| r.get(0)).optional()?,
        None => ctx.conn.query_row("SELECT payload_json FROM held_invoices WHERE cashier_id = ?1 AND kind = 'DRAFT'", [ctx.me.user_id], |r| r.get(0)).optional()?,
    };
    match got {
        Some(s) => Ok(serde_json::from_str(&s)?),
        None if id.is_none() => Ok(Value::Null),
        None => rule("This held bill was already recalled"),
    }
}
