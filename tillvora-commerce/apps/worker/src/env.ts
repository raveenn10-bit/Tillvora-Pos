export interface Env {
  DB: D1Database; /** Missing until R2 is switched on for the account. */ RELEASES?: R2Bucket; ASSETS: Fetcher;
  APP_URL: string;
  /** The one address that may open the admin. Missing: nobody can. "*" is for tests and local work only. */ ADMIN_EMAIL?: string;
  /** off: no checkout. fixture: built-in fake gateway, localhost only. test / live: Payments.lk. */
  PAYMENTS_MODE: "off" | "fixture" | "test" | "live";
  LICENSE_KEY_ID: string; LICENSE_PUBLIC_KEY: string; EMAIL_FROM: string;
  PAYMENTS_LK_SECRET_KEY?: string; PAYMENTS_LK_WEBHOOK_SECRET?: string; PAYMENTS_LK_WEBHOOK_SECRET_PREVIOUS?: string;
  /** Real money. Kept apart from the sandbox: other keys, other webhook address, other licence key. */
  PAYMENTS_LK_LIVE_SECRET_KEY?: string; PAYMENTS_LK_LIVE_WEBHOOK_SECRET?: string; PAYMENTS_LK_LIVE_WEBHOOK_SECRET_PREVIOUS?: string;
  LICENSE_LIVE_KEY_ID?: string; LICENSE_LIVE_PUBLIC_KEY?: string; LICENSE_LIVE_SIGNING_PRIVATE_KEY?: string;
  LICENSE_SIGNING_PRIVATE_KEY?: string; SESSION_SECRET?: string; EMAIL_PROVIDER_API_KEY?: string; /** Same thing under the provider's own name. */ RESEND_API_KEY?: string;
}
export const PROVIDER = "payments.lk";
export const isLocal = (e: Env) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(e.APP_URL);
export const mode = (e: Env): "test" | "live" => (e.PAYMENTS_MODE === "live" ? "live" : "test");
export type Mode = "test" | "live";
/** Everything that differs between the sandbox and real sales, chosen by the ORDER's environment, never by the caller. */
export const creds = (e: Env, m: Mode) => m === "live"
  ? { payKey: e.PAYMENTS_LK_LIVE_SECRET_KEY, hooks: [e.PAYMENTS_LK_LIVE_WEBHOOK_SECRET, e.PAYMENTS_LK_LIVE_WEBHOOK_SECRET_PREVIOUS], keyId: e.LICENSE_LIVE_KEY_ID ?? "", pub: e.LICENSE_LIVE_PUBLIC_KEY ?? "", seed: e.LICENSE_LIVE_SIGNING_PRIVATE_KEY }
  : { payKey: e.PAYMENTS_LK_SECRET_KEY, hooks: [e.PAYMENTS_LK_WEBHOOK_SECRET, e.PAYMENTS_LK_WEBHOOK_SECRET_PREVIOUS], keyId: e.LICENSE_KEY_ID, pub: e.LICENSE_PUBLIC_KEY, seed: e.LICENSE_SIGNING_PRIVATE_KEY };
/** Sandbox buyers see sandbox builds only, and the other way round. */
export const channel = (m: string) => (m === "live" ? "stable" : "sandbox");
export const now = () => Math.floor(Date.now() / 1000);
const A = "abcdefghijklmnopqrstuvwxyz0123456789";
export function rid(prefix: string, n = 24) { const b = crypto.getRandomValues(new Uint8Array(n * 2)); let s = ""; for (const x of b) { if (s.length === n) break; if (x < 252) s += A[x % 36]; } return `${prefix}_${s.padEnd(n, "0")}`; }
export const token = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
export async function sha(s: string | Uint8Array) { const h = await crypto.subtle.digest("SHA-256", typeof s === "string" ? new TextEncoder().encode(s) : (s as Uint8Array<ArrayBuffer>)); return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join(""); }
export class Fail extends Error { constructor(public status: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 429 | 500 | 502 | 503, public code: string, message: string) { super(message); } }
export const setting = async (e: Env, k: string) => (await e.DB.prepare("SELECT value FROM application_settings WHERE key = ?").bind(k).first<string>("value")) ?? "";
export const audit = (e: Env, actor: string, action: string, target: string, o: { outcome?: string; reason?: string; data?: unknown } = {}) =>
  e.DB.prepare("INSERT INTO audit_logs (actor, action, target, outcome, reason, data_json, created_at) VALUES (?,?,?,?,?,?,?)").bind(actor, action, target, o.outcome ?? "ok", o.reason ?? null, o.data ? JSON.stringify(o.data) : null, now());
/** One home or office gets a whole /64 of IPv6 addresses, so a limit per single address could be walked around. */
export function network(ip: string) {
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [a, b] = ip.toLowerCase().split("::"), h = a ? a.split(":") : [], z = b ? b.split(":") : [];
  const full = b === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - z.length)).fill("0"), ...z];
  return `${full.slice(0, 4).map((x) => parseInt(x || "0", 16).toString(16)).join(":")}::/64`;
}
export async function limit(e: Env, bucket: string, max: number, seconds: number) {
  const t = now(), key = await sha(bucket);
  const r = await e.DB.prepare("INSERT INTO rate_limits VALUES (?1, 1, ?2) ON CONFLICT(bucket) DO UPDATE SET count = CASE WHEN resets_at <= ?3 THEN 1 ELSE count + 1 END, resets_at = CASE WHEN resets_at <= ?3 THEN ?2 ELSE resets_at END RETURNING count").bind(key, t + seconds, t).first<{ count: number }>();
  if ((r?.count ?? 0) > max) throw new Fail(429, "TOO_MANY", "Too many tries. Wait a few minutes and try again.");
}
export const money = (c: number) => `LKR ${Math.floor(c / 100).toLocaleString("en-US")}.${String(c % 100).padStart(2, "0")}`;
/** Structured, without names, addresses, tokens or bodies. */
export const log = (event: string, d: Record<string, string | number | null | undefined> = {}) => console.log(JSON.stringify({ event, ...d }));
/** File storage, or a clear answer when it is not set up. The rest of the site works without it. */
export function store(e: Env): R2Bucket { if (!e.RELEASES) throw new Fail(503, "STORAGE_OFF", "File storage is not set up yet."); return e.RELEASES; }
