export type LanguageCode = "en" | "si";
export type ThemeMode = "light" | "dark";

export type BusinessTypeCode =
  | "GROCERY"
  | "SUPERMARKET"
  | "HARDWARE"
  | "PAINT_SHOP"
  | "BOOK_COMM"
  | "PHARMACY"
  | "ELECTRONICS"
  | "WHOLESALE"
  | "FASHION"
  | "AUTO_PARTS"
  | "GENERAL_RETAIL"
  | "CUSTOM";

export type AppScreen =
  | "pos"
  | "inventory"
  | "customers"
  | "shifts"
  | "reports"
  | "invoice_designer"
  | "barcode_designer"
  | "backup"
  | "settings";

export interface AuthSession {
  user_id: number;
  business_id: number;
  full_name: string;
  username: string;
  roles: string[];
  permissions: string[];
}

export interface BusinessConfig {
  id: number;
  store_name: string;
  registration_name?: string;
  business_type: BusinessTypeCode;
  address: string;
  phone: string;
  email?: string;
  currency_code: string;
  currency_symbol: string;
  timezone: string;
  tax_registration_no?: string;
  invoice_prefix: string;
  invoice_start_number: number;
  language: LanguageCode;
}

export interface ProductRecord {
  id: number;
  product_code: string;
  barcode: string;
  name: string;
  name_si?: string;
  generic_name?: string;
  category: string;
  base_unit_code: string;
  base_unit_id: number;
  available_units: { code: string; unit_id: number; factor_micro: number; price_cents: number }[];
  cost_per_base_cents: number;
  retail_price_cents: number;
  wholesale_price_cents: number;
  mrp_cents: number;
  current_stock_micro: number;
  reorder_level_micro: number;
  allow_fractional_qty: boolean;
  track_batches: boolean;
  track_serials: boolean;
  warranty_months: number;
  paint_color_code?: string;
  paint_finish?: string;
  batches?: {
    id: number;
    batch_number: string;
    expiry_date: string;
    qty_remaining_micro: number;
    status: "ACTIVE" | "EXPIRED" | "QUARANTINED" | "DEPLETED";
  }[];
  serials?: {
    id: number;
    serial_no: string;
    imei_no?: string;
    status: "IN_STOCK" | "SOLD" | "RETURNED";
  }[];
}

export interface ServiceRecord {
  id: number;
  service_code: string;
  name: string;
  category: string;
  default_price_cents: number;
  consumes_paper: boolean;
}

export interface CartLine {
  uid: string;
  item_kind: "PRODUCT" | "SERVICE";
  product_id?: number;
  service_id?: number;
  barcode: string;
  product_code: string;
  description: string;
  batch_id?: number;
  batch_number?: string;
  serial_id?: number;
  serial_no?: string;
  unit_id: number;
  unit_code: string;
  /** Exact integer micro-units: 1_000_000 = 1.000 */
  qty_micro: number;
  /** Exact integer cents: 100 = Rs. 1.00 */
  unit_price_cents: number;
  discount_cents: number;
  tax_cents: number;
  line_total_cents: number;
}

export interface PaymentEntry {
  method: "CASH" | "CREDIT" | "CARD_RECORDED" | "BANK_TRANSFER" | "QR_RECORDED" | "ADVANCE";
  amount_cents: number;
  reference_no?: string;
}

export interface ProfitSummaryReport {
  total_sales_cents: number;
  total_returns_cents: number;
  net_sales_cents: number;
  cogs_cents: number;
  gross_profit_cents: number;
  recorded_expenses_cents: number;
  other_income_cents: number;
  operating_profit_cents: number;
  invoice_count: number;
}
