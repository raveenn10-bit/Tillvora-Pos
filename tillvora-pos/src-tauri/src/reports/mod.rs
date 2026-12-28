use crate::error::AppResult;
use crate::models::ProfitSummaryReport;
use rusqlite::{params, Connection};

/// Computes accurate Gross Profit vs Operating Profit summary over a date range.
/// Clearly separates calculated Gross Profit (Net Sales - COGS) from Operating Profit
/// (Gross Profit + Other Income - Recorded Expenses).
pub fn compute_profit_summary(
    conn: &Connection,
    business_id: i64,
    from_date: &str,
    to_date: &str,
) -> AppResult<ProfitSummaryReport> {
    let (total_sales_cents, invoice_count): (i64, i64) = conn.query_row(
        "SELECT COALESCE(SUM(net_total_cents), 0), COUNT(*)
         FROM sales
         WHERE business_id = ?1 AND status != 'VOIDED'
           AND date(created_at) BETWEEN date(?2) AND date(?3)",
        params![business_id, from_date, to_date],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    let total_returns_cents: i64 = conn.query_row(
        "SELECT COALESCE(SUM(refund_total_cents), 0)
         FROM sales_returns
         WHERE business_id = ?1
           AND date(created_at) BETWEEN date(?2) AND date(?3)",
        params![business_id, from_date, to_date],
        |r| r.get(0),
    )?;

    let cogs_cents: i64 = conn.query_row(
        "SELECT COALESCE(SUM((si.base_qty_micro * si.unit_cost_cents + 500000) / 1000000), 0)
         FROM sale_items si
         INNER JOIN sales s ON s.id = si.sale_id
         WHERE s.business_id = ?1 AND s.status != 'VOIDED'
           AND si.item_kind = 'PRODUCT'
           AND date(s.created_at) BETWEEN date(?2) AND date(?3)",
        params![business_id, from_date, to_date],
        |r| r.get(0),
    )?;

    let recorded_expenses_cents: i64 = conn.query_row(
        "SELECT COALESCE(SUM(amount_cents), 0)
         FROM expenses
         WHERE business_id = ?1
           AND date(expense_date) BETWEEN date(?2) AND date(?3)",
        params![business_id, from_date, to_date],
        |r| r.get(0),
    )?;

    let other_income_cents: i64 = conn.query_row(
        "SELECT COALESCE(SUM(amount_cents), 0)
         FROM incomes
         WHERE business_id = ?1
           AND date(income_date) BETWEEN date(?2) AND date(?3)",
        params![business_id, from_date, to_date],
        |r| r.get(0),
    )?;

    let net_sales_cents = total_sales_cents - total_returns_cents;
    let gross_profit_cents = net_sales_cents - cogs_cents;
    let operating_profit_cents = gross_profit_cents + other_income_cents - recorded_expenses_cents;

    Ok(ProfitSummaryReport {
        total_sales_cents,
        total_returns_cents,
        net_sales_cents,
        cogs_cents,
        gross_profit_cents,
        recorded_expenses_cents,
        other_income_cents,
        operating_profit_cents,
        invoice_count,
    })
}
