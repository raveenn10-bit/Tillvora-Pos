/**
 * A stand-in for Payments.lk on a developer's own computer. It answers with the documented field names and signs its
 * events the same way, so the real adapter and webhook code run unchanged. Unreachable unless PAYMENTS_MODE is
 * "fixture" AND the site address is localhost.
 */
import { sign } from "../../../packages/payments";
import { type Env, now, rid, sha } from "./env";
import { esc } from "../../../packages/email";
export const FIXTURE_SECRET = "whsec_local_fixture_only_not_a_secret";
type Chk = { id: string; pay: string; body: Record<string, any>; status: string; paid: string; expires: number };
const read = async (e: Env, k: string) => { const v = await e.DB.prepare("SELECT value FROM application_settings WHERE key = ?").bind(`fixture:${k}`).first<string>("value"); return v ? (JSON.parse(v) as Chk) : null; };
const write = (e: Env, k: string, v: Chk) => e.DB.prepare("INSERT INTO application_settings VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(`fixture:${k}`, JSON.stringify(v)).run();
const payment = (c: Chk) => ({ object: "payment", id: c.pay, mode: "test", status: c.paid, amountCents: c.body.amountCents, currency: c.body.currency, reference: c.body.reference, checkoutId: c.id, description: c.body.description, customer: null });
const view = (e: Env, c: Chk) => ({ object: "checkout", id: c.id, mode: "test", status: c.status, url: `${e.APP_URL}/__fixture/pay/${c.id}`, expiresAt: new Date(c.expires * 1000).toISOString(), payment: payment(c) });

export async function fixtureFetch(e: Env, url: string, init: RequestInit): Promise<Response> {
  const path = new URL(url).pathname, h = new Headers(init.headers);
  if (init.method === "POST" && path === "/v1/checkouts") {
    const key = `key:${await sha(h.get("Idempotency-Key") ?? "")}`, old = await read(e, key);
    if (old) return Response.json({ checkout: view(e, (await read(e, old.id)) ?? old) }, { status: 201 });
    const c: Chk = { id: rid("chk"), pay: rid("pay"), body: JSON.parse(String(init.body)), status: "open", paid: "requires_payment_method", expires: now() + 1800 };
    await write(e, c.id, c); await write(e, key, c);
    return Response.json({ checkout: view(e, c) }, { status: 201 });
  }
  const c = await read(e, path.split("/").pop()!);
  return c ? Response.json({ checkout: view(e, c) }) : Response.json({ code: "NOT_FOUND" }, { status: 404 });
}
export async function fixturePage(e: Env, id: string): Promise<Response> {
  const c = await read(e, id);
  if (!c) return new Response("Not found", { status: 404 });
  return new Response(`<!doctype html><meta name="viewport" content="width=device-width"><title>Local payment test</title><body style="font-family:sans-serif;max-width:420px;margin:60px auto;padding:0 16px"><p style="background:#fde68a;padding:10px">Local test page. No card is needed and no money moves.</p><h1 style="font-size:20px">${esc(c.body.description)}</h1><p>LKR ${(c.body.amountCents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}</p><form method="post"><button name="r" value="succeeded">Payment succeeds</button> <button name="r" value="failed">Payment fails</button> <button name="r" value="cancel">Go back</button></form>`, { headers: { "Content-Type": "text/html;charset=utf-8" } });
}
/** Returns the signed event for the caller to deliver, and where the browser goes next. */
export async function fixtureDecide(e: Env, id: string, r: string) {
  const c = await read(e, id);
  if (!c || c.status !== "open") return null;
  if (r === "cancel") return { next: c.body.cancelUrl as string };
  c.paid = r === "succeeded" ? "succeeded" : "failed"; if (r === "succeeded") c.status = "completed";
  await write(e, id, c);
  const raw = JSON.stringify({ id: rid("evt"), object: "event", type: `payment.${c.paid}`, mode: "test", created: new Date().toISOString(), data: payment(c) });
  return { next: `${c.body.successUrl}&checkout=${c.id}&status=${c.paid}`, raw, signature: await sign(raw, FIXTURE_SECRET, now()) };
}
