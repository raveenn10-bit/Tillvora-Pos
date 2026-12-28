//! Voids, revisions and returns. Nothing is edited or deleted: each correction posts opposite entries.
use super::*;
use std::collections::HashMap;

/// Puts back everything a sale posted. The caller marks the sale afterwards.
fn reverse(tx: &Connection, biz: i64, user: i64, sale: i64) -> AppResult<()> {
    let (number, shift, customer, status, created, earned): (String, Option<i64>, Option<i64>, String, String, i64) = tx
        .query_row("SELECT invoice_number, shift_id, customer_id, status, created_at, loyalty_earned FROM sales WHERE id = ?1 AND business_id = ?2", params![sale, biz], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))
        })
        .optional()?
        .ok_or_else(|| AppError::Validation("Invoice not found".into()))?;
    if status != "COMPLETED" {
        return rule(format!("Invoice {number} is already {}", status.to_lowercase().replace('_', " ")));
    }
    if local_date(tx, &created) != today(tx) {
        return rule("Only today's invoices can be cancelled or corrected. Use a return for earlier invoices.");
    }
    if let Some(s) = shift {
        if opt_scalar(tx, "SELECT 1 FROM cashier_shifts WHERE id = ?1 AND status = 'OPEN'", [s])?.is_none() {
            return rule("The shift for this invoice is closed. Use a return instead.");
        }
    }
    for it in rows(tx, "SELECT id, product_id, variant_id, serial_id, base_qty_micro, unit_cost_cents FROM sale_items WHERE sale_id = ?1", [sale])? {
        let id = it["id"].as_i64().unwrap();
        if let Some(pid) = it["product_id"].as_i64() {
            let q = it["base_qty_micro"].as_i64().unwrap();
            let cost = it["unit_cost_cents"].as_i64().unwrap();
            restock(tx, biz, user, pid, it["variant_id"].as_i64(), it["serial_id"].as_i64(), &batch_parts(tx, id, 0, q)?, q, cost, "SALE_REVISION", "SALE", sale, "IN_STOCK")?;
        }
        for c in rows(tx, "SELECT product_id, base_qty_micro, cost_cents FROM sale_item_consumptions WHERE sale_item_id = ?1", [id])? {
            move_stock(tx, biz, c["product_id"].as_i64().unwrap(), None, None, "SALE_REVISION", c["base_qty_micro"].as_i64().unwrap(), 0, "SALE", sale, None, user)?;
        }
    }
    for p in rows(tx, "SELECT payment_method, amount_cents FROM sale_payments WHERE sale_id = ?1", [sale])? {
        let a = p["amount_cents"].as_i64().unwrap();
        match (p["payment_method"].as_str().unwrap(), customer) {
            ("CASH", _) => cash_move(tx, shift, "REFUND", -a, &format!("Reversal of {number}"), user)?,
            ("CREDIT" | "ADVANCE", Some(c)) => customer_entry(tx, biz, c, "ADJUSTMENT", -a, "SALE", sale, &format!("Reversal of {number}"), user)?,
            ("LOYALTY", Some(c)) => loyalty(tx, c, sale, a / setting_i64(tx, "loyalty_point_value_cents", 100).max(1), &format!("Reversal of {number}"))?,
            _ => {}
        }
    }
    if let (Some(c), true) = (customer, earned > 0) {
        let have = scalar(tx, "SELECT loyalty_points FROM customers WHERE id = ?1", [c])?;
        loyalty(tx, c, sale, -earned.min(have), &format!("Reversal of {number}"))?;
    }
    Ok(())
}

/// Batch slices for a stretch of a sold line: skip what was already returned, then take `qty`.
fn batch_parts(tx: &Connection, item: i64, skip: i64, qty: i64) -> AppResult<Vec<(i64, i64)>> {
    let (mut skip, mut left, mut out) = (skip, qty, vec![]);
    for b in rows(tx, "SELECT batch_id, base_qty_micro FROM sale_item_batches WHERE sale_item_id = ?1 ORDER BY id", [item])? {
        let mut have = b["base_qty_micro"].as_i64().unwrap();
        let s = skip.min(have);
        skip -= s;
        have -= s;
        let t = have.min(left);
        if t > 0 {
            out.push((b["batch_id"].as_i64().unwrap(), t));
            left -= t;
        }
    }
    Ok(out)
}

#[allow(clippy::too_many_arguments)]
fn restock(tx: &Connection, biz: i64, user: i64, pid: i64, variant: Option<i64>, serial: Option<i64>, batches: &[(i64, i64)], qty: i64, cost: i64, kind: &str, rtype: &str, rid: i64, serial_status: &str) -> AppResult<()> {
    if let Some(v) = variant {
        tx.execute("UPDATE product_variants SET stock_micro = stock_micro + ?1 WHERE id = ?2", params![qty, v])?;
    }
    if let Some(s) = serial {
        tx.execute("UPDATE serial_numbers SET status = ?1, sale_id = NULL WHERE id = ?2", params![serial_status, s])?;
    }
    for (b, q) in batches {
        tx.execute("UPDATE product_batches SET qty_remaining_micro = qty_remaining_micro + ?1, status = CASE WHEN status = 'DEPLETED' THEN 'ACTIVE' ELSE status END WHERE id = ?2", params![q, b])?;
        move_stock(tx, biz, pid, Some(*b), None, kind, *q, cost, rtype, rid, None, user)?;
    }
    if batches.is_empty() {
        move_stock(tx, biz, pid, None, serial, kind, qty, cost, rtype, rid, None, user)?;
    }
    Ok(())
}

pub fn void(ctx: &mut Ctx, id: i64, reason: &str, approvals: &[String]) -> AppResult<Value> {
    let reason = text(reason, "Reason", 300)?;
    let approver = ctx.authorise("pos.void_or_revise", approvals)?;
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    let tx = ctx.conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let before = receipt(&tx, biz, id)?;
    reverse(&tx, biz, user, id)?;
    tx.execute("UPDATE sales SET status = 'VOIDED', closed_reason = ?1, closed_at = datetime('now') WHERE id = ?2", params![reason, id])?;
    tx.execute("UPDATE quotations SET status = 'OPEN', sale_id = NULL WHERE sale_id = ?1", [id])?;
    let after = receipt(&tx, biz, id)?;
    tx.execute(
        "INSERT INTO sale_revisions (sale_id, revision_no, original_snapshot_json, updated_snapshot_json, reason, edited_by, approved_by) VALUES (?1, 1, ?2, ?3, ?4, ?5, ?6)",
        params![id, before.to_string(), after.to_string(), reason, user, approver],
    )?;
    audit(&tx, biz, Some(user), "SALE_VOIDED", "sale", id, None, Some(&json!({"reason": reason, "approved_by": approver})))?;
    tx.commit()?;
    Ok(after)
}

/// Correction: the original is reversed and marked REVISED, and a new linked invoice carries the right details.
pub fn revise(ctx: &mut Ctx, id: i64, reason: &str, req: SaleRequest) -> AppResult<Value> {
    let reason = text(reason, "Reason", 300)?;
    if !(8..=80).contains(&req.client_request_id.len()) {
        return invalid("Missing sale request identifier");
    }
    let hash = req.fingerprint()?;
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    if let Some(done) = opt_scalar(ctx.conn, "SELECT id FROM sales WHERE business_id = ?1 AND client_request_id = ?2 AND request_hash = ?3 AND replaces_sale_id = ?4", params![biz, req.client_request_id, hash, id])? {
        return receipt(ctx.conn, biz, done);
    }
    let approver = ctx.authorise("pos.void_or_revise", &req.approvals)?;
    // The old credit is about to be released, so credit is re-checked inside the transaction against the reversed balance.
    let mut auth = authorise(ctx, &req)?;
    auth.approvers.extend(approver);
    let tx = ctx.conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let before = receipt(&tx, biz, id)?;
    reverse(&tx, biz, user, id)?;
    let new = post_sale(&tx, biz, user, &req, &hash, &auth)?;
    tx.execute("UPDATE sales SET status = 'REVISED', closed_reason = ?1, closed_at = datetime('now'), replaced_by_sale_id = ?2 WHERE id = ?3", params![reason, new, id])?;
    let rev = scalar(&tx, "SELECT revision_no + 1 FROM sales WHERE id = ?1", [id])?;
    tx.execute("UPDATE sales SET replaces_sale_id = ?1, revision_no = ?2 WHERE id = ?3", params![id, rev, new])?;
    let after = receipt(&tx, biz, new)?;
    tx.execute(
        "INSERT INTO sale_revisions (sale_id, revision_no, original_snapshot_json, updated_snapshot_json, reason, edited_by, approved_by) VALUES (?1,?2,?3,?4,?5,?6,?7)",
        params![id, rev, before.to_string(), after.to_string(), reason, user, approver],
    )?;
    audit(&tx, biz, Some(user), "SALE_REVISED", "sale", id, None, Some(&json!({"reason": reason, "new_sale_id": new, "approved_by": approver})))?;
    tx.commit()?;
    Ok(after)
}

#[derive(Deserialize)]
pub struct ReturnLine {
    pub sale_item_id: i64,
    pub qty_micro: i64,
    #[serde(default)]
    pub condition: String,
}

#[derive(Deserialize)]
pub struct ReturnRequest {
    pub client_request_id: String,
    pub sale_id: i64,
    pub method: String,
    pub reason: String,
    pub items: Vec<ReturnLine>,
    #[serde(default)]
    pub approvals: Vec<String>,
}

pub fn process_return(ctx: &mut Ctx, req: ReturnRequest) -> AppResult<Value> {
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    if !(8..=80).contains(&req.client_request_id.len()) {
        return invalid("Missing return request identifier");
    }
    let show = |c: &Connection, id: i64| -> AppResult<Value> {
        let mut v = row(c, "SELECT r.*, s.invoice_number FROM sales_returns r JOIN sales s ON s.id = r.original_sale_id WHERE r.id = ?1", [id])?.unwrap();
        v["items"] = rows(c, "SELECT ri.*, i.description, u.symbol AS unit_symbol FROM return_items ri JOIN sale_items i ON i.id = ri.sale_item_id LEFT JOIN units u ON u.id = i.unit_id WHERE ri.sales_return_id = ?1", [id])?.into();
        Ok(v)
    };
    if let Some(id) = opt_scalar(ctx.conn, "SELECT id FROM sales_returns WHERE business_id = ?1 AND client_request_id = ?2", params![biz, req.client_request_id])? {
        return show(ctx.conn, id);
    }
    let reason = text(&req.reason, "Reason", 300)?;
    if req.items.is_empty() {
        return invalid("Choose at least one item to return");
    }
    if !["CASH", "CREDIT_NOTE"].contains(&req.method.as_str()) {
        return invalid("Choose cash refund or customer credit");
    }
    let approver = ctx.authorise("pos.return", &req.approvals)?;
    let tx = ctx.conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let (number, customer, status, paid, earned, net): (String, Option<i64>, String, i64, i64, i64) = tx
        .query_row("SELECT invoice_number, customer_id, status, paid_cents, loyalty_earned, net_total_cents FROM sales WHERE id = ?1 AND business_id = ?2", params![req.sale_id, biz], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))
        })
        .optional()?
        .ok_or_else(|| AppError::Validation("Invoice not found".into()))?;
    if !["COMPLETED", "PARTIALLY_RETURNED"].contains(&status.as_str()) {
        return rule(format!("Invoice {number} cannot accept a return ({})", status.to_lowercase()));
    }
    let code = next_code(&tx, "sales_returns", "return_number", "RET")?;
    let mut prepared = vec![];
    let (mut total, mut tax_total) = (0i64, 0i64);
    let mut batch: HashMap<i64, (i64, i64, i64, i64)> = HashMap::new(); // earlier lines in this same request
    for l in &req.items {
        let i = row(
            &tx,
            "SELECT i.*, COALESCE((SELECT SUM(qty_returned_micro) FROM return_items r WHERE r.sale_item_id = i.id), 0) AS ret_q,
                    COALESCE((SELECT SUM(base_qty_micro) FROM return_items r WHERE r.sale_item_id = i.id), 0) AS ret_b,
                    COALESCE((SELECT SUM(refund_cents) FROM return_items r WHERE r.sale_item_id = i.id), 0) AS ret_c,
                    COALESCE((SELECT SUM(tax_cents) FROM return_items r WHERE r.sale_item_id = i.id), 0) AS ret_t
             FROM sale_items i WHERE i.id = ?1 AND i.sale_id = ?2",
            params![l.sale_item_id, req.sale_id],
        )?
        .ok_or_else(|| AppError::Validation("That item is not on this invoice".into()))?;
        let g = |k: &str| i[k].as_i64().unwrap_or(0);
        let prev = batch.get(&l.sale_item_id).copied().unwrap_or((g("ret_q"), g("ret_b"), g("ret_c"), g("ret_t")));
        let sold = g("qty_micro");
        if l.qty_micro <= 0 || l.qty_micro > sold - prev.0 {
            return rule(format!("Return quantity for {} is more than what remains on the invoice", i["description"].as_str().unwrap_or("item")));
        }
        let upto = prev.0 + l.qty_micro;
        // Cumulative rounding: returning everything in parts refunds exactly what was paid.
        let part = |whole: i64| round_div(whole as i128 * upto as i128, sold as i128) as i64;
        let (b, c, t) = (part(g("base_qty_micro")), part(g("line_total_cents") - g("alloc_discount_cents")), part(g("tax_cents")));
        let (base, refund, tax) = (b - prev.1, c - prev.2, t - prev.3);
        let whole_only = i["product_id"].as_i64().map_or(Ok(true), |p| scalar(&tx, "SELECT allow_fractional_qty = 0 FROM products WHERE id = ?1", [p]).map(|x| x == 1))?;
        if whole_only && base % 1_000_000 != 0 {
            return invalid("Return this item in whole numbers");
        }
        batch.insert(l.sale_item_id, (upto, b, c, t));
        let cond = if l.condition.is_empty() { "GOOD" } else { l.condition.as_str() };
        if !["GOOD", "DAMAGED", "EXPIRED"].contains(&cond) {
            return invalid("Unknown item condition");
        }
        total = add(total, refund)?;
        tax_total = add(tax_total, tax)?;
        prepared.push((i.clone(), l.qty_micro, base, refund, tax, cond.to_string(), prev.1));
    }
    let cash_back = if req.method == "CASH" { total } else { 0 };
    if req.method == "CASH" {
        let already = scalar(&tx, "SELECT COALESCE(SUM(refund_total_cents), 0) FROM sales_returns WHERE original_sale_id = ?1 AND refund_method = 'CASH'", [req.sale_id])?;
        if already + total > paid {
            return rule("More than the amount actually paid. Return this to the customer's credit account instead.");
        }
    } else if customer.is_none() {
        return rule("A credit note needs a registered customer on the invoice");
    }
    tx.execute(
        "INSERT INTO sales_returns (business_id, return_number, original_sale_id, customer_id, refund_total_cents, refund_method, reason, processed_by, approved_by, client_request_id, tax_cents) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
        params![biz, code, req.sale_id, customer, total, req.method, reason, user, approver, req.client_request_id, tax_total],
    )?;
    let rid = tx.last_insert_rowid();
    for (i, qty, base, refund, tax, cond, skip) in &prepared {
        let item = i["id"].as_i64().unwrap();
        let mut cost = 0;
        if let Some(pid) = i["product_id"].as_i64() {
            let unit_cost = i["unit_cost_cents"].as_i64().unwrap_or(0);
            let parts = batch_parts(&tx, item, *skip, *base)?;
            let serial = i["serial_id"].as_i64();
            restock(&tx, biz, user, pid, i["variant_id"].as_i64(), serial, &parts, *base, unit_cost, "SALE_RETURN", "RETURN", rid, if cond == "GOOD" { "RETURNED" } else { "WARRANTY_CLAIM" })?;
            if cond == "GOOD" {
                let (whole, sold) = (scalar(&tx, "SELECT cost_total_cents FROM sale_items WHERE id = ?1", [item])?, i["base_qty_micro"].as_i64().unwrap());
                cost = (round_div(whole as i128 * (skip + base) as i128, sold as i128) - round_div(whole as i128 * *skip as i128, sold as i128)) as i64;
            } else {
                // Received back, then written off straight away: it never becomes sellable and its cost stays in cost of sales.
                if let Some(v) = i["variant_id"].as_i64() {
                    tx.execute("UPDATE product_variants SET stock_micro = stock_micro - ?1 WHERE id = ?2", params![base, v])?;
                }
                let out = if cond == "EXPIRED" { "EXPIRED_QUARANTINE" } else { "DAMAGED" };
                for (b, q) in &parts {
                    tx.execute("UPDATE product_batches SET qty_remaining_micro = qty_remaining_micro - ?1 WHERE id = ?2", params![q, b])?;
                    move_stock(&tx, biz, pid, Some(*b), None, out, -q, unit_cost, "RETURN", rid, Some(&reason), user)?;
                }
                if parts.is_empty() {
                    move_stock(&tx, biz, pid, None, serial, out, -base, unit_cost, "RETURN", rid, Some(&reason), user)?;
                }
            }
        }
        tx.execute(
            "INSERT INTO return_items (sales_return_id, sale_item_id, product_id, batch_id, serial_id, qty_returned_micro, base_qty_micro, refund_cents, restock_condition, tax_cents, cost_cents) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
            params![rid, item, i["product_id"].as_i64(), i["batch_id"].as_i64(), i["serial_id"].as_i64(), qty, base, refund, cond, tax, cost],
        )?;
    }
    if cash_back > 0 {
        cash_move(&tx, open_shift(&tx, user)?, "REFUND", -cash_back, &format!("Refund {code}"), user)?;
    } else if let Some(c) = customer {
        customer_entry(&tx, biz, c, "RETURN_CREDIT", -total, "RETURN", rid, &format!("Return {code} on {number}"), user)?;
    }
    if let (Some(c), true) = (customer, earned > 0 && net > 0) {
        let have = scalar(&tx, "SELECT loyalty_points FROM customers WHERE id = ?1", [c])?;
        let back = round_div(earned as i128 * total as i128, net as i128) as i64;
        if back.min(have) > 0 {
            loyalty(&tx, c, req.sale_id, -back.min(have), &format!("Return {code}"))?;
        }
    }
    let left = scalar(&tx, "SELECT COUNT(*) FROM sale_items i WHERE i.sale_id = ?1 AND i.qty_micro > COALESCE((SELECT SUM(qty_returned_micro) FROM return_items r WHERE r.sale_item_id = i.id), 0)", [req.sale_id])?;
    tx.execute("UPDATE sales SET status = ?1 WHERE id = ?2", params![if left == 0 { "RETURNED" } else { "PARTIALLY_RETURNED" }, req.sale_id])?;
    audit(&tx, biz, Some(user), "SALE_RETURN", "sales_return", rid, None, Some(&json!({"invoice": number, "refund_cents": total, "approved_by": approver})))?;
    let out = show(&tx, rid)?;
    tx.commit()?;
    Ok(out)
}
