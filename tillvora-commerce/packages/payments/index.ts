/**
 * Payments.lk hosted checkout. Contract read from https://payments.lk/developers/api and the types of
 * @payments-lk/node 0.4.1 on 2026-12-28. Re-check both before switching on real keys.
 */
import { GatewayCheckout } from "../contracts";

export class GatewayError extends Error {
  constructor(public kind: "retry" | "ambiguous" | "config" | "rejected", public code: string) { super(`Payment gateway: ${code}`); }
}
export interface CheckoutBody { amountCents: number; currency: "LKR"; description: string; reference: string; successUrl: string; cancelUrl: string; locale: "en" | "si"; customer: { name: string; email: string; phone?: string } }
type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export class PaymentsLk {
  constructor(private key: string, private fetcher: Fetcher = (u, i) => fetch(u, i), private base = "https://api.payments.lk") {}
  private async send(path: string, init: RequestInit, write: boolean): Promise<GatewayCheckout> {
    let r: Response;
    try {
      r = await this.fetcher(`${this.base}${path}`, { ...init, redirect: "manual", signal: AbortSignal.timeout(12_000), headers: { ...init.headers, Authorization: `Bearer ${this.key}`, "Content-Type": "application/json" } });
    } catch { throw new GatewayError(write ? "ambiguous" : "retry", "NETWORK"); }
    const body = (await r.json().catch(() => null)) as { code?: string } | null;
    if (!r.ok) {
      const code = String(body?.code ?? `HTTP_${r.status}`).slice(0, 60);
      if (r.status === 429) throw new GatewayError("retry", code);
      if (r.status >= 500 || (r.status === 409 && write)) throw new GatewayError(write ? "ambiguous" : "retry", code);
      throw new GatewayError([401, 403].includes(r.status) ? "config" : "rejected", code);
    }
    const p = GatewayCheckout.safeParse(body); // the API sends the checkout itself, with no wrapper
    if (!p.success) console.error(JSON.stringify({ event: "gateway_shape", fields: p.error.issues.map((i) => i.path.join(".")).slice(0, 10) }));
    if (!p.success) throw new GatewayError(write ? "ambiguous" : "retry", "UNEXPECTED_RESPONSE");
    return p.data;
  }
  create(body: string, idempotencyKey: string) { return this.send("/v1/checkouts", { method: "POST", body, headers: { "Idempotency-Key": idempotencyKey } }, true); }
  get(id: string) { return this.send(`/v1/checkouts/${encodeURIComponent(id)}`, { method: "GET" }, false); }
}

/** Only an https page on payments.lk may receive the customer. */
export const safeCheckoutUrl = (u: string) => { try { const x = new URL(u); return x.protocol === "https:" && (x.hostname === "payments.lk" || x.hostname.endsWith(".payments.lk")) && !x.username && !x.port; } catch { return false; } };

const hex = (s: string) => Uint8Array.from(s.match(/../g)!, (x) => parseInt(x, 16));
/** t=<unix>,v1=<hex>[,v1=<hex>] over "<t>.<raw body>". WebCrypto verify compares in constant time. */
export async function verifySignature(raw: Uint8Array, header: string | null, secrets: string[], now = Math.floor(Date.now() / 1000), tolerance = 300): Promise<boolean> {
  if (!header || header.length > 1000) return false;
  let t: string | null = null;
  const sigs: string[] = [];
  for (const part of header.split(",")) {
    const m = part.trim().match(/^(t|v1)=([0-9a-fA-F]+)$/);
    if (!m) { if (/^(t|v1)=/.test(part.trim())) return false; continue; }
    if (m[1] === "t") { if (t !== null || !/^\d{9,11}$/.test(m[2])) return false; t = m[2]; } else { if (m[2].length !== 64) return false; sigs.push(m[2]); }
  }
  if (!t || !sigs.length || sigs.length > 5 || Math.abs(now - Number(t)) > tolerance) return false;
  const prefix = new TextEncoder().encode(`${t}.`), msg = new Uint8Array(prefix.length + raw.length);
  msg.set(prefix); msg.set(raw, prefix.length);
  let ok = false;
  for (const s of secrets.filter((x) => x.length >= 16)) {
    const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(s), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    for (const v of sigs) if (await crypto.subtle.verify("HMAC", k, hex(v), msg)) ok = true;
  }
  return ok;
}
export async function sign(raw: string, secret: string, t: number) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${t}.${raw}`));
  return `t=${t},v1=${[...new Uint8Array(s)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}
