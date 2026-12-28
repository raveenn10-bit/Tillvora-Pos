/** Exact integer helpers. Money is cents (100 = Rs. 1.00), quantities are micro-units (1_000_000 = 1). */
export const MICRO = 1_000_000;

function scaled(input: string, places: number): number | null {
  const m = input.replace(/,/g, "").trim().match(/^(\d*)(?:\.(\d*))?$/);
  if (!m || (!m[1] && !m[2])) return null;
  const frac = (m[2] ?? "").replace(/0+$/, "");
  if (frac.length > places) return null;
  const n = Number((m[1] || "0") + frac.padEnd(places, "0"));
  return Number.isSafeInteger(n) ? n : null;
}
/** null when the text is not a plain non-negative amount, so a typo is never read as zero. */
export const toCents = (s: string) => scaled(s, 2);
export const toMicro = (s: string) => scaled(s, 6);

export function money(cents: number | null | undefined, symbol = ""): string {
  const c = cents ?? 0;
  const a = Math.abs(c);
  return `${c < 0 ? "-" : ""}${symbol ? symbol + " " : ""}${Math.floor(a / 100).toLocaleString("en-US")}.${String(a % 100).padStart(2, "0")}`;
}
export function qty(micro: number | null | undefined): string {
  const m = micro ?? 0;
  const a = Math.abs(m);
  const f = String(a % MICRO).padStart(6, "0").replace(/0+$/, "");
  return `${m < 0 ? "-" : ""}${Math.floor(a / MICRO).toLocaleString("en-US")}${f ? "." + f : ""}`;
}
export const plain = (cents: number) => `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
export const plainQty = (micro: number) => qty(micro).replace(/,/g, "");

export function ean13(digits12: string): string {
  const sum = [...digits12].reduce((a, d, i) => a + Number(d) * (i % 2 ? 3 : 1), 0);
  return digits12 + ((10 - (sum % 10)) % 10);
}
export const validEan13 = (c: string) => /^\d{13}$/.test(c) && ean13(c.slice(0, 12)) === c;
