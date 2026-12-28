//! Authoritative pricing. Pure reads, shared by the live quote on screen and the final posting.
use super::{SaleLine, SaleRequest, ServiceOptions};
use crate::error::{invalid, rule, AppError, AppResult};
use crate::units;
use crate::util::*;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use serde_json::{json, Value};

#[derive(Debug, Clone, Serialize)]
pub struct PricedLine {
    pub item_kind: String,
    pub product_id: Option<i64>,
    pub variant_id: Option<i64>,
    pub service_id: Option<i64>,
    pub batch_id: Option<i64>,
    pub serial_id: Option<i64>,
    pub unit_id: Option<i64>,
    pub description: String,
    pub qty_micro: i64,
    pub base_qty_micro: i64,
    pub unit_price_cents: i64,
    pub price_basis: String,
    pub basis_price_cents: i64,
    pub gross_cents: i64,
    pub discount_cents: i64,
    pub discount_reason: Option<String>,
    pub alloc_discount_cents: i64,
    pub tax_cents: i64,
    /// gross - line discount (+ tax when prices exclude tax), before the invoice discount share
    pub line_total_cents: i64,
    pub metadata: Option<Value>,
    #[serde(skip)]
    pub consumes: Option<(i64, i64)>,
    #[serde(skip)]
    tax_bps: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct Priced {
    pub pricing_mode: String,
    pub tax_inclusive: bool,
    pub lines: Vec<PricedLine>,
    pub subtotal_cents: i64,
    pub line_discount_cents: i64,
    pub tax_cents: i64,
    pub net_total_cents: i64,
}

pub struct Rate {
    pub basis: &'static str,
    pub cents: i64,
    pub special: bool,
}

/// Stored rate for one product + unit. BASE rates are multiplied by stock quantity, so 250 g at 325.00/kg
/// is exact instead of being built from a rounded per-gram price.
pub fn rate(conn: &Connection, pid: i64, unit: i64, customer: Option<i64>, wholesale: bool) -> AppResult<Rate> {
    let (base, retail, whole): (i64, i64, i64) = conn.query_row("SELECT base_unit_id, retail_price_cents, wholesale_price_cents FROM products WHERE id = ?1", [pid], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
    let day = today(conn);
    let special: Option<(Option<i64>, i64)> = conn
        .query_row(
            "SELECT unit_id, price_cents FROM product_prices WHERE product_id = ?1 AND is_active = 1 AND (unit_id = ?2 OR unit_id IS NULL)
               AND (effective_from IS NULL OR effective_from <= ?3) AND (effective_to IS NULL OR effective_to >= ?3)
               AND ((price_tier = 'CUSTOMER' AND customer_id = ?4) OR (price_tier = 'SCHEDULED' AND ?5 = 0) OR (price_tier = 'WHOLESALE' AND ?5 = 1))
             ORDER BY price_tier = 'CUSTOMER' DESC, unit_id IS NULL, id DESC LIMIT 1",
            params![pid, unit, day, customer, wholesale as i64],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    if let Some((u, c)) = special {
        return Ok(Rate { basis: if u.is_some() && unit != base { "UNIT" } else { "BASE" }, cents: c, special: true });
    }
    if unit != base {
        let own: Option<(i64, i64)> = conn
            .query_row("SELECT selling_price_cents, wholesale_price_cents FROM product_units WHERE product_id = ?1 AND unit_id = ?2", params![pid, unit], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?;
        if let Some((s, w)) = own {
            let c = if wholesale && w > 0 { w } else { s };
            if c > 0 {
                return Ok(Rate { basis: "UNIT", cents: c, special: false });
            }
        }
    }
    Ok(Rate { basis: "BASE", cents: if wholesale && whole > 0 { whole } else { retail }, special: false })
}

pub fn display_price(conn: &Connection, pid: i64, unit: i64, r: &Rate) -> AppResult<i64> {
    if r.basis == "UNIT" {
        return Ok(r.cents);
    }
    let f = units::factor(conn, pid, unit)?;
    Ok(round_div(r.cents as i128 * f.num, f.den) as i64)
}

fn product_line(conn: &Connection, biz: i64, req: &SaleRequest, l: &SaleLine, wholesale: bool) -> AppResult<PricedLine> {
    let pid = l.product_id.ok_or_else(|| AppError::Validation("Product line is missing its product".into()))?;
    let unit = l.unit_id.ok_or_else(|| AppError::Validation("Product line is missing its unit".into()))?;
    let (name, tax_bps, serials, active, cat): (String, i64, i64, i64, Option<i64>) = conn
        .query_row("SELECT name, tax_rate_bps, track_serials, is_active, category_id FROM products WHERE id = ?1 AND business_id = ?2", params![pid, biz], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })
        .optional()?
        .ok_or_else(|| AppError::Validation("Unknown product".into()))?;
    if active == 0 {
        return rule(format!("{name} is no longer sold"));
    }
    let base = units::to_base(conn, pid, unit, l.qty_micro)?;
    if serials == 1 && base != 1_000_000 {
        return rule("A serial / IMEI item is sold one at a time");
    }
    let mut desc = name;
    let mut delta = 0;
    match l.variant_id {
        Some(v) => {
            let (n, d): (String, i64) = conn
                .query_row("SELECT variant_name, price_delta_cents FROM product_variants WHERE id = ?1 AND product_id = ?2 AND is_active = 1", params![v, pid], |r| Ok((r.get(0)?, r.get(1)?)))
                .optional()?
                .ok_or_else(|| AppError::Validation("Unknown product variant".into()))?;
            desc = format!("{desc} — {n}");
            delta = d;
        }
        None if scalar(conn, "SELECT COUNT(*) FROM product_variants WHERE product_id = ?1 AND is_active = 1", [pid])? > 0 => return rule(format!("Select a size / colour for {desc}")),
        None => {}
    }
    let mut r = rate(conn, pid, unit, req.customer_id, wholesale)?;
    if delta != 0 {
        let f = units::factor(conn, pid, unit)?;
        r.cents = nonneg(add(r.cents, if r.basis == "BASE" { delta } else { round_div(delta as i128 * f.num, f.den) as i64 })?, "Price")?;
    }
    let mut manual = false;
    if let Some(p) = l.price_override_cents {
        r = Rate { basis: "UNIT", cents: nonneg(p, "Price")?, special: true };
        manual = true;
    } else if r.cents == 0 {
        return rule(format!("No selling price is set for {desc}"));
    }
    let gross = mul_micro(if r.basis == "UNIT" { l.qty_micro } else { base }, r.cents)?;
    let shown = display_price(conn, pid, unit, &r)?;
    let mut out = PricedLine {
        item_kind: "PRODUCT".into(),
        product_id: Some(pid),
        variant_id: l.variant_id,
        service_id: None,
        batch_id: l.batch_id,
        serial_id: l.serial_id,
        unit_id: Some(unit),
        description: desc,
        qty_micro: l.qty_micro,
        base_qty_micro: base,
        unit_price_cents: shown,
        price_basis: r.basis.into(),
        basis_price_cents: r.cents,
        gross_cents: gross,
        discount_cents: 0,
        discount_reason: None,
        alloc_discount_cents: 0,
        tax_cents: 0,
        line_total_cents: 0,
        metadata: manual.then(|| json!({ "price_override": true })),
        consumes: None,
        tax_bps,
    };
    discount(conn, biz, req, l, &mut out, cat, r.special)?;
    Ok(out)
}

/// A manual discount wins; otherwise the best of the customer's standing discount and any running promotion.
fn discount(conn: &Connection, biz: i64, req: &SaleRequest, l: &SaleLine, out: &mut PricedLine, cat: Option<i64>, special: bool) -> AppResult<()> {
    if !(0..=10_000).contains(&l.discount_bps) || l.discount_cents < 0 {
        return invalid("Invalid line discount");
    }
    if l.discount_cents > 0 || l.discount_bps > 0 {
        out.discount_cents = add(l.discount_cents, bps_of(out.gross_cents, l.discount_bps)?)?;
        out.discount_reason = Some("Manual".into());
    } else if !special {
        if let Some(c) = req.customer_id {
            let bps = opt_scalar(conn, "SELECT custom_discount_bps FROM customers WHERE id = ?1 AND business_id = ?2", params![c, biz])?.unwrap_or(0).clamp(0, 10_000);
            if bps > 0 {
                out.discount_cents = bps_of(out.gross_cents, bps)?;
                out.discount_reason = Some("Customer".into());
            }
        }
        if let (Some(pid), true) = (out.product_id, feature(conn, "promotions")) {
            for p in rows(conn, "SELECT name, promo_type, rules_json FROM promotions WHERE business_id = ?1 AND is_active = 1 AND (starts_at IS NULL OR starts_at <= ?2) AND (ends_at IS NULL OR ends_at >= ?2)", params![biz, today(conn)])? {
                let r: Value = serde_json::from_str(p["rules_json"].as_str().unwrap_or("{}")).unwrap_or(Value::Null);
                let hit = r["product_id"].as_i64() == Some(pid) || (cat.is_some() && r["category_id"].as_i64() == cat);
                if !hit {
                    continue;
                }
                let d = match p["promo_type"].as_str().unwrap_or("") {
                    "PERCENT" => bps_of(out.gross_cents, r["percent_bps"].as_i64().unwrap_or(0).clamp(0, 10_000))?,
                    "FIXED" => mul_micro(out.base_qty_micro, r["amount_cents"].as_i64().unwrap_or(0).max(0))?,
                    "BOGO" => {
                        let (b, g) = (r["buy"].as_i64().unwrap_or(1).max(1), r["get"].as_i64().unwrap_or(1).max(1));
                        let free = (out.base_qty_micro / 1_000_000) / (b + g) * g;
                        round_div(out.gross_cents as i128 * free as i128 * MICRO, out.base_qty_micro as i128) as i64
                    }
                    _ => 0,
                }
                .min(out.gross_cents);
                if d > out.discount_cents {
                    out.discount_cents = d;
                    out.discount_reason = p["name"].as_str().map(String::from);
                }
            }
        }
    }
    if out.discount_cents > out.gross_cents {
        return invalid("The line discount is more than the line amount");
    }
    Ok(())
}

pub fn service_rate(conn: &Connection, sid: i64, o: &ServiceOptions, qty: i64, customer: Option<i64>) -> AppResult<Option<i64>> {
    opt_scalar(
        conn,
        "SELECT unit_price_cents FROM service_price_rules WHERE service_id = ?1 AND is_active = 1 AND (customer_id IS NULL OR customer_id = ?6)
           AND (paper_size IS NULL OR paper_size = ?2) AND (print_side IS NULL OR print_side = ?3) AND (color_mode IS NULL OR color_mode = ?4)
           AND min_qty <= ?5 AND (max_qty IS NULL OR max_qty >= ?5)
         ORDER BY customer_id IS NULL, paper_size IS NULL, print_side IS NULL, color_mode IS NULL, min_qty DESC, id DESC LIMIT 1",
        params![sid, o.paper_size, o.print_side, o.color_mode, qty, customer],
    )
}

fn service_line(conn: &Connection, biz: i64, req: &SaleRequest, l: &SaleLine) -> AppResult<PricedLine> {
    let sid = l.service_id.ok_or_else(|| AppError::Validation("Service line is missing its service".into()))?;
    let (name, default, consumes, per, active): (String, i64, Option<i64>, i64, i64) = conn
        .query_row("SELECT name, default_price_cents, consumes_product_id, consume_qty_per_unit_micro, is_active FROM services WHERE id = ?1 AND business_id = ?2", params![sid, biz], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })
        .optional()?
        .ok_or_else(|| AppError::Validation("Unknown service".into()))?;
    if active == 0 {
        return rule(format!("{name} is no longer offered"));
    }
    let o = l.service.clone().unwrap_or_default();
    let mut qty = l.qty_micro;
    let mut sheets = None;
    let mut desc = name;
    let ok = |v: &Option<String>, set: &[&str]| v.as_deref().map_or(true, |x| set.contains(&x));
    if !ok(&o.paper_size, &["A4", "A3", "LEGAL", "LETTER", "CUSTOM"]) || !ok(&o.print_side, &["SINGLE", "DOUBLE"]) || !ok(&o.color_mode, &["BW", "COLOR"]) {
        return invalid("Unknown print option");
    }
    if let Some(pages) = o.pages {
        let copies = o.copies.unwrap_or(1);
        if !(1..=100_000).contains(&pages) || !(1..=100_000).contains(&copies) || pages * copies > 10_000_000 {
            return invalid("Pages and copies must be at least 1");
        }
        qty = pages * copies * 1_000_000;
        let per_copy = if o.print_side.as_deref() == Some("DOUBLE") { (pages + 1) / 2 } else { pages };
        sheets = Some(per_copy * copies);
        let bits: Vec<&str> = [o.paper_size.as_deref(), o.color_mode.as_deref().map(|c| if c == "BW" { "B/W" } else { "Colour" }), o.print_side.as_deref().map(|s| if s == "DOUBLE" { "2-side" } else { "1-side" })].into_iter().flatten().collect();
        desc = format!("{desc} {} ({pages}p × {copies})", bits.join(" ")).replace("  ", " ");
    }
    if qty <= 0 || qty % 1_000_000 != 0 || qty > MAX_QTY_MICRO {
        return invalid("Service quantity must be a whole number");
    }
    let stored = service_rate(conn, sid, &o, qty / 1_000_000, req.customer_id)?.unwrap_or(default);
    let price = match l.price_override_cents {
        Some(p) => nonneg(p, "Price")?,
        None if stored == 0 => return rule(format!("No rate is set for {desc}")),
        None => stored,
    };
    let mut out = PricedLine {
        item_kind: "SERVICE".into(),
        product_id: None,
        variant_id: None,
        service_id: Some(sid),
        batch_id: None,
        serial_id: None,
        unit_id: opt_scalar(conn, "SELECT id FROM units WHERE code = ?1", [if o.pages.is_some() { "PAGE" } else { "JOB" }])?,
        description: desc,
        qty_micro: qty,
        base_qty_micro: qty,
        unit_price_cents: price,
        price_basis: "UNIT".into(),
        basis_price_cents: price,
        gross_cents: mul_micro(qty, price)?,
        discount_cents: 0,
        discount_reason: None,
        alloc_discount_cents: 0,
        tax_cents: 0,
        line_total_cents: 0,
        metadata: Some(serde_json::to_value(&o)?),
        consumes: None,
        tax_bps: setting_i64(conn, "service_tax_bps", 0).clamp(0, 10_000),
    };
    if let (Some(pid), true) = (consumes, per > 0) {
        let units = sheets.map_or(qty, |s| s * 1_000_000);
        out.consumes = Some((pid, mul_micro(units, per)?)).filter(|c| c.1 > 0);
    }
    discount(conn, biz, req, l, &mut out, None, false)?;
    Ok(out)
}

pub fn price_request(conn: &Connection, biz: i64, req: &SaleRequest) -> AppResult<Priced> {
    if req.items.is_empty() {
        return invalid("The bill is empty");
    }
    if req.items.len() > 1000 {
        return invalid("Too many lines on one bill");
    }
    let mode = if req.pricing_mode.is_empty() { "RETAIL" } else { req.pricing_mode.as_str() };
    if !["RETAIL", "WHOLESALE"].contains(&mode) {
        return invalid("Unknown pricing mode");
    }
    nonneg(req.invoice_discount_cents, "Invoice discount")?;
    nonneg(req.extra_charges_cents, "Extra charges")?;
    if let Some(c) = req.customer_id {
        if opt_scalar(conn, "SELECT 1 FROM customers WHERE id = ?1 AND business_id = ?2 AND is_active = 1", params![c, biz])?.is_none() {
            return invalid("Unknown or inactive customer");
        }
    }
    let mut lines = Vec::with_capacity(req.items.len());
    let (mut sub, mut disc) = (0i64, 0i64);
    for l in &req.items {
        let p = match l.item_kind.as_str() {
            "PRODUCT" => product_line(conn, biz, req, l, mode == "WHOLESALE")?,
            "SERVICE" => service_line(conn, biz, req, l)?,
            _ => return invalid("Unknown line type"),
        };
        sub = add(sub, p.gross_cents)?;
        disc = add(disc, p.discount_cents)?;
        lines.push(p);
    }
    let after = sub - disc;
    if req.invoice_discount_cents > after {
        return invalid("The invoice discount is more than the bill");
    }
    // Spread the invoice discount by cumulative rounding so the shares always add up exactly.
    let inclusive = setting(conn, "prices_include_tax").as_deref() == Some("1");
    let (mut seen, mut given, mut tax) = (0i128, 0i64, 0i64);
    let mut net = 0i64;
    for p in &mut lines {
        let value = p.gross_cents - p.discount_cents;
        seen += value as i128;
        let upto = if after > 0 { round_div(req.invoice_discount_cents as i128 * seen, after as i128) as i64 } else { 0 };
        p.alloc_discount_cents = upto - given;
        given = upto;
        let taxable = value - p.alloc_discount_cents;
        p.tax_cents = if inclusive { round_div(taxable as i128 * p.tax_bps as i128, 10_000 + p.tax_bps as i128) as i64 } else { bps_of(taxable, p.tax_bps)? };
        p.line_total_cents = if inclusive { value } else { add(value, p.tax_cents)? };
        tax = add(tax, p.tax_cents)?;
        net = add(net, p.line_total_cents - p.alloc_discount_cents)?;
    }
    Ok(Priced {
        pricing_mode: mode.into(),
        tax_inclusive: inclusive,
        lines,
        subtotal_cents: sub,
        line_discount_cents: disc,
        tax_cents: tax,
        net_total_cents: add(net, req.extra_charges_cents)?,
    })
}
