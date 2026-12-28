-- =============================================================================
-- TILLVORA POS — Migration 004: financial integrity, authorisation and operations
-- Forward-only. Applied inside one transaction by db::run_migrations.
-- (003 is the optional demonstration data set and is never applied automatically.)
-- =============================================================================

-- Idempotent submission, corrections and tax mode ------------------------------------
ALTER TABLE sales ADD COLUMN client_request_id TEXT;
ALTER TABLE sales ADD COLUMN request_hash TEXT;
ALTER TABLE sales ADD COLUMN tax_inclusive INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN replaces_sale_id INTEGER REFERENCES sales(id);
ALTER TABLE sales ADD COLUMN replaced_by_sale_id INTEGER REFERENCES sales(id);
ALTER TABLE sales ADD COLUMN closed_reason TEXT;
ALTER TABLE sales ADD COLUMN closed_at TEXT;
ALTER TABLE sales ADD COLUMN loyalty_earned INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX idx_sales_client_request ON sales(business_id, client_request_id) WHERE client_request_id IS NOT NULL;
CREATE UNIQUE INDEX idx_sales_serial_seq ON sales(business_id, serial_seq);

ALTER TABLE sale_items ADD COLUMN variant_id INTEGER REFERENCES product_variants(id);
ALTER TABLE sale_items ADD COLUMN price_basis TEXT NOT NULL DEFAULT 'UNIT';
ALTER TABLE sale_items ADD COLUMN basis_price_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sale_items ADD COLUMN alloc_discount_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sale_items ADD COLUMN cost_total_cents INTEGER NOT NULL DEFAULT 0;

-- Backfill rows written by v1.0.0 before the immutability triggers exist
UPDATE sale_items SET basis_price_cents = unit_price_cents,
    cost_total_cents = CASE WHEN item_kind = 'PRODUCT' THEN (base_qty_micro * unit_cost_cents + 500000) / 1000000 ELSE 0 END;
UPDATE sale_items SET alloc_discount_cents = COALESCE((
    SELECT s.invoice_discount_cents * sale_items.line_total_cents /
           NULLIF((SELECT SUM(x.line_total_cents) FROM sale_items x WHERE x.sale_id = s.id), 0)
    FROM sales s WHERE s.id = sale_items.sale_id), 0);
UPDATE sale_items SET alloc_discount_cents = alloc_discount_cents + (
    SELECT s.invoice_discount_cents - (SELECT SUM(x.alloc_discount_cents) FROM sale_items x WHERE x.sale_id = s.id)
    FROM sales s WHERE s.id = sale_items.sale_id)
WHERE id IN (SELECT id FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY sale_id ORDER BY line_total_cents DESC, id) AS rn FROM sale_items) WHERE rn = 1);

ALTER TABLE sale_payments ADD COLUMN tendered_cents INTEGER;
ALTER TABLE sales_returns ADD COLUMN client_request_id TEXT;
ALTER TABLE sales_returns ADD COLUMN tax_cents INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX idx_returns_client_request ON sales_returns(business_id, client_request_id) WHERE client_request_id IS NOT NULL;
ALTER TABLE return_items ADD COLUMN tax_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE return_items ADD COLUMN cost_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE purchases ADD COLUMN client_request_id TEXT;
CREATE UNIQUE INDEX idx_purchases_client_request ON purchases(business_id, client_request_id) WHERE client_request_id IS NOT NULL;
ALTER TABLE held_invoices ADD COLUMN kind TEXT NOT NULL DEFAULT 'HOLD' CHECK (kind IN ('HOLD', 'DRAFT'));
ALTER TABLE repair_jobs ADD COLUMN notes TEXT;
ALTER TABLE repair_jobs ADD COLUMN updated_at TEXT;
ALTER TABLE quotations ADD COLUMN sale_id INTEGER REFERENCES sales(id);
ALTER TABLE quotation_items ADD COLUMN variant_id INTEGER REFERENCES product_variants(id);

-- One sold line may draw from several batches (FEFO)
CREATE TABLE sale_item_batches (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_item_id    INTEGER NOT NULL REFERENCES sale_items(id),
    batch_id        INTEGER NOT NULL REFERENCES product_batches(id),
    base_qty_micro  INTEGER NOT NULL CHECK (base_qty_micro > 0),
    cost_cents      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_sale_item_batches_item ON sale_item_batches(sale_item_id);
INSERT INTO sale_item_batches (sale_item_id, batch_id, base_qty_micro, cost_cents)
    SELECT id, batch_id, base_qty_micro, cost_total_cents FROM sale_items WHERE batch_id IS NOT NULL AND base_qty_micro > 0;

-- Stock consumed by a service line (e.g. paper), so that a void can put it back exactly
CREATE TABLE sale_item_consumptions (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_item_id    INTEGER NOT NULL REFERENCES sale_items(id),
    product_id      INTEGER NOT NULL REFERENCES products(id),
    base_qty_micro  INTEGER NOT NULL CHECK (base_qty_micro > 0),
    cost_cents      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE purchase_order_items (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    po_id               INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
    product_id          INTEGER NOT NULL REFERENCES products(id),
    unit_id             INTEGER NOT NULL REFERENCES units(id),
    qty_micro           INTEGER NOT NULL CHECK (qty_micro > 0),
    received_base_micro INTEGER NOT NULL DEFAULT 0,
    base_qty_micro      INTEGER NOT NULL CHECK (base_qty_micro > 0),
    unit_cost_cents     INTEGER NOT NULL DEFAULT 0 CHECK (unit_cost_cents >= 0)
);

CREATE INDEX idx_sales_customer ON sales(customer_id);
CREATE INDEX idx_returns_sale ON sales_returns(original_sale_id);
CREATE INDEX idx_return_items_item ON return_items(sale_item_id);
CREATE INDEX idx_expenses_date ON expenses(business_id, expense_date);

-- Units referenced by profiles but missing from 002
INSERT OR IGNORE INTO units (code, name, symbol, dimension, is_base_unit, decimal_places, allow_fraction) VALUES
('YRD', 'Yard', 'yd', 'LENGTH', 0, 3, 1),
('SET', 'Set', 'set', 'PACKAGING', 0, 0, 0),
('TIN', 'Tin', 'tin', 'PACKAGING', 0, 0, 0);
INSERT OR IGNORE INTO unit_conversions (from_unit_id, to_unit_id, factor_micro)
SELECT a.id, b.id, 914400 FROM units a, units b WHERE a.code = 'YRD' AND b.code = 'M';

-- Standalone Communication Centre profile (13 selectable profiles)
INSERT OR IGNORE INTO business_profiles (code, display_name, display_name_si, description,
    enabled_modules_json, dashboard_widgets_json, default_units_json, product_fields_json, billing_controls_json,
    pricing_modes_json, inventory_rules_json, report_types_json, service_billing_enabled, default_template_type, shortcuts_json)
SELECT 'COMMUNICATION', 'Communication Centre', 'සන්නිවේදන මධ්‍යස්ථානය',
    'Printing, photocopying, scanning, laminating, binding and typing with paper stock',
    enabled_modules_json, dashboard_widgets_json, default_units_json, product_fields_json, billing_controls_json,
    pricing_modes_json, inventory_rules_json, report_types_json, 1, default_template_type, shortcuts_json
FROM business_profiles WHERE code = 'BOOK_COMM';

-- Permissions used by command-level authorisation -------------------------------------
INSERT OR IGNORE INTO permissions (code, module, description) VALUES
('sales.view', 'POS', 'Search and reprint saved invoices'),
('pos.credit_override', 'POS', 'Approve credit beyond the customer limit'),
('pos.restricted_sale', 'POS', 'Sell restricted products with a recorded reference'),
('inventory.view', 'INVENTORY', 'View products, prices and stock'),
('customers.view', 'PARTIES', 'Look up customers'),
('customers.manage', 'PARTIES', 'Create customers and record receipts'),
('suppliers.manage', 'PARTIES', 'Create suppliers and record payments'),
('shift.manage', 'CASH', 'Open and close own cashier shift'),
('expenses.manage', 'CASH', 'Record expenses and other income'),
('quotes.manage', 'POS', 'Create quotations and delivery notes'),
('repairs.manage', 'POS', 'Manage repair jobs');

INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p WHERE r.code IN ('OWNER', 'ADMIN');
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p WHERE r.code = 'MANAGER'
  AND p.code NOT IN ('users.manage', 'settings.manage');
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p WHERE r.code = 'CASHIER'
  AND p.code IN ('pos.bill', 'pos.credit_sale', 'sales.view', 'inventory.view', 'customers.view', 'shift.manage', 'quotes.manage', 'repairs.manage');
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p WHERE r.code = 'INVENTORY_OFFICER'
  AND p.code IN ('inventory.view', 'inventory.manage', 'inventory.adjust', 'purchases.manage', 'suppliers.manage');
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p WHERE r.code = 'ACCOUNTANT'
  AND p.code IN ('reports.financial', 'expenses.manage', 'customers.view', 'customers.manage', 'suppliers.manage', 'sales.view', 'inventory.view');

-- Stock can never be driven below zero ------------------------------------------------
CREATE TRIGGER trg_products_nonneg BEFORE UPDATE OF current_stock_micro ON products
WHEN NEW.current_stock_micro < 0 AND NEW.current_stock_micro < OLD.current_stock_micro
BEGIN SELECT RAISE(ABORT, 'Insufficient stock'); END;
CREATE TRIGGER trg_products_nonneg_ins BEFORE INSERT ON products WHEN NEW.current_stock_micro < 0
BEGIN SELECT RAISE(ABORT, 'Insufficient stock'); END;
CREATE TRIGGER trg_batches_nonneg BEFORE UPDATE OF qty_remaining_micro ON product_batches
WHEN NEW.qty_remaining_micro < 0 AND NEW.qty_remaining_micro < OLD.qty_remaining_micro
BEGIN SELECT RAISE(ABORT, 'Insufficient batch stock'); END;
CREATE TRIGGER trg_batches_nonneg_ins BEFORE INSERT ON product_batches WHEN NEW.qty_remaining_micro < 0
BEGIN SELECT RAISE(ABORT, 'Insufficient batch stock'); END;
CREATE TRIGGER trg_variants_nonneg BEFORE UPDATE OF stock_micro ON product_variants
WHEN NEW.stock_micro < 0 AND NEW.stock_micro < OLD.stock_micro
BEGIN SELECT RAISE(ABORT, 'Insufficient variant stock'); END;

-- Append-only ledgers: corrections are new rows, never edits --------------------------
CREATE TRIGGER trg_sm_no_upd BEFORE UPDATE ON stock_movements BEGIN SELECT RAISE(ABORT, 'Ledger is append-only'); END;
CREATE TRIGGER trg_sm_no_del BEFORE DELETE ON stock_movements BEGIN SELECT RAISE(ABORT, 'Ledger is append-only'); END;
CREATE TRIGGER trg_cl_no_upd BEFORE UPDATE ON customer_ledger BEGIN SELECT RAISE(ABORT, 'Ledger is append-only'); END;
CREATE TRIGGER trg_cl_no_del BEFORE DELETE ON customer_ledger BEGIN SELECT RAISE(ABORT, 'Ledger is append-only'); END;
CREATE TRIGGER trg_sl_no_upd BEFORE UPDATE ON supplier_ledger BEGIN SELECT RAISE(ABORT, 'Ledger is append-only'); END;
CREATE TRIGGER trg_sl_no_del BEFORE DELETE ON supplier_ledger BEGIN SELECT RAISE(ABORT, 'Ledger is append-only'); END;
CREATE TRIGGER trg_cm_no_upd BEFORE UPDATE ON cash_movements BEGIN SELECT RAISE(ABORT, 'Ledger is append-only'); END;
CREATE TRIGGER trg_cm_no_del BEFORE DELETE ON cash_movements BEGIN SELECT RAISE(ABORT, 'Ledger is append-only'); END;
CREATE TRIGGER trg_al_no_upd BEFORE UPDATE ON audit_logs BEGIN SELECT RAISE(ABORT, 'Audit log is append-only'); END;
CREATE TRIGGER trg_al_no_del BEFORE DELETE ON audit_logs BEGIN SELECT RAISE(ABORT, 'Audit log is append-only'); END;
CREATE TRIGGER trg_sr_no_upd BEFORE UPDATE ON sale_revisions BEGIN SELECT RAISE(ABORT, 'Revision history is append-only'); END;
CREATE TRIGGER trg_sr_no_del BEFORE DELETE ON sale_revisions BEGIN SELECT RAISE(ABORT, 'Revision history is append-only'); END;
CREATE TRIGGER trg_si_no_upd BEFORE UPDATE ON sale_items BEGIN SELECT RAISE(ABORT, 'Saved invoice lines cannot be edited'); END;
CREATE TRIGGER trg_si_no_del BEFORE DELETE ON sale_items BEGIN SELECT RAISE(ABORT, 'Saved invoice lines cannot be deleted'); END;
CREATE TRIGGER trg_sp_no_upd BEFORE UPDATE ON sale_payments BEGIN SELECT RAISE(ABORT, 'Saved payments cannot be edited'); END;
CREATE TRIGGER trg_sp_no_del BEFORE DELETE ON sale_payments BEGIN SELECT RAISE(ABORT, 'Saved payments cannot be deleted'); END;
CREATE TRIGGER trg_sales_no_del BEFORE DELETE ON sales BEGIN SELECT RAISE(ABORT, 'Saved invoices cannot be deleted'); END;
CREATE TRIGGER trg_sales_money_locked BEFORE UPDATE ON sales
WHEN NEW.net_total_cents <> OLD.net_total_cents OR NEW.tax_cents <> OLD.tax_cents OR NEW.paid_cents <> OLD.paid_cents
  OR NEW.credit_cents <> OLD.credit_cents OR NEW.invoice_number <> OLD.invoice_number OR NEW.created_at <> OLD.created_at
BEGIN SELECT RAISE(ABORT, 'Saved invoice amounts cannot be edited'); END;
