use crate::error::{AppError, AppResult};
use rusqlite::{params, Connection};

/// 1.000000 in micro-units
pub const MICRO_SCALE: i128 = 1_000_000;

/// Exact integer-scaled line subtotal: round_half_up((qty_micro * unit_price_cents) / 1_000_000)
/// Zero floating-point operations!
pub fn calc_line_gross_cents(qty_micro: i64, unit_price_cents: i64) -> AppResult<i64> {
    if qty_micro <= 0 {
        return Err(AppError::Validation("Quantity must be greater than zero".into()));
    }
    if unit_price_cents < 0 {
        return Err(AppError::Validation("Unit price cannot be negative".into()));
    }
    let numerator = (qty_micro as i128) * (unit_price_cents as i128);
    let rounded = (numerator + (MICRO_SCALE / 2)) / MICRO_SCALE;
    i64::try_from(rounded).map_err(|_| AppError::Validation("Line total overflow".into()))
}

/// Converts a sold quantity (`qty_micro` in `sale_unit_id`) into base inventory units (`base_qty_micro`)
/// while strictly validating measurement dimensions and product-specific packaging conversions.
pub fn convert_to_base_micro(
    conn: &Connection,
    product_id: i64,
    sale_unit_id: i64,
    qty_micro: i64,
) -> AppResult<i64> {
    if qty_micro <= 0 {
        return Err(AppError::Validation("Quantity must be positive".into()));
    }

    let (base_unit_id, allow_fractional): (i64, i64) = conn.query_row(
        "SELECT base_unit_id, allow_fractional_qty FROM products WHERE id = ?1",
        [product_id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    if sale_unit_id == base_unit_id {
        if allow_fractional == 0 && (qty_micro % 1_000_000 != 0) {
            return Err(AppError::Validation(
                "Fractional quantity is not permitted for this product".into(),
            ));
        }
        return Ok(qty_micro);
    }

    // 1. Check product-specific conversion first (e.g., 1 carton = 24 packs, 1 strip = 10 tablets)
    if let Ok(factor_micro) = conn.query_row::<i64, _, _>(
        "SELECT conversion_to_base_micro FROM product_units WHERE product_id = ?1 AND unit_id = ?2",
        params![product_id, sale_unit_id],
        |r| r.get(0),
    ) {
        let base = ((qty_micro as i128) * (factor_micro as i128) + (MICRO_SCALE / 2)) / MICRO_SCALE;
        return i64::try_from(base).map_err(|_| AppError::Validation("Conversion overflow".into()));
    }

    // 2. Validate same measurement dimension before using universal conversion table
    let sale_dim: String = conn.query_row(
        "SELECT dimension FROM units WHERE id = ?1",
        [sale_unit_id],
        |r| r.get(0),
    )?;
    let base_dim: String = conn.query_row(
        "SELECT dimension FROM units WHERE id = ?1",
        [base_unit_id],
        |r| r.get(0),
    )?;

    if sale_dim != base_dim {
        return Err(AppError::BusinessRule(format!(
            "Invalid unit conversion between unrelated dimensions: {sale_dim} -> {base_dim}"
        )));
    }

    let factor_micro: i64 = conn
        .query_row(
            "SELECT factor_micro FROM unit_conversions WHERE from_unit_id = ?1 AND to_unit_id = ?2",
            params![sale_unit_id, base_unit_id],
            |r| r.get(0),
        )
        .map_err(|_| {
            AppError::BusinessRule("No conversion factor configured between selected unit and base unit".into())
        })?;

    let base = ((qty_micro as i128) * (factor_micro as i128) + (MICRO_SCALE / 2)) / MICRO_SCALE;
    i64::try_from(base).map_err(|_| AppError::Validation("Conversion overflow".into()))
}
