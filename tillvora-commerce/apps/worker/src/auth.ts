import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { audit, type Env, Fail, limit, log, now, sha, token, rid } from "./env";

export type App = { Bindings: Env; Variables: { ip: string } };
type C = Context<App>;
const opts = { path: "/", secure: true, httpOnly: true, sameSite: "Lax" as const };
const NAME = { customer: "__Host-tv", admin: "__Host-tva" };
export type Customer = { id: string; email: string; name: string };
export type Admin = { id: string; email: string; name: string; permissions: Set<string>; mfaAt: number };

export async function requestLink(e: Env, email: string, purpose: "customer" | "admin", locale: string) {
  await limit(e, `link:${purpose}:${email}`, 4, 900);
  const known = purpose === "customer" ? await e.DB.prepare("SELECT 1 FROM customer_emails WHERE email = ?").bind(email).first() : await e.DB.prepare("SELECT 1 FROM admin_users WHERE email = ? AND active = 1").bind(email).first();
  if (!known) return; // the caller answers the same way for every address
  const tok = token(), t = now();
  await e.DB.batch([
    e.DB.prepare("INSERT INTO email_verification_tokens VALUES (?,?,?,?,NULL,?)").bind(await sha(tok), email, purpose, t + 900, t),
    // The token travels in the fragment, which browsers do not send to servers or in referrers
    e.DB.prepare("INSERT INTO email_outbox (id, job_key, to_email, template, locale, data_json, next_at, created_at) VALUES (?,?,?,'magic_link',?,?,?,?)").bind(rid("eml"), `link:${(await sha(tok)).slice(0, 32)}`, email, locale, JSON.stringify({ url: `${e.APP_URL}/${purpose === "admin" ? "admin" : "account"}#token=${tok}` }), t, t),
  ]);
}
async function consume(e: Env, tok: string, purpose: string) {
  const t = now();
  return e.DB.prepare("UPDATE email_verification_tokens SET used_at = ?1 WHERE token_hash = ?2 AND purpose = ?3 AND used_at IS NULL AND expires_at > ?1 RETURNING email").bind(t, await sha(tok), purpose).first<string>("email");
}
async function start(c: C, kind: "customer" | "admin", id: string, seconds: number, mfa: number | null) {
  const old = getCookie(c, NAME[kind]), tok = token(), t = now();
  await c.env.DB.batch([c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ? OR expires_at < ?").bind(old ? await sha(old) : "", t), c.env.DB.prepare("INSERT INTO sessions VALUES (?,?,?,?,?,?)").bind(await sha(tok), kind, id, mfa, t + seconds, t)]);
  setCookie(c, NAME[kind], tok, { ...opts, maxAge: seconds });
}
export async function verifyCustomer(c: C, tok: string) {
  const mail = await consume(c.env, tok, "customer");
  if (!mail) throw new Fail(400, "LINK", "This link has expired or was already used. Ask for a new one.");
  const id = await c.env.DB.prepare("UPDATE customer_emails SET verified_at = COALESCE(verified_at, ?) WHERE email = ? RETURNING customer_id").bind(now(), mail).first<string>("customer_id");
  await start(c, "customer", id!, 14 * 86400, null);
}
export async function customer(c: C): Promise<Customer> {
  const tok = getCookie(c, NAME.customer);
  const r = tok ? await c.env.DB.prepare("SELECT u.id, u.name, m.email FROM sessions s JOIN customers u ON u.id = s.subject_id JOIN customer_emails m ON m.customer_id = u.id WHERE s.token_hash = ? AND s.kind = 'customer' AND s.expires_at > ? AND m.verified_at IS NOT NULL LIMIT 1").bind(await sha(tok), now()).first<Customer>() : null;
  if (!r) throw new Fail(401, "SIGN_IN", "Sign in to continue.");
  return r;
}
export async function logout(c: C, kind: "customer" | "admin") {
  const tok = getCookie(c, NAME[kind]);
  if (tok) await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha(tok)).run();
  deleteCookie(c, NAME[kind], opts);
}

// Admin: email link plus authenticator code ------------------------------------------------------
async function aes(secret: string) { return crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`totp:${secret}`)), "AES-GCM", false, ["encrypt", "decrypt"]); }
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)), un = (s: string) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
export async function sealTotp(secret: string, base32: string) { const iv = crypto.getRandomValues(new Uint8Array(12)); return `${b64(iv)}.${b64(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aes(secret), new TextEncoder().encode(base32))))}`; }
async function openTotp(secret: string, s: string) { const [iv, d] = s.split("."); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: un(iv) }, await aes(secret), un(d))); }
export async function totpAt(base32: string, step: number) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = "";
  for (const c of base32.replace(/=+$/, "")) bits += A.indexOf(c).toString(2).padStart(5, "0");
  const key = await crypto.subtle.importKey("raw", Uint8Array.from(bits.match(/.{8}/g)!, (b) => parseInt(b, 2)), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const m = new DataView(new ArrayBuffer(8)); m.setUint32(4, step); m.setUint32(0, Math.floor(step / 2 ** 32));
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, m.buffer)), o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1_000_000).padStart(6, "0");
}
async function checkTotp(e: Env, id: string, code: string) {
  await limit(e, `totp:${id}`, 8, 900);
  const u = await e.DB.prepare("SELECT totp_secret_enc FROM admin_users WHERE id = ?").bind(id).first<string>("totp_secret_enc");
  if (!u || !e.SESSION_SECRET || !/^\d{6}$/.test(code)) return false;
  const pending = u.startsWith("pending:");
  const secret = await openTotp(e.SESSION_SECRET, pending ? u.slice(8) : u), cur = Math.floor(now() / 30);
  // Each code works once: the last accepted time step only moves forward
  for (const s of [cur - 1, cur, cur + 1]) if ((await totpAt(secret, s)) === code) return !!(await e.DB.prepare("UPDATE admin_users SET totp_last_step = ?1, totp_secret_enc = ?3 WHERE id = ?2 AND totp_last_step < ?1 AND totp_secret_enc = ?4").bind(s, id, pending ? u.slice(8) : u, u).run()).meta.changes;
  return false;
}
/**
 * First sign-in of a new administrator, who has no authenticator yet: shows a new secret to the holder of a valid email
 * link. It becomes final with the first correct code. After that this answers null for ever.
 */
export async function enrollAdmin(e: Env, tok: string) {
  const mail = await e.DB.prepare("SELECT email FROM email_verification_tokens WHERE token_hash = ? AND purpose = 'admin' AND used_at IS NULL AND expires_at > ?").bind(await sha(tok), now()).first<string>("email");
  const u = mail ? await e.DB.prepare("SELECT id, totp_secret_enc FROM admin_users WHERE email = ? AND active = 1").bind(mail).first<{ id: string; totp_secret_enc: string }>() : null;
  if (!u) throw new Fail(400, "SIGN_IN", "This link has expired or was already used. Ask for a new one.");
  if (u.totp_secret_enc && !u.totp_secret_enc.startsWith("pending:")) return null;
  if (!e.SESSION_SECRET) throw new Fail(503, "SETUP", "Sign-in is not set up yet.");
  const secret = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[b & 31]).join("");
  const r = await e.DB.prepare("UPDATE admin_users SET totp_secret_enc = ? WHERE id = ? AND totp_secret_enc = ?").bind(`pending:${await sealTotp(e.SESSION_SECRET, secret)}`, u.id, u.totp_secret_enc).run();
  if (!r.meta.changes) throw new Fail(409, "RETRY", "Open the link again.");
  return { secret, uri: `otpauth://totp/TILLVORA:${encodeURIComponent(mail!)}?secret=${secret}&issuer=TILLVORA` };
}
export async function verifyAdmin(c: C, tok: string, code: string) {
  // The code is checked before the link is used up, so a typing mistake does not cost a new email
  const mail = await c.env.DB.prepare("SELECT email FROM email_verification_tokens WHERE token_hash = ? AND purpose = 'admin' AND used_at IS NULL AND expires_at > ?").bind(await sha(tok), now()).first<string>("email");
  const u = mail ? await c.env.DB.prepare("SELECT id FROM admin_users WHERE email = ? AND active = 1").bind(mail).first<string>("id") : null;
  if (!u || !(await checkTotp(c.env, u, code)) || !(await consume(c.env, tok, "admin"))) { if (u) await audit(c.env, u, "admin_signin_failed", c.get("ip"), { outcome: "refused" }).run(); log("admin_signin_failed"); throw new Fail(400, "SIGN_IN", "The link or code is not valid."); }
  await start(c, "admin", u, 8 * 3600, now());
  await audit(c.env, u, "admin_signin", c.get("ip")).run();
}
export async function admin(c: C, permission: string): Promise<Admin> {
  const tok = getCookie(c, NAME.admin);
  const r = tok ? await c.env.DB.prepare("SELECT a.id, a.email, a.name, s.mfa_at FROM sessions s JOIN admin_users a ON a.id = s.subject_id WHERE s.token_hash = ? AND s.kind = 'admin' AND s.expires_at > ? AND a.active = 1").bind(await sha(tok), now()).first<{ id: string; email: string; name: string; mfa_at: number }>() : null;
  if (!r) throw new Fail(401, "SIGN_IN", "Sign in to continue.");
  const p = await c.env.DB.prepare("SELECT DISTINCT permission FROM role_permissions WHERE role IN (SELECT role FROM role_assignments WHERE admin_id = ?)").bind(r.id).all<{ permission: string }>();
  const a = { id: r.id, email: r.email, name: r.name, mfaAt: r.mfa_at, permissions: new Set(p.results.map((x) => x.permission)) };
  if (permission && !a.permissions.has(permission)) { await audit(c.env, a.id, "access_refused", c.req.path.slice(0, 120), { outcome: "refused", reason: permission }).run(); throw new Fail(403, "ROLE", "Your role does not allow this."); }
  return a;
}
/** Sensitive actions carry a fresh authenticator code. */
export async function stepUp(c: C, a: Admin, code: unknown) { if (typeof code !== "string" || !(await checkTotp(c.env, a.id, code))) { await audit(c.env, a.id, "code_refused", c.req.path.slice(0, 120), { outcome: "refused" }).run(); throw new Fail(403, "CODE", "Enter the current code from your authenticator app."); } }
