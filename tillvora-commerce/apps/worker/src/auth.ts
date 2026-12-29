import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { audit, type Env, Fail, limit, log, now, sha, token, rid } from "./env";

export type App = { Bindings: Env; Variables: { ip: string } };
type C = Context<App>;
const opts = { path: "/", secure: true, httpOnly: true, sameSite: "Lax" as const };
/** Only the owner's own address may open the admin, whatever the database says. */
const mayAdmin = (e: Env, mail: string | null | undefined) => !!mail && !!e.ADMIN_EMAIL && (e.ADMIN_EMAIL === "*" || mail.toLowerCase() === e.ADMIN_EMAIL.toLowerCase());
const NAME = { customer: "__Host-tv", admin: "__Host-tva" };
export type Customer = { id: string; email: string; name: string };
export type Admin = { id: string; email: string; name: string; permissions: Set<string>; mfaAt: number };

export async function requestLink(e: Env, email: string, purpose: "customer" | "admin", locale: string) {
  await limit(e, `link:${purpose}:${email}`, 4, 900);
  if (purpose === "admin" && !mayAdmin(e, email)) return;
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
export async function openTotp(secret: string, s: string) { const [iv, d] = s.split("."); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: un(iv) }, await aes(secret), un(d))); }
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
  const u = mayAdmin(e, mail) ? await e.DB.prepare("SELECT id, totp_secret_enc FROM admin_users WHERE email = ? AND active = 1").bind(mail).first<{ id: string; totp_secret_enc: string }>() : null;
  if (!u) throw new Fail(400, "SIGN_IN", "This link has expired or was already used. Ask for a new one.");
  if (u.totp_secret_enc && !u.totp_secret_enc.startsWith("pending:")) return null;
  if (!e.SESSION_SECRET) throw new Fail(503, "SETUP", "Sign-in is not set up yet.");
  const secret = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[b & 31]).join("");
  const r = await e.DB.prepare("UPDATE admin_users SET totp_secret_enc = ? WHERE id = ? AND totp_secret_enc = ?").bind(`pending:${await sealTotp(e.SESSION_SECRET, secret)}`, u.id, u.totp_secret_enc).run();
  if (!r.meta.changes) throw new Fail(409, "RETRY", "Open the link again.");
  return { secret, uri: `otpauth://totp/TILLVORA:${encodeURIComponent(mail!)}?secret=${secret}&issuer=TILLVORA` };
}
/** Email link plus code. With a password it also sets that password, which ends every older sign-in and forgets every device. */
export async function verifyAdmin(c: C, tok: string, code: string, password?: string) {
  const e = c.env;
  // The code is checked before the link is used up, so a typing mistake does not cost a new email
  const mail = await e.DB.prepare("SELECT email FROM email_verification_tokens WHERE token_hash = ? AND purpose = 'admin' AND used_at IS NULL AND expires_at > ?").bind(await sha(tok), now()).first<string>("email");
  if (password !== undefined && mail) weak(password, mail);
  const u = mayAdmin(e, mail) ? await e.DB.prepare("SELECT id FROM admin_users WHERE email = ? AND active = 1").bind(mail).first<string>("id") : null;
  if (!u || !(await checkTotp(e, u, code)) || !(await consume(e, tok, "admin"))) { if (u) await audit(e, u, "admin_signin_failed", c.get("ip"), { outcome: "refused" }).run(); log("admin_signin_failed"); throw new Fail(400, "SIGN_IN", "The link or code is not valid."); }
  if (password !== undefined) {
    await e.DB.batch([
      e.DB.prepare("INSERT INTO admin_passwords VALUES (?1,?2,?3) ON CONFLICT(admin_id) DO UPDATE SET hash = ?2, changed_at = ?3").bind(u, await sealPassword(e.SESSION_SECRET!, password), now()),
      e.DB.prepare("DELETE FROM sessions WHERE kind = 'admin' AND subject_id = ?").bind(u), e.DB.prepare("DELETE FROM admin_devices WHERE admin_id = ?").bind(u), e.DB.prepare("DELETE FROM push_subscriptions WHERE admin_id = ?").bind(u),
      e.DB.prepare("UPDATE email_verification_tokens SET used_at = ?1 WHERE email = ?2 AND purpose = 'admin' AND used_at IS NULL").bind(now(), mail),
      audit(e, u, "admin_password_set", u),
    ]);
    await trust(c, u, null);
  }
  await start(c, "admin", u, 8 * 3600, now());
  await audit(e, u, "admin_signin", c.get("ip")).run();
}

// Admin: password --------------------------------------------------------------------------------
const DEVICE = "__Host-tvd", DEVICE_DAYS = 180, ROUNDS = 100_000; // the most rounds a Worker allows
const COMMON = /^(.)\1+$|password|passw0rd|qwerty|123456|tillvora|harshapex|iloveyou|admin/i;
function weak(p: string, mail: string) {
  if (p.length < 10 || p.length > 200) throw new Fail(400, "PASSWORD", "Use at least 10 characters.");
  if (COMMON.test(p) || p.toLowerCase().includes(mail.split("@")[0].toLowerCase())) throw new Fail(400, "PASSWORD", "This password is too easy to guess. Do not use your email, the shop name or 123456.");
}
/** PBKDF2, then a seal with the session secret: a copy of the database alone is not enough to try passwords. */
async function derive(secret: string, p: string, salt: Uint8Array) {
  const E = new TextEncoder(), raw = await crypto.subtle.importKey("raw", E.encode(p.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as Uint8Array<ArrayBuffer>, iterations: ROUNDS }, raw, 256);
  return new Uint8Array(await crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", E.encode(`password:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), bits));
}
export async function sealPassword(secret: string, p: string) { const salt = crypto.getRandomValues(new Uint8Array(16)); return `v1.${b64(salt)}.${b64(await derive(secret, p, salt))}`; }
async function samePassword(secret: string, p: string, stored: string | null | undefined) {
  // An unknown address takes the same work as a known one
  const [, salt, want] = (stored ?? `v1.${b64(new Uint8Array(16))}.${b64(new Uint8Array(32))}`).split(".");
  const a = await derive(secret, p, un(salt)), b = un(want); let d = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0 && !!stored;
}
/** Remembers this phone or computer, under a new value each time. */
async function trust(c: C, id: string, old: string | null) {
  const tok = token(), t = now();
  await c.env.DB.batch([c.env.DB.prepare("DELETE FROM admin_devices WHERE token_hash = ? OR expires_at < ?").bind(old ?? "", t), c.env.DB.prepare("INSERT INTO admin_devices VALUES (?,?,?,?,?)").bind(await sha(tok), id, t, t, t + DEVICE_DAYS * 86400)]);
  setCookie(c, DEVICE, tok, { ...opts, sameSite: "Strict", maxAge: DEVICE_DAYS * 86400 });
}
/** Email and password. A phone or computer not seen before also needs the authenticator code, once. */
export async function loginAdmin(c: C, email: string, password: string, code: string | undefined) {
  const e = c.env, t = now(), cookie = getCookie(c, DEVICE);
  if (!e.SESSION_SECRET) throw new Fail(503, "SETUP", "Sign-in is not set up yet.");
  const u = mayAdmin(e, email) ? await e.DB.prepare("SELECT a.id, p.hash FROM admin_users a LEFT JOIN admin_passwords p ON p.admin_id = a.id WHERE a.email = ? AND a.active = 1").bind(email).first<{ id: string; hash: string | null }>() : null;
  const device = u && cookie ? await e.DB.prepare("SELECT token_hash FROM admin_devices WHERE token_hash = ? AND admin_id = ? AND expires_at > ?").bind(await sha(cookie), u.id, t).first<string>("token_hash") : null;
  // Said before the password is looked at, and for every address, so it tells a stranger nothing
  if (!device && !code) throw new Fail(403, "NEW_DEVICE", "This phone or computer is new here. Enter the code from your authenticator app too. It is asked once.");
  // A stranger's wrong tries cannot lock out the owner's own phone
  await limit(e, device ? `apw-device:${device}` : `apw-new:${email}`, 10, 900);
  const ok = (await samePassword(e.SESSION_SECRET, password, u?.hash)) && (!!device || (await checkTotp(e, u!.id, code!)));
  if (!ok) { await audit(e, u?.id ?? "unknown", "admin_signin_failed", c.get("ip"), { outcome: "refused" }).run(); log("admin_signin_failed"); throw new Fail(400, "SIGN_IN", "The email, password or code is not right."); }
  await trust(c, u!.id, device);
  if (!device) await e.DB.prepare("INSERT INTO email_outbox (id, job_key, to_email, template, locale, data_json, next_at, created_at) VALUES (?,?,?,'alert','en',?,?,?)").bind(rid("eml"), `device:${token().slice(0, 32)}`, email, JSON.stringify({ text: "A new phone or computer signed in to your admin. If this was not you, choose a new password now", url: `${e.APP_URL}/admin` }), t, t).run();
  await start(c, "admin", u!.id, 8 * 3600, t);
  await audit(e, u!.id, "admin_signin", c.get("ip"), { data: { new_device: !device } }).run();
}
export async function admin(c: C, permission: string): Promise<Admin> {
  const tok = getCookie(c, NAME.admin);
  const r = tok ? await c.env.DB.prepare("SELECT a.id, a.email, a.name, s.mfa_at FROM sessions s JOIN admin_users a ON a.id = s.subject_id WHERE s.token_hash = ? AND s.kind = 'admin' AND s.expires_at > ? AND a.active = 1").bind(await sha(tok), now()).first<{ id: string; email: string; name: string; mfa_at: number }>() : null;
  if (!r || !mayAdmin(c.env, r.email)) throw new Fail(401, "SIGN_IN", "Sign in to continue.");
  const p = await c.env.DB.prepare("SELECT DISTINCT permission FROM role_permissions WHERE role IN (SELECT role FROM role_assignments WHERE admin_id = ?)").bind(r.id).all<{ permission: string }>();
  const a = { id: r.id, email: r.email, name: r.name, mfaAt: r.mfa_at, permissions: new Set(p.results.map((x) => x.permission)) };
  if (permission && !a.permissions.has(permission)) { await audit(c.env, a.id, "access_refused", c.req.path.slice(0, 120), { outcome: "refused", reason: permission }).run(); throw new Fail(403, "ROLE", "Your role does not allow this."); }
  return a;
}
/** Sensitive actions carry a fresh authenticator code. */
export async function stepUp(c: C, a: Admin, code: unknown) { if (typeof code !== "string" || !(await checkTotp(c.env, a.id, code))) { await audit(c.env, a.id, "code_refused", c.req.path.slice(0, 120), { outcome: "refused" }).run(); throw new Fail(403, "CODE", "Enter the current code from your authenticator app."); } }
