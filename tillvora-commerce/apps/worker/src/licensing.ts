import { openLicense, openRequest, signLicense } from "../../../packages/licensing";
import type { Envelope } from "../../../packages/contracts";
import { audit, creds, type Env, Fail, now, rid, sha } from "./env";
type Row = Record<string, any>;
const CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export async function makeCode(e: Env, licenseId: string) {
  return saveCode(e, licenseId, crypto.getRandomValues(new Uint8Array(20)));
}
/** The code in the receipt email. It is worked out from the message id and a secret, so a retry sends the same text and the code itself is never stored. */
export async function mailCode(e: Env, licenseId: string, mailId: string) {
  if (!e.SESSION_SECRET) throw new Error("SESSION_SECRET is not set");
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(e.SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return (await saveCode(e, licenseId, new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`mail-code:${mailId}:${licenseId}`))).slice(0, 20))).code;
}
/** Several codes may be open for one licence (the emailed one and one shown in the account). The licence still allows only its number of computers. */
async function saveCode(e: Env, licenseId: string, bytes: Uint8Array) {
  const raw = [...bytes].map((b) => CODE[b % 32]).join(""), code = `TLV-${raw.match(/.{5}/g)!.join("-")}`, t = now();
  await e.DB.batch([e.DB.prepare("DELETE FROM activation_codes WHERE license_id = ? AND used_binding IS NULL AND expires_at < ?").bind(licenseId, t), e.DB.prepare("INSERT INTO activation_codes VALUES (?,?,?,NULL,?) ON CONFLICT(code_hash) DO NOTHING").bind(await sha(code), licenseId, t + 7 * 86400, t)]);
  return { code, expires_at: t + 7 * 86400 };
}

/** Reserves a computer slot and returns the signed licence. The same computer always gets the same licence back. */
export async function activate(e: Env, licenseId: string, input: unknown, actor: string): Promise<Envelope> {
  const r = await openRequest(input);
  if (!r) throw new Fail(400, "REQUEST", "This is not a valid activation request file.");
  const t = now();
  if (r.created_at < t - 14 * 86400 || r.created_at > t + 86400) throw new Fail(400, "REQUEST_OLD", "This request is too old, or the computer's date is wrong. Make a new request file.");
  const l = await e.DB.prepare("SELECT l.*, n.edition_id, n.state AS ent_state FROM licenses l JOIN entitlements n ON n.id = l.entitlement_id WHERE l.id = ?").bind(licenseId).first<Row>();
  if (!l) throw new Fail(404, "NOT_FOUND", "Licence not found.");
  const k = creds(e, l.environment); // a sandbox purchase is signed with the sandbox key, which the program for sale does not know
  if (!k.seed || !k.keyId || !k.pub) throw new Fail(503, "NOT_READY", "Activation is not available right now.");
  if (l.state !== "active" || l.ent_state !== "active") throw new Fail(403, "DISABLED", "New activations are switched off for this licence.");
  if (r.major_version > l.max_major_version) throw new Fail(403, "VERSION", "This licence does not cover this version.");
  const used = await e.DB.prepare("SELECT license_id, device_binding FROM activation_requests WHERE nonce = ?").bind(r.nonce).first<Row>();
  if (used && (used.license_id !== licenseId || used.device_binding !== r.binding)) throw new Fail(409, "REPLAY", "This request was already used.");
  // Count and insert are one statement, so two computers can never both take the last slot
  const [, ins] = await e.DB.batch([
    e.DB.prepare("INSERT INTO activation_requests VALUES (?,?,?,?) ON CONFLICT DO NOTHING").bind(r.nonce, licenseId, r.binding, t),
    e.DB.prepare(`INSERT INTO activations (id, license_id, device_binding, device_label, app_version, issued_at) SELECT ?1,?2,?3,?4,?5,?6 WHERE (SELECT COUNT(*) FROM activations WHERE license_id = ?2 AND state = 'active') < (SELECT max_devices FROM licenses WHERE id = ?2 AND state = 'active')
      ON CONFLICT(license_id, device_binding) DO UPDATE SET state = 'active', released_at = NULL, issued_at = excluded.issued_at WHERE activations.state = 'released'`).bind(rid("act"), licenseId, r.binding, r.device_label, r.app_version, t),
  ]);
  const a = await e.DB.prepare("SELECT * FROM activations WHERE license_id = ? AND device_binding = ? AND state = 'active'").bind(licenseId, r.binding).first<Row>();
  if (!a) throw new Fail(409, "DEVICE_LIMIT", l.max_devices > 1 ? `This licence is already in use on ${l.max_devices} computers. Ask for a computer change in your account.` : "This licence is already in use on another computer. Ask for a computer change in your account.");
  if (ins.meta.changes) await audit(e, actor, "activated", licenseId, { data: { activation: a.id } }).run();
  const f = await e.DB.prepare("SELECT feature FROM edition_features WHERE edition_id = ?1 UNION SELECT feature FROM license_features WHERE license_id = ?2 ORDER BY feature").bind(l.edition_id, l.id).all<{ feature: string }>();
  const env = await signLicense({ type: "license", schema_version: 1, product_id: "tillvora-pos", license_id: l.id, activation_id: a.id, edition: l.edition_id, features: f.results.map((x) => x.feature), max_major_version: l.max_major_version, updates_until: l.updates_until ?? null, issued_at: a.issued_at, device_binding: r.binding, environment: l.environment }, k.seed, k.keyId);
  // A wrong key pair in the configuration must fail here, not on the customer's computer
  if (!(await openLicense(env, k.keyId, k.pub))) throw new Fail(500, "NOT_READY", "Activation is not available right now.");
  return env;
}

/** A computer that is already activated asks for its licence again, for example after a custom function was added. Its own signature is the proof, so no code is needed and no new place is used. */
export async function refresh(e: Env, licenseId: string, request: unknown) {
  const r = await openRequest(request);
  if (!r || !(await e.DB.prepare("SELECT 1 FROM activations WHERE license_id = ? AND device_binding = ? AND state = 'active'").bind(licenseId, r.binding).first())) throw new Fail(404, "NOT_ACTIVE", "This computer is not active on that licence. Use an activation code from your account.");
  return activate(e, licenseId, request, "refresh");
}

export async function redeem(e: Env, code: string, request: unknown) {
  const h = await sha(code.trim().toUpperCase()), t = now();
  const c = await e.DB.prepare("SELECT * FROM activation_codes WHERE code_hash = ? AND expires_at > ?").bind(h, t).first<Row>();
  const r = c && (await openRequest(request));
  // A licence for one computer: a used code is finished. For several: the same code serves each one, and activate() below counts the places.
  const many = !!c && ((await e.DB.prepare("SELECT max_devices FROM licenses WHERE id = ?").bind(c.license_id).first<number>("max_devices")) ?? 1) > 1;
  if (!c || !r || (c.used_binding && c.used_binding !== r.binding && !many)) throw new Fail(400, "CODE", "This activation code is not valid. Get a new one from your account.");
  const env = await activate(e, c.license_id, request, "activation-code");
  await e.DB.prepare("UPDATE activation_codes SET used_binding = ? WHERE code_hash = ? AND used_binding IS NULL").bind(r.binding, h).run();
  return env;
}
