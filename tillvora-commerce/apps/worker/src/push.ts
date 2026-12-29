/** Tells the administrator's phone about news. A notification carries no text: the phone then shows a fixed line. */
import { openTotp, sealTotp } from "./auth";
import { type Env, Fail, log, now } from "./env";

/** Paid orders, new questions and computer change requests, newest first. No names or addresses. */
export const news = async (e: Env, since: number) => (await e.DB.prepare(`SELECT * FROM (
  SELECT 'orders' AS kind, id, paid_at AS at FROM orders WHERE payment_state = 'paid' AND paid_at > ?1
  UNION ALL SELECT 'tickets', id, created_at FROM support_tickets WHERE created_at > ?1
  UNION ALL SELECT 'licenses', id, created_at FROM transfer_requests WHERE created_at > ?1) ORDER BY at DESC LIMIT 20`).bind(since).all<{ kind: string; id: string; at: number }>()).results;

const url64 = (u: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(u as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** Only the push services of the phone and browser makers: the server never calls any other address it is given. */
export function pushService(endpoint: string) {
  let u: URL; try { u = new URL(endpoint); } catch { return false; }
  return u.protocol === "https:" && !u.port && /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(u.hostname);
}
type State = { public_key: string; private_enc: string };
export async function pushKey(e: Env): Promise<State> {
  const read = () => e.DB.prepare("SELECT public_key, private_enc FROM push_state WHERE id = 1").first<State>();
  const have = await read(); if (have) return have;
  if (!e.SESSION_SECRET) throw new Fail(503, "SETUP", "Sign-in is not set up yet.");
  const k = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  await e.DB.prepare("INSERT INTO push_state VALUES (1,?,?,?) ON CONFLICT DO NOTHING").bind(url64((await crypto.subtle.exportKey("raw", k.publicKey)) as ArrayBuffer), await sealTotp(e.SESSION_SECRET, JSON.stringify(await crypto.subtle.exportKey("jwk", k.privateKey))), now()).run();
  return (await read())!;
}
async function send(e: Env, s: State, endpoint: string) {
  const key = await crypto.subtle.importKey("jwk", JSON.parse(await openTotp(e.SESSION_SECRET!, s.private_enc)), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const part = (o: object) => url64(new TextEncoder().encode(JSON.stringify(o))), body = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: now() + 12 * 3600, sub: e.APP_URL })}`;
  const jwt = `${body}.${url64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(body)))}`;
  return fetch(endpoint, { method: "POST", headers: { Authorization: `vapid t=${jwt}, k=${s.public_key}`, TTL: "86400", Urgency: "high", "Content-Length": "0" }, redirect: "manual" });
}
/** Runs after a change and on the timer. The same event is told once. It must never break the work that caused it. */
export async function tellAdmin(e: Env) {
  try {
    const s = await e.DB.prepare("SELECT public_key, private_enc, told_at FROM push_state WHERE id = 1").first<State & { told_at: number }>();
    if (!s) return;
    const n = await news(e, s.told_at); if (!n.length) return;
    const claimed = await e.DB.prepare("UPDATE push_state SET told_at = ?1 WHERE id = 1 AND told_at < ?1").bind(n[0].at).run();
    if (!claimed.meta.changes) return;
    const subs = (await e.DB.prepare("SELECT p.endpoint FROM push_subscriptions p JOIN admin_users a ON a.id = p.admin_id WHERE a.active = 1 LIMIT 20").all<{ endpoint: string }>()).results;
    for (const { endpoint } of subs) {
      const r = await send(e, s, endpoint);
      if (r.status === 404 || r.status === 410) await e.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(endpoint).run();
      else if (!r.ok) log("push_refused", { status: r.status });
    }
  } catch (x) { log("push_failed", { message: String(x).slice(0, 200) }); }
}
