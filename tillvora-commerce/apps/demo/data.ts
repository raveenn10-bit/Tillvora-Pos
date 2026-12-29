/** A made-up shop. Everything is worked out here when the page opens, from the date alone: no server, no storage, no real people. */
import { price, settle, shown, unit, UNITS, type Row } from "./pricing";

const M = 1_000_000, two = (n: number) => String(n).padStart(2, "0"), OFFSET = 330; // Colombo, minutes
const now = Date.now(), dayOf = (ms: number) => new Date(ms + OFFSET * 60_000).toISOString().slice(0, 10);
export const today = dayOf(now);
const back = (n: number) => dayOf(now - n * 864e5), at = (day: string, min: number) => Date.parse(`${day}T${two(Math.floor(min / 60))}:${two(min % 60)}:00+05:30`), utc = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");
/** Repeatable chance, so a refresh shows the same shop. */
const chance = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const DAYS = 45, KG = 3, L = 5, PC = 1, PKT = 14, BTL = 15;
/** name, Sinhala name, category, unit, cost, retail, wholesale (cents), left in stock, reorder at, how often it sells */
const G: [string, string, string, number, number, number, number, number, number, number][] = [
  ["White Samba Rice", "සුදු සම්බා සහල්", "Rice", KG, 20400, 24000, 23000, 182.5, 50, 9], ["Red Kekulu Rice", "රතු කැකුළු සහල්", "Rice", KG, 18200, 21500, 20600, 96.25, 40, 6], ["Keeri Samba Rice", "කීරි සම්බා සහල්", "Rice", KG, 26000, 30500, 29400, 34, 40, 4],
  ["Bath Soap", "නාන සබන්", "Household", PC, 9600, 12050, 11400, 74, 24, 8], ["Washing Powder 1 kg", "රෙදි සෝදන කුඩු 1 kg", "Household", PKT, 39500, 46500, 44500, 28, 12, 3], ["Dishwash Bar", "පිඟන් සෝදන කැටය", "Household", PC, 6800, 8500, 8000, 41, 15, 4], ["Matches", "ගිනිපෙට්ටි", "Household", PC, 1000, 1500, 1300, 160, 40, 5],
  ["Red Dhal", "පරිප්පු", "Groceries", KG, 25500, 29800, 28700, 63.4, 20, 7], ["White Sugar", "සුදු සීනි", "Groceries", KG, 21800, 24500, 23900, 118.75, 40, 9], ["Wheat Flour", "තිරිඟු පිටි", "Groceries", KG, 16500, 19000, 18400, 88, 30, 5], ["Salt 400 g", "ලුණු 400 g", "Groceries", PKT, 7200, 9000, 8600, 52, 15, 3], ["Coconut", "පොල්", "Groceries", PC, 13500, 16000, 15400, 65, 20, 7],
  ["Coconut Oil", "පොල්තෙල්", "Groceries", L, 72000, 82000, 79500, 24.6, 10, 4], ["Chilli Powder 100 g", "මිරිස් කුඩු 100 g", "Spices", PKT, 14500, 18000, 17000, 36, 12, 4], ["Turmeric Powder 50 g", "කහ කුඩු 50 g", "Spices", PKT, 11000, 14000, 13200, 9, 12, 2], ["Curry Powder 100 g", "තුනපහ කුඩු 100 g", "Spices", PKT, 12500, 15500, 14800, 31, 10, 3],
  ["Potatoes", "අල", "Vegetables", KG, 24000, 29000, 27800, 45.2, 15, 6], ["Big Onions", "ලොකු ලූනු", "Vegetables", KG, 19500, 24000, 23000, 52.8, 20, 7], ["Garlic", "සුදු ලූනු", "Vegetables", KG, 58000, 69000, 66000, 11.35, 5, 3],
  ["Tea Leaves 200 g", "තේ කොළ 200 g", "Drinks", PKT, 36000, 42000, 40500, 33, 10, 4], ["Water Bottle 1 L", "වතුර බෝතල් 1 L", "Drinks", BTL, 7000, 10000, 9000, 84, 24, 5], ["Fresh Milk 1 L", "නැවුම් කිරි 1 L", "Drinks", PKT, 42000, 48000, 46500, 18, 10, 4], ["Yoghurt Cup", "යෝගට්", "Drinks", PC, 6500, 8000, 7600, 46, 20, 6],
  ["Cream Crackers 190 g", "ක්‍රීම් ක්‍රැකර් 190 g", "Snacks", PKT, 19500, 23500, 22600, 27, 10, 4], ["Milk Biscuits 100 g", "කිරි බිස්කට් 100 g", "Snacks", PKT, 9500, 12000, 11400, 0, 12, 4], ["Exercise Book 80 pages", "අභ්‍යාස පොත් පිටු 80", "Stationery", PC, 9000, 12000, 11200, 58, 20, 3],
];
const batch: Record<string, [string, number][]> = { "Fresh Milk 1 L": [["ML-0412", 6]], "Yoghurt Cup": [["YG-1187", 12]], "Cream Crackers 190 g": [["CR-0963", 74]] };
export const products: Row[] = G.map(([name, name_si, category, u, cost, retail, whole, left, low], i) => {
  const b = unit(u), code = `4799${String(100001 + i * 7).padStart(8, "0")}`, sum = [...code].reduce((a, d, n) => a + Number(d) * (n % 2 ? 3 : 1), 0), barcode = code + ((10 - (sum % 10)) % 10), weigh = b.dimension !== "COUNT" && b.dimension !== "PACKAGING";
  const p: Row = { id: i + 1, product_code: `P-${String(i + 1).padStart(6, "0")}`, name, name_si, generic_name: null, category, base_unit_id: u, base_unit_code: b.code, base_unit_symbol: b.symbol, cost_per_base_cents: cost, retail_price_cents: retail, wholesale_price_cents: whole, mrp_cents: 0, tax_rate_bps: 0, current_stock_micro: Math.round(left * M), sellable_micro: Math.round(left * M), reorder_level_micro: low * M, allow_fractional_qty: weigh ? 1 : 0, track_batches: batch[name] ? 1 : 0, track_serials: 0, is_restricted_sale: 0, warranty_months: 0, paint_color_code: null, is_active: 1, barcode, barcodes: [{ barcode, barcode_type: "EAN13" }], variants: [], serials: [], special_prices: [] };
  p.batches = (batch[name] ?? []).map(([batch_number, d], n) => ({ id: i * 10 + n + 1, batch_number, expiry_date: back(-d), qty_remaining_micro: p.current_stock_micro, status: "ACTIVE" }));
  p.units = (weigh ? UNITS.filter((x) => x.dimension === b.dimension) : [b]).map((x) => ({ unit_id: x.id, code: x.code, symbol: x.symbol, decimal_places: x.decimal_places, is_base: x.id === u ? 1 : 0, price_cents: shown(p, x.id, retail) }));
  return p;
});
const SUPPLIERS: Row[] = [["S-0001", "Sample Rice Mills", "000 000 0101", 14, 4_850_000], ["S-0002", "Sample Wholesale Traders", "000 000 0102", 30, 2_315_000], ["S-0003", "Sample Dairy Agents", "000 000 0103", 7, 0]].map(([code, supplier, phone, terms_days, balance_cents]) => ({ code, supplier, phone, terms_days, balance_cents }));
export const customers: Row[] = [["Kamal Perera", "000 000 0201", "RETAIL", 2_500_000], ["Nadeesha Silva", "000 000 0202", "RETAIL", 1_500_000], ["Sample Tea Room", "000 000 0203", "WHOLESALE", 10_000_000]].map(([full_name, phone, customer_type, credit_limit_cents], i) => ({ id: i + 1, customer_code: `C-${String(i + 1).padStart(4, "0")}`, full_name, phone, customer_type, credit_limit_cents, current_balance_cents: 0, loyalty_points: 0, is_active: 1 }));
export const cashiers = ["Sample Cashier 1", "Sample Cashier 2"];

export const sales: Row[] = [], returns: Row[] = [];
const total = G.reduce((a, g) => a + g[9], 0);
for (let d = DAYS - 1; d >= 0; d--) {
  const day = back(d), r = chance(Number(day.replace(/-/g, ""))), n = 9 + Math.floor(r() * 7) + (new Date(`${day}T00:00:00Z`).getUTCDay() % 6 ? 0 : 5);
  const mins = Array.from({ length: n }, () => 480 + Math.floor(r() * 720)).sort((a, b) => a - b);
  for (const min of mins) {
    const customer = r() < 0.16 ? customers[Math.floor(r() * 3)] : null, whole = customer?.customer_type === "WHOLESALE", pick = new Set<number>(), want = 1 + Math.floor(r() * 5);
    while (pick.size < want) { let x = r() * total; pick.add(G.findIndex((g) => (x -= g[9]) < 0)); }
    const items = [...pick].map((i) => { const p = products[i], weigh = !!p.allow_fractional_qty; return { product_id: p.id, unit_id: p.base_unit_id, qty_micro: weigh ? (1 + Math.floor(r() * 10)) * 250_000 * (whole ? 4 : 1) : (1 + Math.floor(r() * 3)) * M * (whole ? 3 : 1) }; });
    const req = { items, pricing_mode: whole ? "WHOLESALE" : "RETAIL" }, first = price(products, req), off = r() < 0.07 && first.net_total_cents > 30_000 ? 2000 : 0, q = off ? price(products, { ...req, invoice_discount_cents: off }) : first, net = q.net_total_cents, k = r(), method = customer && k < 0.5 ? "CREDIT" : k < 0.72 ? "CASH" : k < 0.9 ? "CARD_RECORDED" : "QR_RECORDED", when = at(day, min), who = min < 840 ? 0 : 1;
    if (when > now) continue;
    sales.push({ ...q, id: sales.length + 1, invoice_number: `INV-${String(sales.length + 1).padStart(6, "0")}`, day, created_at: utc(when), cashier: who, customer, invoice_discount_cents: off, pay: settle(net, [{ method, amount_cents: net }]), cost: q.lines.reduce((a: number, l: Row) => a + cost(l), 0) });
  }
}
function cost(l: Row) { return Math.round((l.base_qty_micro * products[l.product_id - 1].cost_per_base_cents) / M); }
export { cost };
for (const ago of [18, 6]) {
  const s = sales.find((x) => x.day === back(ago) && x.pricing_mode === "RETAIL" && !x.invoice_discount_cents && x.lines.some((l: Row) => !products[l.product_id - 1].allow_fractional_qty)), l = s?.lines.find((x: Row) => !products[x.product_id - 1].allow_fractional_qty);
  if (s) returns.push({ return_number: `RET-${String(returns.length + 1).padStart(6, "0")}`, invoice_number: s.invoice_number, day: back(ago - 1), created_at: utc(at(back(ago - 1), 615)), product_id: l.product_id, qty_micro: M, reason: "Customer changed mind", refund_method: "CASH", refund_total_cents: l.unit_price_cents, cost: products[l.product_id - 1].cost_per_base_cents });
}
for (const s of sales) if (s.pay.credit && s.day > back(12)) s.customer.current_balance_cents += s.pay.credit;
export const expenses: Row[] = [[24, "Electricity", "Monthly bill", 1_245_000], [17, "Transport", "Delivery van hire", 350_000], [9, "Packaging", "Shopping bags", 186_000], [2, "Repairs", "Shelf repair", 240_000]].map(([d, category, description, amount_cents]) => ({ day: back(d as number), category, description, amount_cents }));
/** The opening count is what makes today's stock, so the list of movements always ends at the figure on the screen. */
export function movements(p: Row): Row[] {
  const list: Row[] = [];
  for (const s of sales) for (const l of s.lines) if (l.product_id === p.id) list.push({ created_at: s.created_at, movement_type: "SALE", qty_delta_micro: -l.base_qty_micro, user_name: cashiers[s.cashier], notes: null });
  for (const r of returns) if (r.product_id === p.id) list.push({ created_at: r.created_at, movement_type: "RETURN", qty_delta_micro: r.qty_micro, user_name: cashiers[0], notes: null });
  list.sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  let bal = p.current_stock_micro - list.reduce((a, m) => a + m.qty_delta_micro, 0);
  list.unshift({ created_at: utc(at(back(DAYS), 540)), movement_type: "OPENING", qty_delta_micro: bal, balance_after_micro: bal, user_name: cashiers[0], notes: null });
  list.forEach((m, i) => { if (i) m.balance_after_micro = bal += m.qty_delta_micro; m.id = i + 1; });
  return list.reverse().slice(0, 100);
}
export const sold30 = products.map((p) => sales.filter((s) => s.day > back(30)).reduce((a, s) => a + s.lines.filter((l: Row) => l.product_id === p.id).length, 0));

const group = (list: Row[], key: (r: Row) => string, make: (k: string, g: Row[]) => Row) => { const m = new Map<string, Row[]>(); for (const r of list) { const k = key(r); m.set(k, [...(m.get(k) ?? []), r]); } return [...m].map(([k, g]) => make(k, g)); };
const sum = (l: Row[], f: (r: Row) => number) => l.reduce((a, r) => a + f(r), 0), most = (k: string) => (a: Row, b: Row) => b[k] - a[k];
/** The same definitions as the program's reports (tillvora-pos/src-tauri/core/src/reports/mod.rs). */
export function summary(from: string, to: string): Row {
  const live = sales.filter((s) => s.day >= from && s.day <= to), ret = returns.filter((r) => r.day >= from && r.day <= to), gross = sum(live, (s) => s.net_total_cents), refunds = sum(ret, (r) => r.refund_total_cents), cogs = sum(live, (s) => s.cost) - sum(ret, (r) => r.cost), net = gross - refunds, spent = sum(expenses.filter((e) => e.day >= from && e.day <= to), (e) => e.amount_cents);
  return { from, to, invoice_count: live.length, total_sales_cents: gross, tax_cents: 0, discount_cents: sum(live, (s) => s.line_discount_cents + s.invoice_discount_cents), total_returns_cents: refunds, credit_sales_cents: sum(live, (s) => s.pay.credit), service_revenue_cents: 0, net_sales_cents: net, cogs_cents: cogs, gross_profit_cents: net - cogs, recorded_expenses_cents: spent, other_income_cents: 0, operating_profit_cents: net - cogs - spent };
}
export function table(kind: string, from: string, to: string): Row[] {
  const within = (r: Row) => r.day >= from && r.day <= to, live = sales.filter(within), lines: Row[] = live.flatMap((s) => s.lines), net = (l: Row) => l.line_total_cents - l.alloc_discount_cents, item = (l: Row) => products[l.product_id - 1];
  const profit = (g: Row[]) => ({ net_cents: sum(g, net), cost_cents: sum(g, cost), profit_cents: sum(g, net) - sum(g, cost) });
  switch (kind) {
    case "daily": return group(live, (s) => s.day, (day, g) => ({ day, invoices: g.length, sales_cents: sum(g, (s) => s.net_total_cents), tax_cents: 0, paid_cents: sum(g, (s) => s.pay.paid), credit_cents: sum(g, (s) => s.pay.credit) }));
    case "products": return group(lines, (l) => l.description, (name, g) => ({ item: name, qty_micro: sum(g, (l) => l.base_qty_micro), ...profit(g) })).sort(most("net_cents"));
    case "categories": return group(lines, (l) => item(l).category, (category, g) => ({ category, ...profit(g) })).sort(most("net_cents"));
    case "cashiers": return group(live, (s) => cashiers[s.cashier], (cashier, g) => ({ cashier, invoices: g.length, sales_cents: sum(g, (s) => s.net_total_cents) })).sort(most("sales_cents"));
    case "payments": return group(live.flatMap((s) => s.pay.lines), (p) => p.payment_method, (method, g) => ({ method, payments: g.length, amount_cents: sum(g, (p) => p.amount_cents) })).sort(most("amount_cents"));
    case "returns": return returns.filter(within).map(({ return_number, invoice_number, day, reason, refund_method, refund_total_cents }) => ({ return_number, invoice_number, day, reason, refund_method, refund_total_cents }));
    case "expenses": return expenses.filter(within);
    case "stock": return products.map((p) => ({ code: p.product_code, name: p.name, unit: p.base_unit_symbol, stock_micro: p.current_stock_micro, cost_cents: p.cost_per_base_cents, value_cents: Math.round((p.current_stock_micro * p.cost_per_base_cents) / M) })).sort(most("value_cents"));
    case "low_stock": return products.filter((p) => p.current_stock_micro <= p.reorder_level_micro).map((p) => ({ code: p.product_code, name: p.name, unit: p.base_unit_symbol, stock_micro: p.current_stock_micro, reorder_micro: p.reorder_level_micro, supplier: SUPPLIERS[p.category === "Rice" ? 0 : 1].supplier })).sort((a, b) => a.name.localeCompare(b.name));
    case "expiry": return products.flatMap((p) => p.batches.map((b: Row) => ({ name: p.name, batch_number: b.batch_number, expiry_date: b.expiry_date, stock_micro: b.qty_remaining_micro, status: b.status }))).sort((a, b) => (a.expiry_date < b.expiry_date ? -1 : 1));
    case "receivables": return customers.filter((c) => c.current_balance_cents).map((c) => ({ code: c.customer_code, customer: c.full_name, phone: c.phone, limit_cents: c.credit_limit_cents, balance_cents: c.current_balance_cents })).sort(most("balance_cents"));
    case "payables": return SUPPLIERS.filter((s) => s.balance_cents);
    case "audit": return live.slice(-200).reverse().map((s) => ({ time_utc: s.created_at, user: cashiers[s.cashier], action: "SALE_CREATED", entity: "sale", ref: s.id }));
    default: throw new Error("Unknown report");
  }
}
export const stamp = () => utc(Date.now());
