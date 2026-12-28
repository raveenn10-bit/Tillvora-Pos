-- =============================================================================
-- TILLVORA POS — Optional Demonstration Data (Isolated from real customer records)
-- Loaded ONLY if the user explicitly opts to explore sample demo products/services.
-- =============================================================================

-- Sample Categories
INSERT OR IGNORE INTO categories (id, business_id, name, name_si, department) VALUES
(1, 1, 'Grains & Groceries', 'ධාන්‍ය සහ සිල්ලර', 'Grocery'),
(2, 1, 'Hardware & Electrical', 'දෘඩාංග සහ විදුලි', 'Hardware'),
(3, 1, 'Paints & Coatings', 'තීන්ත වර්ග', 'Paint'),
(4, 1, 'Books & Stationery', 'පොත් සහ ලිපිද්‍රව්‍ය', 'Stationery'),
(5, 1, 'Pharmacy & OTC', 'ඖෂධ', 'Pharmacy'),
(6, 1, 'Electronics & Devices', 'ඉලෙක්ට්‍රොනික', 'Electronics');

-- Sample Suppliers
INSERT OR IGNORE INTO suppliers (id, business_id, supplier_code, name, phone, payment_terms_days) VALUES
(1, 1, 'SUP-001', 'Lanka Wholesale Traders', '011-2345678', 30),
(2, 1, 'SUP-002', 'Ceylon Hardware & Cables Ltd', '011-2987654', 45),
(3, 1, 'SUP-003', 'Island Pharma Distributors', '011-2445566', 30);

-- Sample Customers
INSERT OR IGNORE INTO customers (id, business_id, customer_code, full_name, customer_type, phone, credit_limit_cents, custom_discount_bps, loyalty_points) VALUES
(1, 1, 'CUST-WALKIN', 'Walk-In Customer', 'RETAIL', NULL, 0, 0, 0),
(2, 1, 'CUST-001', 'Perera Builders (Contractor)', 'CONTRACTOR', '077-1122334', 25000000, 500, 120),
(3, 1, 'CUST-002', 'Kamal Painters', 'PAINTER', '071-5566778', 10000000, 750, 85);

-- Sample Multi-Business Products (all prices in cents: 24000 = Rs. 240.00; stock in micro-units: 1_000_000 = 1.0)
-- 1. Grocery: Samba Rice @ Rs. 240/kg (base KG, sell in KG or G)
INSERT OR IGNORE INTO products (id, business_id, product_code, name, name_si, category_id, base_unit_id, purchase_unit_id, cost_per_base_cents, retail_price_cents, wholesale_price_cents, mrp_cents, current_stock_micro, reorder_level_micro, allow_fractional_qty)
SELECT 1, 1, 'GRC-1001', 'White Samba Rice (Bulk)', 'සුදු සම්බා සහල්', 1, u.id, u.id, 21000, 24000, 22500, 24000, 150000000, 25000000, 1
FROM units u WHERE u.code = 'KG';

-- 2. Hardware: 13A Plug Top (like reference receipt) & 2.5mm Copper Cable Roll (100m)
INSERT OR IGNORE INTO products (id, business_id, product_code, name, name_si, category_id, base_unit_id, purchase_unit_id, cost_per_base_cents, retail_price_cents, wholesale_price_cents, mrp_cents, current_stock_micro, reorder_level_micro, allow_fractional_qty)
SELECT 2, 1, '1905', 'ORANGE 13A PLUG TOP', '13A ප්ලග් ටොප්', 2, u.id, u.id, 38000, 50000, 45000, 50000, 80000000, 10000000, 0
FROM units u WHERE u.code = 'PCS';

INSERT OR IGNORE INTO products (id, business_id, product_code, name, name_si, category_id, base_unit_id, purchase_unit_id, cost_per_base_cents, retail_price_cents, wholesale_price_cents, mrp_cents, current_stock_micro, reorder_level_micro, allow_fractional_qty)
SELECT 3, 1, 'HW-CBL-25', '2.5mm Twin Core Cable (100m Roll)', '2.5mm විදුලි වයර්', 2, u.id, u.id, 28000, 36000, 32000, 36000, 100000000, 20000000, 1
FROM units u WHERE u.code = 'M';

INSERT OR IGNORE INTO products (id, business_id, product_code, name, name_si, category_id, base_unit_id, purchase_unit_id, cost_per_base_cents, retail_price_cents, wholesale_price_cents, mrp_cents, current_stock_micro, reorder_level_micro, allow_fractional_qty)
SELECT 4, 1, 'HW-PVC-20', 'PVC Conduit Pipe 20mm', 'PVC පයිප්ප 20mm', 2, u.id, u.id, 9500, 14000, 12000, 14000, 60000000, 10000000, 1
FROM units u WHERE u.code = 'FT';

-- 3. Paint Shop: Weather Shield Exterior Emulsion (20L container, sellable in L or ml)
INSERT OR IGNORE INTO products (id, business_id, product_code, name, name_si, category_id, base_unit_id, purchase_unit_id, cost_per_base_cents, retail_price_cents, wholesale_price_cents, mrp_cents, current_stock_micro, reorder_level_micro, allow_fractional_qty, paint_color_code, paint_finish, paint_series)
SELECT 5, 1, 'PNT-WS-20L', 'Exterior Emulsion Brilliant White', 'බාහිර බිත්ති තීන්ත සුදු', 3, u.id, u.id, 260000, 320000, 295000, 320000, 20000000, 5000000, 1, 'BW-001', 'Matt', 'WeatherGuard Pro'
FROM units u WHERE u.code = 'L';

-- 4. Book Shop: A4 Paper Ream (also consumable by printing services)
INSERT OR IGNORE INTO products (id, business_id, product_code, name, name_si, category_id, base_unit_id, purchase_unit_id, cost_per_base_cents, retail_price_cents, wholesale_price_cents, mrp_cents, current_stock_micro, reorder_level_micro, allow_fractional_qty)
SELECT 6, 1, 'BK-A4-SHEET', 'A4 80gsm Copy Paper (Sheet)', 'A4 කඩදාසි', 4, u.id, u.id, 350, 600, 500, 600, 5000000000, 500000000, 0
FROM units u WHERE u.code = 'PCS';

-- 5. Pharmacy: Paracetamol 500mg (batch & expiry tracked)
INSERT OR IGNORE INTO products (id, business_id, product_code, name, generic_name, category_id, base_unit_id, purchase_unit_id, cost_per_base_cents, retail_price_cents, wholesale_price_cents, mrp_cents, current_stock_micro, reorder_level_micro, allow_fractional_qty, track_batches, strength, dosage_form)
SELECT 7, 1, 'PHM-PARA500', 'Panadol 500mg Tablet', 'Paracetamol', 5, u.id, u.id, 400, 650, 550, 650, 200000000, 50000000, 0, 1, '500mg', 'Tablet'
FROM units u WHERE u.code = 'TAB';

-- 6. Electronics: Serialized Smartphone
INSERT OR IGNORE INTO products (id, business_id, product_code, name, category_id, base_unit_id, purchase_unit_id, cost_per_base_cents, retail_price_cents, wholesale_price_cents, mrp_cents, current_stock_micro, reorder_level_micro, allow_fractional_qty, track_serials, warranty_months)
SELECT 8, 1, 'ELC-PHN-01', 'Galaxy A16 128GB', 6, u.id, u.id, 4800000, 5650000, 5400000, 5650000, 2000000, 1000000, 0, 1, 12
FROM units u WHERE u.code = 'PCS';

-- Sample Barcodes
INSERT OR IGNORE INTO product_barcodes (product_id, barcode, barcode_type, is_primary) VALUES
(1, '8901001000018', 'EAN13', 1),
(2, '1905', 'CODE128', 1),
(3, '2500100002501', 'CODE128', 1),
(4, '2000100000201', 'CODE128', 1),
(5, '4791000500201', 'EAN13', 1),
(6, '4792000100080', 'EAN13', 1),
(7, '4793000500500', 'EAN13', 1),
(8, '8806095123456', 'EAN13', 1);

-- Sample Pharmacy Batches (1 active soon-expiring, 1 active later-expiring, 1 expired)
INSERT OR IGNORE INTO product_batches (product_id, supplier_id, batch_number, expiry_date, cost_cents, selling_price_cents, mrp_cents, qty_received_micro, qty_remaining_micro, status) VALUES
(7, 3, 'BCH-EXP-2025', '2025-11-30', 400, 650, 650, 50000000, 20000000, 'EXPIRED'),
(7, 3, 'BCH-FEFO-2027', '2027-03-31', 400, 650, 650, 100000000, 100000000, 'ACTIVE'),
(7, 3, 'BCH-LATE-2028', '2028-09-30', 400, 650, 650, 100000000, 100000000, 'ACTIVE');

-- Sample Electronics Serials
INSERT OR IGNORE INTO serial_numbers (product_id, serial_no, imei_no, supplier_id, warranty_months, status) VALUES
(8, 'SN-TV-90001', '356938035643809', 1, 12, 'IN_STOCK'),
(8, 'SN-TV-90002', '356938035643810', 1, 12, 'IN_STOCK');

-- Sample Communication Centre / Book Shop Non-Stock Services
INSERT OR IGNORE INTO services (id, business_id, service_code, name, name_si, category, default_price_cents, consumes_product_id, consume_qty_per_unit_micro) VALUES
(1, 1, 'SRV-PRT-BW', 'A4 Black & White Printing', 'A4 කළු සුදු මුද්‍රණය', 'PRINTING', 1000, 6, 1000000),
(2, 1, 'SRV-PRT-CLR', 'A4 Colour Printing', 'A4 වර්ණ මුද්‍රණය', 'PRINTING', 5000, 6, 1000000),
(3, 1, 'SRV-COPY-BW', 'A4 Photocopy (Single)', 'A4 ඡායා පිටපත්', 'PHOTOCOPY', 800, 6, 1000000),
(4, 1, 'SRV-BIND', 'Spiral Binding', 'බයින්ඩින් සේවාව', 'BINDING', 15000, NULL, 0),
(5, 1, 'SRV-LAM-A4', 'A4 Laminating', 'A4 ලැමිනේටින්', 'LAMINATING', 12000, NULL, 0);

INSERT OR IGNORE INTO service_price_rules (service_id, paper_size, print_side, color_mode, min_qty, max_qty, unit_price_cents) VALUES
(1, 'A4', 'SINGLE', 'BW', 1, 49, 1200),
(1, 'A4', 'SINGLE', 'BW', 50, NULL, 1000),
(1, 'A4', 'DOUBLE', 'BW', 1, NULL, 1500),
(2, 'A4', 'SINGLE', 'COLOR', 1, NULL, 5000),
(2, 'A3', 'SINGLE', 'COLOR', 1, NULL, 12000);
