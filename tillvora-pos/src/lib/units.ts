/**
 * Exact integer-scaled arithmetic helpers for TILLVORA POS.
 * Money is stored in integer cents (100 = Rs. 1.00).
 * Quantities are stored in integer micro-units (1_000_000 = 1.000000).
 */

export const MICRO_SCALE = 1_000_000;

export function parseToCents(input: string): number {
  const clean = input.replace(/,/g, "").trim();
  if (!clean) return 0;
  const match = clean.match(/^(-?)(\d+)(?:\.(\d*))?$/);
  if (!match) return 0;
  const sign = match[1] === "-" ? -1 : 1;
  const whole = parseInt(match[2], 10);
  const fracRaw = (match[3] ?? "").padEnd(2, "0").slice(0, 2);
  const frac = parseInt(fracRaw, 10);
  return sign * (whole * 100 + frac);
}

export function formatCents(cents: number, symbol = "Rs."): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(cents));
  const whole = Math.floor(abs / 100).toLocaleString("en-US");
  const frac = String(abs % 100).padStart(2, "0");
  return symbol ? `${sign}${symbol} ${whole}.${frac}` : `${sign}${whole}.${frac}`;
}

export function parseToMicro(input: string): number {
  const clean = input.replace(/,/g, "").trim();
  if (!clean) return 0;
  const match = clean.match(/^(\d+)(?:\.(\d*))?$/);
  if (!match) return 0;
  const whole = parseInt(match[1], 10);
  const fracRaw = (match[2] ?? "").padEnd(6, "0").slice(0, 6);
  const frac = parseInt(fracRaw, 10);
  return whole * MICRO_SCALE + frac;
}

export function formatMicro(micro: number, decimals = 3): string {
  const sign = micro < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(micro));
  const whole = Math.floor(abs / MICRO_SCALE);
  if (decimals === 0) return `${sign}${whole}`;
  const fracStr = String(abs % MICRO_SCALE)
    .padStart(6, "0")
    .slice(0, decimals);
  return `${sign}${whole}.${fracStr}`;
}

/**
 * Exact BigInt line gross calculation: round_half_up((qty_micro * unit_price_cents) / 1_000_000)
 */
export function calcLineGrossCents(qtyMicro: number, unitPriceCents: number): number {
  const num = BigInt(Math.trunc(qtyMicro)) * BigInt(Math.trunc(unitPriceCents));
  const rounded = (num + 500_000n) / 1_000_000n;
  return Number(rounded);
}

/**
 * Computes and validates EAN-13 check digit.
 */
export function computeEan13Checksum(digits12: string): string {
  if (!/^\d{12}$/.test(digits12)) {
    throw new Error("EAN-13 base requires exactly 12 numeric digits");
  }
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = parseInt(digits12[i], 10);
    sum += i % 2 === 0 ? d : d * 3;
  }
  const check = (10 - (sum % 10)) % 10;
  return `${digits12}${check}`;
}

export function validateEan13(code: string): boolean {
  if (!/^\d{13}$/.test(code)) return false;
  return computeEan13Checksum(code.slice(0, 12)) === code;
}
