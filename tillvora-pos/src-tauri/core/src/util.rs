use crate::error::{invalid, AppError, AppResult};
use chrono::{DateTime, Duration, NaiveDate, TimeZone, Utc};
use chrono_tz::Tz;
use rusqlite::{types::ValueRef, Connection, OptionalExtension, Params};
use serde::de::DeserializeOwned;
use serde_json::{Map, Value};

pub const MICRO: i128 = 1_000_000;

/// Runs a prepared query and returns each row as a JSON object keyed by column name.
pub fn rows<P: Params>(conn: &Connection, sql: &str, params: P) -> AppResult<Vec<Value>> {
    let mut stmt = conn.prepare_cached(sql)?;
    let names: Vec<String> = stmt.column_names().into_iter().map(String::from).collect();
    let mut out = Vec::new();
    let mut r = stmt.query(params)?;
    while let Some(row) = r.next()? {
        let mut m = Map::with_capacity(names.len());
        for (i, n) in names.iter().enumerate() {
            let v = match row.get_ref(i)? {
                ValueRef::Null => Value::Null,
                ValueRef::Integer(x) => x.into(),
                ValueRef::Real(x) => x.into(),
                ValueRef::Text(t) => String::from_utf8_lossy(t).into_owned().into(),
                ValueRef::Blob(b) => hex::encode(b).into(),
            };
            m.insert(n.clone(), v);
        }
        out.push(Value::Object(m));
    }
    Ok(out)
}

pub fn row<P: Params>(conn: &Connection, sql: &str, params: P) -> AppResult<Option<Value>> {
    Ok(rows(conn, sql, params)?.into_iter().next())
}

pub fn scalar<P: Params>(conn: &Connection, sql: &str, params: P) -> AppResult<i64> {
    Ok(conn.prepare_cached(sql)?.query_row(params, |r| r.get(0))?)
}

pub fn opt_scalar<P: Params>(conn: &Connection, sql: &str, params: P) -> AppResult<Option<i64>> {
    Ok(conn.prepare_cached(sql)?.query_row(params, |r| r.get(0)).optional()?)
}

pub fn parse<T: DeserializeOwned>(v: Value) -> AppResult<T> {
    serde_json::from_value(v).map_err(|e| AppError::Validation(format!("Invalid request: {e}")))
}

pub fn round_div(num: i128, den: i128) -> i128 {
    (num + den / 2) / den
}

/// round_half_up(qty_micro * price_cents / 1_000_000), checked.
pub fn mul_micro(qty_micro: i64, cents: i64) -> AppResult<i64> {
    let n = (qty_micro as i128) * (cents as i128);
    i64::try_from(round_div(n, MICRO)).map_err(|_| AppError::Validation("Amount is too large".into()))
}

pub fn bps_of(amount: i64, bps: i64) -> AppResult<i64> {
    i64::try_from(round_div(amount as i128 * bps as i128, 10_000)).map_err(|_| AppError::Validation("Amount is too large".into()))
}

/// Upper bound on any single amount or stock figure. Keeps SUM() in SQL far away from overflow.
pub const MAX_CENTS: i64 = 100_000_000_000_00;
pub const MAX_QTY_MICRO: i64 = 1_000_000_000_000_000;

pub fn add(a: i64, b: i64) -> AppResult<i64> {
    match a.checked_add(b) {
        Some(v) if v.abs() <= MAX_CENTS => Ok(v),
        _ => invalid("Amount is too large"),
    }
}

pub fn nonneg(v: i64, what: &str) -> AppResult<i64> {
    if !(0..=MAX_CENTS).contains(&v) {
        return invalid(format!("{what} is out of range"));
    }
    Ok(v)
}

pub fn text(s: &str, what: &str, max: usize) -> AppResult<String> {
    let t = s.trim();
    if t.is_empty() {
        return invalid(format!("{what} is required"));
    }
    if t.chars().count() > max {
        return invalid(format!("{what} is too long"));
    }
    Ok(t.to_string())
}

pub fn opt_text(s: &Option<String>, max: usize) -> Option<String> {
    s.as_deref().map(str::trim).filter(|t| !t.is_empty()).map(|t| t.chars().take(max).collect())
}

pub fn tz_of(conn: &Connection) -> Tz {
    conn.query_row("SELECT timezone FROM businesses ORDER BY id LIMIT 1", [], |r| r.get::<_, String>(0))
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(chrono_tz::Asia::Colombo)
}

pub fn today(conn: &Connection) -> String {
    Utc::now().with_timezone(&tz_of(conn)).format("%Y-%m-%d").to_string()
}

pub fn date(s: &str, what: &str) -> AppResult<NaiveDate> {
    NaiveDate::parse_from_str(s, "%Y-%m-%d").map_err(|_| AppError::Validation(format!("{what} must be a valid date (YYYY-MM-DD)")))
}

/// Converts an inclusive local date range into a half-open UTC range matching SQLite datetime('now') text.
pub fn utc_range(conn: &Connection, from: &str, to: &str) -> AppResult<(String, String)> {
    let tz = tz_of(conn);
    let (f, t) = (date(from, "From date")?, date(to, "To date")?);
    if t < f {
        return invalid("The end date is before the start date");
    }
    let start = |d: NaiveDate| -> DateTime<Utc> {
        let n = d.and_hms_opt(0, 0, 0).unwrap();
        tz.from_local_datetime(&n).earliest().map(|x| x.with_timezone(&Utc)).unwrap_or_else(|| Utc.from_utc_datetime(&n))
    };
    let fmt = "%Y-%m-%d %H:%M:%S";
    Ok((start(f).format(fmt).to_string(), start(t + Duration::days(1)).format(fmt).to_string()))
}

/// Local calendar date of a stored UTC timestamp.
pub fn local_date(conn: &Connection, utc: &str) -> String {
    chrono::NaiveDateTime::parse_from_str(utc, "%Y-%m-%d %H:%M:%S")
        .map(|n| Utc.from_utc_datetime(&n).with_timezone(&tz_of(conn)).format("%Y-%m-%d").to_string())
        .unwrap_or_default()
}

pub fn setting(conn: &Connection, key: &str) -> Option<String> {
    conn.query_row("SELECT value FROM application_settings WHERE key = ?1", [key], |r| r.get(0)).ok()
}

pub fn set_setting(conn: &Connection, key: &str, value: &str) -> AppResult<()> {
    conn.execute(
        "INSERT INTO application_settings (key, value, updated_at) VALUES (?1, ?2, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        [key, value],
    )?;
    Ok(())
}

pub fn setting_i64(conn: &Connection, key: &str, default: i64) -> i64 {
    setting(conn, key).and_then(|v| v.parse().ok()).unwrap_or(default)
}

pub fn feature(conn: &Connection, key: &str) -> bool {
    conn.query_row("SELECT is_enabled FROM feature_settings WHERE feature_key = ?1", [key], |r| r.get::<_, i64>(0)).unwrap_or(0) == 1
}

pub fn audit(conn: &Connection, biz: i64, user: Option<i64>, action: &str, entity: &str, id: impl ToString, before: Option<&Value>, after: Option<&Value>) -> AppResult<()> {
    conn.execute(
        "INSERT INTO audit_logs (business_id, user_id, action, entity_type, entity_id, before_json, after_json) VALUES (?1,?2,?3,?4,?5,?6,?7)",
        rusqlite::params![biz, user, action, entity, id.to_string(), before.map(Value::to_string), after.map(Value::to_string)],
    )?;
    Ok(())
}

/// Next document number such as GRN-000012, derived inside the caller's write transaction.
pub fn next_code(conn: &Connection, table: &str, column: &str, prefix: &str) -> AppResult<String> {
    let sql = format!("SELECT COALESCE(MAX(CAST(substr({column}, ?1) AS INTEGER)), 0) FROM {table} WHERE {column} GLOB ?2");
    let n: i64 = conn.query_row(&sql, rusqlite::params![prefix.len() as i64 + 2, format!("{prefix}-[0-9]*")], |r| r.get(0))?;
    Ok(format!("{prefix}-{:06}", n + 1))
}
