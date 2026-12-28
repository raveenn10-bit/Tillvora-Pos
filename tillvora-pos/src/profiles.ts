/** Default modules per business type. Every module can be switched on or off later in Settings. */
export const FEATURES: [string, string][] = [
  ["service_billing", "Printing and service billing"], ["quotations", "Quotations"], ["delivery_notes", "Delivery notes"], ["repair_jobs", "Repair jobs"], ["loyalty", "Loyalty points"], ["promotions", "Promotions"],
  ["cashier_shifts", "Require an open cashier shift"], ["wholesale_pricing", "Wholesale price button"], ["batch_expiry", "Batch and expiry fields"], ["serial_imei", "Serial / IMEI fields"], ["variants", "Size / colour variants"], ["paint_fields", "Paint colour fields"], ["pharmacy_fields", "Medicine fields"],
];
export const DEFAULTS: Record<string, string[]> = {
  GROCERY: ["batch_expiry", "promotions", "wholesale_pricing"], SUPERMARKET: ["batch_expiry", "promotions", "loyalty", "cashier_shifts"],
  HARDWARE: ["quotations", "delivery_notes", "wholesale_pricing"], PAINT_SHOP: ["paint_fields", "quotations", "wholesale_pricing"],
  BOOK_COMM: ["service_billing", "wholesale_pricing"], COMMUNICATION: ["service_billing"], PHARMACY: ["batch_expiry", "pharmacy_fields"],
  ELECTRONICS: ["serial_imei", "repair_jobs", "service_billing", "quotations"], WHOLESALE: ["wholesale_pricing", "quotations", "delivery_notes", "batch_expiry"],
  FASHION: ["variants", "promotions"], AUTO_PARTS: ["quotations", "wholesale_pricing"], GENERAL_RETAIL: ["wholesale_pricing"], CUSTOM: [],
};
export const TYPES: [string, string, string][] = [
  ["GROCERY", "Grocery", "සිල්ලර කඩය"], ["SUPERMARKET", "Food city / supermarket", "සුපිරි වෙළඳසැල"], ["HARDWARE", "Hardware", "දෘඩාංග"], ["PAINT_SHOP", "Paint", "තීන්ත"], ["BOOK_COMM", "Book shop", "පොත් සාප්පුව"], ["PHARMACY", "Pharmacy", "ඔසුසල"], ["COMMUNICATION", "Communication centre", "සන්නිවේදන මධ්‍යස්ථානය"],
  ["ELECTRONICS", "Electronics", "ඉලෙක්ට්‍රොනික"], ["WHOLESALE", "Wholesale", "තොග වෙළඳාම"], ["FASHION", "Fashion", "ඇඳුම් පැළඳුම්"], ["AUTO_PARTS", "Spare parts", "අමතර කොටස්"], ["GENERAL_RETAIL", "General retail", "සාමාන්‍ය වෙළඳසැල"], ["CUSTOM", "Custom", "අභිරුචි"],
];
