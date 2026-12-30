/** Stands where the program's bridge to its engine stands (tillvora-pos/src/lib/ipc.ts). Answers from memory in this tab; there is nothing here that could save, print or send. */
import { cashiers, customers, movements, products, sold30, stamp, summary, table, today } from "./data";
import { price, settle, UNITS, type Row } from "./pricing";
export type { Row };
export class AppError extends Error { constructor(public code: string, message: string, public permission?: string) { super(message); } }

let draft: unknown = null; // The open bill while you look at another screen. Gone with the page.
export const config = (): Row => ({
  business: { store_name: "Sample Mini Market", registration_name: null, business_type: "GROCERY", address: "12 Example Road, Galle", phone: "000 000 0000", email: null, tax_registration_no: null, currency_code: "LKR", currency_symbol: "Rs.", timezone: "Asia/Colombo", is_demo: 1 },
  features: ["wholesale_pricing"], custom: [], pro: false, settings: {}, today, profiles: [], units: UNITS, printers: [], invoice_templates: [], barcode_templates: [], logo: null,
  session: { full_name: cashiers[0], permissions: ["pos.bill", "pos.discount.line", "pos.discount.invoice", "pos.price_override", "pos.credit_sale", "inventory.view", "reports.financial", "customers.view"] },
});
const full = (p: Row) => ({ ...p, movements: movements(p) });
const find = (id: unknown) => { const p = products.find((x) => x.id === id); if (!p) throw new AppError("VALIDATION", "Unknown product"); return p; };
const hit = (q: string, ...v: string[]) => q.toLowerCase().split(/\s+/).every((w) => v.some((x) => x.toLowerCase().includes(w)));

const answers: Record<string, (a: Row) => unknown> = {
  product_list: (a) => {
    let l = products.filter((p) => (!a.query?.trim() || hit(a.query.trim(), p.name, p.name_si, p.product_code, p.barcode)) && (!a.category || p.category === a.category));
    if (a.filter === "low") l = l.filter((p) => p.current_stock_micro <= p.reorder_level_micro);
    if (a.filter === "out") l = l.filter((p) => p.current_stock_micro <= 0);
    if (a.filter === "top") l = [...l].sort((x, y) => sold30[y.id - 1] - sold30[x.id - 1]);
    return { total: l.length, items: l.slice(a.offset ?? 0, (a.offset ?? 0) + (a.limit ?? 50)), categories: [...new Set(products.map((p) => p.category))].map((name) => ({ name })) };
  },
  product_get: (a) => full(find(a.id)),
  scan: (a) => { const p = products.find((x) => x.barcode === a.code || x.product_code.toLowerCase() === String(a.code).toLowerCase()); return p ? { product: p } : null; },
  customer_list: (a) => customers.filter((c) => !a.query?.trim() || hit(a.query.trim(), c.full_name, c.phone)),
  sale_quote: (a) => price(products, a),
  /** What the program would print for this bill. No number is used up and no stock moves. */
  sale_preview: (a) => {
    const q = price(products, a), pay = settle(q.net_total_cents, a.payments), c = customers.find((x) => x.id === a.customer_id);
    if (pay.credit && !c) throw new AppError("RULE", "Select a registered customer for credit, advance or loyalty payment");
    return { ...q, id: 0, invoice_number: "INV-SAMPLE", status: "COMPLETED", print_count: 0, invoice_discount_cents: a.invoice_discount_cents, extra_charges_cents: a.extra_charges_cents, paid_cents: pay.paid, change_cents: pay.change, credit_cents: pay.credit, created_at: stamp(), cashier_name: cashiers[0], customer_name: c?.full_name ?? null, customer_phone: c?.phone ?? null, customer_balance_cents: (c?.current_balance_cents ?? 0) + pay.credit, notes: null, returns: [], payments: pay.lines,
      items: q.lines.map((l: Row) => { const p = find(l.product_id); return { ...l, name_si: p.name_si, product_code: p.product_code, unit_symbol: UNITS.find((u) => u.id === l.unit_id)!.symbol, serial_no: null, warranty_months: 0, batches: p.batches[0]?.batch_number ?? null }; }) };
  },
  draft_load: () => draft, draft_save: (a) => { draft = a.payload; return null; },
  report_summary: (a) => summary(a.from, a.to), report_table: (a) => table(a.kind, a.from, a.to),
};
export async function call<T = Row>(cmd: string, args: Row = {}): Promise<T> {
  const f = answers[cmd];
  if (!f) throw new AppError("DEMO", "This works in the installed program. The demo only shows it.");
  try { return structuredClone(f(args)) as T; } catch (e) { throw e instanceof AppError ? e : new AppError("VALIDATION", (e as Error).message); }
}
const off = async (..._: unknown[]): Promise<never> => { throw new AppError("DEMO", "This works in the installed program. The demo only shows it."); };
export const inTauri = () => false, available = () => true, setAuthHandler = (_: () => void) => {}, whatsapp = off, openDownload = off, pickFile = off, pickFolder = off, pickSave = off, readFile = off;
