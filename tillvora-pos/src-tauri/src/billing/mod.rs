use crate::error::{AppError, AppResult};
use crate::models::{CreateSalePayload, SaleReceiptSummary};
use crate::units::{calc_line_gross_cents, convert_to_base_micro};
use chrono::Utc;
use rusqlite::{params, Connection};

/// Executes an atomic POS sale transaction:
/// - Exact integer-scaled totals (zero floats)
/// - Universal unit conversion into base inventory units
/// - Pharmacy FEFO batch selection & expired-batch sale prevention
/// - Electronics duplicate serial/IMEI sale prevention
/// - Book Shop / Communication Centre non-stock service billing + optional consumable deduction
/// - Immutable stock_movements ledger & customer credit ledger entries
pub fn create_sale_transaction(
    conn: &mut Connection,
    payload: &CreateSalePayload,
) -> AppResult<SaleReceiptSummary> {
    if payload.items.is_empty() {
        return Err(AppError::Validation("Cannot finalize an empty invoice".into()));
    }

    let tx = conn.transaction()?;

    // Generate next invoice sequence atomically
    let (prefix, start_no): (String, i64) = tx.query_row(
        "SELECT invoice_prefix, invoice_start_number FROM businesses WHERE id = ?1",
        [payload.business_id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let last_seq: i64 = tx.query_row(
        "SELECT COALESCE(MAX(serial_seq), 0) FROM sales WHERE business_id = ?1",
        [payload.business_id],
        |r| r.get(0),
    )?;
    let next_seq = if last_seq < start_no { start_no } else { last_seq + 1 };
    let invoice_number = format!("{}-{:06}", prefix, next_seq);

    let mut subtotal_cents: i64 = 0;
    let mut line_discount_cents: i64 = 0;
    let mut tax_cents: i64 = 0;

    // Pre-calculate exact totals
    struct PreparedLine {
        base_qty_micro: i64,
        unit_cost_cents: i64,
        line_total_cents: i64,
        resolved_batch_id: Option<i64>,
    }
    let mut prepared: Vec<PreparedLine> = Vec::with_capacity(payload.items.len());
    let today = Utc::now().format("%Y-%m-%d").to_string();

    for item in &payload.items {
        let gross = calc_line_gross_cents(item.qty_micro, item.unit_price_cents)?;
        if item.discount_cents < 0 || item.discount_cents > gross {
            return Err(AppError::Validation("Invalid line discount amount".into()));
        }
        let line_net = gross - item.discount_cents + item.tax_cents;
        subtotal_cents += gross;
        line_discount_cents += item.discount_cents;
        tax_cents += item.tax_cents;

        if item.item_kind == "SERVICE" {
            prepared.push(PreparedLine {
                base_qty_micro: item.qty_micro,
                unit_cost_cents: 0,
                line_total_cents: line_net,
                resolved_batch_id: None,
            });
            continue;
        }

        let product_id = item
            .product_id
            .ok_or_else(|| AppError::Validation("Product line missing product_id".into()))?;
        let sale_unit_id = item
            .unit_id
            .ok_or_else(|| AppError::Validation("Product line missing unit_id".into()))?;

        let base_qty_micro = convert_to_base_micro(&tx, product_id, sale_unit_id, item.qty_micro)?;

        let (unit_cost_cents, track_batches, track_serials): (i64, i64, i64) = tx.query_row(
            "SELECT cost_per_base_cents, track_batches, track_serials FROM products WHERE id = ?1",
            [product_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;

        // Pharmacy FEFO & Expired Stock Sale Prevention
        let mut resolved_batch_id = item.batch_id;
        if track_batches == 1 {
            let batch_id = match resolved_batch_id {
                Some(bid) => {
                    let (status, expiry, rem): (String, Option<String>, i64) = tx.query_row(
                        "SELECT status, expiry_date, qty_remaining_micro FROM product_batches WHERE id = ?1 AND product_id = ?2",
                        params![bid, product_id],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                    )?;
                    if status != "ACTIVE" {
                        return Err(AppError::BusinessRule(format!(
                            "Selected batch cannot be sold (status: {status})"
                        )));
                    }
                    if let Some(exp) = expiry {
                        if exp < today {
                            return Err(AppError::BusinessRule(format!(
                                "Blocked: batch expired on {exp}. Expired stock cannot be sold."
                            )));
                        }
                    }
                    if rem < base_qty_micro {
                        return Err(AppError::BusinessRule("Insufficient quantity in selected batch".into()));
                    }
                    bid
                }
                None => {
                    // Automatic FEFO selection: earliest non-expired active batch with stock
                    tx.query_row(
                        "SELECT id FROM product_batches
                         WHERE product_id = ?1 AND status = 'ACTIVE'
                           AND (expiry_date IS NULL OR expiry_date >= ?2)
                           AND qty_remaining_micro >= ?3
                         ORDER BY COALESCE(expiry_date, '9999-12-31') ASC
                         LIMIT 1",
                        params![product_id, today, base_qty_micro],
                        |r| r.get(0),
                    )
                    .map_err(|_| {
                        AppError::BusinessRule(
                            "No valid non-expired batch with sufficient stock available (FEFO)".into(),
                        )
                    })?
                }
            };
            resolved_batch_id = Some(batch_id);
        }

        // Electronics Serial / IMEI Duplicate Sale Prevention
        if track_serials == 1 {
            let serial_id = item.serial_id.ok_or_else(|| {
                AppError::BusinessRule("Serialized product requires selecting a Serial/IMEI number".into())
            })?;
            let status: String = tx.query_row(
                "SELECT status FROM serial_numbers WHERE id = ?1 AND product_id = ?2",
                params![serial_id, product_id],
                |r| r.get(0),
            )?;
            if status != "IN_STOCK" {
                return Err(AppError::BusinessRule(format!(
                    "Duplicate serial sale blocked: serial status is '{status}'"
                )));
            }
        }

        prepared.push(PreparedLine {
            base_qty_micro,
            unit_cost_cents,
            line_total_cents: line_net,
            resolved_batch_id,
        });
    }

    let net_total_cents = subtotal_cents - line_discount_cents - payload.invoice_discount_cents
        + tax_cents
        + payload.extra_charges_cents;
    if net_total_cents < 0 {
        return Err(AppError::Validation("Invoice net total cannot be negative".into()));
    }

    let total_paid_input: i64 = payload
        .payments
        .iter()
        .filter(|p| p.payment_method != "CREDIT")
        .map(|p| p.amount_cents)
        .sum();
    let change_cents = if total_paid_input > net_total_cents {
        total_paid_input - net_total_cents
    } else {
        0
    };
    let applied_paid_cents = total_paid_input - change_cents;
    let credit_cents = net_total_cents - applied_paid_cents;

    // Enforce credit limit if credit > 0
    if credit_cents > 0 {
        let customer_id = payload.customer_id.ok_or_else(|| {
            AppError::BusinessRule("A registered customer must be selected for credit sales".into())
        })?;
        let (credit_limit, current_bal): (i64, i64) = tx.query_row(
            "SELECT credit_limit_cents, current_balance_cents FROM customers WHERE id = ?1",
            [customer_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        if !payload.allow_credit_override && credit_limit > 0 && (current_bal + credit_cents > credit_limit) {
            return Err(AppError::BusinessRule(
                "Credit limit exceeded. Administrator approval is required.".into(),
            ));
        }
    }

    tx.execute(
        "INSERT INTO sales (
            business_id, invoice_number, serial_seq, shift_id, cashier_id, customer_id,
            pricing_mode, subtotal_cents, line_discount_cents, invoice_discount_cents,
            tax_cents, extra_charges_cents, net_total_cents, paid_cents, change_cents,
            credit_cents, status, notes
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, 'COMPLETED', ?17)",
        params![
            payload.business_id,
            invoice_number,
            next_seq,
            payload.shift_id,
            payload.cashier_id,
            payload.customer_id,
            payload.pricing_mode,
            subtotal_cents,
            line_discount_cents,
            payload.invoice_discount_cents,
            tax_cents,
            payload.extra_charges_cents,
            net_total_cents,
            applied_paid_cents,
            change_cents,
            credit_cents,
            payload.notes
        ],
    )?;
    let sale_id = tx.last_insert_rowid();

    // Insert line items and post immutable stock movements
    for (idx, (item, prep)) in payload.items.iter().zip(prepared.iter()).enumerate() {
        tx.execute(
            "INSERT INTO sale_items (
                sale_id, line_no, item_kind, product_id, service_id, batch_id, serial_id,
                unit_id, description, qty_micro, base_qty_micro, unit_cost_cents,
                unit_price_cents, discount_cents, tax_cents, line_total_cents, metadata_json
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
            params![
                sale_id,
                (idx + 1) as i64,
                item.item_kind,
                item.product_id,
                item.service_id,
                prep.resolved_batch_id,
                item.serial_id,
                item.unit_id,
                item.description,
                item.qty_micro,
                prep.base_qty_micro,
                prep.unit_cost_cents,
                item.unit_price_cents,
                item.discount_cents,
                item.tax_cents,
                prep.line_total_cents,
                item.metadata_json
            ],
        )?;

        if item.item_kind == "PRODUCT" {
            let product_id = item.product_id.unwrap();
            let cur_stock: i64 = tx.query_row(
                "SELECT current_stock_micro FROM products WHERE id = ?1",
                [product_id],
                |r| r.get(0),
            )?;
            let new_stock = cur_stock - prep.base_qty_micro;
            tx.execute(
                "UPDATE products SET current_stock_micro = ?1, updated_at = datetime('now') WHERE id = ?2",
                params![new_stock, product_id],
            )?;

            if let Some(bid) = prep.resolved_batch_id {
                tx.execute(
                    "UPDATE product_batches
                     SET qty_remaining_micro = qty_remaining_micro - ?1,
                         status = CASE WHEN qty_remaining_micro - ?1 <= 0 THEN 'DEPLETED' ELSE status END
                     WHERE id = ?2",
                    params![prep.base_qty_micro, bid],
                )?;
            }

            if let Some(sid) = item.serial_id {
                tx.execute(
                    "UPDATE serial_numbers SET status = 'SOLD', sale_id = ?1 WHERE id = ?2",
                    params![sale_id, sid],
                )?;
            }

            tx.execute(
                "INSERT INTO stock_movements (
                    business_id, product_id, batch_id, serial_id, movement_type,
                    qty_delta_micro, balance_after_micro, unit_cost_cents,
                    reference_type, reference_id, created_by
                ) VALUES (?1, ?2, ?3, ?4, 'SALE', ?5, ?6, ?7, 'SALE', ?8, ?9)",
                params![
                    payload.business_id,
                    product_id,
                    prep.resolved_batch_id,
                    item.serial_id,
                    -prep.base_qty_micro,
                    new_stock,
                    prep.unit_cost_cents,
                    sale_id,
                    payload.cashier_id
                ],
            )?;
        } else if let Some(service_id) = item.service_id {
            // Optional consumable inventory deduction (e.g. A4 paper for printing services)
            let consumable: (Option<i64>, i64) = tx.query_row(
                "SELECT consumes_product_id, consume_qty_per_unit_micro FROM services WHERE id = ?1",
                [service_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?;
            if let (Some(prod_id), per_unit_micro) = consumable {
                if per_unit_micro > 0 {
                    let consume_total =
                        ((item.qty_micro as i128 * per_unit_micro as i128) / 1_000_000) as i64;
                    let cur_stock: i64 = tx.query_row(
                        "SELECT current_stock_micro FROM products WHERE id = ?1",
                        [prod_id],
                        |r| r.get(0),
                    )?;
                    let new_stock = cur_stock - consume_total;
                    tx.execute(
                        "UPDATE products SET current_stock_micro = ?1, updated_at = datetime('now') WHERE id = ?2",
                        params![new_stock, prod_id],
                    )?;
                    tx.execute(
                        "INSERT INTO stock_movements (
                            business_id, product_id, movement_type, qty_delta_micro,
                            balance_after_micro, reference_type, reference_id, notes, created_by
                        ) VALUES (?1, ?2, 'SERVICE_CONSUMPTION', ?3, ?4, 'SALE', ?5, ?6, ?7)",
                        params![
                            payload.business_id,
                            prod_id,
                            -consume_total,
                            new_stock,
                            sale_id,
                            format!("Service consumption for {}", item.description),
                            payload.cashier_id
                        ],
                    )?;
                }
            }
        }
    }

    // Record payment lines & cash drawer movements
    for p in &payload.payments {
        tx.execute(
            "INSERT INTO sale_payments (sale_id, payment_method, amount_cents, reference_no, is_externally_recorded)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                sale_id,
                p.payment_method,
                p.amount_cents,
                p.reference_no,
                if p.is_externally_recorded { 1 } else { 0 }
            ],
        )?;
        if p.payment_method == "CASH" {
            if let Some(shift_id) = payload.shift_id {
                let net_cash = (p.amount_cents - change_cents).max(0);
                tx.execute(
                    "INSERT INTO cash_movements (shift_id, movement_type, amount_cents, description, created_by)
                     VALUES (?1, 'SALE_CASH', ?2, ?3, ?4)",
                    params![shift_id, net_cash, format!("Sale {invoice_number}"), payload.cashier_id],
                )?;
                tx.execute(
                    "UPDATE cashier_shifts SET expected_cash_cents = expected_cash_cents + ?1 WHERE id = ?2",
                    params![net_cash, shift_id],
                )?;
            }
        }
    }

    // Record customer credit ledger entry
    if credit_cents > 0 {
        if let Some(customer_id) = payload.customer_id {
            let cur_bal: i64 = tx.query_row(
                "SELECT current_balance_cents FROM customers WHERE id = ?1",
                [customer_id],
                |r| r.get(0),
            )?;
            let new_bal = cur_bal + credit_cents;
            tx.execute(
                "UPDATE customers SET current_balance_cents = ?1, updated_at = datetime('now') WHERE id = ?2",
                params![new_bal, customer_id],
            )?;
            tx.execute(
                "INSERT INTO customer_ledger (
                    business_id, customer_id, entry_type, debit_cents, credit_cents,
                    balance_after_cents, reference_type, reference_id, notes, created_by
                ) VALUES (?1, ?2, 'CREDIT_SALE', ?3, 0, ?4, 'SALE', ?5, ?6, ?7)",
                params![
                    payload.business_id,
                    customer_id,
                    credit_cents,
                    new_bal,
                    sale_id,
                    format!("Credit balance on {invoice_number}"),
                    payload.cashier_id
                ],
            )?;
        }
    }

    let created_at: String = tx.query_row(
        "SELECT created_at FROM sales WHERE id = ?1",
        [sale_id],
        |r| r.get(0),
    )?;

    tx.commit()?;

    Ok(SaleReceiptSummary {
        sale_id,
        invoice_number,
        serial_seq: next_seq,
        subtotal_cents,
        line_discount_cents,
        invoice_discount_cents: payload.invoice_discount_cents,
        tax_cents,
        net_total_cents,
        paid_cents: applied_paid_cents,
        change_cents,
        credit_cents,
        created_at,
    })
}
