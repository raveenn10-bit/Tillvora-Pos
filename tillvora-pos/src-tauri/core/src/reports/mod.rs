//! Reports read only posted rows. Definitions:
//!   net sales      = invoice totals less tax, less returns (also net of tax)
//!   cost of sales  = stored cost of products and service materials, less cost of goods returned to sale
//!   gross profit   = net sales - cost of sales
//!   operating profit = gross profit + other income - recorded expenses
//! Voided and revised invoices are excluded. Dates are the store's own calendar days.
use crate::error::{invalid, AppResult};
use crate::util::*;
use rusqlite::{params, Connection};
use serde_json::{json, Value};

pub fn summary(conn: &Connection, biz: i64, from: &str, to: &str) -> AppResult<Value> {
    let (f, t) = utc_range(conn, from, to)?;
    let p = params![biz, f, t];
    let one = |sql: &str| scalar(conn, sql, p);
    const LIVE: &str = "s.business_id = ?1 AND s.status NOT IN ('VOIDED','REVISED') AND s.created_at >= ?2 AND s.created_at < ?3";
    let sales = one(&format!("SELECT COALESCE(SUM(net_total_cents), 0) FROM sales s WHERE {LIVE}"))?;
    let tax = one(&format!("SELECT COALESCE(SUM(tax_cents), 0) FROM sales s WHERE {LIVE}"))?;
    let count = one(&format!("SELECT COUNT(*) FROM sales s WHERE {LIVE}"))?;
    let disc = one(&format!("SELECT COALESCE(SUM(line_discount_cents + invoice_discount_cents), 0) FROM sales s WHERE {LIVE}"))?;
    let credit = one(&format!("SELECT COALESCE(SUM(credit_cents), 0) FROM sales s WHERE {LIVE}"))?;
    let cost = one(&format!("SELECT COALESCE(SUM(i.cost_total_cents), 0) FROM sale_items i JOIN sales s ON s.id = i.sale_id WHERE {LIVE}"))?;
    let service = one(&format!("SELECT COALESCE(SUM(i.line_total_cents - i.alloc_discount_cents - i.tax_cents), 0) FROM sale_items i JOIN sales s ON s.id = i.sale_id WHERE {LIVE} AND i.item_kind = 'SERVICE'"))?;
    const RET: &str = "r.business_id = ?1 AND r.created_at >= ?2 AND r.created_at < ?3";
    let refunds = one(&format!("SELECT COALESCE(SUM(refund_total_cents), 0) FROM sales_returns r WHERE {RET}"))?;
    let refund_tax = one(&format!("SELECT COALESCE(SUM(tax_cents), 0) FROM sales_returns r WHERE {RET}"))?;
    let back = one(&format!("SELECT COALESCE(SUM(x.cost_cents), 0) FROM return_items x JOIN sales_returns r ON r.id = x.sales_return_id WHERE {RET}"))?;
    let d = params![biz, from, to];
    let expenses = scalar(conn, "SELECT COALESCE(SUM(amount_cents), 0) FROM expenses WHERE business_id = ?1 AND expense_date BETWEEN ?2 AND ?3", d)?;
    let income = scalar(conn, "SELECT COALESCE(SUM(amount_cents), 0) FROM incomes WHERE business_id = ?1 AND income_date BETWEEN ?2 AND ?3", d)?;
    let net = (sales - tax) - (refunds - refund_tax);
    let cogs = cost - back;
    let gross = net - cogs;
    Ok(json!({
        "from": from, "to": to, "invoice_count": count, "total_sales_cents": sales, "tax_cents": tax - refund_tax, "discount_cents": disc, "total_returns_cents": refunds,
        "credit_sales_cents": credit, "service_revenue_cents": service, "net_sales_cents": net, "cogs_cents": cogs, "gross_profit_cents": gross,
        "recorded_expenses_cents": expenses, "other_income_cents": income, "operating_profit_cents": gross + income - expenses
    }))
}

/// The store's clock against UTC, as SQLite wants it.
fn offset(conn: &Connection) -> String {
    use chrono::{Offset, TimeZone};
    format!("{:+} seconds", tz_of(conn).offset_from_utc_datetime(&chrono::Utc::now().naive_utc()).fix().local_minus_utc())
}

/// Professional dashboard: one period against the period of the same length before it. Same definitions as the profit report.
pub fn insights(conn: &Connection, biz: i64, from: &str, to: &str) -> AppResult<Value> {
    let (a, b) = (date(from, "From date")?, date(to, "To date")?);
    let days = (b - a).num_days() + 1;
    if !(1..=366).contains(&days) {
        return invalid("Choose up to one year, with the end date after the start date");
    }
    let day = |d: chrono::NaiveDate| d.format("%Y-%m-%d").to_string();
    let (pf, pt) = (day(a - chrono::Duration::days(days)), day(a - chrono::Duration::days(1)));
    let off = offset(conn);
    let daily = |from: &str, to: &str| -> AppResult<Vec<Value>> {
        let (f, t) = utc_range(conn, from, to)?;
        rows(conn, &format!("SELECT day, SUM(net) AS net_cents, SUM(profit) AS profit_cents, SUM(bills) AS bills FROM (
            SELECT date(s.created_at, '{off}') AS day, s.net_total_cents - s.tax_cents AS net, s.net_total_cents - s.tax_cents - COALESCE((SELECT SUM(i.cost_total_cents) FROM sale_items i WHERE i.sale_id = s.id), 0) AS profit, 1 AS bills
            FROM sales s WHERE s.business_id = ?1 AND s.status NOT IN ('VOIDED','REVISED') AND s.created_at >= ?2 AND s.created_at < ?3
            UNION ALL SELECT date(r.created_at, '{off}'), r.tax_cents - r.refund_total_cents, r.tax_cents - r.refund_total_cents + COALESCE((SELECT SUM(x.cost_cents) FROM return_items x WHERE x.sales_return_id = r.id), 0), 0
            FROM sales_returns r WHERE r.business_id = ?1 AND r.created_at >= ?2 AND r.created_at < ?3) GROUP BY day ORDER BY day"), params![biz, f, t])
    };
    let (f, t) = utc_range(conn, from, to)?;
    Ok(json!({
        "from": from, "to": to, "prev_from": pf, "prev_to": pt,
        "now": summary(conn, biz, from, to)?, "before": summary(conn, biz, &pf, &pt)?,
        "daily": daily(from, to)?, "daily_before": daily(&pf, &pt)?,
        "hours": rows(conn, &format!("SELECT CAST(strftime('%H', s.created_at, '{off}') AS INTEGER) AS hour, SUM(s.net_total_cents - s.tax_cents) AS net_cents, COUNT(*) AS bills FROM sales s WHERE s.business_id = ?1 AND s.status NOT IN ('VOIDED','REVISED') AND s.created_at >= ?2 AND s.created_at < ?3 GROUP BY hour ORDER BY hour"), params![biz, f, t])?,
        "products": table(conn, biz, "products", from, to)?, "categories": table(conn, biz, "categories", from, to)?,
        "payments": table(conn, biz, "payments", from, to)?, "cashiers": table(conn, biz, "cashiers", from, to)?,
    }))
}

/// Which cards the Professional dashboard shows, in order, with their size.
pub fn save_layout(conn: &Connection, v: &Value) -> AppResult<Value> {
    let ok = v.is_null() || v.as_array().is_some_and(|l| l.len() <= 40 && l.iter().all(|c| {
        let n = |k: &str, hi: i64| c[k].as_i64().is_some_and(|x| (1..=hi).contains(&x));
        c["id"].as_str().is_some_and(|s| !s.is_empty() && s.len() <= 20 && s.bytes().all(|b| b.is_ascii_lowercase())) && n("w", 4) && n("h", 4)
    }));
    if !ok {
        return invalid("This layout cannot be saved");
    }
    let clean: Vec<Value> = v.as_array().into_iter().flatten().map(|c| json!({ "id": c["id"], "w": c["w"], "h": c["h"] })).collect();
    set_setting(conn, "dashboard_layout", &if v.is_null() { String::new() } else { json!(clean).to_string() })?;
    Ok(json!({ "ok": true }))
}

/// Tabular reports. Column names ending in _cents or _micro tell the UI and exporter how to format them.
pub fn table(conn: &Connection, biz: i64, kind: &str, from: &str, to: &str) -> AppResult<Vec<Value>> {
    let (f, t) = utc_range(conn, from, to)?;
    let p = params![biz, f, t];
    let off = offset(conn);
    const LIVE: &str = "s.business_id = ?1 AND s.status NOT IN ('VOIDED','REVISED') AND s.created_at >= ?2 AND s.created_at < ?3";
    match kind {
        "daily" => rows(conn, &format!("SELECT date(s.created_at, '{off}') AS day, COUNT(*) AS invoices, SUM(s.net_total_cents) AS sales_cents, SUM(s.tax_cents) AS tax_cents, SUM(s.paid_cents) AS paid_cents, SUM(s.credit_cents) AS credit_cents FROM sales s WHERE {LIVE} GROUP BY day ORDER BY day"), p),
        "products" => rows(conn, &format!("SELECT i.description AS item, SUM(i.base_qty_micro) AS qty_micro, SUM(i.line_total_cents - i.alloc_discount_cents - i.tax_cents) AS net_cents, SUM(i.cost_total_cents) AS cost_cents, SUM(i.line_total_cents - i.alloc_discount_cents - i.tax_cents - i.cost_total_cents) AS profit_cents FROM sale_items i JOIN sales s ON s.id = i.sale_id WHERE {LIVE} GROUP BY i.item_kind, i.product_id, i.variant_id, i.service_id ORDER BY net_cents DESC LIMIT 500"), p),
        "categories" => rows(conn, &format!("SELECT COALESCE(c.name, CASE WHEN i.item_kind = 'SERVICE' THEN 'Services' ELSE 'Uncategorised' END) AS category, SUM(i.line_total_cents - i.alloc_discount_cents - i.tax_cents) AS net_cents, SUM(i.cost_total_cents) AS cost_cents, SUM(i.line_total_cents - i.alloc_discount_cents - i.tax_cents - i.cost_total_cents) AS profit_cents FROM sale_items i JOIN sales s ON s.id = i.sale_id LEFT JOIN products p ON p.id = i.product_id LEFT JOIN categories c ON c.id = p.category_id WHERE {LIVE} GROUP BY 1 ORDER BY net_cents DESC"), p),
        "cashiers" => rows(conn, &format!("SELECT u.full_name AS cashier, COUNT(*) AS invoices, SUM(s.net_total_cents) AS sales_cents FROM sales s JOIN users u ON u.id = s.cashier_id WHERE {LIVE} GROUP BY u.id ORDER BY sales_cents DESC"), p),
        "payments" => rows(conn, &format!("SELECT x.payment_method AS method, COUNT(*) AS payments, SUM(x.amount_cents) AS amount_cents FROM sale_payments x JOIN sales s ON s.id = x.sale_id WHERE {LIVE} GROUP BY x.payment_method ORDER BY amount_cents DESC"), p),
        "returns" => rows(conn, "SELECT r.return_number, s.invoice_number, date(r.created_at) AS day, r.reason, r.refund_method, r.refund_total_cents FROM sales_returns r JOIN sales s ON s.id = r.original_sale_id WHERE r.business_id = ?1 AND r.created_at >= ?2 AND r.created_at < ?3 ORDER BY r.id", p),
        "stock" => rows(conn, "SELECT p.product_code AS code, p.name, u.symbol AS unit, p.current_stock_micro AS stock_micro, p.cost_per_base_cents AS cost_cents, (p.current_stock_micro * p.cost_per_base_cents + 500000) / 1000000 AS value_cents FROM products p JOIN units u ON u.id = p.base_unit_id WHERE p.business_id = ?1 AND p.is_active = 1 ORDER BY value_cents DESC", params![biz]),
        "low_stock" => rows(conn, "SELECT p.product_code AS code, p.name, u.symbol AS unit, p.current_stock_micro AS stock_micro, p.reorder_level_micro AS reorder_micro, s.name AS supplier FROM products p JOIN units u ON u.id = p.base_unit_id LEFT JOIN suppliers s ON s.id = p.default_supplier_id WHERE p.business_id = ?1 AND p.is_active = 1 AND p.reorder_level_micro > 0 AND p.current_stock_micro <= p.reorder_level_micro ORDER BY p.name", params![biz]),
        "expiry" => rows(conn, "SELECT p.name, b.batch_number, b.expiry_date, b.qty_remaining_micro AS stock_micro, CASE WHEN b.expiry_date < ?2 THEN 'EXPIRED' ELSE b.status END AS status FROM product_batches b JOIN products p ON p.id = b.product_id WHERE p.business_id = ?1 AND b.qty_remaining_micro > 0 AND b.expiry_date <= date(?2, '+90 days') ORDER BY b.expiry_date", params![biz, today(conn)]),
        "receivables" => rows(conn, "SELECT c.customer_code AS code, c.full_name AS customer, c.phone, c.credit_limit_cents AS limit_cents, c.current_balance_cents AS balance_cents, CAST(julianday('now') - julianday((SELECT MIN(s.created_at) FROM sales s WHERE s.customer_id = c.id AND s.credit_cents > 0 AND s.status NOT IN ('VOIDED','REVISED') AND s.created_at > COALESCE((SELECT MAX(l.created_at) FROM customer_ledger l WHERE l.customer_id = c.id AND l.balance_after_cents <= 0), '0000'))) AS INTEGER) AS oldest_days FROM customers c WHERE c.business_id = ?1 AND c.current_balance_cents <> 0 ORDER BY balance_cents DESC", params![biz]),
        "payables" => rows(conn, "SELECT supplier_code AS code, name AS supplier, phone, payment_terms_days AS terms_days, current_balance_cents AS balance_cents FROM suppliers WHERE business_id = ?1 AND current_balance_cents <> 0 ORDER BY balance_cents DESC", params![biz]),
        "expenses" => rows(conn, "SELECT expense_date AS day, category, description, amount_cents FROM expenses WHERE business_id = ?1 AND expense_date BETWEEN ?2 AND ?3 ORDER BY expense_date", params![biz, from, to]),
        "audit" => rows(conn, "SELECT a.created_at AS time_utc, u.full_name AS user, a.action, a.entity_type AS entity, a.entity_id AS ref FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id WHERE a.business_id = ?1 AND a.created_at >= ?2 AND a.created_at < ?3 ORDER BY a.id DESC LIMIT 2000", p),
        _ => invalid("Unknown report"),
    }
}

pub fn dashboard(conn: &Connection, biz: i64) -> AppResult<Value> {
    let d = today(conn);
    let c = |sql: &str| scalar(conn, sql, [biz]);
    Ok(json!({
        "today": summary(conn, biz, &d, &d)?,
        "products": c("SELECT COUNT(*) FROM products WHERE business_id = ?1 AND is_active = 1")?,
        "low_stock": c("SELECT COUNT(*) FROM products WHERE business_id = ?1 AND is_active = 1 AND reorder_level_micro > 0 AND current_stock_micro <= reorder_level_micro")?,
        "expiring": table(conn, biz, "expiry", &d, &d)?.len(),
        "receivable_cents": c("SELECT COALESCE(SUM(current_balance_cents), 0) FROM customers WHERE business_id = ?1 AND current_balance_cents > 0")?,
        "payable_cents": c("SELECT COALESCE(SUM(current_balance_cents), 0) FROM suppliers WHERE business_id = ?1 AND current_balance_cents > 0")?,
        "stock_value_cents": c("SELECT COALESCE(SUM((current_stock_micro * cost_per_base_cents + 500000) / 1000000), 0) FROM products WHERE business_id = ?1 AND is_active = 1")?,
        "drawer_cash_cents": c("SELECT COALESCE(SUM(expected_cash_cents), 0) FROM cashier_shifts WHERE business_id = ?1 AND status = 'OPEN'")?,
        "open_shifts": c("SELECT COUNT(*) FROM cashier_shifts WHERE business_id = ?1 AND status = 'OPEN'")?,
        "open_repairs": c("SELECT COUNT(*) FROM repair_jobs WHERE business_id = ?1 AND status NOT IN ('DELIVERED','CANCELLED')")?,
        "open_quotes": c("SELECT COUNT(*) FROM quotations WHERE business_id = ?1 AND status = 'OPEN'")?,
        "top": rows(conn, "SELECT i.description AS item, SUM(i.line_total_cents - i.alloc_discount_cents) AS net_cents FROM sale_items i JOIN sales s ON s.id = i.sale_id WHERE s.business_id = ?1 AND s.status NOT IN ('VOIDED','REVISED') AND s.created_at >= datetime('now','-30 days') GROUP BY i.product_id, i.service_id ORDER BY net_cents DESC LIMIT 5", [biz])?,
    }))
}

fn cell(k: &str, v: &Value) -> (Option<f64>, String) {
    match v.as_i64() {
        Some(n) if k.ends_with("_cents") => (Some(n as f64 / 100.0), crate::billing::money(n)),
        Some(n) if k.ends_with("_micro") => {
            let s = format!("{}.{:06}", n / 1_000_000, (n % 1_000_000).abs());
            (Some(n as f64 / 1e6), s.trim_end_matches('0').trim_end_matches('.').to_string())
        }
        Some(n) => (Some(n as f64), n.to_string()),
        None => (None, v.as_str().unwrap_or("").to_string()),
    }
}

pub fn title(k: &str) -> String {
    let t = k.trim_end_matches("_cents").trim_end_matches("_micro").replace('_', " ");
    let mut c = t.chars();
    c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
}

/// The file is produced from the same rows the screen shows.
pub fn export(data: &[Value], kind: &str, format: &str) -> AppResult<Vec<u8>> {
    let keys: Vec<String> = data.first().and_then(|r| r.as_object()).map(|o| o.keys().cloned().collect()).unwrap_or_default();
    if format == "csv" {
        let mut w = csv::Writer::from_writer(vec![0xEF, 0xBB, 0xBF]);
        let e = |e: csv::Error| crate::error::AppError::Validation(e.to_string());
        w.write_record(keys.iter().map(|k| title(k))).map_err(e)?;
        for r in data {
            // A leading = + - @ in text would run as a formula when the file is opened in Excel
            w.write_record(keys.iter().map(|k| {
                let (n, s) = cell(k, &r[k]);
                if n.is_none() && s.starts_with(['=', '+', '-', '@', '\t']) { format!("'{s}") } else { s }
            }))
            .map_err(e)?;
        }
        return w.into_inner().map_err(|e| crate::error::AppError::Validation(e.to_string()));
    }
    let x = |e: rust_xlsxwriter::XlsxError| crate::error::AppError::Validation(e.to_string());
    let mut wb = rust_xlsxwriter::Workbook::new();
    let (bold, money) = (rust_xlsxwriter::Format::new().set_bold(), rust_xlsxwriter::Format::new().set_num_format("#,##0.00"));
    let ws = wb.add_worksheet();
    ws.set_name(title(kind).chars().take(31).collect::<String>()).map_err(x)?;
    for (c, k) in keys.iter().enumerate() {
        ws.write_with_format(0, c as u16, title(k), &bold).map_err(x)?;
        for (r, v) in data.iter().enumerate() {
            match cell(k, &v[k]) {
                (Some(n), _) if k.ends_with("_cents") => ws.write_number_with_format(r as u32 + 1, c as u16, n, &money).map_err(x)?,
                (Some(n), _) => ws.write_number(r as u32 + 1, c as u16, n).map_err(x)?,
                (None, s) => ws.write_string(r as u32 + 1, c as u16, s).map_err(x)?,
            };
        }
    }
    ws.autofit();
    wb.save_to_buffer().map_err(x)
}
