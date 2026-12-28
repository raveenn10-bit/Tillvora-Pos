use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InitBusinessPayload {
    pub store_name: String,
    pub registration_name: Option<String>,
    pub business_type: String,
    pub address: Option<String>,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub currency_code: String,
    pub timezone: String,
    pub tax_registration_no: Option<String>,
    pub invoice_prefix: String,
    pub invoice_start_number: i64,
    pub language: String,
    pub admin_full_name: String,
    pub admin_username: String,
    pub admin_password: String,
    pub admin_pin: String,
    pub enabled_features: Vec<String>,
    pub load_demo_data: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InitBusinessResult {
    pub business_id: i64,
    pub admin_user_id: i64,
    pub offline_recovery_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuthSession {
    pub user_id: i64,
    pub business_id: i64,
    pub full_name: String,
    pub username: String,
    pub roles: Vec<String>,
    pub permissions: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SaleLineInput {
    pub item_kind: String, // "PRODUCT" or "SERVICE"
    pub product_id: Option<i64>,
    pub service_id: Option<i64>,
    pub batch_id: Option<i64>,
    pub serial_id: Option<i64>,
    pub unit_id: Option<i64>,
    pub description: String,
    /// Exact integer micro-units (1_000_000 = 1.000000)
    pub qty_micro: i64,
    /// Exact integer cents (100 = Rs. 1.00)
    pub unit_price_cents: i64,
    pub discount_cents: i64,
    pub tax_cents: i64,
    pub metadata_json: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaymentLineInput {
    pub payment_method: String,
    pub amount_cents: i64,
    pub reference_no: Option<String>,
    pub is_externally_recorded: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateSalePayload {
    pub business_id: i64,
    pub shift_id: Option<i64>,
    pub cashier_id: i64,
    pub customer_id: Option<i64>,
    pub pricing_mode: String,
    pub invoice_discount_cents: i64,
    pub extra_charges_cents: i64,
    pub items: Vec<SaleLineInput>,
    pub payments: Vec<PaymentLineInput>,
    pub notes: Option<String>,
    pub allow_credit_override: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SaleReceiptSummary {
    pub sale_id: i64,
    pub invoice_number: String,
    pub serial_seq: i64,
    pub subtotal_cents: i64,
    pub line_discount_cents: i64,
    pub invoice_discount_cents: i64,
    pub tax_cents: i64,
    pub net_total_cents: i64,
    pub paid_cents: i64,
    pub change_cents: i64,
    pub credit_cents: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupSummary {
    pub backup_path: String,
    pub file_size_bytes: u64,
    pub sha256_checksum: String,
    pub schema_version: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProfitSummaryReport {
    pub total_sales_cents: i64,
    pub total_returns_cents: i64,
    pub net_sales_cents: i64,
    pub cogs_cents: i64,
    pub gross_profit_cents: i64,
    pub recorded_expenses_cents: i64,
    pub other_income_cents: i64,
    pub operating_profit_cents: i64,
    pub invoice_count: i64,
}
