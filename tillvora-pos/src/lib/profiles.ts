import type { BusinessTypeCode } from "@/types";

export interface BusinessProfileMeta {
  code: BusinessTypeCode;
  name: string;
  nameSi: string;
  summary: string;
  defaultFeatures: string[];
  defaultUnits: string[];
  serviceBilling: boolean;
  trackBatches: boolean;
  trackSerials: boolean;
}

export const BUSINESS_PROFILES: BusinessProfileMeta[] = [
  {
    code: "GROCERY",
    name: "Grocery Store",
    nameSi: "සිල්ලර වෙළඳසැල",
    summary: "Weighted kg/g sales, bulk-to-small unit splits, expiry tracking & customer credit",
    defaultFeatures: ["weighted_units", "batch_expiry", "promotions", "customer_credit", "barcode_labels"],
    defaultUnits: ["KG", "G", "L", "ML", "PCS", "PKT", "BTL", "BAG", "BOX", "CTN", "DOZ"],
    serviceBilling: false,
    trackBatches: true,
    trackSerials: false,
  },
  {
    code: "SUPERMARKET",
    name: "Food City / Supermarket",
    nameSi: "සුපිරි වෙළඳසැල",
    summary: "High-volume checkout, multi-barcodes, loyalty points, BOGO promos & cashier shifts",
    defaultFeatures: ["weighted_units", "multi_barcode", "loyalty", "promotions", "batch_expiry", "cashier_shifts", "shelf_labels"],
    defaultUnits: ["KG", "G", "L", "ML", "PCS", "PKT", "BTL", "BOX", "CTN", "DOZ"],
    serviceBilling: false,
    trackBatches: true,
    trackSerials: false,
  },
  {
    code: "HARDWARE",
    name: "Hardware Store",
    nameSi: "දෘඩාංග වෙළඳසැල",
    summary: "Fractional metres/feet/kg cuts, contractor accounts, quotations & delivery notes",
    defaultFeatures: ["fractional_measurements", "quotations", "delivery_notes", "contractor_credit", "wholesale_pricing", "barcode_labels"],
    defaultUnits: ["PCS", "M", "CM", "MM", "FT", "IN", "SQFT", "SQM", "KG", "G", "L", "ML", "ROLL", "BDL", "BOX", "BAG"],
    serviceBilling: false,
    trackBatches: false,
    trackSerials: false,
  },
  {
    code: "PAINT_SHOP",
    name: "Paint Shop",
    nameSi: "තීන්ත වෙළඳසැල",
    summary: "Brands, colour codes, finishes, 20L-to-750ml splits, painter accounts & mixing logs",
    defaultFeatures: ["fractional_measurements", "paint_mixing", "painter_accounts", "quotations", "wholesale_pricing"],
    defaultUnits: ["L", "ML", "KG", "G", "PCS", "BTL", "BOX"],
    serviceBilling: false,
    trackBatches: false,
    trackSerials: false,
  },
  {
    code: "BOOK_COMM",
    name: "Book Shop & Communication Centre",
    nameSi: "පොත්හල සහ සන්නිවේදන මධ්‍යස්ථානය",
    summary: "Stationery stock + B&W/colour printing, photocopy, binding & laminating on one bill",
    defaultFeatures: ["service_billing", "printing_calculator", "mixed_invoices", "barcode_labels", "customer_credit"],
    defaultUnits: ["PCS", "PKT", "BOX", "DOZ", "PAGE", "JOB"],
    serviceBilling: true,
    trackBatches: false,
    trackSerials: false,
  },
  {
    code: "PHARMACY",
    name: "Pharmacy",
    nameSi: "ඔසුසල",
    summary: "Generic/brand catalog, FEFO batch selection, expired-sale block & box/strip/tablet splits",
    defaultFeatures: ["batch_expiry", "fefo_auto", "block_expired", "restricted_controls", "prescription_refs"],
    defaultUnits: ["BOX", "STRIP", "TAB", "BTL", "PCS", "ML"],
    serviceBilling: false,
    trackBatches: true,
    trackSerials: false,
  },
  {
    code: "ELECTRONICS",
    name: "Electronics & Mobile Shop",
    nameSi: "ඉලෙක්ට්‍රොනික වෙළඳසැල",
    summary: "Serial/IMEI tracking, duplicate-sale block, warranty invoices, trade-ins & repair jobs",
    defaultFeatures: ["serial_imei", "warranties", "repair_jobs", "trade_ins", "service_billing"],
    defaultUnits: ["PCS", "BOX", "M"],
    serviceBilling: true,
    trackBatches: false,
    trackSerials: true,
  },
  {
    code: "WHOLESALE",
    name: "Wholesale Distributor",
    nameSi: "තොග වෙළඳාම",
    summary: "Carton/pack conversions, tiered wholesale rates, credit aging & A4 invoices",
    defaultFeatures: ["wholesale_pricing", "quotations", "delivery_notes", "customer_credit", "credit_aging"],
    defaultUnits: ["CTN", "BOX", "BAG", "DOZ", "KG", "L", "PCS"],
    serviceBilling: false,
    trackBatches: true,
    trackSerials: false,
  },
  {
    code: "FASHION",
    name: "Fashion & Textiles",
    nameSi: "රෙදිපිළි සහ විලාසිතා",
    summary: "Size/colour variants, hangtag barcode printing, exchanges & seasonal discounts",
    defaultFeatures: ["variants", "barcode_labels", "promotions", "exchanges"],
    defaultUnits: ["PCS", "M", "DOZ", "BOX"],
    serviceBilling: false,
    trackBatches: false,
    trackSerials: false,
  },
  {
    code: "AUTO_PARTS",
    name: "Automotive Spare Parts",
    nameSi: "වාහන අමතර කොටස්",
    summary: "Manufacturer part numbers, lubricants by litre/ml, quotations & workshop credit",
    defaultFeatures: ["fractional_measurements", "quotations", "customer_credit", "warranties"],
    defaultUnits: ["PCS", "L", "ML", "M", "BOX"],
    serviceBilling: false,
    trackBatches: false,
    trackSerials: false,
  },
  {
    code: "GENERAL_RETAIL",
    name: "General Retail",
    nameSi: "සාමාන්‍ය වෙළඳසැල",
    summary: "Streamlined everyday POS billing, stock control, customers & daily profit reports",
    defaultFeatures: ["barcode_labels", "customer_credit", "cashier_shifts", "promotions"],
    defaultUnits: ["PCS", "PKT", "BOX", "KG", "G", "L", "ML"],
    serviceBilling: false,
    trackBatches: false,
    trackSerials: false,
  },
  {
    code: "CUSTOM",
    name: "Custom Business",
    nameSi: "විශේෂිත ව්‍යාපාරය",
    summary: "Enable or disable any combination of modules, units and billing controls",
    defaultFeatures: ["weighted_units", "service_billing", "quotations", "barcode_labels", "customer_credit", "cashier_shifts"],
    defaultUnits: ["PCS", "KG", "G", "L", "ML", "M", "FT", "BOX", "PKT", "JOB"],
    serviceBilling: true,
    trackBatches: false,
    trackSerials: false,
  },
];

export function getProfileMeta(code: BusinessTypeCode): BusinessProfileMeta {
  return BUSINESS_PROFILES.find((p) => p.code === code) ?? BUSINESS_PROFILES[10];
}
