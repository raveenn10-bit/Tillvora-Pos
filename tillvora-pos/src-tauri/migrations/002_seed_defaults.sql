-- =============================================================================
-- TILLVORA POS — Migration 002: Default Roles, Permissions, Units & 13 Business Profiles
-- =============================================================================

-- System Roles
INSERT OR IGNORE INTO roles (code, name, description, is_system) VALUES
('OWNER', 'Owner', 'Full unrestricted business ownership and financial control', 1),
('ADMIN', 'Administrator', 'System configuration, user management, backups and overrides', 1),
('MANAGER', 'Manager', 'Discounts, price overrides, returns, invoice revisions and reports', 1),
('CASHIER', 'Cashier', 'POS billing, shift operations and customer lookup', 1),
('INVENTORY_OFFICER', 'Inventory Officer', 'Stock receiving, adjustments, stock counts and barcode labels', 1),
('ACCOUNTANT', 'Accountant', 'Financial reports, expenses, customer/supplier ledgers and audits', 1);

-- Granular Permissions
INSERT OR IGNORE INTO permissions (code, module, description) VALUES
('pos.bill', 'POS', 'Create and finalize POS invoices'),
('pos.discount.line', 'POS', 'Apply line-item discounts'),
('pos.discount.invoice', 'POS', 'Apply invoice-level discounts'),
('pos.price_override', 'POS', 'Override selling price during billing'),
('pos.void_or_revise', 'POS', 'Edit or revise finalized invoices with audit trail'),
('pos.return', 'POS', 'Process sales returns and refunds'),
('pos.credit_sale', 'POS', 'Approve credit sales to customers'),
('inventory.manage', 'INVENTORY', 'Create and edit products, batches and serials'),
('inventory.adjust', 'INVENTORY', 'Record stock adjustments and stock counts'),
('purchases.manage', 'PURCHASES', 'Create purchase orders and goods received notes'),
('reports.financial', 'REPORTS', 'View gross profit, expenses and operating profit reports'),
('settings.manage', 'SETTINGS', 'Modify business profile, printers and templates'),
('backup.manage', 'BACKUP', 'Create and restore full system backups'),
('users.manage', 'SECURITY', 'Create users, roles and reset credentials');

-- Universal Measurement Units (7 dimensions)
INSERT OR IGNORE INTO units (code, name, symbol, dimension, is_base_unit, decimal_places, allow_fraction) VALUES
-- Count
('PCS', 'Piece', 'pcs', 'COUNT', 1, 0, 0),
('DOZ', 'Dozen', 'doz', 'COUNT', 0, 2, 1),
-- Weight (base: KG)
('KG', 'Kilogram', 'kg', 'WEIGHT', 1, 3, 1),
('G', 'Gram', 'g', 'WEIGHT', 0, 0, 1),
-- Volume (base: L)
('L', 'Litre', 'L', 'VOLUME', 1, 3, 1),
('ML', 'Millilitre', 'ml', 'VOLUME', 0, 0, 1),
-- Length (base: M)
('M', 'Metre', 'm', 'LENGTH', 1, 3, 1),
('CM', 'Centimetre', 'cm', 'LENGTH', 0, 1, 1),
('MM', 'Millimetre', 'mm', 'LENGTH', 0, 0, 1),
('FT', 'Foot', 'ft', 'LENGTH', 0, 3, 1),
('IN', 'Inch', 'in', 'LENGTH', 0, 2, 1),
-- Area (base: SQM)
('SQM', 'Square Metre', 'm²', 'AREA', 1, 3, 1),
('SQFT', 'Square Foot', 'sq.ft', 'AREA', 0, 3, 1),
-- Packaging
('PKT', 'Packet', 'pkt', 'PACKAGING', 0, 0, 0),
('BTL', 'Bottle', 'btl', 'PACKAGING', 0, 0, 0),
('BAG', 'Bag', 'bag', 'PACKAGING', 0, 0, 0),
('BOX', 'Box', 'box', 'PACKAGING', 0, 0, 0),
('CTN', 'Carton', 'ctn', 'PACKAGING', 0, 0, 0),
('ROLL', 'Roll', 'roll', 'PACKAGING', 0, 2, 1),
('BDL', 'Bundle', 'bdl', 'PACKAGING', 0, 0, 0),
('STRIP', 'Strip', 'strip', 'PACKAGING', 0, 0, 0),
('TAB', 'Tablet', 'tab', 'COUNT', 0, 0, 0),
-- Service
('PAGE', 'Page', 'pg', 'SERVICE', 1, 0, 0),
('JOB', 'Service Job', 'job', 'SERVICE', 1, 0, 0);

-- Standard Dimension-Safe Unit Conversions (factor_micro: 1_000_000 = 1.0)
-- Weight: 1 g = 0.001 kg (1_000 micro), 1 kg = 1000 g
INSERT OR IGNORE INTO unit_conversions (from_unit_id, to_unit_id, factor_micro)
SELECT u1.id, u2.id, 1000 FROM units u1, units u2 WHERE u1.code = 'G' AND u2.code = 'KG';
INSERT OR IGNORE INTO unit_conversions (from_unit_id, to_unit_id, factor_micro)
SELECT u1.id, u2.id, 1000000000 FROM units u1, units u2 WHERE u1.code = 'KG' AND u2.code = 'G';

-- Volume: 1 ml = 0.001 L (1_000 micro)
INSERT OR IGNORE INTO unit_conversions (from_unit_id, to_unit_id, factor_micro)
SELECT u1.id, u2.id, 1000 FROM units u1, units u2 WHERE u1.code = 'ML' AND u2.code = 'L';
INSERT OR IGNORE INTO unit_conversions (from_unit_id, to_unit_id, factor_micro)
SELECT u1.id, u2.id, 1000000000 FROM units u1, units u2 WHERE u1.code = 'L' AND u2.code = 'ML';

-- Length: 1 cm = 0.01 m, 1 mm = 0.001 m, 1 ft = 0.3048 m (304_800 micro), 1 in = 0.0254 m (25_400 micro)
INSERT OR IGNORE INTO unit_conversions (from_unit_id, to_unit_id, factor_micro)
SELECT u1.id, u2.id, 10000 FROM units u1, units u2 WHERE u1.code = 'CM' AND u2.code = 'M';
INSERT OR IGNORE INTO unit_conversions (from_unit_id, to_unit_id, factor_micro)
SELECT u1.id, u2.id, 1000 FROM units u1, units u2 WHERE u1.code = 'MM' AND u2.code = 'M';
INSERT OR IGNORE INTO unit_conversions (from_unit_id, to_unit_id, factor_micro)
SELECT u1.id, u2.id, 304800 FROM units u1, units u2 WHERE u1.code = 'FT' AND u2.code = 'M';
INSERT OR IGNORE INTO unit_conversions (from_unit_id, to_unit_id, factor_micro)
SELECT u1.id, u2.id, 25400 FROM units u1, units u2 WHERE u1.code = 'IN' AND u2.code = 'M';

-- Area: 1 sq.ft = 0.092903 m² (92_903 micro)
INSERT OR IGNORE INTO unit_conversions (from_unit_id, to_unit_id, factor_micro)
SELECT u1.id, u2.id, 92903 FROM units u1, units u2 WHERE u1.code = 'SQFT' AND u2.code = 'SQM';

-- Count: 1 dozen = 12 pcs
INSERT OR IGNORE INTO unit_conversions (from_unit_id, to_unit_id, factor_micro)
SELECT u1.id, u2.id, 12000000 FROM units u1, units u2 WHERE u1.code = 'DOZ' AND u2.code = 'PCS';

-- 13 Configurable Business Profiles
INSERT OR IGNORE INTO business_profiles (
    code, display_name, display_name_si, description,
    enabled_modules_json, dashboard_widgets_json, default_units_json,
    product_fields_json, billing_controls_json, pricing_modes_json,
    inventory_rules_json, report_types_json, service_billing_enabled,
    default_template_type, shortcuts_json
) VALUES
('GROCERY', 'Grocery Store', 'සිල්ලර වෙළඳසැල', 'Weighted items, bulk-to-gram sales, expiry alerts, promotions and customer credit',
 '["pos","inventory","purchases","customers","suppliers","shifts","reports","barcodes","backup"]',
 '["daily_sales","gross_profit","low_stock","expiring_soon","cash_summary"]',
 '["KG","G","L","ML","PCS","PKT","BTL","BAG","BOX","CTN","DOZ"]',
 '["barcode","weighted_barcode","batch","expiry","supplier_price"]',
 '{"allow_fractional":true,"weighted_scale":true,"free_issue":true,"mix_match":true}',
 '["RETAIL","WHOLESALE"]',
 '{"track_batches":true,"block_expired":false,"near_expiry_days":30}',
 '["daily_sales","gross_profit","category_profit","expiring","customer_credit"]', 0, 'THERMAL_80MM', '{}'),

('SUPERMARKET', 'Food City / Supermarket', 'සුපිරි වෙළඳසැල', 'High-volume checkout, multi-barcodes, loyalty points, bundles, shifts and shelf labels',
 '["pos","inventory","purchases","customers","suppliers","shifts","reports","barcodes","promotions","loyalty","backup"]',
 '["daily_sales","department_sales","cashier_shifts","loyalty_activity","expiring_soon"]',
 '["KG","G","L","ML","PCS","PKT","BTL","BOX","CTN","DOZ"]',
 '["multi_barcode","department","batch","expiry","mrp","shelf_label"]',
 '{"allow_fractional":true,"loyalty":true,"bogo":true,"bundles":true,"fast_scan":true}',
 '["RETAIL","WHOLESALE"]',
 '{"track_batches":true,"block_expired":true,"near_expiry_days":30}',
 '["department_sales","category_profit","cashier_performance","daily_reconciliation","expiring"]', 0, 'THERMAL_80MM', '{}'),

('HARDWARE', 'Hardware Store', 'දෘඩාංග වෙළඳසැල', 'Length/weight/area cuts, contractor accounts, quotations, delivery notes and wholesale',
 '["pos","inventory","purchases","customers","suppliers","quotations","delivery_notes","shifts","reports","barcodes","backup"]',
 '["daily_sales","contractor_credit","quotations_open","low_stock","gross_profit"]',
 '["PCS","M","CM","MM","FT","IN","SQFT","SQM","KG","G","L","ML","ROLL","BDL","BOX","BAG"]',
 '["manufacturer_code","dimensions","wholesale_box_split","contractor_pricing"]',
 '{"allow_fractional":true,"quotations":true,"delivery_notes":true,"partial_delivery":true}',
 '["RETAIL","WHOLESALE","CUSTOM"]',
 '{"track_batches":false,"allow_negative_with_warning":true}',
 '["daily_sales","contractor_statements","credit_aging","gross_profit","stock_valuation"]', 0, 'THERMAL_80MM', '{}'),

('PAINT_SHOP', 'Paint Shop', 'තීන්ත වෙළඳසැල', 'Brands, colour codes, finishes, tin splits (20L to 750ml), painter accounts and mixing',
 '["pos","inventory","purchases","customers","suppliers","quotations","shifts","reports","barcodes","backup"]',
 '["daily_sales","brand_sales","painter_credit","low_stock","gross_profit"]',
 '["L","ML","KG","G","PCS","BTL","BOX"]',
 '["brand","color_code","finish_type","series","tin_size","paint_mix"]',
 '{"allow_fractional":true,"paint_mix":true,"painter_discounts":true,"quotations":true}',
 '["RETAIL","WHOLESALE","CUSTOM"]',
 '{"track_batches":false,"component_deduction":true}',
 '["daily_sales","brand_profit","painter_statements","stock_valuation"]', 0, 'THERMAL_80MM', '{}'),

('BOOK_COMM', 'Book Shop & Communication Centre', 'පොත්හල සහ සන්නිවේදන මධ්‍යස්ථානය', 'Stationery + printing, photocopying, laminating and binding service billing on one invoice',
 '["pos","services","inventory","purchases","customers","suppliers","shifts","reports","barcodes","backup"]',
 '["daily_sales","service_vs_product","low_stock","cash_summary","gross_profit"]',
 '["PCS","PKT","BOX","DOZ","PAGE","JOB"]',
 '["isbn_or_code","author_publisher","paper_consumption"]',
 '{"allow_fractional":false,"service_billing":true,"mixed_invoice":true,"printing_calculator":true}',
 '["RETAIL","WHOLESALE","CUSTOM"]',
 '{"optional_service_stock_deduction":true}',
 '["daily_sales","service_revenue","product_profit","cash_reconciliation"]', 1, 'THERMAL_80MM', '{}'),

('PHARMACY', 'Pharmacy', 'ඔසුසල', 'Generic/brand medicines, FEFO batch selection, expiry quarantine and pharmacist controls',
 '["pos","inventory","purchases","customers","suppliers","shifts","reports","barcodes","backup"]',
 '["daily_sales","expiring_soon","quarantined_stock","low_stock","gross_profit"]',
 '["BOX","STRIP","TAB","BTL","PCS","ML"]',
 '["generic_name","brand","manufacturer","strength","dosage_form","batch","expiry","mrp","restricted"]',
 '{"fefo_auto":true,"block_expired_sale":true,"restricted_control":true,"prescription_ref":true}',
 '["RETAIL"]',
 '{"track_batches":true,"fefo":true,"block_expired":true,"near_expiry_days":90}',
 '["daily_sales","expiring_batches","batch_stock","supplier_returns","gross_profit"]', 0, 'THERMAL_80MM', '{}'),

('ELECTRONICS', 'Electronics & Mobile Shop', 'ඉලෙක්ට්‍රොනික වෙළඳසැල', 'Serial/IMEI inventory, warranty certificates, trade-ins and repair jobs',
 '["pos","inventory","serials","repairs","purchases","customers","suppliers","shifts","reports","barcodes","backup"]',
 '["daily_sales","active_repairs","warranty_claims","stock_valuation","gross_profit"]',
 '["PCS","BOX","M"]',
 '["serial_no","imei_no","warranty_months","accessories","trade_in"]',
 '{"require_serial":true,"warranty_print":true,"trade_in":true,"prevent_duplicate_serial":true}',
 '["RETAIL","WHOLESALE"]',
 '{"track_serials":true,"block_duplicate_serial":true}',
 '["daily_sales","serial_audit","warranty_log","repair_revenue","gross_profit"]', 1, 'A4', '{}'),

('WHOLESALE', 'Wholesale Distributor', 'තොග වෙළඳාම', 'Bulk cartons, tiered wholesale pricing, credit aging and A4 tax invoices',
 '["pos","inventory","purchases","customers","suppliers","quotations","delivery_notes","shifts","reports","barcodes","backup"]',
 '["daily_sales","credit_aging","customer_outstanding","supplier_outstanding","operating_profit"]',
 '["CTN","BOX","BAG","DOZ","KG","L","PCS"]',
 '["carton_size","tiered_pricing","credit_limit"]',
 '{"default_wholesale":true,"quotations":true,"delivery_notes":true}',
 '["WHOLESALE","RETAIL","CUSTOM"]',
 '{"track_batches":true}',
 '["daily_sales","credit_aging","customer_statements","supplier_statements","operating_profit"]', 0, 'A4', '{}'),

('FASHION', 'Fashion & Textiles', 'රෙදිපිළි සහ විලාසිතා', 'Size/colour variants, barcode hangtags, exchanges and seasonal discounts',
 '["pos","inventory","purchases","customers","suppliers","shifts","reports","barcodes","promotions","backup"]',
 '["daily_sales","best_sellers","slow_moving","returns_exchanges","gross_profit"]',
 '["PCS","M","YRD","DOZ","BOX"]',
 '["size","color","season","variant_sku"]',
 '{"exchanges":true,"tag_printing":true}',
 '["RETAIL","WHOLESALE"]',
 '{"track_variants":true}',
 '["daily_sales","category_profit","slow_moving","returns"]', 0, 'THERMAL_80MM', '{}'),

('AUTO_PARTS', 'Automotive Spare Parts', 'වාහන අමතර කොටස්', 'Part numbers, OEM/brand cross-refs, lubricants by litre and workshop credit',
 '["pos","inventory","purchases","customers","suppliers","quotations","shifts","reports","barcodes","backup"]',
 '["daily_sales","workshop_credit","low_stock","gross_profit"]',
 '["PCS","L","ML","M","BOX","SET"]',
 '["part_number","vehicle_compat","manufacturer_code","warranty_months"]',
 '{"allow_fractional":true,"quotations":true}',
 '["RETAIL","WHOLESALE","CUSTOM"]',
 '{"track_batches":false}',
 '["daily_sales","customer_outstanding","stock_valuation","gross_profit"]', 0, 'A5', '{}'),

('GENERAL_RETAIL', 'General Retail', 'සාමාන්‍ය වෙළඳසැල', 'Balanced everyday retail billing, inventory, customers and daily profit',
 '["pos","inventory","purchases","customers","suppliers","shifts","reports","barcodes","backup"]',
 '["daily_sales","gross_profit","low_stock","cash_summary"]',
 '["PCS","PKT","BOX","KG","G","L","ML"]',
 '["barcode","category","brand"]',
 '{"allow_fractional":true}',
 '["RETAIL","WHOLESALE"]',
 '{"track_batches":false}',
 '["daily_sales","gross_profit","stock_valuation","cash_reconciliation"]', 0, 'THERMAL_80MM', '{}'),

('CUSTOM', 'Custom Business', 'විශේෂිත ව්‍යාපාරය', 'Configure every module, unit and workflow individually',
 '["pos","services","inventory","purchases","customers","suppliers","quotations","delivery_notes","shifts","reports","barcodes","backup"]',
 '["daily_sales","gross_profit","low_stock","cash_summary"]',
 '["PCS","KG","G","L","ML","M","FT","BOX","PKT","JOB"]',
 '["barcode","category","brand","batch","serial_no"]',
 '{"allow_fractional":true,"service_billing":true,"quotations":true}',
 '["RETAIL","WHOLESALE","CUSTOM"]',
 '{"track_batches":false,"track_serials":false}',
 '["daily_sales","gross_profit","operating_profit","stock_valuation"]', 1, 'THERMAL_80MM', '{}');
