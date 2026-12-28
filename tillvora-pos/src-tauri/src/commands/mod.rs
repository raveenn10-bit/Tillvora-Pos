use crate::auth::{
    authenticate_password, authenticate_pin, generate_offline_recovery_key, hash_secret,
    reset_password_with_recovery_key,
};
use crate::billing::create_sale_transaction;
use crate::db::{
    backup::{create_verified_backup, validate_backup_archive},
    DbState, MIGRATION_003_DEMO_SQL,
};
use crate::error::{AppError, AppResult};
use crate::models::{
    AuthSession, BackupSummary, CreateSalePayload, InitBusinessPayload, InitBusinessResult,
    ProfitSummaryReport, SaleReceiptSummary,
};
use crate::printing::{list_installed_printers, PrinterDevice};
use crate::reports::compute_profit_summary;
use rusqlite::params;
use std::path::Path;
use tauri::State;

#[tauri::command]
pub fn check_initialized(state: State<'_, DbState>) -> AppResult<bool> {
    let conn = state.conn.lock().map_err(|_| AppError::BusinessRule("DB lock poisoned".into()))?;
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM businesses", [], |r| r.get(0))?;
    Ok(count > 0)
}

#[tauri::command]
pub fn initialize_business(
    state: State<'_, DbState>,
    payload: InitBusinessPayload,
) -> AppResult<InitBusinessResult> {
    if payload.admin_password.len() < 8 {
        return Err(AppError::Validation("Administrator password must be at least 8 characters".into()));
    }
    if payload.admin_pin.len() < 4 || payload.admin_pin.len() > 6 || !payload.admin_pin.chars().all(|c| c.is_ascii_digit()) {
        return Err(AppError::Validation("Security PIN must be 4 to 6 digits".into()));
    }

    let mut conn = state.conn.lock().map_err(|_| AppError::BusinessRule("DB lock poisoned".into()))?;
    let tx = conn.transaction()?;

    tx.execute(
        "INSERT INTO businesses (
            store_name, registration_name, business_type, address, phone, email,
            currency_code, timezone, tax_registration_no, invoice_prefix,
            invoice_start_number, language, is_demo
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
        params![
            payload.store_name,
            payload.registration_name,
            payload.business_type,
            payload.address,
            payload.phone,
            payload.email,
            payload.currency_code,
            payload.timezone,
            payload.tax_registration_no,
            payload.invoice_prefix,
            payload.invoice_start_number,
            payload.language,
            if payload.load_demo_data { 1 } else { 0 }
        ],
    )?;
    let business_id = tx.last_insert_rowid();

    tx.execute(
        "UPDATE business_profiles SET is_active = CASE WHEN code = ?1 THEN 1 ELSE 0 END",
        [&payload.business_type],
    )?;

    for key in &payload.enabled_features {
        tx.execute(
            "INSERT OR REPLACE INTO feature_settings (business_id, feature_key, is_enabled) VALUES (?1, ?2, 1)",
            params![business_id, key],
        )?;
    }

    let recovery_key = generate_offline_recovery_key();
    let pw_hash = hash_secret(&payload.admin_password)?;
    let pin_hash = hash_secret(&payload.admin_pin)?;
    let rec_hash = hash_secret(&recovery_key)?;

    tx.execute(
        "INSERT INTO users (business_id, full_name, username, password_hash, pin_hash, recovery_key_hash)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            business_id,
            payload.admin_full_name,
            payload.admin_username,
            pw_hash,
            pin_hash,
            rec_hash
        ],
    )?;
    let admin_user_id = tx.last_insert_rowid();

    // Assign OWNER + ADMIN roles to initial administrator
    tx.execute(
        "INSERT INTO user_roles (user_id, role_id)
         SELECT ?1, id FROM roles WHERE code IN ('OWNER', 'ADMIN')",
        [admin_user_id],
    )?;

    // Grant all permissions to OWNER & ADMIN roles
    tx.execute(
        "INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
         SELECT r.id, p.id FROM roles r, permissions p WHERE r.code IN ('OWNER', 'ADMIN')",
        [],
    )?;

    // Default Cash Register
    tx.execute(
        "INSERT INTO cash_registers (business_id, code, name) VALUES (?1, 'REG-01', 'Main Counter Register')",
        [business_id],
    )?;

    if payload.load_demo_data {
        tx.execute_batch(MIGRATION_003_DEMO_SQL)?;
    }

    tx.commit()?;

    Ok(InitBusinessResult {
        business_id,
        admin_user_id,
        offline_recovery_key: recovery_key,
    })
}

#[tauri::command]
pub fn login_password(
    state: State<'_, DbState>,
    username: String,
    password: String,
) -> AppResult<AuthSession> {
    let conn = state.conn.lock().map_err(|_| AppError::BusinessRule("DB lock poisoned".into()))?;
    authenticate_password(&conn, &username, &password)
}

#[tauri::command]
pub fn login_pin(
    state: State<'_, DbState>,
    username: String,
    pin: String,
) -> AppResult<AuthSession> {
    let conn = state.conn.lock().map_err(|_| AppError::BusinessRule("DB lock poisoned".into()))?;
    authenticate_pin(&conn, &username, &pin)
}

#[tauri::command]
pub fn recover_password_offline(
    state: State<'_, DbState>,
    username: String,
    recovery_key: String,
    new_password: String,
) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::BusinessRule("DB lock poisoned".into()))?;
    reset_password_with_recovery_key(&conn, &username, &recovery_key, &new_password)
}

#[tauri::command]
pub fn finalize_sale(
    state: State<'_, DbState>,
    payload: CreateSalePayload,
) -> AppResult<SaleReceiptSummary> {
    let mut conn = state.conn.lock().map_err(|_| AppError::BusinessRule("DB lock poisoned".into()))?;
    create_sale_transaction(&mut conn, &payload)
}

#[tauri::command]
pub fn switch_business_profile(
    state: State<'_, DbState>,
    business_id: i64,
    profile_code: String,
) -> AppResult<()> {
    let mut conn = state.conn.lock().map_err(|_| AppError::BusinessRule("DB lock poisoned".into()))?;
    let tx = conn.transaction()?;
    // Non-destructive switch: updates profile pointer without deleting any products, sales or ledgers
    tx.execute(
        "UPDATE businesses SET business_type = ?1, updated_at = datetime('now') WHERE id = ?2",
        params![profile_code, business_id],
    )?;
    tx.execute(
        "UPDATE business_profiles SET is_active = CASE WHEN code = ?1 THEN 1 ELSE 0 END",
        [&profile_code],
    )?;
    tx.commit()?;
    Ok(())
}

#[tauri::command]
pub fn get_profit_report(
    state: State<'_, DbState>,
    business_id: i64,
    from_date: String,
    to_date: String,
) -> AppResult<ProfitSummaryReport> {
    let conn = state.conn.lock().map_err(|_| AppError::BusinessRule("DB lock poisoned".into()))?;
    compute_profit_summary(&conn, business_id, &from_date, &to_date)
}

#[tauri::command]
pub fn create_backup(
    state: State<'_, DbState>,
    business_id: i64,
    user_id: Option<i64>,
    backup_type: String,
    custom_dir: Option<String>,
) -> AppResult<BackupSummary> {
    let conn = state.conn.lock().map_err(|_| AppError::BusinessRule("DB lock poisoned".into()))?;
    let target = custom_dir.as_deref().map(Path::new);
    create_verified_backup(&conn, &state.dirs, target, &backup_type, business_id, user_id)
}

#[tauri::command]
pub fn verify_backup_file(backup_path: String) -> AppResult<serde_json::Value> {
    validate_backup_archive(Path::new(&backup_path))
}

#[tauri::command]
pub fn get_printers() -> AppResult<Vec<PrinterDevice>> {
    list_installed_printers()
}
