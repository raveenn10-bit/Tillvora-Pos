-- =============================================================================
-- TILLVORA POS — Migration 001: Complete Normalized Offline SQLite Schema
-- Money values are stored as exact integer minor units (*_cents: 100 = Rs. 1.00)
-- Quantities & conversion factors use exact integer micro-units (*_micro: 1_000_000 = 1.000000)
-- No floating-point columns are used for financial totals or inventory ledgers.
-- =============================================================================

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version         TEXT PRIMARY KEY,
    description     TEXT NOT NULL,
    checksum        TEXT NOT NULL,
    applied_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS businesses (
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,
    store_name              TEXT NOT NULL,
    registration_name       TEXT,
    business_type           TEXT NOT NULL,
    address                 TEXT,
    phone                   TEXT,
    email                   TEXT,
    logo_path               TEXT,
    currency_code           TEXT NOT NULL DEFAULT 'LKR',
    currency_symbol         TEXT NOT NULL DEFAULT 'Rs.',
    timezone                TEXT NOT NULL DEFAULT 'Asia/Colombo',
    tax_registration_no     TEXT,
    invoice_prefix          TEXT NOT NULL DEFAULT 'INV',
    invoice_start_number    INTEGER NOT NULL DEFAULT 1,
    date_format             TEXT NOT NULL DEFAULT 'DD-MMM-YYYY',
    time_format             TEXT NOT NULL DEFAULT 'hh:mm:ss A',
    language                TEXT NOT NULL DEFAULT 'en',
    is_demo                 INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
    created_at              TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS business_profiles (
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,
    code                    TEXT NOT NULL UNIQUE,
    display_name            TEXT NOT NULL,
    display_name_si         TEXT NOT NULL,
    description             TEXT NOT NULL,
    enabled_modules_json    TEXT NOT NULL,
    dashboard_widgets_json  TEXT NOT NULL,
    default_units_json      TEXT NOT NULL,
    product_fields_json     TEXT NOT NULL,
    billing_controls_json   TEXT NOT NULL,
    pricing_modes_json      TEXT NOT NULL,
    inventory_rules_json    TEXT NOT NULL,
    report_types_json       TEXT NOT NULL,
    service_billing_enabled INTEGER NOT NULL DEFAULT 0,
    default_template_type   TEXT NOT NULL DEFAULT 'thermal_80mm',
    shortcuts_json          TEXT NOT NULL,
    is_active               INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS feature_settings (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id     INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    feature_key     TEXT NOT NULL,
    is_enabled      INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
    config_json     TEXT,
    updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (business_id, feature_key)
);

CREATE TABLE IF NOT EXISTS roles (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    code            TEXT NOT NULL UNIQUE,
    name            TEXT NOT NULL,
    description     TEXT,
    is_system       INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS permissions (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    code            TEXT NOT NULL UNIQUE,
    module          TEXT NOT NULL,
    description     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
    role_id         INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id   INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS users (
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id             INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    full_name               TEXT NOT NULL,
    username                TEXT NOT NULL UNIQUE,
    password_hash           TEXT NOT NULL,
    pin_hash                TEXT,
    recovery_key_hash       TEXT,
    is_active               INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    failed_login_attempts   INTEGER NOT NULL DEFAULT 0,
    locked_until            TEXT,
    last_login_at           TEXT,
    created_at              TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_roles (
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id         INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS authentication_events (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id         INTEGER REFERENCES users(id) ON DELETE SET NULL,
    username        TEXT NOT NULL,
    event_type      TEXT NOT NULL CHECK (event_type IN (
        'LOGIN_PASSWORD', 'LOGIN_PIN', 'LOGIN_FAILED', 'LOCKOUT',
        'LOGOUT', 'USER_SWITCH', 'MANAGER_OVERRIDE', 'PASSWORD_RECOVERY'
    )),
    success         INTEGER NOT NULL CHECK (success IN (0, 1)),
    reason          TEXT,
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS customers (
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id             INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    customer_code           TEXT NOT NULL UNIQUE,
    full_name               TEXT NOT NULL,
    customer_type           TEXT NOT NULL DEFAULT 'RETAIL' CHECK (customer_type IN ('RETAIL', 'WHOLESALE', 'CONTRACTOR', 'PAINTER', 'SPECIAL')),
    phone                   TEXT,
    email                   TEXT,
    address                 TEXT,
    tax_no                  TEXT,
    credit_limit_cents      INTEGER NOT NULL DEFAULT 0,
    opening_balance_cents   INTEGER NOT NULL DEFAULT 0,
    current_balance_cents   INTEGER NOT NULL DEFAULT 0,
    custom_discount_bps     INTEGER NOT NULL DEFAULT 0,
    loyalty_points          INTEGER NOT NULL DEFAULT 0,
    is_active               INTEGER NOT NULL DEFAULT 1,
    created_at              TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS suppliers (
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id             INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    supplier_code           TEXT NOT NULL UNIQUE,
    name                    TEXT NOT NULL,
    contact_person          TEXT,
    phone                   TEXT,
    email                   TEXT,
    address                 TEXT,
    payment_terms_days      INTEGER NOT NULL DEFAULT 30,
    opening_balance_cents   INTEGER NOT NULL DEFAULT 0,
    current_balance_cents   INTEGER NOT NULL DEFAULT 0,
    is_active               INTEGER NOT NULL DEFAULT 1,
    created_at              TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS categories (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id     INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    parent_id       INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    name            TEXT NOT NULL,
    name_si         TEXT,
    department      TEXT,
    is_active       INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS brands (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id     INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    manufacturer    TEXT,
    is_active       INTEGER NOT NULL DEFAULT 1
);

-- Universal Measurement Unit Engine
CREATE TABLE IF NOT EXISTS units (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    code            TEXT NOT NULL UNIQUE,
    name            TEXT NOT NULL,
    symbol          TEXT NOT NULL,
    dimension       TEXT NOT NULL CHECK (dimension IN ('COUNT', 'WEIGHT', 'VOLUME', 'LENGTH', 'AREA', 'PACKAGING', 'SERVICE')),
    is_base_unit    INTEGER NOT NULL DEFAULT 0,
    decimal_places  INTEGER NOT NULL DEFAULT 3,
    allow_fraction  INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS unit_conversions (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    from_unit_id    INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    to_unit_id      INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    factor_micro    INTEGER NOT NULL CHECK (factor_micro > 0),
    UNIQUE (from_unit_id, to_unit_id)
);

CREATE TABLE IF NOT EXISTS products (
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id             INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    product_code            TEXT NOT NULL UNIQUE,
    manufacturer_code       TEXT,
    name                    TEXT NOT NULL,
    name_si                 TEXT,
    generic_name            TEXT,
    category_id             INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    brand_id                INTEGER REFERENCES brands(id) ON DELETE SET NULL,
    default_supplier_id     INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
    base_unit_id            INTEGER NOT NULL REFERENCES units(id),
    purchase_unit_id        INTEGER NOT NULL REFERENCES units(id),
    cost_per_base_cents     INTEGER NOT NULL DEFAULT 0,
    retail_price_cents      INTEGER NOT NULL DEFAULT 0,
    wholesale_price_cents   INTEGER NOT NULL DEFAULT 0,
    mrp_cents               INTEGER NOT NULL DEFAULT 0,
    tax_rate_bps            INTEGER NOT NULL DEFAULT 0,
    current_stock_micro     INTEGER NOT NULL DEFAULT 0,
    reorder_level_micro     INTEGER NOT NULL DEFAULT 0,
    allow_fractional_qty    INTEGER NOT NULL DEFAULT 0,
    track_batches           INTEGER NOT NULL DEFAULT 0,
    track_serials           INTEGER NOT NULL DEFAULT 0,
    is_restricted_sale      INTEGER NOT NULL DEFAULT 0,
    warranty_months         INTEGER NOT NULL DEFAULT 0,
    strength                TEXT,
    dosage_form             TEXT,
    paint_color_code        TEXT,
    paint_finish            TEXT,
    paint_series            TEXT,
    image_path              TEXT,
    is_active               INTEGER NOT NULL DEFAULT 1,
    created_at              TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS product_variants (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id          INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    variant_sku         TEXT NOT NULL UNIQUE,
    variant_name        TEXT NOT NULL,
    attributes_json     TEXT,
    price_delta_cents   INTEGER NOT NULL DEFAULT 0,
    stock_micro         INTEGER NOT NULL DEFAULT 0,
    is_active           INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS product_units (
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id              INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    unit_id                 INTEGER NOT NULL REFERENCES units(id),
    conversion_to_base_micro INTEGER NOT NULL CHECK (conversion_to_base_micro > 0),
    selling_price_cents     INTEGER NOT NULL DEFAULT 0,
    wholesale_price_cents   INTEGER NOT NULL DEFAULT 0,
    is_default_sale_unit    INTEGER NOT NULL DEFAULT 0,
    allow_fraction          INTEGER NOT NULL DEFAULT 1,
    UNIQUE (product_id, unit_id)
);

CREATE TABLE IF NOT EXISTS product_barcodes (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id      INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    unit_id         INTEGER REFERENCES units(id),
    barcode         TEXT NOT NULL UNIQUE,
    barcode_type    TEXT NOT NULL DEFAULT 'CODE128' CHECK (barcode_type IN ('CODE128', 'EAN13', 'WEIGHTED', 'INTERNAL')),
    is_primary      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS product_prices (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id          INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    unit_id             INTEGER REFERENCES units(id),
    customer_id         INTEGER REFERENCES customers(id) ON DELETE CASCADE,
    price_tier          TEXT NOT NULL DEFAULT 'RETAIL' CHECK (price_tier IN ('RETAIL', 'WHOLESALE', 'CUSTOMER', 'SCHEDULED')),
    price_cents         INTEGER NOT NULL,
    effective_from      TEXT,
    effective_to        TEXT,
    is_active           INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS product_batches (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id          INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    supplier_id         INTEGER REFERENCES suppliers(id),
    batch_number        TEXT NOT NULL,
    manufacture_date    TEXT,
    expiry_date         TEXT,
    cost_cents          INTEGER NOT NULL DEFAULT 0,
    selling_price_cents INTEGER NOT NULL DEFAULT 0,
    mrp_cents           INTEGER NOT NULL DEFAULT 0,
    qty_received_micro  INTEGER NOT NULL DEFAULT 0,
    qty_remaining_micro INTEGER NOT NULL DEFAULT 0,
    status              TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'QUARANTINED', 'EXPIRED', 'DEPLETED')),
    created_at          TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (product_id, batch_number)
);

CREATE TABLE IF NOT EXISTS serial_numbers (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id          INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    serial_no           TEXT NOT NULL UNIQUE,
    imei_no             TEXT UNIQUE,
    supplier_id         INTEGER REFERENCES suppliers(id),
    purchase_id         INTEGER,
    sale_id             INTEGER,
    warranty_months     INTEGER NOT NULL DEFAULT 0,
    warranty_expires_at TEXT,
    status              TEXT NOT NULL DEFAULT 'IN_STOCK' CHECK (status IN ('IN_STOCK', 'SOLD', 'RETURNED', 'WARRANTY_CLAIM', 'TRADE_IN')),
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Immutable Inventory Movement Ledger
CREATE TABLE IF NOT EXISTS stock_movements (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id         INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    product_id          INTEGER NOT NULL REFERENCES products(id),
    batch_id            INTEGER REFERENCES product_batches(id),
    serial_id           INTEGER REFERENCES serial_numbers(id),
    movement_type       TEXT NOT NULL CHECK (movement_type IN (
        'OPENING', 'PURCHASE', 'PURCHASE_RETURN', 'SALE', 'SALE_RETURN',
        'SALE_REVISION', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'DAMAGED',
        'EXPIRED_QUARANTINE', 'SERVICE_CONSUMPTION', 'PAINT_MIX'
    )),
    qty_delta_micro     INTEGER NOT NULL,
    balance_after_micro INTEGER NOT NULL,
    unit_cost_cents     INTEGER NOT NULL DEFAULT 0,
    reference_type      TEXT,
    reference_id        INTEGER,
    notes               TEXT,
    created_by          INTEGER REFERENCES users(id),
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stock_counts (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id         INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    count_code          TEXT NOT NULL UNIQUE,
    product_id          INTEGER NOT NULL REFERENCES products(id),
    system_qty_micro    INTEGER NOT NULL,
    counted_qty_micro   INTEGER NOT NULL,
    variance_micro      INTEGER NOT NULL,
    reason              TEXT,
    counted_by          INTEGER REFERENCES users(id),
    counted_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Purchasing
CREATE TABLE IF NOT EXISTS purchase_orders (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id         INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    po_number           TEXT NOT NULL UNIQUE,
    supplier_id         INTEGER NOT NULL REFERENCES suppliers(id),
    status              TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SENT', 'PARTIAL', 'RECEIVED', 'CANCELLED')),
    expected_date       TEXT,
    total_cents         INTEGER NOT NULL DEFAULT 0,
    notes               TEXT,
    created_by          INTEGER REFERENCES users(id),
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS purchases (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id         INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    grn_number          TEXT NOT NULL UNIQUE,
    po_id               INTEGER REFERENCES purchase_orders(id),
    supplier_id         INTEGER NOT NULL REFERENCES suppliers(id),
    supplier_invoice_no TEXT,
    purchase_date       TEXT NOT NULL,
    due_date            TEXT,
    subtotal_cents      INTEGER NOT NULL DEFAULT 0,
    discount_cents      INTEGER NOT NULL DEFAULT 0,
    tax_cents           INTEGER NOT NULL DEFAULT 0,
    total_cents         INTEGER NOT NULL DEFAULT 0,
    paid_cents          INTEGER NOT NULL DEFAULT 0,
    balance_cents       INTEGER NOT NULL DEFAULT 0,
    status              TEXT NOT NULL DEFAULT 'COMPLETED',
    created_by          INTEGER REFERENCES users(id),
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS purchase_items (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    purchase_id         INTEGER NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
    product_id          INTEGER NOT NULL REFERENCES products(id),
    unit_id             INTEGER NOT NULL REFERENCES units(id),
    batch_id            INTEGER REFERENCES product_batches(id),
    qty_micro           INTEGER NOT NULL,
    base_qty_micro      INTEGER NOT NULL,
    unit_cost_cents     INTEGER NOT NULL,
    line_total_cents    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS purchase_returns (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id         INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    return_number       TEXT NOT NULL UNIQUE,
    purchase_id         INTEGER REFERENCES purchases(id),
    supplier_id         INTEGER NOT NULL REFERENCES suppliers(id),
    product_id          INTEGER NOT NULL REFERENCES products(id),
    batch_id            INTEGER REFERENCES product_batches(id),
    qty_base_micro      INTEGER NOT NULL,
    refund_cents        INTEGER NOT NULL,
    reason              TEXT NOT NULL,
    created_by          INTEGER REFERENCES users(id),
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Non-stock Services & Printing Price Rules (Book Shop / Communication Centre)
CREATE TABLE IF NOT EXISTS services (
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id             INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    service_code            TEXT NOT NULL UNIQUE,
    name                    TEXT NOT NULL,
    name_si                 TEXT,
    category                TEXT NOT NULL,
    default_price_cents     INTEGER NOT NULL DEFAULT 0,
    consumes_product_id     INTEGER REFERENCES products(id),
    consume_qty_per_unit_micro INTEGER NOT NULL DEFAULT 0,
    allow_price_override    INTEGER NOT NULL DEFAULT 1,
    is_active               INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS service_price_rules (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    service_id          INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    paper_size          TEXT CHECK (paper_size IN ('A4', 'A3', 'LEGAL', 'LETTER', 'CUSTOM')),
    print_side          TEXT CHECK (print_side IN ('SINGLE', 'DOUBLE')),
    color_mode          TEXT CHECK (color_mode IN ('BW', 'COLOR')),
    min_qty             INTEGER NOT NULL DEFAULT 1,
    max_qty             INTEGER,
    customer_id         INTEGER REFERENCES customers(id) ON DELETE CASCADE,
    unit_price_cents    INTEGER NOT NULL,
    is_active           INTEGER NOT NULL DEFAULT 1
);

-- Cash Registers & Shifts
CREATE TABLE IF NOT EXISTS cash_registers (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id     INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    code            TEXT NOT NULL UNIQUE,
    name            TEXT NOT NULL,
    is_active       INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS cashier_shifts (
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id             INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    register_id             INTEGER NOT NULL REFERENCES cash_registers(id),
    cashier_id              INTEGER NOT NULL REFERENCES users(id),
    opened_at               TEXT NOT NULL DEFAULT (datetime('now')),
    closed_at               TEXT,
    opening_cash_cents      INTEGER NOT NULL DEFAULT 0,
    expected_cash_cents     INTEGER NOT NULL DEFAULT 0,
    actual_cash_cents       INTEGER,
    discrepancy_cents       INTEGER,
    denominations_json      TEXT,
    status                  TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
    notes                   TEXT
);

CREATE TABLE IF NOT EXISTS cash_movements (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    shift_id        INTEGER NOT NULL REFERENCES cashier_shifts(id) ON DELETE CASCADE,
    movement_type   TEXT NOT NULL CHECK (movement_type IN ('OPENING', 'SALE_CASH', 'CASH_IN', 'CASH_OUT', 'PETTY_CASH', 'REFUND', 'CLOSING')),
    amount_cents    INTEGER NOT NULL,
    description     TEXT,
    created_by      INTEGER REFERENCES users(id),
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Sales, Revisions, Payments, Returns, Held Bills, Quotations, Delivery Notes
CREATE TABLE IF NOT EXISTS sales (
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id             INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    invoice_number          TEXT NOT NULL UNIQUE,
    serial_seq              INTEGER NOT NULL,
    shift_id                INTEGER REFERENCES cashier_shifts(id),
    cashier_id              INTEGER NOT NULL REFERENCES users(id),
    customer_id             INTEGER REFERENCES customers(id),
    pricing_mode            TEXT NOT NULL DEFAULT 'RETAIL' CHECK (pricing_mode IN ('RETAIL', 'WHOLESALE', 'CUSTOM')),
    subtotal_cents          INTEGER NOT NULL DEFAULT 0,
    line_discount_cents     INTEGER NOT NULL DEFAULT 0,
    invoice_discount_cents  INTEGER NOT NULL DEFAULT 0,
    tax_cents               INTEGER NOT NULL DEFAULT 0,
    extra_charges_cents     INTEGER NOT NULL DEFAULT 0,
    net_total_cents         INTEGER NOT NULL DEFAULT 0,
    paid_cents              INTEGER NOT NULL DEFAULT 0,
    change_cents            INTEGER NOT NULL DEFAULT 0,
    credit_cents            INTEGER NOT NULL DEFAULT 0,
    status                  TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED', 'REVISED', 'PARTIALLY_RETURNED', 'RETURNED', 'VOIDED')),
    revision_no             INTEGER NOT NULL DEFAULT 0,
    print_count             INTEGER NOT NULL DEFAULT 0,
    notes                   TEXT,
    created_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sale_items (
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id                 INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    line_no                 INTEGER NOT NULL,
    item_kind               TEXT NOT NULL DEFAULT 'PRODUCT' CHECK (item_kind IN ('PRODUCT', 'SERVICE')),
    product_id              INTEGER REFERENCES products(id),
    service_id              INTEGER REFERENCES services(id),
    batch_id                INTEGER REFERENCES product_batches(id),
    serial_id               INTEGER REFERENCES serial_numbers(id),
    unit_id                 INTEGER REFERENCES units(id),
    description             TEXT NOT NULL,
    qty_micro               INTEGER NOT NULL,
    base_qty_micro          INTEGER NOT NULL,
    unit_cost_cents         INTEGER NOT NULL DEFAULT 0,
    unit_price_cents        INTEGER NOT NULL,
    discount_cents          INTEGER NOT NULL DEFAULT 0,
    tax_cents               INTEGER NOT NULL DEFAULT 0,
    line_total_cents        INTEGER NOT NULL,
    metadata_json           TEXT
);

CREATE TABLE IF NOT EXISTS sale_revisions (
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id                 INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    revision_no             INTEGER NOT NULL,
    original_snapshot_json  TEXT NOT NULL,
    updated_snapshot_json   TEXT NOT NULL,
    reason                  TEXT NOT NULL,
    edited_by               INTEGER NOT NULL REFERENCES users(id),
    approved_by             INTEGER REFERENCES users(id),
    edited_at               TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sale_payments (
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id                 INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    payment_method          TEXT NOT NULL CHECK (payment_method IN ('CASH', 'CREDIT', 'CARD_RECORDED', 'BANK_TRANSFER', 'QR_RECORDED', 'ADVANCE', 'LOYALTY')),
    amount_cents            INTEGER NOT NULL,
    reference_no            TEXT,
    is_externally_recorded  INTEGER NOT NULL DEFAULT 0,
    created_at              TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sales_returns (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id         INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    return_number       TEXT NOT NULL UNIQUE,
    original_sale_id    INTEGER NOT NULL REFERENCES sales(id),
    customer_id         INTEGER REFERENCES customers(id),
    refund_total_cents  INTEGER NOT NULL,
    refund_method       TEXT NOT NULL CHECK (refund_method IN ('CASH', 'CREDIT_NOTE', 'EXCHANGE')),
    reason              TEXT NOT NULL,
    processed_by        INTEGER NOT NULL REFERENCES users(id),
    approved_by         INTEGER REFERENCES users(id),
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS return_items (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    sales_return_id     INTEGER NOT NULL REFERENCES sales_returns(id) ON DELETE CASCADE,
    sale_item_id        INTEGER NOT NULL REFERENCES sale_items(id),
    product_id          INTEGER REFERENCES products(id),
    batch_id            INTEGER REFERENCES product_batches(id),
    serial_id           INTEGER REFERENCES serial_numbers(id),
    qty_returned_micro  INTEGER NOT NULL,
    base_qty_micro      INTEGER NOT NULL,
    refund_cents        INTEGER NOT NULL,
    restock_condition   TEXT NOT NULL DEFAULT 'GOOD' CHECK (restock_condition IN ('GOOD', 'DAMAGED', 'EXPIRED'))
);

CREATE TABLE IF NOT EXISTS held_invoices (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id     INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    hold_label      TEXT NOT NULL,
    cashier_id      INTEGER NOT NULL REFERENCES users(id),
    customer_id     INTEGER REFERENCES customers(id),
    payload_json    TEXT NOT NULL,
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS quotations (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id     INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    quote_number    TEXT NOT NULL UNIQUE,
    customer_id     INTEGER REFERENCES customers(id),
    valid_until     TEXT,
    subtotal_cents  INTEGER NOT NULL DEFAULT 0,
    discount_cents  INTEGER NOT NULL DEFAULT 0,
    total_cents     INTEGER NOT NULL DEFAULT 0,
    status          TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CONVERTED', 'EXPIRED', 'CANCELLED')),
    notes           TEXT,
    created_by      INTEGER REFERENCES users(id),
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS quotation_items (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    quotation_id        INTEGER NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
    product_id          INTEGER REFERENCES products(id),
    service_id          INTEGER REFERENCES services(id),
    unit_id             INTEGER REFERENCES units(id),
    description         TEXT NOT NULL,
    qty_micro           INTEGER NOT NULL,
    unit_price_cents    INTEGER NOT NULL,
    line_total_cents    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS delivery_notes (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id         INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    dn_number           TEXT NOT NULL UNIQUE,
    sale_id             INTEGER REFERENCES sales(id),
    customer_id         INTEGER REFERENCES customers(id),
    delivery_address    TEXT,
    items_json          TEXT NOT NULL,
    is_partial          INTEGER NOT NULL DEFAULT 0,
    status              TEXT NOT NULL DEFAULT 'DISPATCHED' CHECK (status IN ('PENDING', 'DISPATCHED', 'DELIVERED')),
    created_by          INTEGER REFERENCES users(id),
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Customer & Supplier Ledgers
CREATE TABLE IF NOT EXISTS customer_ledger (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id         INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    customer_id         INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    entry_type          TEXT NOT NULL CHECK (entry_type IN ('OPENING', 'CREDIT_SALE', 'PAYMENT_RECEIPT', 'RETURN_CREDIT', 'ADJUSTMENT')),
    debit_cents         INTEGER NOT NULL DEFAULT 0,
    credit_cents        INTEGER NOT NULL DEFAULT 0,
    balance_after_cents INTEGER NOT NULL,
    reference_type      TEXT,
    reference_id        INTEGER,
    notes               TEXT,
    created_by          INTEGER REFERENCES users(id),
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS supplier_ledger (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id         INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    supplier_id         INTEGER NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
    entry_type          TEXT NOT NULL CHECK (entry_type IN ('OPENING', 'PURCHASE', 'PAYMENT', 'RETURN', 'ADJUSTMENT')),
    debit_cents         INTEGER NOT NULL DEFAULT 0,
    credit_cents        INTEGER NOT NULL DEFAULT 0,
    balance_after_cents INTEGER NOT NULL,
    reference_type      TEXT,
    reference_id        INTEGER,
    notes               TEXT,
    created_by          INTEGER REFERENCES users(id),
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Loyalty, Promotions, Expenses, Other Incomes
CREATE TABLE IF NOT EXISTS loyalty_transactions (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id         INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    sale_id             INTEGER REFERENCES sales(id),
    points_delta        INTEGER NOT NULL,
    balance_after       INTEGER NOT NULL,
    notes               TEXT,
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS promotions (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id         INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    name                TEXT NOT NULL,
    promo_type          TEXT NOT NULL CHECK (promo_type IN ('PERCENT', 'FIXED', 'BOGO', 'FREE_ISSUE', 'MIX_MATCH', 'BUNDLE')),
    rules_json          TEXT NOT NULL,
    starts_at           TEXT,
    ends_at             TEXT,
    is_active           INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS expenses (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id     INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    shift_id        INTEGER REFERENCES cashier_shifts(id),
    category        TEXT NOT NULL,
    description     TEXT NOT NULL,
    amount_cents    INTEGER NOT NULL,
    payment_method  TEXT NOT NULL DEFAULT 'CASH',
    expense_date    TEXT NOT NULL,
    created_by      INTEGER REFERENCES users(id),
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS incomes (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id     INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    shift_id        INTEGER REFERENCES cashier_shifts(id),
    category        TEXT NOT NULL,
    description     TEXT NOT NULL,
    amount_cents    INTEGER NOT NULL,
    income_date     TEXT NOT NULL,
    created_by      INTEGER REFERENCES users(id),
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Business-Specific Extension Tables (Paint Shop, Electronics Repairs, Pharmacy Records)
CREATE TABLE IF NOT EXISTS paint_mix_records (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id         INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    sale_id             INTEGER REFERENCES sales(id),
    base_product_id     INTEGER NOT NULL REFERENCES products(id),
    color_code          TEXT NOT NULL,
    finish_type         TEXT,
    volume_ml_micro     INTEGER NOT NULL,
    components_json     TEXT NOT NULL,
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS repair_jobs (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id         INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    job_number          TEXT NOT NULL UNIQUE,
    customer_id         INTEGER REFERENCES customers(id),
    device_model        TEXT NOT NULL,
    serial_or_imei      TEXT,
    issue_description   TEXT NOT NULL,
    estimated_cents     INTEGER NOT NULL DEFAULT 0,
    status              TEXT NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED', 'IN_PROGRESS', 'READY', 'DELIVERED', 'CANCELLED')),
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS prescription_records (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id         INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    sale_id             INTEGER REFERENCES sales(id),
    patient_ref         TEXT NOT NULL,
    prescriber_name     TEXT,
    dispensed_by        INTEGER REFERENCES users(id),
    notes_encrypted     TEXT,
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Printing Templates, Settings, Backups, Audit Logs
CREATE TABLE IF NOT EXISTS invoice_templates (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id     INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    paper_format    TEXT NOT NULL CHECK (paper_format IN ('THERMAL_58MM', 'THERMAL_80MM', 'A4', 'A5')),
    config_json     TEXT NOT NULL,
    is_default      INTEGER NOT NULL DEFAULT 0,
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS barcode_templates (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id     INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    columns         INTEGER NOT NULL DEFAULT 3 CHECK (columns IN (1, 2, 3)),
    width_mm        INTEGER NOT NULL DEFAULT 33,
    height_mm       INTEGER NOT NULL DEFAULT 21,
    gap_h_mm        INTEGER NOT NULL DEFAULT 2,
    gap_v_mm        INTEGER NOT NULL DEFAULT 2,
    config_json     TEXT NOT NULL,
    is_default      INTEGER NOT NULL DEFAULT 0,
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS printer_settings (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id     INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    role            TEXT NOT NULL CHECK (role IN ('RECEIPT', 'BARCODE', 'A4')),
    printer_name    TEXT NOT NULL,
    paper_size      TEXT NOT NULL,
    copies          INTEGER NOT NULL DEFAULT 1,
    auto_print      INTEGER NOT NULL DEFAULT 0,
    updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (business_id, role)
);

CREATE TABLE IF NOT EXISTS backup_history (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id         INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    backup_path         TEXT NOT NULL,
    backup_type         TEXT NOT NULL CHECK (backup_type IN ('MANUAL', 'SCHEDULED', 'AUTO_EXIT', 'PRE_UPDATE', 'PRE_RESTORE_SAFETY')),
    file_size_bytes     INTEGER NOT NULL,
    sha256_checksum     TEXT NOT NULL,
    schema_version      TEXT NOT NULL,
    is_encrypted        INTEGER NOT NULL DEFAULT 0,
    status              TEXT NOT NULL CHECK (status IN ('VERIFIED', 'FAILED')),
    created_by          INTEGER REFERENCES users(id),
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id     INTEGER REFERENCES businesses(id) ON DELETE CASCADE,
    user_id         INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action          TEXT NOT NULL,
    entity_type     TEXT NOT NULL,
    entity_id       TEXT,
    before_json     TEXT,
    after_json      TEXT,
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS application_settings (
    key             TEXT PRIMARY KEY,
    value           TEXT NOT NULL,
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Performance Indexes for High-Volume Retail & Instant Barcode Lookup
CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);
CREATE INDEX IF NOT EXISTS idx_products_code ON products(product_code);
CREATE INDEX IF NOT EXISTS idx_product_barcodes_code ON product_barcodes(barcode);
CREATE INDEX IF NOT EXISTS idx_product_batches_fefo ON product_batches(product_id, status, expiry_date);
CREATE INDEX IF NOT EXISTS idx_serial_numbers_lookup ON serial_numbers(product_id, status, serial_no);
CREATE INDEX IF NOT EXISTS idx_sales_created ON sales(business_id, created_at);
CREATE INDEX IF NOT EXISTS idx_sales_invoice ON sales(invoice_number);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_prod ON stock_movements(product_id, created_at);
CREATE INDEX IF NOT EXISTS idx_customer_ledger_cust ON customer_ledger(customer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_supplier_ledger_supp ON supplier_ledger(supplier_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_time ON audit_logs(created_at);
