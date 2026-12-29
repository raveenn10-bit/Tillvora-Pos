/**
 * The program's own price rules (tillvora-pos/src-tauri/core/src/billing/pricing.rs and units/mod.rs), for the demo's goods.
 * Same steps, same whole-number rounding. tests/e2e/demo.spec.ts compares the answers with the real engine.
 */
export type Row = Record<string, any>;
export class Refused extends Error {}
const no = (m: string): never => { throw new Refused(m); };
const M = 1_000_000;
/** Half up, on whole numbers of any size. */
const div = (num: bigint, den: bigint) => Number((num + den / 2n) / den);
const mul = (micro: number, cents: number) => div(BigInt(micro) * BigInt(cents), 1_000_000n);
const bps = (amount: number, b: number) => div(BigInt(amount) * BigInt(b), 10_000n);
export const money = (c: number) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;

/** id, code, name, symbol, dimension, decimal places, fractions, size in the base unit of its kind (micro) */
const U: [number, string, string, string, string, number, number, number | null][] = [
  [1, "PCS", "Piece", "pcs", "COUNT", 0, 0, M], [3, "KG", "Kilogram", "kg", "WEIGHT", 3, 1, M], [4, "G", "Gram", "g", "WEIGHT", 0, 1, 1000], [5, "L", "Litre", "L", "VOLUME", 3, 1, M], [6, "ML", "Millilitre", "ml", "VOLUME", 0, 1, 1000], [14, "PKT", "Packet", "pkt", "PACKAGING", 0, 0, null], [15, "BTL", "Bottle", "btl", "PACKAGING", 0, 0, null],
];
export const UNITS: Row[] = U.map(([id, code, name, symbol, dimension, decimal_places, allow_fraction, size]) => ({ id, code, name, symbol, dimension, decimal_places, allow_fraction, size }));
export const unit = (id: number) => UNITS.find((u) => u.id === id) ?? no("Unknown unit");

function factor(p: Row, id: number): [bigint, bigint] {
  if (id === p.base_unit_id) return [1n, 1n];
  const s = unit(id), b = unit(p.base_unit_id);
  if (s.dimension !== b.dimension || s.dimension === "PACKAGING") no(`Invalid unit conversion between unrelated dimensions: ${s.dimension} -> ${b.dimension}`);
  return [BigInt(s.size), BigInt(b.size)];
}
function toBase(p: Row, id: number, q: number) {
  if (!Number.isSafeInteger(q) || q <= 0) no("Quantity must be greater than zero and within range");
  const u = unit(id);
  if (q % 10 ** (6 - u.decimal_places)) no(`This unit allows at most ${u.decimal_places} decimal places`);
  const [n, d] = factor(p, id), base = div(BigInt(q) * n, d);
  if (!base) no("Quantity is too small to record");
  if (!p.allow_fractional_qty && base % M) no("Fractional quantity is not permitted for this product");
  return base;
}
export const shown = (p: Row, id: number, cents: number) => { const [n, d] = factor(p, id); return div(BigInt(cents) * n, d); };

export function price(products: Row[], req: Row): Row {
  if (!req.items?.length) no("The bill is empty");
  const whole = req.pricing_mode === "WHOLESALE", extra = req.extra_charges_cents ?? 0, off = req.invoice_discount_cents ?? 0;
  let sub = 0, disc = 0;
  const lines: Row[] = (req.items as Row[]).map((l) => {
    const p = products.find((x) => x.id === l.product_id) ?? no("Unknown product"), base = toBase(p, l.unit_id, l.qty_micro), own = l.price_override_cents ?? null;
    const basis = own === null ? "BASE" : "UNIT", cents: number = own ?? (whole && p.wholesale_price_cents > 0 ? p.wholesale_price_cents : p.retail_price_cents);
    const gross = mul(basis === "UNIT" ? l.qty_micro : base, cents), b = l.discount_bps ?? 0, c = l.discount_cents ?? 0;
    if (b < 0 || b > 10_000 || c < 0) no("Invalid line discount");
    const d = c + bps(gross, b);
    if (d > gross) no("The line discount is more than the line amount");
    sub += gross; disc += d;
    return { item_kind: "PRODUCT", product_id: p.id, variant_id: null, service_id: null, batch_id: null, serial_id: null, unit_id: l.unit_id, description: p.name, qty_micro: l.qty_micro, base_qty_micro: base, unit_price_cents: basis === "UNIT" ? cents : shown(p, l.unit_id, cents), price_basis: basis, basis_price_cents: cents, gross_cents: gross, discount_cents: d, discount_reason: b || c ? "Manual" : null, alloc_discount_cents: 0, tax_cents: 0, line_total_cents: gross - d };
  });
  const after = sub - disc;
  if (off > after) no("The invoice discount is more than the bill");
  let seen = 0, given = 0, net = 0;
  for (const l of lines) { seen += l.line_total_cents; const upto = after ? div(BigInt(off) * BigInt(seen), BigInt(after)) : 0; l.alloc_discount_cents = upto - given; given = upto; net += l.line_total_cents - l.alloc_discount_cents; }
  return { pricing_mode: whole ? "WHOLESALE" : "RETAIL", tax_inclusive: false, lines, subtotal_cents: sub, line_discount_cents: disc, tax_cents: 0, net_total_cents: net + extra };
}

/** Only cash gives change; the rest must match the bill. */
export function settle(net: number, pays: Row[]) {
  const sum = (f: (p: Row) => boolean) => pays.filter(f).reduce((a, p) => a + p.amount_cents, 0);
  const cash = sum((p) => p.method === "CASH"), credit = sum((p) => p.method === "CREDIT"), rest = net - sum((p) => p.method !== "CASH");
  if (pays.some((p) => p.amount_cents <= 0)) no("Each payment must be greater than zero");
  if (rest < 0) no("Card, transfer and credit amounts exceed the bill total");
  if (cash < rest) no(`Payment is short by ${money(rest - cash)}`);
  let left = rest;
  return { paid: net - credit, credit, change: cash - rest, lines: pays.map((p) => { const a = p.method === "CASH" ? Math.min(p.amount_cents, left) : p.amount_cents; if (p.method === "CASH") left -= a; return { payment_method: p.method, amount_cents: a, tendered_cents: p.amount_cents, reference_no: p.reference_no ?? null }; }) };
}
