//! Products, units, variants, batches, serials, services, promotions, stock control and import.
use crate::billing::{move_stock, pricing};
use crate::ctx::Ctx;
use crate::error::{invalid, rule, AppError, AppResult};
use crate::units;
use crate::util::*;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};

#[derive(Deserialize, Default)]
pub struct UnitIn {
    pub unit_id: i64,
    pub conversion_micro: i64,
    #[serde(default)]
    pub price_cents: i64,
    #[serde(default)]
    pub wholesale_cents: i64,
    #[serde(default)]
    pub allow_fraction: bool,
}
#[derive(Deserialize, Default)]
pub struct VariantIn {
    pub id: Option<i64>,
    pub name: String,
    #[serde(default)]
    pub price_delta_cents: i64,
}
#[derive(Deserialize, Default)]
#[serde(default)]
pub struct ProductIn {
    pub id: Option<i64>,
    pub product_code: String,
    pub name: String,
    pub name_si: Option<String>,
    pub generic_name: Option<String>,
    pub category: Option<String>,
    pub brand: Option<String>,
    pub supplier_id: Option<i64>,
    pub base_unit_id: i64,
    pub cost_cents: i64,
    pub retail_cents: i64,
    pub wholesale_cents: i64,
    pub mrp_cents: i64,
    pub tax_bps: i64,
    pub reorder_micro: i64,
    pub allow_fraction: bool,
    pub track_batches: bool,
    pub track_serials: bool,
    pub restricted: bool,
    pub warranty_months: i64,
    pub strength: Option<String>,
    pub dosage_form: Option<String>,
    pub paint_color_code: Option<String>,
    pub paint_finish: Option<String>,
    pub paint_series: Option<String>,
    pub manufacturer_code: Option<String>,
    pub barcodes: Vec<String>,
    pub units: Vec<UnitIn>,
    pub variants: Vec<VariantIn>,
    pub opening_stock_micro: i64,
    pub active: Option<bool>,
}

pub fn ean13_ok(s: &str) -> bool {
    s.len() == 13 && s.bytes().all(|b| b.is_ascii_digit()) && {
        let d: Vec<u32> = s.bytes().map(|b| (b - b'0') as u32).collect();
        let sum: u32 = d[..12].iter().enumerate().map(|(i, x)| x * if i % 2 == 0 { 1 } else { 3 }).sum();
        (10 - sum % 10) % 10 == d[12]
    }
}

fn named(tx: &Connection, table: &str, biz: i64, name: &Option<String>) -> AppResult<Option<i64>> {
    let Some(n) = opt_text(name, 80) else { return Ok(None) };
    if let Some(id) = opt_scalar(tx, &format!("SELECT id FROM {table} WHERE business_id = ?1 AND lower(name) = lower(?2)"), params![biz, n])? {
        return Ok(Some(id));
    }
    tx.execute(&format!("INSERT INTO {table} (business_id, name) VALUES (?1, ?2)"), params![biz, n])?;
    Ok(Some(tx.last_insert_rowid()))
}

pub fn save(ctx: &mut Ctx, p: ProductIn) -> AppResult<Value> {
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    let tx = ctx.conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let id = save_in(&tx, biz, user, p)?;
    let out = get(&tx, biz, id)?;
    tx.commit()?;
    Ok(out)
}

fn save_in(tx: &Connection, biz: i64, user: i64, p: ProductIn) -> AppResult<i64> {
    let name = text(&p.name, "Product name", 160)?;
    for (v, w) in [(p.cost_cents, "Cost"), (p.retail_cents, "Retail price"), (p.wholesale_cents, "Wholesale price"), (p.mrp_cents, "MRP")] {
        nonneg(v, w)?;
    }
    if !(0..=10_000).contains(&p.tax_bps) || !(0..=1200).contains(&p.warranty_months) || !(0..=MAX_QTY_MICRO).contains(&p.reorder_micro) {
        return invalid("Tax, warranty or reorder level is out of range");
    }
    if p.track_batches && p.track_serials {
        return invalid("Choose either batch tracking or serial tracking");
    }
    if p.track_serials && (p.allow_fraction || !p.variants.is_empty()) {
        return invalid("Serial items cannot have fractional quantities or variants");
    }
    if opt_scalar(tx, "SELECT 1 FROM units WHERE id = ?1", [p.base_unit_id])?.is_none() {
        return invalid("Choose the stock unit");
    }
    let code = if p.product_code.trim().is_empty() { next_code(tx, "products", "product_code", "P")? } else { text(&p.product_code, "Product code", 40)? };
    if opt_scalar(tx, "SELECT id FROM products WHERE product_code = ?1 AND id IS NOT ?2", params![code, p.id])?.is_some() {
        return rule(format!("Product code {code} is already used"));
    }
    let (cat, brand) = (named(tx, "categories", biz, &p.category)?, named(tx, "brands", biz, &p.brand)?);
    let before = match p.id {
        Some(id) => Some(row(tx, "SELECT * FROM products WHERE id = ?1 AND business_id = ?2", params![id, biz])?.ok_or_else(|| AppError::Validation("Unknown product".into()))?),
        None => None,
    };
    if let Some(b) = &before {
        let moved = scalar(tx, "SELECT COUNT(*) FROM stock_movements WHERE product_id = ?1", [p.id])? > 0;
        if moved && b["base_unit_id"].as_i64() != Some(p.base_unit_id) {
            return rule("The stock unit cannot change after stock has been recorded");
        }
        let flags = b["track_batches"].as_i64() != Some(p.track_batches as i64) || b["track_serials"].as_i64() != Some(p.track_serials as i64);
        if flags && b["current_stock_micro"].as_i64() != Some(0) {
            return rule("Bring the stock to zero before changing batch or serial tracking");
        }
    }
    let vals = params![
        code, opt_text(&p.manufacturer_code, 60), name, opt_text(&p.name_si, 160), opt_text(&p.generic_name, 160), cat, brand, p.supplier_id, p.base_unit_id,
        p.cost_cents, p.retail_cents, p.wholesale_cents, p.mrp_cents, p.tax_bps, p.reorder_micro, p.allow_fraction as i64, p.track_batches as i64, p.track_serials as i64,
        p.restricted as i64, p.warranty_months, opt_text(&p.strength, 60), opt_text(&p.dosage_form, 60), opt_text(&p.paint_color_code, 60), opt_text(&p.paint_finish, 60),
        opt_text(&p.paint_series, 60), p.active.unwrap_or(true) as i64, biz, p.id
    ];
    let id = if let Some(id) = p.id {
        tx.execute(
            "UPDATE products SET product_code=?1, manufacturer_code=?2, name=?3, name_si=?4, generic_name=?5, category_id=?6, brand_id=?7, default_supplier_id=?8, base_unit_id=?9,
                cost_per_base_cents=?10, retail_price_cents=?11, wholesale_price_cents=?12, mrp_cents=?13, tax_rate_bps=?14, reorder_level_micro=?15, allow_fractional_qty=?16,
                track_batches=?17, track_serials=?18, is_restricted_sale=?19, warranty_months=?20, strength=?21, dosage_form=?22, paint_color_code=?23, paint_finish=?24,
                paint_series=?25, is_active=?26, updated_at=datetime('now') WHERE business_id=?27 AND id=?28",
            vals,
        )?;
        id
    } else {
        tx.execute(
            "INSERT INTO products (product_code, manufacturer_code, name, name_si, generic_name, category_id, brand_id, default_supplier_id, base_unit_id, purchase_unit_id,
                cost_per_base_cents, retail_price_cents, wholesale_price_cents, mrp_cents, tax_rate_bps, reorder_level_micro, allow_fractional_qty, track_batches, track_serials,
                is_restricted_sale, warranty_months, strength, dosage_form, paint_color_code, paint_finish, paint_series, is_active, business_id)
             SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23,?24,?25,?26,?27 WHERE ?28 IS NULL",
            vals,
        )?;
        tx.last_insert_rowid()
    };
    tx.execute("DELETE FROM product_barcodes WHERE product_id = ?1", [id])?;
    for (i, b) in p.barcodes.iter().map(|b| b.trim()).filter(|b| !b.is_empty()).enumerate() {
        if b.len() > 48 || !b.bytes().all(|c| (32..127).contains(&c)) {
            return invalid(format!("Barcode {b} has unsupported characters"));
        }
        if let Some(n) = tx.query_row("SELECT p.name FROM product_barcodes b JOIN products p ON p.id = b.product_id WHERE b.barcode = ?1", [b], |r| r.get::<_, String>(0)).optional()? {
            return rule(format!("Barcode {b} already belongs to {n}"));
        }
        tx.execute("INSERT INTO product_barcodes (product_id, barcode, barcode_type, is_primary) VALUES (?1,?2,?3,?4)", params![id, b, if ean13_ok(b) { "EAN13" } else { "CODE128" }, (i == 0) as i64])?;
    }
    tx.execute("DELETE FROM product_units WHERE product_id = ?1", [id])?;
    for u in &p.units {
        if u.unit_id == p.base_unit_id {
            return invalid("The stock unit does not need its own pack size");
        }
        if u.conversion_micro <= 0 || u.conversion_micro > MAX_QTY_MICRO {
            return invalid("Pack size must be greater than zero");
        }
        tx.execute(
            "INSERT INTO product_units (product_id, unit_id, conversion_to_base_micro, selling_price_cents, wholesale_price_cents, allow_fraction) VALUES (?1,?2,?3,?4,?5,?6)",
            params![id, u.unit_id, u.conversion_micro, nonneg(u.price_cents, "Pack price")?, nonneg(u.wholesale_cents, "Pack price")?, u.allow_fraction as i64],
        )?;
    }
    let mut keep = vec![];
    for (i, v) in p.variants.iter().enumerate() {
        let n = text(&v.name, "Variant name", 80)?;
        let vid = match v.id {
            Some(vid) => {
                if tx.execute("UPDATE product_variants SET variant_name = ?1, price_delta_cents = ?2, is_active = 1 WHERE id = ?3 AND product_id = ?4", params![n, v.price_delta_cents, vid, id])? != 1 {
                    return invalid("Unknown variant");
                }
                vid
            }
            None => {
                tx.execute("INSERT INTO product_variants (product_id, variant_sku, variant_name, price_delta_cents) VALUES (?1,?2,?3,?4)", params![id, format!("{code}-{}-{}", i + 1, &uuid::Uuid::new_v4().to_string()[..4]), n, v.price_delta_cents])?;
                tx.last_insert_rowid()
            }
        };
        keep.push(vid);
    }
    for v in rows(tx, "SELECT id, stock_micro, variant_name FROM product_variants WHERE product_id = ?1 AND is_active = 1", [id])? {
        if !keep.contains(&v["id"].as_i64().unwrap()) {
            if v["stock_micro"].as_i64() != Some(0) {
                return rule(format!("{} still has stock", v["variant_name"].as_str().unwrap_or("The variant")));
            }
            tx.execute("UPDATE product_variants SET is_active = 0 WHERE id = ?1", [v["id"].as_i64()])?;
        }
    }
    if p.opening_stock_micro != 0 {
        if p.id.is_some() || p.track_batches || p.track_serials || !p.variants.is_empty() {
            return invalid("Add this stock from Receive stock, where batches, serials and variants are recorded");
        }
        let q = units::to_base(tx, id, p.base_unit_id, p.opening_stock_micro)?;
        move_stock(tx, biz, id, None, None, "OPENING", q, p.cost_cents, "PRODUCT", id, None, user)?;
    }
    let after = row(tx, "SELECT * FROM products WHERE id = ?1", [id])?;
    audit(tx, biz, Some(user), if before.is_some() { "PRODUCT_UPDATED" } else { "PRODUCT_CREATED" }, "product", id, before.as_ref(), after.as_ref())?;
    Ok(id)
}

const SELECT: &str = "SELECT p.*, c.name AS category, b.name AS brand, u.code AS base_unit_code, u.symbol AS base_unit_symbol, s.name AS supplier_name,
    (SELECT barcode FROM product_barcodes x WHERE x.product_id = p.id ORDER BY is_primary DESC, id LIMIT 1) AS barcode,
    CASE WHEN p.track_batches = 1 THEN COALESCE((SELECT SUM(qty_remaining_micro) FROM product_batches pb WHERE pb.product_id = p.id AND pb.status = 'ACTIVE' AND (pb.expiry_date IS NULL OR pb.expiry_date >= ?1)), 0) ELSE p.current_stock_micro END AS sellable_micro
    FROM products p LEFT JOIN categories c ON c.id = p.category_id LEFT JOIN brands b ON b.id = p.brand_id JOIN units u ON u.id = p.base_unit_id LEFT JOIN suppliers s ON s.id = p.default_supplier_id";

/// Units this product can be sold in: its own pack sizes, plus units of the same dimension used by the active profile.
fn enrich(conn: &Connection, mut p: Value, cost: bool) -> AppResult<Value> {
    let id = p["id"].as_i64().unwrap();
    let base = p["base_unit_id"].as_i64().unwrap();
    let mut out = vec![];
    for u in rows(
        conn,
        "SELECT u.id AS unit_id, u.code, u.symbol, u.decimal_places, u.id = ?2 AS is_base, pu.conversion_to_base_micro, pu.selling_price_cents, pu.wholesale_price_cents, pu.allow_fraction
         FROM units u LEFT JOIN product_units pu ON pu.unit_id = u.id AND pu.product_id = ?1 JOIN units b ON b.id = ?2
         WHERE u.id = ?2 OR pu.id IS NOT NULL OR (?3 = 1 AND u.dimension = b.dimension AND u.dimension IN ('WEIGHT','VOLUME','LENGTH','AREA')) ORDER BY u.id = ?2 DESC, pu.id IS NULL, u.id",
        params![id, base, p["allow_fractional_qty"].as_i64()],
    )? {
        let uid = u["unit_id"].as_i64().unwrap();
        let mut u = u;
        let Ok(f) = units::factor(conn, id, uid) else { continue };
        u["price_cents"] = pricing::display_price(conn, id, uid, &pricing::rate(conn, id, uid, None, false)?)?.into();
        u["wholesale_display_cents"] = pricing::display_price(conn, id, uid, &pricing::rate(conn, id, uid, None, true)?)?.into();
        u["base_per_unit_micro"] = (round_div(f.num * MICRO, f.den) as i64).into();
        out.push(u);
    }
    p["units"] = out.into();
    p["variants"] = rows(conn, "SELECT id, variant_sku, variant_name, price_delta_cents, stock_micro FROM product_variants WHERE product_id = ?1 AND is_active = 1 ORDER BY id", [id])?.into();
    if !cost {
        p.as_object_mut().unwrap().remove("cost_per_base_cents");
    }
    Ok(p)
}

pub fn get(conn: &Connection, biz: i64, id: i64) -> AppResult<Value> {
    let p = row(conn, &format!("{SELECT} WHERE p.id = ?2 AND p.business_id = ?3"), params![today(conn), id, biz])?.ok_or_else(|| AppError::Validation("Unknown product".into()))?;
    let mut p = enrich(conn, p, true)?;
    p["barcodes"] = rows(conn, "SELECT barcode, barcode_type FROM product_barcodes WHERE product_id = ?1 ORDER BY is_primary DESC, id", [id])?.into();
    p["batches"] = rows(conn, "SELECT * FROM product_batches WHERE product_id = ?1 ORDER BY COALESCE(expiry_date, '9999'), id", [id])?.into();
    p["serials"] = rows(conn, "SELECT * FROM serial_numbers WHERE product_id = ?1 ORDER BY id DESC LIMIT 500", [id])?.into();
    p["movements"] = rows(conn, "SELECT m.*, u.full_name AS user_name FROM stock_movements m LEFT JOIN users u ON u.id = m.created_by WHERE m.product_id = ?1 ORDER BY m.id DESC LIMIT 100", [id])?.into();
    p["special_prices"] = rows(conn, "SELECT pp.*, c.full_name AS customer_name, u.code AS unit_code FROM product_prices pp LEFT JOIN customers c ON c.id = pp.customer_id LEFT JOIN units u ON u.id = pp.unit_id WHERE pp.product_id = ?1 AND pp.is_active = 1 ORDER BY pp.id DESC", [id])?.into();
    Ok(p)
}

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct ListIn {
    pub query: String,
    pub category: String,
    pub filter: String,
    pub offset: i64,
    pub limit: i64,
    pub include_inactive: bool,
}

pub fn list(ctx: &Ctx, q: ListIn) -> AppResult<Value> {
    let c = &*ctx.conn;
    let like = format!("%{}%", q.query.trim().replace(['%', '_'], ""));
    let extra = match q.filter.as_str() {
        "low" => "AND p.current_stock_micro <= p.reorder_level_micro AND p.reorder_level_micro > 0",
        "out" => "AND p.current_stock_micro = 0",
        _ => "",
    };
    let limit = if q.limit <= 0 { 50 } else { q.limit.min(200) };
    let cond = format!(
        "WHERE p.business_id = ?2 AND (p.is_active = 1 OR ?4 = 1) {extra} AND (?5 = '' OR EXISTS (SELECT 1 FROM categories k WHERE k.id = p.category_id AND k.name = ?5)) AND (p.name LIKE ?3 OR p.product_code LIKE ?3 OR COALESCE(p.name_si,'') LIKE ?3 OR COALESCE(p.generic_name,'') LIKE ?3
           OR COALESCE(p.paint_color_code,'') LIKE ?3 OR COALESCE(p.manufacturer_code,'') LIKE ?3 OR EXISTS (SELECT 1 FROM product_barcodes x WHERE x.product_id = p.id AND x.barcode LIKE ?3))"
    );
    let args = params![today(c), ctx.me.business_id, like, q.include_inactive as i64, q.category.trim()];
    // "top" puts what sold in the last 30 days first, for the tiles on the billing screen
    let top = q.filter == "top";
    let (join, order) = if top {
        ("LEFT JOIN (SELECT i.product_id AS pid, COUNT(*) AS n FROM sales s JOIN sale_items i ON i.sale_id = s.id WHERE s.business_id = ?2 AND s.created_at >= datetime('now', '-30 days') GROUP BY i.product_id) hot ON hot.pid = p.id", "COALESCE(hot.n, 0) DESC, p.name")
    } else {
        ("", "p.name")
    };
    let total = scalar(c, &format!("SELECT COUNT(*) FROM products p {cond} AND ?1 IS NOT NULL"), args)?;
    let sees_cost = ctx.me.can("inventory.manage") || ctx.me.can("reports.financial");
    let items = rows(c, &format!("{SELECT} {join} {cond} ORDER BY {order} LIMIT {limit} OFFSET {}", q.offset.max(0)), args)?.into_iter().map(|p| enrich(c, p, sees_cost)).collect::<AppResult<Vec<_>>>()?;
    let categories = if top { rows(c, "SELECT DISTINCT k.name FROM categories k JOIN products p ON p.category_id = k.id AND p.is_active = 1 WHERE p.business_id = ?1 ORDER BY k.name LIMIT 30", [ctx.me.business_id])? } else { vec![] };
    Ok(json!({ "total": total, "items": items, "categories": categories }))
}

/// Exact lookup for the scanner: barcode, product code, serial/IMEI, then scale (weight-embedded) labels.
pub fn scan(ctx: &Ctx, code: &str) -> AppResult<Value> {
    let c = &*ctx.conn;
    let biz = ctx.me.business_id;
    let code = code.trim();
    let find = |sql: &str, v: &str| opt_scalar(c, sql, params![v, biz]);
    let show = |id: i64| -> AppResult<Value> { enrich(c, row(c, &format!("{SELECT} WHERE p.id = ?2"), params![today(c), id])?.unwrap(), false) };
    let by_code = "SELECT id FROM products WHERE lower(product_code) = lower(?1) AND business_id = ?2 AND is_active = 1";
    let by_bar = "SELECT p.id FROM product_barcodes b JOIN products p ON p.id = b.product_id WHERE b.barcode = ?1 AND p.business_id = ?2 AND p.is_active = 1";
    if let Some(id) = find(by_bar, code)?.or(find(by_code, code)?) {
        return Ok(json!({ "product": show(id)? }));
    }
    if let Some((sid, pid)) = c
        .query_row("SELECT s.id, s.product_id FROM serial_numbers s JOIN products p ON p.id = s.product_id WHERE (s.serial_no = ?1 OR s.imei_no = ?1) AND s.status IN ('IN_STOCK','RETURNED') AND p.business_id = ?2 AND p.is_active = 1", params![code, biz], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))
        .optional()?
    {
        return Ok(json!({ "product": show(pid)?, "serial_id": sid, "serial_no": code }));
    }
    // Scale label: PP CCCCC VVVVV K where V is grams or cents, configured in Settings
    let prefix = setting(c, "scale_prefix").unwrap_or_default();
    if !prefix.is_empty() && code.starts_with(&prefix) && prefix.len() == 2 && ean13_ok(code) {
        let (plu, val) = (&code[2..7], code[7..12].parse::<i64>().unwrap_or(0));
        let short = plu.trim_start_matches('0');
        let id = match find(by_code, plu)?.or(find(by_bar, plu)?) {
            Some(i) => Some(i),
            None if !short.is_empty() => find(by_code, short)?,
            None => None,
        };
        if let (Some(id), true) = (id, val > 0) {
            let p = show(id)?;
            if p["base_unit_code"] != "KG" {
                return rule("Scale labels need a product stocked in kg");
            }
            let qty = if setting(c, "scale_value").as_deref() == Some("PRICE") {
                let per = p["retail_price_cents"].as_i64().unwrap_or(0);
                if per == 0 {
                    return rule("No selling price is set for this product");
                }
                round_div(val as i128 * 1000, per as i128) as i64 * 1000
            } else {
                val * 1000
            };
            return Ok(json!({ "product": p, "qty_micro": qty }));
        }
    }
    Ok(Value::Null)
}

#[derive(Deserialize)]
pub struct ReceiveLine {
    pub product_id: i64,
    pub variant_id: Option<i64>,
    pub unit_id: i64,
    pub qty_micro: i64,
    #[serde(default)]
    pub unit_cost_cents: i64,
    pub batch_number: Option<String>,
    pub manufacture_date: Option<String>,
    pub expiry_date: Option<String>,
    #[serde(default)]
    pub serials: Vec<String>,
    pub new_retail_cents: Option<i64>,
}

pub struct Received {
    pub base: i64,
    pub batch: Option<i64>,
    pub total: i64,
}

/// Brings goods in: batch or serial capture, weighted-average cost and one ledger row. Shared by GRN and opening stock.
#[allow(clippy::too_many_arguments)]
pub fn receive(tx: &Connection, biz: i64, user: i64, l: &ReceiveLine, supplier: Option<i64>, kind: &str, rtype: &str, rid: i64) -> AppResult<Received> {
    let (name, tb, ts, stock, old_cost): (String, i64, i64, i64, i64) = tx
        .query_row("SELECT name, track_batches, track_serials, current_stock_micro, cost_per_base_cents FROM products WHERE id = ?1 AND business_id = ?2", params![l.product_id, biz], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })
        .optional()?
        .ok_or_else(|| AppError::Validation("Unknown product".into()))?;
    let base = units::to_base(tx, l.product_id, l.unit_id, l.qty_micro)?;
    let total = mul_micro(l.qty_micro, nonneg(l.unit_cost_cents, "Cost")?)?;
    let cost = nonneg(round_div(total as i128 * MICRO, base as i128) as i64, "Cost")?;
    let has_variants = scalar(tx, "SELECT COUNT(*) FROM product_variants WHERE product_id = ?1 AND is_active = 1", [l.product_id])? > 0;
    match l.variant_id {
        Some(v) => {
            if tx.execute("UPDATE product_variants SET stock_micro = stock_micro + ?1 WHERE id = ?2 AND product_id = ?3 AND is_active = 1", params![base, v, l.product_id])? != 1 {
                return invalid("Unknown variant");
            }
        }
        None if has_variants => return invalid(format!("Choose which size / colour of {name} was received")),
        None => {}
    }
    let mut batch = None;
    if tb == 1 {
        let no = text(l.batch_number.as_deref().unwrap_or(""), &format!("Batch number for {name}"), 60)?;
        for d in [&l.manufacture_date, &l.expiry_date].into_iter().flatten() {
            date(d, "Batch date")?;
        }
        if let Some((id, exp)) = tx.query_row("SELECT id, expiry_date FROM product_batches WHERE product_id = ?1 AND batch_number = ?2", params![l.product_id, no], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, Option<String>>(1)?))).optional()? {
            if exp != l.expiry_date {
                return rule(format!("Batch {no} already exists with a different expiry date"));
            }
            tx.execute("UPDATE product_batches SET qty_received_micro = qty_received_micro + ?1, qty_remaining_micro = qty_remaining_micro + ?1, status = CASE WHEN status = 'DEPLETED' THEN 'ACTIVE' ELSE status END WHERE id = ?2", params![base, id])?;
            batch = Some(id);
        } else {
            tx.execute(
                "INSERT INTO product_batches (product_id, supplier_id, batch_number, manufacture_date, expiry_date, cost_cents, qty_received_micro, qty_remaining_micro) VALUES (?1,?2,?3,?4,?5,?6,?7,?7)",
                params![l.product_id, supplier, no, l.manufacture_date, l.expiry_date, cost, base],
            )?;
            batch = Some(tx.last_insert_rowid());
        }
    }
    if ts == 1 {
        let list: Vec<&str> = l.serials.iter().map(|s| s.trim()).filter(|s| !s.is_empty()).collect();
        if list.len() as i64 * 1_000_000 != base {
            return invalid(format!("Enter exactly {} serial / IMEI numbers for {name}", base / 1_000_000));
        }
        for s in list {
            let imei = (s.len() == 15 && s.bytes().all(|b| b.is_ascii_digit())).then_some(s);
            if opt_scalar(tx, "SELECT 1 FROM serial_numbers WHERE serial_no = ?1 OR imei_no = ?1", [s])?.is_some() {
                return rule(format!("Serial / IMEI {s} is already recorded"));
            }
            tx.execute("INSERT INTO serial_numbers (product_id, serial_no, imei_no, supplier_id, purchase_id, warranty_months) SELECT ?1, ?2, ?3, ?4, ?5, warranty_months FROM products WHERE id = ?1", params![l.product_id, s, imei, supplier, (rtype == "PURCHASE").then_some(rid)])?;
        }
    }
    if cost > 0 {
        let avg = round_div(stock.max(0) as i128 * old_cost as i128 + base as i128 * cost as i128, stock.max(0) as i128 + base as i128) as i64;
        tx.execute("UPDATE products SET cost_per_base_cents = ?1 WHERE id = ?2", params![avg, l.product_id])?;
    }
    if let Some(p) = l.new_retail_cents {
        tx.execute("UPDATE products SET retail_price_cents = ?1 WHERE id = ?2", params![nonneg(p, "Retail price")?, l.product_id])?;
    }
    move_stock(tx, biz, l.product_id, batch, None, kind, base, cost, rtype, rid, None, user)?;
    Ok(Received { base, batch, total })
}

pub fn opening(ctx: &mut Ctx, l: ReceiveLine) -> AppResult<Value> {
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    let tx = ctx.conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    receive(&tx, biz, user, &l, None, "OPENING", "PRODUCT", l.product_id)?;
    audit(&tx, biz, Some(user), "STOCK_OPENING", "product", l.product_id, None, Some(&json!({"qty_micro": l.qty_micro})))?;
    let out = get(&tx, biz, l.product_id)?;
    tx.commit()?;
    Ok(out)
}

#[derive(Deserialize)]
pub struct AdjustIn {
    pub product_id: i64,
    pub variant_id: Option<i64>,
    pub batch_id: Option<i64>,
    pub serial_id: Option<i64>,
    /// ADJUSTMENT_IN, ADJUSTMENT_OUT, DAMAGED, EXPIRED_QUARANTINE, or COUNT with the counted quantity
    pub kind: String,
    pub unit_id: i64,
    pub qty_micro: i64,
    pub reason: String,
}

pub fn adjust(ctx: &mut Ctx, a: AdjustIn) -> AppResult<Value> {
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    let reason = text(&a.reason, "Reason", 300)?;
    let tx = ctx.conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let p = row(&tx, "SELECT * FROM products WHERE id = ?1 AND business_id = ?2", params![a.product_id, biz])?.ok_or_else(|| AppError::Validation("Unknown product".into()))?;
    let (tb, ts) = (p["track_batches"] == 1, p["track_serials"] == 1);
    let cost = p["cost_per_base_cents"].as_i64().unwrap_or(0);
    if tb && a.batch_id.is_none() {
        return invalid("Choose the batch");
    }
    if ts && (a.serial_id.is_none() || !["ADJUSTMENT_OUT", "DAMAGED"].contains(&a.kind.as_str())) {
        return invalid("Serial items are written off one serial at a time; add new serials from Receive stock");
    }
    let has_variants = scalar(&tx, "SELECT COUNT(*) FROM product_variants WHERE product_id = ?1 AND is_active = 1", [a.product_id])? > 0;
    if has_variants && a.variant_id.is_none() {
        return invalid("Choose the size / colour");
    }
    let (kind, delta) = if a.kind == "COUNT" {
        let system = if let Some(b) = a.batch_id {
            opt_scalar(&tx, "SELECT qty_remaining_micro FROM product_batches WHERE id = ?1 AND product_id = ?2", params![b, a.product_id])?.ok_or_else(|| AppError::Validation("Unknown batch".into()))?
        } else if let Some(v) = a.variant_id {
            opt_scalar(&tx, "SELECT stock_micro FROM product_variants WHERE id = ?1 AND product_id = ?2", params![v, a.product_id])?.ok_or_else(|| AppError::Validation("Unknown variant".into()))?
        } else {
            p["current_stock_micro"].as_i64().unwrap()
        };
        let counted = if a.qty_micro == 0 { 0 } else { units::to_base(&tx, a.product_id, a.unit_id, a.qty_micro)? };
        let code = next_code(&tx, "stock_counts", "count_code", "CNT")?;
        tx.execute("INSERT INTO stock_counts (business_id, count_code, product_id, system_qty_micro, counted_qty_micro, variance_micro, reason, counted_by) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)", params![biz, code, a.product_id, system, counted, counted - system, reason, user])?;
        let d = counted - system;
        (if d >= 0 { "ADJUSTMENT_IN" } else { "ADJUSTMENT_OUT" }, d)
    } else {
        let q = units::to_base(&tx, a.product_id, a.unit_id, a.qty_micro)?;
        match a.kind.as_str() {
            "ADJUSTMENT_IN" => ("ADJUSTMENT_IN", q),
            "ADJUSTMENT_OUT" => ("ADJUSTMENT_OUT", -q),
            "DAMAGED" => ("DAMAGED", -q),
            "EXPIRED_QUARANTINE" => ("EXPIRED_QUARANTINE", -q),
            _ => return invalid("Unknown adjustment type"),
        }
    };
    if delta != 0 {
        if let Some(b) = a.batch_id {
            if tx.execute("UPDATE product_batches SET qty_remaining_micro = qty_remaining_micro + ?1, status = CASE WHEN qty_remaining_micro + ?1 = 0 THEN 'DEPLETED' WHEN status = 'DEPLETED' THEN 'ACTIVE' ELSE status END WHERE id = ?2 AND product_id = ?3 AND qty_remaining_micro + ?1 >= 0", params![delta, b, a.product_id])? != 1 {
                return rule("Not enough stock in this batch");
            }
        }
        if let Some(v) = a.variant_id {
            if tx.execute("UPDATE product_variants SET stock_micro = stock_micro + ?1 WHERE id = ?2 AND product_id = ?3 AND stock_micro + ?1 >= 0", params![delta, v, a.product_id])? != 1 {
                return rule("Not enough stock of this variant");
            }
        }
        if let (Some(s), true) = (a.serial_id, ts) {
            if delta != -1_000_000 || tx.execute("UPDATE serial_numbers SET status = 'WARRANTY_CLAIM' WHERE id = ?1 AND product_id = ?2 AND status IN ('IN_STOCK','RETURNED')", params![s, a.product_id])? != 1 {
                return rule("This serial is not in stock");
            }
        }
        move_stock(&tx, biz, a.product_id, a.batch_id, a.serial_id, kind, delta, cost, "ADJUSTMENT", a.product_id, Some(&reason), user)?;
    }
    audit(&tx, biz, Some(user), "STOCK_ADJUSTED", "product", a.product_id, None, Some(&json!({"kind": a.kind, "delta_micro": delta, "reason": reason})))?;
    let out = get(&tx, biz, a.product_id)?;
    tx.commit()?;
    Ok(out)
}

pub fn batch_status(ctx: &mut Ctx, id: i64, status: &str, reason: &str) -> AppResult<Value> {
    if !["ACTIVE", "QUARANTINED"].contains(&status) {
        return invalid("Unknown batch status");
    }
    let reason = text(reason, "Reason", 300)?;
    let biz = ctx.me.business_id;
    let pid = opt_scalar(ctx.conn, "SELECT p.id FROM product_batches b JOIN products p ON p.id = b.product_id WHERE b.id = ?1 AND p.business_id = ?2 AND b.status <> 'DEPLETED'", params![id, biz])?.ok_or_else(|| AppError::Validation("Unknown batch".into()))?;
    let tx = ctx.conn.transaction()?;
    tx.execute("UPDATE product_batches SET status = ?1 WHERE id = ?2", params![status, id])?;
    audit(&tx, biz, Some(ctx.me.user_id), "BATCH_STATUS", "batch", id, None, Some(&json!({"status": status, "reason": reason})))?;
    let out = get(&tx, biz, pid)?;
    tx.commit()?;
    Ok(out)
}

#[derive(Deserialize)]
pub struct SpecialPrice {
    pub product_id: i64,
    pub unit_id: Option<i64>,
    pub customer_id: Option<i64>,
    pub tier: String,
    pub price_cents: i64,
    pub from: Option<String>,
    pub to: Option<String>,
}

pub fn special_price(ctx: &mut Ctx, p: SpecialPrice) -> AppResult<Value> {
    let biz = ctx.me.business_id;
    if !["CUSTOMER", "SCHEDULED", "WHOLESALE"].contains(&p.tier.as_str()) || (p.tier == "CUSTOMER") != p.customer_id.is_some() || p.price_cents <= 0 {
        return invalid("Enter a price, and a customer for customer prices");
    }
    for d in [&p.from, &p.to].into_iter().flatten() {
        date(d, "Price date")?;
    }
    get(ctx.conn, biz, p.product_id)?;
    ctx.conn.execute("INSERT INTO product_prices (product_id, unit_id, customer_id, price_tier, price_cents, effective_from, effective_to) VALUES (?1,?2,?3,?4,?5,?6,?7)", params![p.product_id, p.unit_id, p.customer_id, p.tier, nonneg(p.price_cents, "Price")?, p.from, p.to])?;
    audit(ctx.conn, biz, Some(ctx.me.user_id), "PRICE_ADDED", "product", p.product_id, None, Some(&json!({"tier": p.tier, "price_cents": p.price_cents})))?;
    get(ctx.conn, biz, p.product_id)
}

// Services ------------------------------------------------------------------------------
#[derive(Deserialize)]
pub struct RuleIn {
    pub paper_size: Option<String>,
    pub print_side: Option<String>,
    pub color_mode: Option<String>,
    pub min_qty: i64,
    pub max_qty: Option<i64>,
    pub unit_price_cents: i64,
}
#[derive(Deserialize)]
pub struct ServiceIn {
    pub id: Option<i64>,
    #[serde(default)]
    pub code: String,
    pub name: String,
    pub name_si: Option<String>,
    pub category: String,
    pub price_cents: i64,
    pub consumes_product_id: Option<i64>,
    #[serde(default)]
    pub consume_micro: i64,
    #[serde(default)]
    pub rules: Vec<RuleIn>,
    pub active: Option<bool>,
}

pub fn services(conn: &Connection, biz: i64, all: bool) -> AppResult<Value> {
    let mut v = rows(conn, "SELECT s.*, p.name AS consumes_name FROM services s LEFT JOIN products p ON p.id = s.consumes_product_id WHERE s.business_id = ?1 AND (s.is_active = 1 OR ?2 = 1) ORDER BY s.category, s.name", params![biz, all as i64])?;
    for s in &mut v {
        s["rules"] = rows(conn, "SELECT * FROM service_price_rules WHERE service_id = ?1 AND is_active = 1 ORDER BY paper_size, color_mode, print_side, min_qty", [s["id"].as_i64()])?.into();
    }
    Ok(v.into())
}

pub fn save_service(ctx: &mut Ctx, s: ServiceIn) -> AppResult<Value> {
    let biz = ctx.me.business_id;
    let name = text(&s.name, "Service name", 120)?;
    let cat = text(&s.category, "Category", 40)?;
    nonneg(s.price_cents, "Price")?;
    if !(0..=MAX_QTY_MICRO).contains(&s.consume_micro) {
        return invalid("Stock used per unit is out of range");
    }
    let tx = ctx.conn.transaction()?;
    if let Some(p) = s.consumes_product_id {
        if opt_scalar(&tx, "SELECT 1 FROM products WHERE id = ?1 AND business_id = ?2 AND track_batches = 0 AND track_serials = 0 AND NOT EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = products.id AND v.is_active = 1)", params![p, biz])?.is_none() {
            return invalid("Paper or material must be a simple stock product");
        }
    }
    let code = if s.code.trim().is_empty() { next_code(&tx, "services", "service_code", "SRV")? } else { text(&s.code, "Service code", 40)? };
    let active = s.active.unwrap_or(true) as i64;
    let id = match s.id {
        Some(id) => {
            if tx.execute("UPDATE services SET name=?1, name_si=?2, category=?3, default_price_cents=?4, consumes_product_id=?5, consume_qty_per_unit_micro=?6, is_active=?7 WHERE id=?8 AND business_id=?9", params![name, opt_text(&s.name_si, 120), cat, s.price_cents, s.consumes_product_id, s.consume_micro, active, id, biz])? != 1 {
                return invalid("Unknown service");
            }
            id
        }
        None => {
            tx.execute("INSERT INTO services (business_id, service_code, name, name_si, category, default_price_cents, consumes_product_id, consume_qty_per_unit_micro, is_active) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)", params![biz, code, name, opt_text(&s.name_si, 120), cat, s.price_cents, s.consumes_product_id, s.consume_micro, active])?;
            tx.last_insert_rowid()
        }
    };
    tx.execute("DELETE FROM service_price_rules WHERE service_id = ?1", [id])?;
    for r in &s.rules {
        if r.min_qty < 1 || r.max_qty.is_some_and(|m| m < r.min_qty) || r.unit_price_cents <= 0 {
            return invalid("Check the rate table: quantities start at 1 and rates must be above zero");
        }
        tx.execute("INSERT INTO service_price_rules (service_id, paper_size, print_side, color_mode, min_qty, max_qty, unit_price_cents) VALUES (?1,?2,?3,?4,?5,?6,?7)", params![id, r.paper_size, r.print_side, r.color_mode, r.min_qty, r.max_qty, nonneg(r.unit_price_cents, "Rate")?])?;
    }
    audit(&tx, biz, Some(ctx.me.user_id), "SERVICE_SAVED", "service", id, None, Some(&json!({"name": name, "price_cents": s.price_cents})))?;
    tx.commit()?;
    services(ctx.conn, biz, true)
}

#[derive(Deserialize)]
pub struct PromoIn {
    pub id: Option<i64>,
    pub name: String,
    pub promo_type: String,
    pub rules: Value,
    pub starts_at: Option<String>,
    pub ends_at: Option<String>,
    pub active: bool,
}

pub fn save_promo(ctx: &mut Ctx, p: PromoIn) -> AppResult<Value> {
    let biz = ctx.me.business_id;
    let name = text(&p.name, "Promotion name", 80)?;
    if !["PERCENT", "FIXED", "BOGO"].contains(&p.promo_type.as_str()) || (p.rules["product_id"].is_null() && p.rules["category_id"].is_null()) {
        return invalid("Choose the promotion type and the product or category it applies to");
    }
    for d in [&p.starts_at, &p.ends_at].into_iter().flatten() {
        date(d, "Promotion date")?;
    }
    if let Some(id) = p.id {
        ctx.conn.execute("UPDATE promotions SET name=?1, promo_type=?2, rules_json=?3, starts_at=?4, ends_at=?5, is_active=?6 WHERE id=?7 AND business_id=?8", params![name, p.promo_type, p.rules.to_string(), p.starts_at, p.ends_at, p.active as i64, id, biz])?;
    } else {
        ctx.conn.execute("INSERT INTO promotions (business_id, name, promo_type, rules_json, starts_at, ends_at, is_active) VALUES (?1,?2,?3,?4,?5,?6,?7)", params![biz, name, p.promo_type, p.rules.to_string(), p.starts_at, p.ends_at, p.active as i64])?;
    }
    audit(ctx.conn, biz, Some(ctx.me.user_id), "PROMOTION_SAVED", "promotion", &name, None, Some(&p.rules))?;
    promos(ctx.conn, biz)
}

pub fn promos(conn: &Connection, biz: i64) -> AppResult<Value> {
    Ok(rows(conn, "SELECT * FROM promotions WHERE business_id = ?1 ORDER BY is_active DESC, id DESC", [biz])?.into())
}

// Import ----------------------------------------------------------------------------------
/// "1,250.50" -> 125050 at scale 2. Exact text parsing: no floating point.
pub fn decimal(s: &str, scale: usize) -> Option<i64> {
    let t = s.trim().replace(',', "");
    let (i, f) = t.split_once('.').unwrap_or((&t, ""));
    let f = f.trim_end_matches('0');
    if (i.is_empty() && f.is_empty()) || f.len() > scale || !i.bytes().chain(f.bytes()).all(|b| b.is_ascii_digit()) {
        return None;
    }
    format!("{}{:0<w$}", if i.is_empty() { "0" } else { i }, f, w = scale).parse().ok()
}

pub fn import(ctx: &mut Ctx, file: &str, data: &[u8], commit: bool) -> AppResult<Value> {
    if data.len() > 10_000_000 {
        return invalid("The file is larger than 10 MB");
    }
    let table: Vec<Vec<String>> = if file.to_lowercase().ends_with(".xlsx") {
        use calamine::Reader;
        let mut wb: calamine::Xlsx<_> = calamine::Xlsx::new(std::io::Cursor::new(data)).map_err(|e| AppError::Validation(format!("Cannot read the Excel file: {e}")))?;
        let r = wb.worksheet_range_at(0).ok_or_else(|| AppError::Validation("The workbook is empty".into()))?.map_err(|e| AppError::Validation(e.to_string()))?;
        r.rows().take(20_001).map(|r| r.iter().map(|c| c.to_string()).collect()).collect()
    } else {
        let body = String::from_utf8(data.to_vec()).map_err(|_| AppError::Validation("Save the CSV file as UTF-8".into()))?;
        let mut rd = csv::ReaderBuilder::new().has_headers(false).flexible(true).from_reader(body.trim_start_matches('\u{feff}').as_bytes());
        rd.records().take(20_001).map(|r| r.map(|x| x.iter().map(String::from).collect())).collect::<Result<_, _>>().map_err(|e| AppError::Validation(format!("Cannot read the CSV file: {e}")))?
    };
    if table.len() > 20_000 {
        return invalid("Import at most 20,000 products at a time");
    }
    let head: Vec<String> = table.first().map(|h| h.iter().map(|c| c.trim().to_lowercase().replace([' ', '-'], "_")).collect()).unwrap_or_default();
    let col = |n: &str| head.iter().position(|h| h == n);
    if col("name").is_none() || col("unit").is_none() || col("retail_price").is_none() {
        return invalid("The first row must have at least: name, unit, retail_price");
    }
    let (biz, user) = (ctx.me.business_id, ctx.me.user_id);
    let tx = ctx.conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let (mut good, mut errors) = (0, vec![]);
    for (n, r) in table.iter().enumerate().skip(1) {
        if r.iter().all(|c| c.trim().is_empty()) {
            continue;
        }
        let get = |k: &str| col(k).and_then(|i| r.get(i)).map(|s| s.trim().to_string()).unwrap_or_default();
        let opt = |k: &str| Some(get(k)).filter(|s| !s.is_empty());
        let one = || -> AppResult<()> {
            let num = |k: &str, scale: usize| -> AppResult<i64> {
                let v = get(k);
                if v.is_empty() { Ok(0) } else { decimal(&v, scale).ok_or_else(|| AppError::Validation(format!("{k} \"{v}\" is not a valid number"))) }
            };
            let unit = get("unit");
            let uid = opt_scalar(&tx, "SELECT id FROM units WHERE lower(code) = lower(?1) OR lower(symbol) = lower(?1) OR lower(name) = lower(?1)", [&unit])?.ok_or_else(|| AppError::Validation(format!("Unknown unit \"{unit}\"")))?;
            let frac = scalar(&tx, "SELECT allow_fraction FROM units WHERE id = ?1", [uid])? == 1;
            tx.execute_batch("SAVEPOINT imp")?;
            let res = save_in(&tx, biz, user, ProductIn {
                product_code: get("code"),
                name: get("name"),
                name_si: opt("name_si"),
                category: opt("category"),
                brand: opt("brand"),
                generic_name: opt("generic_name"),
                paint_color_code: opt("color_code"),
                barcodes: opt("barcode").into_iter().collect(),
                base_unit_id: uid,
                cost_cents: num("cost", 2)?,
                retail_cents: num("retail_price", 2)?,
                wholesale_cents: num("wholesale_price", 2)?,
                mrp_cents: num("mrp", 2)?,
                tax_bps: num("tax_percent", 2)?,
                reorder_micro: num("reorder_level", 6)?,
                opening_stock_micro: num("opening_stock", 6)?,
                allow_fraction: frac,
                ..Default::default()
            });
            tx.execute_batch(if res.is_ok() { "RELEASE imp" } else { "ROLLBACK TO imp; RELEASE imp" })?;
            res.map(|_| ())
        };
        match one() {
            Ok(()) => good += 1,
            Err(e) => errors.push(json!({"row": n + 1, "name": get("name"), "error": e.to_string()})),
        }
    }
    let done = commit && errors.is_empty() && good > 0;
    if done {
        audit(&tx, biz, Some(user), "PRODUCTS_IMPORTED", "product", good, None, Some(&json!({"file": file})))?;
        tx.commit()?;
    } else {
        tx.rollback()?;
    }
    errors.truncate(200);
    Ok(json!({ "valid": good, "errors": errors, "committed": done }))
}
