use crate::error::{invalid, rule, AppError, AppResult};
use crate::util::{round_div, MAX_QTY_MICRO, MICRO};
use rusqlite::{params, Connection, OptionalExtension};

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Factor {
    /// base quantity = sale quantity * num / den
    pub num: i128,
    pub den: i128,
}

fn unit_row(conn: &Connection, id: i64) -> AppResult<(String, i64, i64)> {
    conn.query_row("SELECT dimension, decimal_places, is_base_unit FROM units WHERE id = ?1", [id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .optional()?
        .ok_or_else(|| AppError::Validation("Unknown unit".into()))
}

/// Micro factor from a unit to the reference unit of its dimension (kg, L, m, m², pcs).
fn to_reference(conn: &Connection, unit_id: i64) -> AppResult<Option<i64>> {
    let (dim, _, is_base) = unit_row(conn, unit_id)?;
    if is_base == 1 {
        return Ok(Some(1_000_000));
    }
    Ok(conn
        .query_row(
            "SELECT c.factor_micro FROM unit_conversions c JOIN units b ON b.id = c.to_unit_id
             WHERE c.from_unit_id = ?1 AND b.dimension = ?2 AND b.is_base_unit = 1",
            params![unit_id, dim],
            |r| r.get(0),
        )
        .optional()?)
}

/// Exact ratio from a selling/purchase unit to the product's stock unit. A product-specific pack size
/// (1 carton = 24 pcs) wins; otherwise both units must share a measurement dimension.
pub fn factor(conn: &Connection, product_id: i64, unit_id: i64) -> AppResult<Factor> {
    let base: i64 = conn
        .query_row("SELECT base_unit_id FROM products WHERE id = ?1", [product_id], |r| r.get(0))
        .optional()?
        .ok_or_else(|| AppError::Validation("Unknown product".into()))?;
    if base == unit_id {
        return Ok(Factor { num: 1, den: 1 });
    }
    let own: Option<i64> = conn
        .query_row("SELECT conversion_to_base_micro FROM product_units WHERE product_id = ?1 AND unit_id = ?2", params![product_id, unit_id], |r| r.get(0))
        .optional()?;
    if let Some(f) = own {
        return Ok(Factor { num: f as i128, den: MICRO });
    }
    let (sd, bd) = (unit_row(conn, unit_id)?.0, unit_row(conn, base)?.0);
    if sd != bd || sd == "PACKAGING" {
        return rule(format!("Invalid unit conversion between unrelated dimensions: {sd} -> {bd}"));
    }
    match (to_reference(conn, unit_id)?, to_reference(conn, base)?) {
        (Some(s), Some(b)) => Ok(Factor { num: s as i128, den: b as i128 }),
        _ => rule("No conversion is configured between the selected unit and the stock unit"),
    }
}

/// Converts a quantity into stock units, rejecting zero, over-precise, fractional (where disallowed) and overflowing input.
pub fn to_base(conn: &Connection, product_id: i64, unit_id: i64, qty_micro: i64) -> AppResult<i64> {
    if qty_micro <= 0 || qty_micro > MAX_QTY_MICRO {
        return invalid("Quantity must be greater than zero and within range");
    }
    let (_, places, _) = unit_row(conn, unit_id)?;
    let step = 10_i64.pow(6 - places.clamp(0, 6) as u32);
    let pu_fraction: Option<i64> = conn
        .query_row("SELECT allow_fraction FROM product_units WHERE product_id = ?1 AND unit_id = ?2", params![product_id, unit_id], |r| r.get(0))
        .optional()?;
    if pu_fraction == Some(0) && qty_micro % 1_000_000 != 0 {
        return invalid("This unit is sold in whole numbers only");
    }
    if qty_micro % step != 0 {
        return invalid(format!("This unit allows at most {places} decimal places"));
    }
    let f = factor(conn, product_id, unit_id)?;
    let base = i64::try_from(round_div(qty_micro as i128 * f.num, f.den)).ok().filter(|b| *b <= MAX_QTY_MICRO);
    let base = base.ok_or_else(|| AppError::Validation("Quantity is too large".into()))?;
    if base == 0 {
        return invalid("Quantity is too small to record");
    }
    let frac: i64 = conn.query_row("SELECT allow_fractional_qty FROM products WHERE id = ?1", [product_id], |r| r.get(0))?;
    if frac == 0 && base % 1_000_000 != 0 {
        return invalid("Fractional quantity is not permitted for this product");
    }
    Ok(base)
}
