/** Runs inside the real Workers runtime with local D1 and R2. Payments.lk and the mail provider are replaced at fetch(). */
import { tellAdmin } from "../apps/worker/src/push";
import { applyD1Migrations, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env as rawEnv } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../apps/worker/src/index";
import { adminApi } from "../apps/worker/src/admin";
import { type Env, network } from "../apps/worker/src/env";
import { backup } from "../apps/worker/src/backup";
import { sealTotp, totpAt } from "../apps/worker/src/auth";
import { cron, sendMail } from "../apps/worker/src/jobs";
import { sign, verifySignature } from "../packages/payments";
import { b64u, canonical, openLicense } from "../packages/licensing";
import { render } from "../packages/email";

type Any = any;
const env = rawEnv as unknown as Env & { MIGRATIONS: Any; VECTORS: Any };
const SECRET = "whsec_vitest_current_secret";
let gw: Map<string, Any>, keys: Map<string, string>, mails: Any[], gwMode: "ok" | "timeout" | "500" | "declined" | "mismatch", mailDown: boolean, n = 0;

beforeEach(async () => {
  const t = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '_cf%' AND name NOT LIKE 'sqlite%'").all<{ name: string }>();
  if (!t.results.length) await applyD1Migrations(env.DB, env.MIGRATIONS);
  else await env.DB.batch(["DROP TRIGGER IF EXISTS audit_no_delete", ...["download_events", "download_grants", "activation_codes", "activation_requests", "transfer_requests", "activations", "license_features", "licenses", "entitlements", "receipts", "promotions", "fulfillment_jobs", "email_outbox", "refunds", "payment_transactions", "payment_events", "payment_attempts", "coupon_redemptions", "policy_acceptances", "order_items", "orders", "coupons", "release_entitlements", "release_artifacts", "releases", "support_tickets", "push_subscriptions", "push_state", "admin_passwords", "admin_devices", "sessions", "email_verification_tokens", "customer_emails", "customers", "role_assignments", "admin_users", "rate_limits", "audit_logs"].map((x) => `DELETE FROM ${x}`), "CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_logs BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END"].map((s) => env.DB.prepare(s)));
  env.PAYMENTS_MODE = "test";
  await env.DB.batch(["UPDATE prices SET owner_approved_at = NULL", "UPDATE application_settings SET value = '0' WHERE key = 'allow_unsigned_installer'", "DELETE FROM edition_features WHERE edition_id = 'lite'", "DELETE FROM prices WHERE edition_id = 'lite'", "DELETE FROM editions WHERE id = 'lite'"].map((x) => env.DB.prepare(x)));
  await env.DB.prepare("INSERT INTO application_settings VALUES ('sales_enabled','1') ON CONFLICT(key) DO UPDATE SET value = '1'").run();
  await publish();
  gw = new Map(); keys = new Map(); mails = []; gwMode = "ok"; mailDown = false;
  vi.stubGlobal("fetch", async (u: string, i: RequestInit) => {
    if (u.startsWith("https://api.resend.com")) { if (mailDown) return new Response("", { status: 500 }); mails.push({ ...JSON.parse(String(i.body)), key: new Headers(i.headers).get("Idempotency-Key") }); return Response.json({ id: "m1" }); }
    if (!u.startsWith("https://api.payments.lk/v1/checkouts")) throw new Error(`unexpected request to ${u}`);
    const h = new Headers(i.headers);
    const live = h.get("Authorization") === "Bearer sk_live_vitest"; if (!live) expect(h.get("Authorization")).toBe("Bearer sk_test_vitest"); const md = live ? "live" : "test";
    if (gwMode === "500") return Response.json({ code: "INTERNAL" }, { status: 500 });
    if (gwMode === "declined") return Response.json({ code: "VALIDATION_FAILED" }, { status: 400 });
    if (i.method === "POST") {
      const k = h.get("Idempotency-Key")!, b = JSON.parse(String(i.body));
      expect(k).toMatch(/^[\w:.-]{8,255}$/); expect(b.lineItems).toBeUndefined();
      let id = keys.get(k);
      if (!id) { id = `chk_${++n}`; keys.set(k, id); gw.set(id, { object: "checkout", id, mode: md, status: "open", url: `https://pay.payments.lk/${id}`, expiresAt: new Date(Date.now() + 18e5).toISOString(), payment: { id: `pay_${n}`, mode: md, status: "requires_payment_method", amountCents: b.amountCents - (gwMode === "mismatch" ? 1 : 0), currency: b.currency, reference: b.reference, checkoutId: id } }); }
      if (gwMode === "timeout") throw new Error("timeout");
      return Response.json(gw.get(id), { status: 201 });
    }
    const c = gw.get(u.split("/").pop()!);
    return c ? Response.json(c) : Response.json({ code: "NOT_FOUND" }, { status: 404 });
  });
});
async function publish(version = "1.1.0", state = "published") {
  const bytes = new TextEncoder().encode("MZ test bytes, not an installer"), sha = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await env.RELEASES!.put(`k/${version}`, bytes);
  await env.DB.batch([env.DB.prepare("INSERT INTO releases (id, version, channel, major, state, released_at, created_at) VALUES (?,?,'sandbox',1,?,1,1)").bind(`rel_${version}`, version, state), env.DB.prepare("INSERT INTO release_artifacts VALUES (?,?,'installer','TillvoraPOS-Setup-v1.1.0.exe',?,'application/octet-stream',?,?,'signed','clean')").bind(`art_${version}`, `rel_${version}`, `k/${version}`, bytes.length, sha), env.DB.prepare("INSERT INTO release_entitlements SELECT ?, id FROM editions").bind(`rel_${version}`)]);
}

class Browser {
  jar = new Map<string, string>();
  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const h = new Headers({ ...(method !== "GET" ? { Origin: env.APP_URL, "Content-Type": "application/json" } : {}), Cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "), ...headers });
    const ctx = createExecutionContext();
    const r = await worker.fetch(new Request(env.APP_URL + path, { method, headers: h, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) }) as Any, env, ctx);
    await waitOnExecutionContext(ctx);
    for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(";")[0].split("="); expect(c).toMatch(/HttpOnly/i); expect(c).toMatch(/Secure/i); expect(c).toMatch(/SameSite=(Lax|Strict)/i); if (v && !/Max-Age=0/i.test(c)) this.jar.set(k, v); else this.jar.delete(k); }
    return r;
  }
  async json(method: string, path: string, body?: unknown) { const r = await this.req(method, path, body); return { status: r.status, body: (await r.json()) as Any }; }
}
const order = (o: object = {}) => ({ edition: "professional", quantity: 1, name: "Nimal Perera", email: "nimal@example.com", locale: "en", clientRequestId: crypto.randomUUID(), acceptTerms: true, ...o });
const buy = async (b: Browser, o: object = {}) => { const r = await b.json("POST", "/api/checkout", order(o)); expect(r.status, JSON.stringify(r.body)).toBe(201); return r.body.order as string; };
const chk = (ord: string) => [...gw.values()].find((c) => c.payment.reference === ord)!;
const event = (type: string, data: object, o: object = {}) => ({ id: `evt_${crypto.randomUUID().slice(0, 12)}`, object: "event", type, mode: "test", created: new Date().toISOString(), data, ...o });
const hook = async (ev: object | string, o: { secret?: string; t?: number; sig?: string; type?: string } = {}) => { const raw = typeof ev === "string" ? ev : JSON.stringify(ev); return new Browser().req("POST", "/api/webhooks/payments-lk", raw, { Origin: "", "Content-Type": o.type ?? "application/json", "Payments-Signature": o.sig ?? (await sign(raw, o.secret ?? SECRET, o.t ?? Math.floor(Date.now() / 1000))) }); };
const paidEvent = (ord: string, o: object = {}) => event("payment.succeeded", { ...chk(ord).payment, status: "succeeded", ...o });
const num = async (q: string, ...b: Any[]) => (await env.DB.prepare(q).bind(...b).first<number>("n")) ?? 0;
const one = (table: string) => num(`SELECT COUNT(*) n FROM ${table}`);
const state = async (ord: string) => env.DB.prepare("SELECT payment_state, refund_state, review_flag FROM orders WHERE id = ?").bind(ord).first<Any>();
async function device(label = "Counter", o: object = {}) {
  const k = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair, pub = b64u((await crypto.subtle.exportKey("raw", k.publicKey)) as ArrayBuffer), id = crypto.randomUUID();
  const make = async (x: object = {}) => { const body = new TextEncoder().encode(canonical({ type: "activation-request", product_id: "tillvora-pos", app_version: "1.1.0", major_version: 1, created_at: Math.floor(Date.now() / 1000), device_label: label, device_public_key: pub, installation_id: id, nonce: crypto.randomUUID().replace(/-/g, ""), ...o, ...x })); return { format: "tillvora-activation-request-v1", key_id: "device", payload: b64u(body), signature: b64u(await crypto.subtle.sign("Ed25519", k.privateKey, body)) }; };
  return { make };
}
async function signIn(email: string) { const b = new Browser(); await b.req("POST", "/api/auth/request-link", { email }); const m = mails.filter((x) => x.to[0] === email && /#token=/.test(x.text)).pop(); const tok = m.text.match(/#token=([0-9a-f]{64})/)[1]; expect((await b.json("POST", "/api/auth/verify", { token: tok })).status).toBe(200); return { b, tok }; }
const licences = async (b: Browser, ord: string) => (await b.json("GET", `/api/orders/${ord}/status`)).body;

describe("happy path", () => {
  it("prices on the server, pays, fulfils once, downloads and activates", async () => {
    const b = new Browser(), ord = await buy(b);
    expect(chk(ord).payment.amountCents).toBe(2_500_000);
    let s = await licences(b, ord);
    expect(s.payment_state).toBe("pending"); expect(s.licenses).toBeUndefined();
    expect((await hook(paidEvent(ord))).status).toBe(200);
    s = await licences(b, ord);
    expect(s.payment_state).toBe("paid"); expect(s.licenses).toHaveLength(1);
    expect(mails.filter((m) => /Your TILLVORA POS licence/.test(m.subject))).toHaveLength(1);
    expect(mails[0].text).not.toMatch(/api\/download|r2\./);
    const g = await b.json("POST", "/api/download-grants", { entitlement_id: s.licenses[0].entitlement_id, artifact_id: s.files[0].id });
    const d = await b.req("GET", g.body.url);
    expect(d.headers.get("Cache-Control")).toBe("no-store");
    expect(await d.text()).toBe("MZ test bytes, not an installer");
    const code = (await b.json("POST", `/api/licenses/${s.licenses[0].license_id}/activation-code`, {})).body.code;
    const dev = await device(), r = await new Browser().req("POST", "/api/activation/complete", { token: code, request: await dev.make() }, { Origin: "" });
    const lic = (await r.json()) as Any, v = await openLicense(lic, env.LICENSE_KEY_ID, env.LICENSE_PUBLIC_KEY);
    expect(v).toMatchObject({ type: "license", edition: "professional", environment: "test", product_id: "tillvora-pos", features: ["assisted_setup", "core"] });
    expect(JSON.stringify(v)).not.toMatch(/nimal|example\.com/i);
    const rc = await b.req("GET", `/api/receipts/${s.receipt}`);
    expect(await rc.text()).toContain("LKR 25,000.00");
  });
});

describe("price and order input", () => {
  it.each([["unknown edition", { edition: "gold" }, 400], ["quantity zero", { quantity: 0 }, 400], ["huge quantity", { quantity: 11 }, 400], ["fractional quantity", { quantity: 1.5 }, 400], ["client price", { amountCents: 100 }, 400], ["client currency", { currency: "USD" }, 400], ["terms not accepted", { acceptTerms: false }, 400], ["bad email", { email: "x" }, 400], ["unknown coupon", { coupon: "NOPE" }, 400]])("%s is refused", async (_n, o, st) => { expect((await new Browser().json("POST", "/api/checkout", order(o))).status).toBe(st); expect(gw.size).toBe(0); });
  it("expired and used-up coupons", async () => {
    await env.DB.batch([env.DB.prepare("INSERT INTO coupons (code, percent_bps, expires_at, created_at) VALUES ('OLD', 1000, 5, 1)"), env.DB.prepare("INSERT INTO coupons (code, percent_bps, max_uses, created_at) VALUES ('ONCE', 1000, 1, 1)")]);
    expect((await new Browser().json("POST", "/api/checkout", order({ coupon: "OLD" }))).status).toBe(400);
    const r = await Promise.all([1, 2, 3, 4].map((i) => new Browser().json("POST", "/api/checkout", order({ coupon: "ONCE", email: `c${i}@example.com` }))));
    expect(r.filter((x) => x.status === 201)).toHaveLength(1);
    expect([...gw.values()][0].payment.amountCents).toBe(2_250_000);
  });
  it("sales stay closed until every condition holds", async () => {
    const closed = async () => (await new Browser().json("POST", "/api/checkout", order())).body.error?.code;
    await env.DB.prepare("UPDATE application_settings SET value = '0' WHERE key = 'sales_enabled'").run(); expect(await closed()).toBe("SALES_CLOSED");
    await env.DB.prepare("UPDATE application_settings SET value = '1' WHERE key = 'sales_enabled'").run(); await env.DB.prepare("UPDATE releases SET state = 'withdrawn'").run(); expect(await closed()).toBe("SALES_CLOSED");
    await env.DB.prepare("UPDATE releases SET state = 'published'").run(); env.PAYMENTS_MODE = "live"; expect(await closed()).toBe("SALES_CLOSED"); env.PAYMENTS_MODE = "off"; expect(await closed()).toBe("SALES_CLOSED");
    expect(gw.size).toBe(0);
  });
  it("requests from other sites are refused", async () => { for (const p of ["/api/checkout", "/api/auth/request-link", "/api/support"]) expect((await new Browser().req("POST", p, order(), { Origin: "https://evil.test" })).status).toBe(403); });
  it("the local payment stand-in does not exist on a public address", async () => { env.PAYMENTS_MODE = "fixture"; expect((await new Browser().req("GET", "/__fixture/pay/x")).status).toBe(404); expect((await new Browser().json("POST", "/api/checkout", order())).status).toBe(503); });
});

describe("gateway trouble", () => {
  it("a timeout is retried with the same key and body, so one checkout exists", async () => {
    gwMode = "timeout"; const b = new Browser(), id = crypto.randomUUID();
    expect((await b.json("POST", "/api/checkout", order({ clientRequestId: id }))).status).toBe(502);
    expect((await b.json("POST", "/api/checkout", order({ clientRequestId: id }))).status).toBe(409);
    const ord = (await env.DB.prepare("SELECT id FROM orders").first<string>("id"))!;
    gwMode = "ok";
    const { startAttempt } = await import("../apps/worker/src/orders");
    expect((await startAttempt(env, ord)).url).toContain("payments.lk"); expect(gw.size).toBe(1); expect(await one("payment_attempts")).toBe(1);
  });
  it("a refusal and a wrong amount never send the customer on", async () => { for (const m of ["declined", "mismatch", "500"] as const) { gwMode = m; const r = await new Browser().json("POST", "/api/checkout", order()); expect(r.status).toBe(502); expect(r.body.url).toBeUndefined(); } });
});

describe("webhook signature", () => {
  it("refuses forged, stale, altered and malformed deliveries", async () => {
    const ord = await buy(new Browser()), ev = paidEvent(ord), raw = JSON.stringify(ev), t = Math.floor(Date.now() / 1000), good = await sign(raw, SECRET, t), v1 = good.split("v1=")[1];
    const bad: [string, Response][] = [["other secret", await hook(ev, { secret: "whsec_wrong_secret_value" })], ["stale", await hook(ev, { t: t - 301 })], ["future", await hook(ev, { t: t + 400 })], ["byte change", await hook(raw.replace("2500000", "2500001"), { sig: good })], ["reformatted", await hook(JSON.stringify(ev, null, 1), { sig: good })], ["none", await hook(ev, { sig: "" })], ["two timestamps", await hook(raw, { sig: `t=${t},t=${t},v1=${v1}` })], ["short", await hook(raw, { sig: `t=${t},v1=abcd` })], ["no v1", await hook(raw, { sig: `t=${t}` })], ["form post", await hook(ev, { type: "text/plain" })]];
    for (const [name, r] of bad) expect(r.status, name).toBeGreaterThanOrEqual(400);
    expect(await one("payment_events")).toBe(0); expect((await state(ord)).payment_state).toBe("pending");
  });
  it("accepts either secret while one is being replaced", async () => {
    const raw = "{}", t = 1_800_000_000, a = await sign(raw, SECRET, t), b = await sign(raw, "whsec_vitest_previous_secret", t), u = new TextEncoder().encode(raw);
    expect(await verifySignature(u, b, [SECRET, "whsec_vitest_previous_secret"], t)).toBe(true);
    expect(await verifySignature(u, `t=${t},v1=${"0".repeat(64)},v1=${a.split("v1=")[1]}`, [SECRET], t)).toBe(true);
    expect(await verifySignature(u, a, [""], t)).toBe(false);
    expect((await hook(paidEvent(await buy(new Browser())), { secret: "whsec_vitest_previous_secret" })).status).toBe(200);
  });
});

describe("what does not count as paid", () => {
  it.each([["amount", { amountCents: 100 }], ["currency", { currency: "USD" }], ["reference", { reference: "ord_aaaaaaaaaaaaaaaaaaaaaaaa" }], ["payment id", { id: "pay_other" }], ["status", { status: "requires_capture" }], ["live mode inside a test event", { mode: "live" }]])("wrong %s", async (_n, o) => { const ord = await buy(new Browser()); expect((await hook(paidEvent(ord, o))).status).toBe(200); expect((await state(ord)).payment_state).toBe("pending"); expect(await one("entitlements")).toBe(0); });
  it("failure, authorisation, ping, unknown order, wrong environment", async () => {
    const ord = await buy(new Browser()), p = chk(ord).payment;
    for (const ev of [event("payment.authorized", { ...p, status: "requires_capture" }), event("test.ping", { object: "ping", endpointId: "we_1" }), event("something.new", {}), event("payment.succeeded", { ...p, status: "succeeded", id: "pay_x", checkoutId: "chk_x", reference: "nothing" })]) expect((await hook(ev)).status).toBe(200);
    expect((await hook(paidEvent(ord), {})).status).toBe(200); // the genuine one still works afterwards
    const o2 = await buy(new Browser(), { email: "b@example.com" });
    expect((await hook({ ...paidEvent(o2), mode: "live" })).status).toBe(400);
    await hook(event("payment.failed", { ...chk(o2).payment, status: "failed" })); expect((await state(o2)).payment_state).toBe("failed");
    expect(await one("entitlements")).toBe(1);
  });
  it("a success address typed into the browser changes nothing", async () => { const b = new Browser(), ord = await buy(b); await b.req("GET", `/api/orders/${ord}/status?status=succeeded&checkout=chk_1`); await b.json("POST", `/api/orders/${ord}/reconcile`, {}); expect((await state(ord)).payment_state).toBe("pending"); });
});

describe("exactly once", () => {
  it("duplicate events, and the webhook racing the return page", async () => {
    const b = new Browser(), ord = await buy(b, { quantity: 3 }), ev = paidEvent(ord), c = chk(ord);
    c.status = "completed"; c.payment.status = "succeeded";
    const r = await Promise.all([hook(ev), hook(ev), b.req("POST", `/api/orders/${ord}/reconcile`, {}), hook(paidEvent(ord)), b.req("POST", `/api/orders/${ord}/reconcile`, {}), hook(ev)]);
    r.forEach((x) => expect(x.status).toBe(200));
    expect([await one("payment_transactions"), await one("entitlements"), await one("licenses"), await one("receipts"), await num("SELECT COUNT(*) n FROM email_outbox WHERE template = 'paid'")]).toEqual([1, 3, 3, 1, 1]);
  });
  it("the same event id with another body is an anomaly", async () => { const ord = await buy(new Browser()), ev = paidEvent(ord); await hook(ev); expect((await hook({ ...ev, created: "2020-01-01T00:00:00Z" })).status).toBe(409); expect(await num("SELECT COUNT(*) n FROM audit_logs WHERE action = 'event_body_changed'")).toBe(1); });
  it("late failure or expiry cannot undo a payment", async () => { const ord = await buy(new Browser()); await hook(paidEvent(ord)); await hook(event("payment.failed", { ...chk(ord).payment, status: "failed" })); await hook(event("checkout.expired", { id: chk(ord).id })); expect((await state(ord)).payment_state).toBe("paid"); await expect(env.DB.prepare("UPDATE orders SET payment_state = 'pending'").run()).rejects.toThrow(); await expect(env.DB.prepare("UPDATE orders SET total_cents = 1").run()).rejects.toThrow(); });
  it("an event that arrives before the checkout is saved is kept and applied", async () => { const ord = await buy(new Browser()); await env.DB.prepare("UPDATE payment_attempts SET checkout_id = NULL, payment_id = NULL, state = 'created'").run(); await hook(paidEvent(ord)); expect(await num("SELECT COUNT(*) n FROM payment_events WHERE state = 'held'")).toBe(1); expect((await state(ord)).payment_state).toBe("pending"); const { startAttempt } = await import("../apps/worker/src/orders"); await startAttempt(env, ord); expect((await state(ord)).payment_state).toBe("paid"); });
  it("two successful payments for one order are flagged, not fulfilled twice", async () => {
    const b = new Browser(), ord = await buy(b), first = chk(ord);
    await env.DB.prepare("UPDATE payment_attempts SET state = 'expired'").run();
    expect((await b.json("POST", `/api/orders/${ord}/pay`, {})).status).toBe(200);
    const second = [...gw.values()].find((c) => c !== first)!;
    for (const c of [first, second]) await hook(event("payment.succeeded", { ...c.payment, status: "succeeded" }));
    expect((await state(ord)).review_flag).toBe("charged more than once"); expect([await one("payment_transactions"), await one("entitlements"), await one("licenses")]).toEqual([2, 1, 1]);
  });
  it("a missed webhook is recovered by the timer", async () => { const ord = await buy(new Browser()), c = chk(ord); c.status = "completed"; c.payment.status = "succeeded"; await env.DB.prepare("UPDATE payment_attempts SET created_at = created_at - 400").run(); await cron(env); expect((await state(ord)).payment_state).toBe("paid"); });
});

describe("refunds", () => {
  const refund = (ord: string, id: string, amountCents: number, type = "refund.succeeded") => hook(event(type, { id, mode: "test", paymentId: chk(ord).payment.id, status: type.split(".")[1], amountCents }));
  it("partial, duplicate, failed, then full", async () => {
    const b = new Browser(), ord = await buy(b); await hook(paidEvent(ord));
    await refund(ord, "re_1", 500_000); await refund(ord, "re_1", 500_000); await refund(ord, "re_2", 2_000_000, "refund.failed");
    expect((await state(ord)).refund_state).toBe("partial"); expect(await one("refunds")).toBe(2);
    expect((await licences(b, ord)).licenses[0].state).toBe("active");
    await refund(ord, "re_3", 2_000_000); await refund(ord, "re_3", 2_000_000, "refund.failed");
    expect((await state(ord)).refund_state).toBe("full");
    const s = await licences(b, ord); expect(s.licenses[0].state).toBe("disabled");
    expect((await b.json("POST", "/api/download-grants", { entitlement_id: s.licenses[0].entitlement_id, artifact_id: s.files[0].id })).status).toBe(404);
    expect((await b.json("POST", `/api/licenses/${s.licenses[0].license_id}/activation-code`, {})).status).toBe(403);
  });
});

describe("access", () => {
  it("downloads need payment, ownership and a live grant; resume works", async () => {
    const b = new Browser(), ord = await buy(b); await hook(paidEvent(ord)); const s = await licences(b, ord), ask = { entitlement_id: s.licenses[0].entitlement_id, artifact_id: s.files[0].id };
    expect((await new Browser().json("POST", "/api/download-grants", ask)).status).toBe(404);
    const { b: other } = await (async () => { await buy(new Browser(), { email: "other@example.com" }); return signIn("other@example.com"); })();
    expect((await other.json("POST", "/api/download-grants", ask)).status).toBe(404); expect((await other.json("GET", `/api/orders/${ord}/status`)).status).toBe(404); expect((await other.req("GET", `/api/receipts/${s.receipt}`)).status).toBe(404); expect((await other.json("POST", `/api/licenses/${s.licenses[0].license_id}/activation-code`, {})).status).toBe(404);
    const url = (await b.json("POST", "/api/download-grants", ask)).body.url;
    const p = await b.req("GET", url, undefined, { Range: "bytes=3-6" }); expect([p.status, await p.text(), p.headers.get("Content-Range")]).toEqual([206, "test", "bytes 3-6/31"]);
    expect(await (await b.req("GET", url, undefined, { Range: "bytes=-9" })).text()).toBe("installer"); expect((await b.req("GET", url, undefined, { Range: "bytes=99-" })).status).toBe(416);
    expect((await b.req("GET", `/api/download/${"0".repeat(64)}`)).status).toBe(404);
    await env.DB.prepare("UPDATE releases SET state = 'withdrawn'").run(); expect((await b.req("GET", url)).status).toBe(404); await env.DB.prepare("UPDATE releases SET state = 'published'").run();
    await env.DB.prepare("UPDATE download_grants SET expires_at = 1").run(); expect((await b.req("GET", url)).status).toBe(404);
    await env.RELEASES!.delete("k/1.1.0"); expect((await b.json("POST", "/api/download-grants", ask)).body.error.code).toBe("MISSING");
  });
  it("sign-in links work once, expire, and do not reveal who is a customer", async () => {
    await buy(new Browser()); const { b, tok } = await signIn("nimal@example.com");
    expect((await b.json("GET", "/api/account")).body.orders).toHaveLength(1);
    expect((await new Browser().json("POST", "/api/auth/verify", { token: tok })).status).toBe(400);
    const a = await new Browser().json("POST", "/api/auth/request-link", { email: "nimal@example.com" }), z = await new Browser().json("POST", "/api/auth/request-link", { email: "nobody@example.com" }); expect(a).toEqual(z);
    await env.DB.prepare("UPDATE email_verification_tokens SET expires_at = 1").run(); const last = mails.pop().text.match(/#token=([0-9a-f]{64})/)[1]; expect((await new Browser().json("POST", "/api/auth/verify", { token: last })).status).toBe(400);
    await b.json("POST", "/api/auth/logout", {}); expect((await b.json("GET", "/api/account")).status).toBe(401);
    expect(await num("SELECT COUNT(*) n FROM email_outbox WHERE state = 'sent' AND data_json LIKE '%#token=%'")).toBe(0);
  });
  it("too many sign-in requests are stopped", async () => { await buy(new Browser()); const r = []; for (let i = 0; i < 6; i++) r.push((await new Browser().json("POST", "/api/auth/request-link", { email: "nimal@example.com" })).status); expect(r.slice(-1)).toEqual([429]); });
});

describe("activation", () => {
  const ready = async (o: object = {}) => { const b = new Browser(), ord = await buy(b, o); await hook(paidEvent(ord)); const s = await licences(b, ord), id = s.licenses[0].license_id; return { b, id, act: (request: unknown) => b.json("POST", "/api/activation/request", { license_id: id, request }) }; };
  it("the last slot goes to one computer; the same computer gets the same licence again", async () => {
    const { act } = await ready({ edition: "standard" }), d = await Promise.all([1, 2, 3, 4, 5].map(() => device())), r = await Promise.all(d.map(async (x) => act(await x.make())));
    expect(r.filter((x) => x.status === 200)).toHaveLength(1); expect(r.filter((x) => x.body.error?.code === "DEVICE_LIMIT")).toHaveLength(4);
    const i = r.findIndex((x) => x.status === 200); expect((await act(await d[i].make())).body).toEqual(r[i].body); expect(await one("activations")).toBe(1);
  });
  it("refuses altered, borrowed, old and wrong requests", async () => {
    const { act } = await ready(), d = await device(), g = await d.make(), other = await (await device()).make();
    for (const x of [{ ...g, signature: other.signature }, { ...g, payload: other.payload }, { ...g, format: "x" }, null, "text", await d.make({ product_id: "x" }), await d.make({ created_at: 1000 }), await d.make({ extra: 1 })]) expect((await act(x)).status).toBe(400);
    expect((await act(await d.make({ major_version: 2 }))).status).toBe(403); expect(await one("activations")).toBe(0);
  });
  it("activation codes are tied to the first computer and expire", async () => {
    const { b, id } = await ready({ edition: "standard" }), code = (await b.json("POST", `/api/licenses/${id}/activation-code`, {})).body.code, d = await device(), go = async (t: string, r: unknown) => (await new Browser().json("POST", "/api/activation/complete", { token: t, request: r })).status;
    expect(await go("TLV-AAAAA-AAAAA-AAAAA-AAAAA", await d.make())).toBe(400); expect(await go(code, await d.make())).toBe(200); expect(await go(code.toLowerCase(), await d.make())).toBe(200); expect(await go(code, await (await device()).make())).toBe(400);
    await env.DB.prepare("UPDATE activation_codes SET expires_at = 1").run(); expect(await go(code, await d.make())).toBe(400);
  });
  it("Professional activates three computers and never a fourth, with one code", async () => {
    const { b, id, act } = await ready({ edition: "professional" }), code = (await b.json("POST", `/api/licenses/${id}/activation-code`, {})).body.code;
    const go = async (r: unknown) => (await new Browser().json("POST", "/api/activation/complete", { token: code, request: r })).status, four = await Promise.all([1, 2, 3, 4].map((x) => device(`PC ${x}`)));
    const got = await Promise.all(four.map(async (d) => go(await d.make()))); expect(got.filter((x) => x === 200)).toHaveLength(3); expect(got.filter((x) => x === 409)).toHaveLength(1);
    const out = four[got.indexOf(409)]; expect((await act(await out.make())).status).toBe(409); expect(await num(`SELECT COUNT(*) n FROM activations WHERE license_id = '${id}' AND state = 'active'`)).toBe(3);
    await env.DB.prepare("UPDATE activations SET state = 'released' WHERE license_id = ? AND device_label = ?").bind(id, `PC ${got.indexOf(200) + 1}`).run(); expect((await act(await out.make())).status).toBe(200); expect((await act(await four[got.indexOf(200)].make())).status).toBe(409);
  });
  it("a licence sold for one computer stays at one after the package grows", async () => {
    await env.DB.prepare("UPDATE editions SET max_devices = 1 WHERE id = 'professional'").run(); const b = new Browser(), ord = await buy(b); await env.DB.prepare("UPDATE editions SET max_devices = 3 WHERE id = 'professional'").run();
    await hook(paidEvent(ord)); expect((await licences(b, ord)).licenses[0].max_devices).toBe(1);
  });
  it("a computer change needs an admin with a fresh code", async () => {
    const { id, act } = await ready({ edition: "standard" }), old = await device(), next = await device(); await act(await old.make());
    const { b } = await signIn("nimal@example.com"), dev = (await b.json("GET", "/api/account")).body.devices[0], ask = { activation_id: dev.id, reason: "Hard disk failed", confirm: true };
    expect((await b.json("POST", `/api/licenses/${id}/transfer-request`, ask)).status).toBe(200); expect((await b.json("POST", `/api/licenses/${id}/transfer-request`, ask)).status).toBe(409); expect((await act(await next.make())).status).toBe(409);
    const { a, code } = await adminLogin("admin"), t = (await a.json("GET", "/api/admin/licenses")).body.transfers[0];
    expect((await a.json("POST", `/api/admin/transfers/${t.id}/decide`, { approve: true, reason: "Disk failure", totp: "000000" })).status).toBe(403);
    expect((await a.json("POST", `/api/admin/transfers/${t.id}/decide`, { approve: true, reason: "Disk failure", totp: await code() })).status).toBe(200);
    expect((await act(await next.make())).status).toBe(200); expect((await act(await old.make())).status).toBe(409);
  });
});

const TOTP = "JBSWY3DPEHPK3PXP";
async function adminLogin(role: string, email = `${role}@shop.test`) {
  const id = `adm_${role}`; await env.DB.batch([env.DB.prepare("INSERT INTO admin_users (id, email, name, totp_secret_enc, created_at) VALUES (?,?,?,?,1)").bind(id, email, role, await sealTotp(env.SESSION_SECRET!, TOTP)), env.DB.prepare("INSERT INTO role_assignments VALUES (?,?)").bind(id, role)]);
  const a = new Browser(); await a.req("POST", "/api/admin/auth/request-link", { email }); const tok = mails.pop().text.match(/#token=([0-9a-f]{64})/)[1];
  // Rewinding the last used step stands in for waiting 30 seconds
  const code = async () => { await env.DB.prepare("UPDATE admin_users SET totp_last_step = 0").run(); return totpAt(TOTP, Math.floor(Date.now() / 30_000)); };
  expect((await a.json("POST", "/api/admin/auth/verify", { token: tok, totp: "123" })).status).toBe(400);
  const c = await code(); expect((await a.json("POST", "/api/admin/auth/verify", { token: tok, totp: c })).status).toBe(200);
  return { a, code, id };
}
describe("admin", () => {
  it("a new administrator sets up the authenticator once, only with a valid link", async () => {
    await env.DB.batch([env.DB.prepare("INSERT INTO admin_users (id, email, name, totp_secret_enc, created_at) VALUES ('adm_new','new@shop.test','New','',1)"), env.DB.prepare("INSERT INTO role_assignments VALUES ('adm_new','owner')")]);
    const a = new Browser(), link = async () => { await a.req("POST", "/api/admin/auth/request-link", { email: "new@shop.test" }); return mails.pop().text.match(/#token=([0-9a-f]{64})/)[1]; }, enrol = (token: string) => a.json("POST", "/api/admin/auth/enroll", { token });
    expect((await enrol("0".repeat(64))).status).toBe(400);
    const tok = await link(), first = (await enrol(tok)).body.secret, second = (await enrol(tok)).body.secret, step = Math.floor(Date.now() / 30_000);
    expect(first).toMatch(/^[A-Z2-7]{32}$/); expect(second).not.toBe(first);
    expect((await a.json("POST", "/api/admin/auth/verify", { token: tok, totp: await totpAt(first, step) })).status).toBe(400);
    expect((await a.json("POST", "/api/admin/auth/verify", { token: tok, totp: await totpAt(second, step) })).status).toBe(200);
    expect((await a.json("GET", "/api/admin/me")).status).toBe(200); expect((await enrol(tok)).status).toBe(400);
    const again = (await enrol(await link())).body; expect(again).toEqual({ enrolled: true });
  });
  it("the owner signs in with a password; a new phone also needs the code, once", async () => {
    const { a, code, id } = await adminLogin("owner"), email = "owner@shop.test", good = "blue kettle 47 mango", link = async () => { await new Browser().req("POST", "/api/admin/auth/request-link", { email }); return mails.pop().text.match(/#token=([0-9a-f]{64})/)[1]; };
    const login = (b: Browser, password: string, totp?: string, mail = email) => b.json("POST", "/api/admin/auth/login", { email: mail, password, ...(totp ? { totp } : {}) });
    // No password yet: nothing opens, even with a right code
    expect((await login(new Browser(), good, await code())).status).toBe(400);
    const tok = await link(), set = async (password: string, b = new Browser()) => ({ b, r: await b.json("POST", "/api/admin/auth/verify", { token: tok, totp: await code(), password }) });
    for (const p of ["short", "password1234", "owner owner owner", "1111111111"]) expect((await set(p)).r.body.error.code, p).toBe("PASSWORD");
    const { b, r } = await set(good); expect(r.status).toBe(200); expect((await a.json("GET", "/api/admin/me")).status).toBe(401); // older sign-ins end
    const row = await env.DB.prepare("SELECT hash FROM admin_passwords WHERE admin_id = ?").bind(id).first<string>("hash"); expect(row).toMatch(/^v1\./); expect(row).not.toContain("kettle");
    // The phone that chose the password: email and password alone
    await b.req("POST", "/api/admin/auth/logout", {}); expect((await b.json("GET", "/api/admin/me")).status).toBe(401);
    expect((await login(b, "wrong password 99")).status).toBe(400); expect((await login(b, good)).status).toBe(200); expect((await b.json("GET", "/api/admin/me")).status).toBe(200);
    // Another phone: the same answer whether or not the password is right, then a code, then never again
    const n = new Browser(); for (const p of [good, "wrong password 99"]) expect((await login(n, p)).body.error.code).toBe("NEW_DEVICE");
    expect((await login(n, good, undefined, "stranger@example.com")).body.error.code).toBe("NEW_DEVICE");
    expect((await login(n, good, "000000")).status).toBe(400); expect((await login(n, "wrong password 99", await code())).status).toBe(400); expect((await login(n, good, await code())).status).toBe(200); expect(JSON.stringify(mails)).toContain("new phone or computer");
    await n.req("POST", "/api/admin/auth/logout", {}); expect((await login(n, good)).status).toBe(200);
    // Sensitive work still asks for a fresh code
    expect((await n.json("POST", "/api/admin/settings", { tax_bps: "0" })).status).not.toBe(200);
    // Signing out everywhere forgets every phone
    await n.req("POST", "/api/admin/auth/logout-all", {}); expect((await b.json("GET", "/api/admin/me")).status).toBe(401); expect((await login(b, good)).body.error.code).toBe("NEW_DEVICE");
  });
  it("a stranger's wrong passwords are stopped and do not lock out the owner's phone", async () => {
    const { code } = await adminLogin("owner"), email = "owner@shop.test", good = "blue kettle 47 mango", b = new Browser(); await b.req("POST", "/api/admin/auth/request-link", { email });
    expect((await b.json("POST", "/api/admin/auth/verify", { token: mails.pop().text.match(/#token=([0-9a-f]{64})/)[1], totp: await code(), password: good })).status).toBe(200);
    const out: number[] = []; for (let i = 0; i < 12; i++) out.push((await new Browser().json("POST", "/api/admin/auth/login", { email, password: `guess number ${i}`, totp: "123456" })).status);
    expect(out.slice(0, 10)).toEqual(Array(10).fill(400)); expect(out[11]).toBe(429);
    expect((await b.json("POST", "/api/admin/auth/login", { email, password: good })).status).toBe(200);
  });
  it("only the owner's address opens the admin, whatever the database says", async () => {
    const { a, code } = await adminLogin("owner"), E = env as any; expect((await a.json("GET", "/api/admin/me")).status).toBe(200);
    try {
      E.ADMIN_EMAIL = "someone.else@shop.test"; expect((await a.json("GET", "/api/admin/me")).status).toBe(401);
      const n = mails.length; await new Browser().req("POST", "/api/admin/auth/request-link", { email: "owner@shop.test" }); expect(mails.length).toBe(n);
      expect((await new Browser().json("POST", "/api/admin/auth/login", { email: "owner@shop.test", password: "blue kettle 47 mango", totp: await code() })).status).toBe(400);
      delete E.ADMIN_EMAIL; expect((await a.json("GET", "/api/admin/me")).status).toBe(401);
      E.ADMIN_EMAIL = "Owner@shop.test"; expect((await a.json("GET", "/api/admin/me")).status).toBe(200);
    } finally { E.ADMIN_EMAIL = "*"; }
  });
  it("needs both factors, enforces roles, and a code works once", async () => {
    for (const p of ["/me", "/orders", "/summary", "/licenses", "/releases", "/settings", "/audit", "/email", "/tickets", "/products", "/customers"]) expect((await new Browser().json("GET", `/api/admin${p}`)).status, p).toBe(401);
    const { a } = await adminLogin("support"); expect((await a.json("GET", "/api/admin/orders")).status).toBe(200);
    for (const p of ["/releases", "/settings", "/audit", "/products"]) expect((await a.json("GET", `/api/admin${p}`)).status, p).toBe(403);
    const o = await adminLogin("owner"), c = await o.code(); await env.DB.prepare("UPDATE admin_users SET totp_last_step = 0").run();
    expect((await o.a.json("POST", "/api/admin/settings", { tax_bps: "0", totp: c })).status).toBe(200); expect((await o.a.json("POST", "/api/admin/settings", { tax_bps: "0", totp: c })).status).toBe(403);
    const { b } = await (async () => { await buy(new Browser()); return signIn("nimal@example.com"); })(); expect((await b.json("GET", "/api/admin/orders")).status).toBe(401);
  });
  it("a refund is requested by one person, approved by another, and matched to the provider's event", async () => {
    const ord = await buy(new Browser()); await hook(paidEvent(ord)); const s = await adminLogin("support"), f = await adminLogin("finance"), url = `/api/admin/orders/${ord}/refund-request`;
    expect((await s.a.json("POST", url, { amount_cents: 2_500_001, reason: "too much" })).status).toBe(409); expect((await s.a.json("POST", url, { amount_cents: 2_500_000, reason: "Not needed" })).status).toBe(200);
    const id = await env.DB.prepare("SELECT id FROM refunds").first<string>("id"); expect((await s.a.json("POST", `/api/admin/refunds/${id}/decide`, { approve: true, reason: "okay", totp: await s.code() })).status).toBe(403);
    expect((await f.a.json("POST", `/api/admin/refunds/${id}/decide`, { approve: true, reason: "okay", totp: await f.code() })).status).toBe(200); expect((await state(ord)).refund_state).toBe("none");
    await hook(event("refund.succeeded", { id: "re_9", mode: "test", paymentId: chk(ord).payment.id, status: "succeeded", amountCents: 2_500_000 })); expect([(await state(ord)).refund_state, await one("refunds")]).toEqual(["full", 1]);
  });
  it("releases: checksum, file type, signing and immutability are enforced", async () => {
    const { a, code } = await adminLogin("owner"), rel = (await a.json("POST", "/api/admin/releases", { version: "1.2.0", notes: "x", requirements: "y" })).body.id;
    const put = async (bytes: Uint8Array, sha?: string, name = "TILLVORA-POS-Setup-1.2.0.exe") => { const h = sha ?? [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as Any))].map((b) => b.toString(16).padStart(2, "0")).join(""); return (await a.req("PUT", `/api/admin/releases/${rel}/artifacts/installer?filename=${encodeURIComponent(name)}&sha256=${h}`, new TextDecoder("latin1").decode(bytes), { "Content-Type": "application/octet-stream", "Content-Length": String(bytes.length) })).status; };
    const exe = new TextEncoder().encode("MZ new build"); expect(await put(exe, "0".repeat(64))).toBe(400); expect(await put(new TextEncoder().encode("<script>"))).toBe(400); expect(await put(exe, undefined, "../x.exe")).toBe(400); expect(await put(exe)).toBe(200);
    const go = async (state: string, o: object = {}) => (await a.json("POST", `/api/admin/releases/${rel}/state`, { state, reason: "release", totp: await code(), ...o })).status;
    expect(await go("published")).toBe(409); expect(await go("verified")).toBe(400); expect(await go("verified", { malware_scan: "clean", signed: false })).toBe(200); expect(await go("published")).toBe(409);
    await env.DB.prepare("UPDATE release_artifacts SET signature_status = 'signed' WHERE release_id = ?").bind(rel).run(); expect(await go("published")).toBe(200);
    await expect(env.DB.prepare("UPDATE release_artifacts SET sha256 = 'x' WHERE release_id = ?").bind(rel).run()).rejects.toThrow();
    await expect(env.DB.prepare("DELETE FROM audit_logs").run()).rejects.toThrow(); await expect(env.DB.prepare("UPDATE audit_logs SET actor = 'x'").run()).rejects.toThrow();
  });
  it("search text is data, not SQL", async () => { const { a } = await adminLogin("support"); const r = await a.json("GET", `/api/admin/orders?q=${encodeURIComponent("' OR 1=1; DROP TABLE orders;--")}`); expect([r.status, r.body]).toEqual([200, []]); expect(await one("orders")).toBe(0); });
});

describe("live and sandbox stay apart", () => {
  const L = "whsec_vitest_live_secret_value", E = env as Any;
  const live = async () => {
    const k = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair, j = (await crypto.subtle.exportKey("jwk", k.privateKey)) as Any;
    Object.assign(E, { PAYMENTS_MODE: "live", PAYMENTS_LK_LIVE_SECRET_KEY: "sk_live_vitest", PAYMENTS_LK_LIVE_WEBHOOK_SECRET: L, LICENSE_LIVE_KEY_ID: "live-t", LICENSE_LIVE_PUBLIC_KEY: j.x, LICENSE_LIVE_SIGNING_PRIVATE_KEY: j.d });
    await env.DB.prepare("INSERT INTO releases (id, version, channel, major, state, released_at, created_at) VALUES ('rel_live','1.1.0','stable',1,'published',1,1)").run();
    await env.DB.prepare("INSERT INTO release_artifacts VALUES ('art_live','rel_live','installer','TILLVORA-POS-Setup.exe','k/live','application/octet-stream',5,'x','unsigned','clean')").run();
  };
  const post = async (path: string, ev: object, secret: string) => { const raw = JSON.stringify(ev); return (await new Browser().req("POST", path, raw, { Origin: "", "Payments-Signature": await sign(raw, secret, Math.floor(Date.now() / 1000)) })).status; };
  const T = "/api/webhooks/payments-lk", V = T + "/live";
  it("live sales need every approval; then a live order gets a live licence that the sandbox key cannot make", async () => {
    await live(); const closed = async () => (await new Browser().json("POST", "/api/checkout", order())).status;
    expect(await closed()).toBe(503); await env.DB.prepare("UPDATE prices SET owner_approved_at = 1").run(); expect(await closed()).toBe(503);
    await env.DB.prepare("UPDATE policy_versions SET approved_at = 1 WHERE approved_at IS NULL").run(); expect(await closed()).toBe(503); // still unsigned
    await env.DB.prepare("UPDATE application_settings SET value = '1' WHERE key = 'allow_unsigned_installer'").run();
    const b = new Browser(), ord = await buy(b), ev = { ...paidEvent(ord), mode: "live" };
    expect(await post(T, ev, SECRET)).toBe(400); expect(await post(V, ev, SECRET)).toBe(400); expect(await post(V, { ...ev, mode: "test" }, L)).toBe(400);
    expect((await state(ord)).payment_state).toBe("pending"); expect(await post(V, ev, L)).toBe(200);
    const s = await licences(b, ord); expect(s.files.map((f: Any) => f.id)).toEqual(["art_live"]); expect(s.licenses[0].environment).toBe("live");
    const r = await b.json("POST", "/api/activation/request", { license_id: s.licenses[0].license_id, request: await (await device()).make() });
    expect(r.body.key_id).toBe("live-t"); expect(await openLicense(r.body, "live-t", E.LICENSE_LIVE_PUBLIC_KEY)).toMatchObject({ environment: "live" }); expect(await openLicense(r.body, env.LICENSE_KEY_ID, env.LICENSE_PUBLIC_KEY)).toBeNull();
  });
  it("a sandbox order stays a sandbox order after live is switched on", async () => {
    E.PAYMENTS_MODE = "test"; const b = new Browser(), ord = await buy(b); await live();
    expect((await hook(paidEvent(ord))).status).toBe(200); const s = await licences(b, ord);
    expect([s.test, s.licenses[0].environment, s.files[0].id]).toEqual([true, "test", "art_1.1.0"]);
    const r = await b.json("POST", "/api/activation/request", { license_id: s.licenses[0].license_id, request: await (await device()).make() }); expect(r.body.key_id).toBe(env.LICENSE_KEY_ID);
    expect((await b.json("POST", "/api/download-grants", { entitlement_id: s.licenses[0].entitlement_id, artifact_id: "art_live" })).status).toBe(404);
  });
});
describe("packages, promotions and policies", () => {
  const pack = { id: "lite", name: "Lite", summary: "Small shop", summary_si: "කුඩා කඩ", highlights_en: "Billing", highlights_si: "බිල්පත්", max_devices: 2, support_months: 3, update_months: 12, visible: true, sort: 3, amount_cents: 900_000 };
  it("a new package is hidden until switched on, and its limits reach the licence", async () => {
    const o = await adminLogin("owner"), cat = async () => (await new Browser().json("GET", "/api/catalog")).body.editions.map((e: Any) => e.id);
    expect((await o.a.json("POST", "/api/admin/editions", { ...pack, totp: "000000" })).status).toBe(403);
    expect((await o.a.json("POST", "/api/admin/editions", { ...pack, totp: await o.code() })).status).toBe(200); expect(await cat()).not.toContain("lite");
    expect((await o.a.json("POST", "/api/admin/editions", { ...pack, amount_cents: undefined, totp: await o.code() })).status).toBe(200); expect(await cat()).toContain("lite");
    const b = new Browser(), ord = await buy(b, { edition: "lite" }); await hook(paidEvent(ord)); const l = (await licences(b, ord)).licenses[0], t = Date.now() / 1000;
    expect(l.max_devices).toBe(2); expect((l.updates_until - t) / 86400).toBeGreaterThan(363); expect((l.support_until - t) / 86400).toBeLessThan(93);
    await env.DB.prepare("INSERT INTO releases (id, version, channel, major, state, released_at, created_at) VALUES ('rel_later','1.9.0','sandbox',1,'published',?,1)").bind(l.updates_until + 10).run();
    await env.DB.prepare("INSERT INTO release_artifacts VALUES ('art_later','rel_later','installer','TILLVORA-POS-Setup.exe','k/later','application/octet-stream',5,'x','unsigned','clean')").run(); await env.DB.prepare("INSERT INTO release_entitlements VALUES ('rel_later','lite')").run();
    expect((await licences(b, ord)).files[0].id).toBe("art_1.1.0"); expect((await b.json("POST", "/api/download-grants", { entitlement_id: l.entitlement_id, artifact_id: "art_later" })).status).toBe(404);
  });
  it("a promotion changes the price charged, only in its dates and never upwards", async () => {
    const o = await adminLogin("owner"), t = Math.floor(Date.now() / 1000), go = async (amount_cents: number, starts_at: number, ends_at: number) => (await o.a.json("POST", "/api/admin/promotions", { edition: "professional", amount_cents, starts_at, ends_at, totp: await o.code() })).status, q = async () => (await new Browser().json("POST", "/api/quote", { edition: "professional", quantity: 1 })).body.total;
    expect(await go(3_000_000, t, t + 99)).toBe(400); expect(await go(2_000_000, t - 99, t - 9)).toBe(400); expect(await go(1_900_000, t + 9999, t + 99999)).toBe(200); expect(await q()).toBe(2_500_000);
    expect(await go(2_000_000, t - 1, t + 9999)).toBe(200); expect(await q()).toBe(2_000_000); await buy(new Browser()); expect([...gw.values()][0].payment.amountCents).toBe(2_000_000);
    const id = await env.DB.prepare("SELECT id FROM promotions WHERE amount_cents = 2000000").first("id"); await o.a.json("POST", `/api/admin/promotions/${id}/end`, {}); expect(await q()).toBe(2_500_000);
    expect((await (await adminLogin("support")).a.json("POST", "/api/admin/promotions", {})).status).toBe(403);
  });
  it("policies: nine drafts in two languages, approved text is frozen, the buyer's version is recorded", async () => {
    const kinds = ["terms", "privacy", "refund", "license", "delivery", "support", "updates", "activation", "backup"], pub = async (k: string) => (await new Browser().json("GET", `/api/policies/${k}`)).body;
    for (const k of kinds) { const p = await pub(k); expect(p.body_en.length, k).toBeGreaterThan(300); expect(p.body_si, k).toMatch(/[\u0D80-\u0DFF]{3}/); }
    const o = await adminLogin("owner"), id = await env.DB.prepare("SELECT id FROM policy_versions WHERE kind = 'support' ORDER BY approved_at IS NULL DESC LIMIT 1").first<string>("id");
    await env.DB.prepare("DELETE FROM policy_versions WHERE kind = 'support'").run();
    const text = { kind: "support", body_en: "Support text number one, long enough.", body_si: "සහාය පිළිබඳ පළමු පාඨය මෙහි ඇත." };
    expect((await o.a.json("POST", "/api/admin/policies", text)).status).toBe(200); const v1 = await env.DB.prepare("SELECT id FROM policy_versions WHERE kind = 'support'").first<string>("id");
    await o.a.json("POST", "/api/admin/settings", { approve_policy: v1, totp: await o.code() }); expect((await pub("support")).approved_at).toBeTruthy(); expect(id).toBeTruthy();
    await o.a.json("POST", "/api/admin/policies", { ...text, body_en: "Support text number two, long enough." }); expect((await pub("support")).body_en).toContain("number one");
    await expect(env.DB.prepare("UPDATE policy_versions SET body_en = 'x' WHERE id = ?").bind(v1).run()).rejects.toThrow();
    const ord = await buy(new Browser()), acc = (await env.DB.prepare("SELECT policy_id, accepted_at FROM policy_acceptances WHERE order_id = ?").bind(ord).all<Any>()).results; expect(acc).toHaveLength(9); expect(acc.map((x) => x.policy_id)).toContain(v1); expect(acc[0].accepted_at).toBeGreaterThan(1e9);
  });
});
describe("release build upload", () => {
  const enc = (o: object) => b64u(new TextEncoder().encode(JSON.stringify(o)));
  it("accepts only the signed release workflow, stores the exact bytes, and leaves the build for sale to the owner", async () => {
    const k = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair, jwk = (await crypto.subtle.exportKey("jwk", k.publicKey)) as Any;
    vi.stubGlobal("fetch", async () => Response.json({ keys: [{ ...jwk, kid: "k1" }] }));
    const t = Math.floor(Date.now() / 1000), repo = "raveenn10-bit/Tillvora-Pos", good = { iss: "https://token.actions.githubusercontent.com", aud: env.APP_URL, exp: t + 300, nbf: t - 5, repository: repo, ref: "refs/heads/main", workflow_ref: `${repo}/.github/workflows/release.yml@refs/heads/main` };
    const tok = async (o: object = {}, alg = "RS256") => { const h = `${enc({ alg, kid: "k1" })}.${enc({ ...good, ...o })}`; return `Bearer ${h}.${b64u(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", k.privateKey, new TextEncoder().encode(h)))}`; };
    const call = async (m: string, p: string, b: unknown, auth: string) => new Browser().req(m, `/api/ci/${p}`, b, { Origin: "", Authorization: auth }), rel = { version: "1.1.0", channel: "stable", notes: "", requirements: "" };
    for (const a of ["", await tok({ repository: "evil/x" }), await tok({ aud: "x" }), await tok({ exp: t - 1 }), await tok({ ref: "refs/heads/dev" }), await tok({ workflow_ref: `${repo}/.github/workflows/verify.yml@refs/heads/main` }), await tok({}, "none"), (await tok()).slice(0, -6) + "AAAAAA"]) expect((await call("POST", "release", rel, a)).status).toBe(401);
    const a = await tok(), id = ((await (await call("POST", "release", rel, a)).json()) as Any).id, data = "MZ" + "x".repeat(5000), sha256 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data)))].map((x) => x.toString(16).padStart(2, "0")).join("");
    const f = { release: id, kind: "installer", filename: "TILLVORA-POS-Setup.exe" }, send = async (d: string) => { const u = (await (await call("POST", "upload", f, a)).json()) as Any, part = await (await call("PUT", `part?key=${encodeURIComponent(u.key)}&upload=${encodeURIComponent(u.upload)}&n=1`, d, a)).json(); return { ...f, ...u, parts: [part], size: data.length, sha256, signed: false, scan: "none found" }; };
    expect((await call("POST", "complete", await send("<html>"), a)).status).toBe(400);
    const c = await send(data); expect((await call("POST", "complete", c, a)).status).toBe(200); expect(await (await call("GET", `file?key=${encodeURIComponent(c.key)}`, undefined, a)).text()).toBe(data);
    expect(await (await call("POST", "done", { release: id }, a)).json()).toEqual({ state: "verified" }); expect((await new Browser().req("GET", `/api/ci/file?key=${encodeURIComponent(c.key)}`)).status).toBe(401);
  });
});

describe("email", () => {
  it("an outage delays mail, never access; retries keep one key; then stops", async () => {
    mailDown = true; const b = new Browser(), ord = await buy(b); await hook(paidEvent(ord)); expect((await licences(b, ord)).licenses).toHaveLength(1);
    mailDown = false; await env.DB.prepare("UPDATE email_outbox SET next_at = 1").run(); await Promise.all([sendMail(env), sendMail(env)]); expect(mails.filter((m) => m.key === `paid:${ord}`)).toHaveLength(1);
    mailDown = true; await env.DB.prepare("UPDATE email_outbox SET state = 'queued', attempts = 7, next_at = 1").run(); await sendMail(env); expect(await num("SELECT COUNT(*) n FROM email_outbox WHERE state = 'dead'")).toBe(1);
  });
  it("emails the licence, and its code activates one computer", async () => {
    const b = new Browser(), ord = await buy(b, { edition: "standard" }); await hook(paidEvent(ord)); const id = (await licences(b, ord)).licenses[0].license_id; await env.DB.prepare("UPDATE email_outbox SET state = 'queued', next_at = 1 WHERE template = 'paid'").run(); mails.length = 0; await sendMail(env); const m = mails.find((x) => x.text.includes(id))!, code = m.text.match(/TLV(-[A-Z0-9]{5}){4}/)![0];
    await env.DB.prepare("UPDATE email_outbox SET state = 'queued', next_at = 1 WHERE template = 'paid'").run(); mails.length = 0; await sendMail(env); expect(mails.find((x) => x.text.includes(id))!.text).toBe(m.text); // a retry is word for word the same
    expect(await num(`SELECT COUNT(*) n FROM email_outbox WHERE data_json LIKE '%${code}%'`)).toBe(0);
    await b.json("POST", `/api/licenses/${id}/activation-code`, {}); // showing another code does not spoil the emailed one
    const go = async (r: unknown) => (await new Browser().json("POST", "/api/activation/complete", { token: code, request: r })).status, d = await device(), other = await device();
    expect([await go(await d.make()), await go(await other.make())]).toEqual([200, 400]);
  });
  it("charges the new Standard price, ignores a price from the browser, and leaves old orders alone", async () => {
    const b = new Browser(), old = await buy(b, { edition: "standard" }), q = async (o: object) => b.json("POST", "/api/quote", { edition: "standard", quantity: 1, ...o });
    expect((await q({})).body.total).toBe(1000000); expect((await b.json("POST", "/api/quote", { edition: "professional", quantity: 1 })).body.total).toBe(2500000);
    expect((await q({ amount_cents: 100 })).status).toBe(400);
    await env.DB.batch([env.DB.prepare("UPDATE prices SET active = 0 WHERE id = 'price_std_2'"), env.DB.prepare("INSERT INTO prices VALUES ('price_tmp','standard','LKR',1200000,1,NULL,1)")]);
    expect((await q({})).body.total).toBe(1200000); expect(await num(`SELECT total_cents n FROM orders WHERE id = '${old}'`)).toBe(1000000);
    await hook(paidEvent(old)); expect((await licences(b, old)).payment_state).toBe("paid");
    await env.DB.batch([env.DB.prepare("DELETE FROM prices WHERE id = 'price_tmp'"), env.DB.prepare("UPDATE prices SET active = 1 WHERE id = 'price_std_2'")]);
  });
  it("escapes names and cannot be given extra headers", () => { const m = render("paid", "si", { order: "x\r\nBcc: a@b.c", name: "<img onerror=x>", item: "i", total: "t", url: "https://a/?x=\"" }, "k", "a@b.c"); expect(m.html).not.toContain("<img onerror"); expect(m.subject).not.toMatch(/[\r\n]/); expect(m.html).toContain("ස්තූතියි"); });
});

const paid = async () => { const b = new Browser(), o = await buy(b); await hook(paidEvent(o)); return [b, o] as const; };
const inAs = async (e: string) => (await signIn(e)).b;
/** Two unrelated shops. B holds a real sign-in and real records, and tries every address with A's numbers. */
describe("one shop cannot reach another", () => {
  it("every customer address refuses the other shop's records", async () => {
    const [a, oa] = await paid(), b0 = new Browser(), ob = await buy(b0, { email: "kamal@other.lk", name: "Kamal" }); await hook(paidEvent(ob));
    const b = await inAs("kamal@other.lk"), A = await inAs("nimal@example.com");
    const x = (await a.json("GET", `/api/orders/${oa}/status`)).body, lic = x.licenses[0], file = x.files[0].id;
    await A.req("POST", "/api/activation/request", { license_id: lic.license_id, request: await (await device()).make() });
    const act = (await A.json("GET", "/api/account")).body.devices[0].id, rec = x.receipt;
    const before = [await one("activations"), await one("activation_codes"), await one("download_grants"), await one("transfer_requests"), await one("payment_attempts")];
    for (const [m, p, body] of [
      ["GET", `/api/orders/${oa}/status`], ["POST", `/api/orders/${oa}/reconcile`, {}], ["POST", `/api/orders/${oa}/pay`, {}], ["GET", `/api/receipts/${rec}`],
      ["POST", `/api/licenses/${lic.license_id}/activation-code`, {}], ["POST", "/api/activation/request", { license_id: lic.license_id, request: await (await device("Thief")).make() }],
      ["POST", `/api/licenses/${lic.license_id}/transfer-request`, { activation_id: act, reason: "It is mine", confirm: true }], ["POST", "/api/download-grants", { entitlement_id: lic.entitlement_id, artifact_id: file }],
    ] as [string, string, object?][]) for (const who of [b, new Browser()]) expect([401, 404, 409], `${m} ${p}`).toContain((await who.req(m, p, body)).status);
    expect([await one("activations"), await one("activation_codes"), await one("download_grants"), await one("transfer_requests"), await one("payment_attempts")]).toEqual(before);
    const mine = JSON.stringify((await b.json("GET", "/api/account")).body);
    for (const secret of [oa, lic.license_id, rec, "nimal", "Nimal", act]) expect(mine).not.toContain(secret);
    expect((await b.json("GET", "/api/account")).body.orders.map((o: Any) => o.id)).toEqual([ob]);
  });
  it("a request that names its own customer, price, state or role is refused", async () => {
    for (const x of [{ customer_id: "x" }, { total_cents: 1 }, { payment_state: "paid" }, { environment: "live" }, { role: "owner" }]) expect((await new Browser().req("POST", "/api/checkout", { ...order(), ...x })).status, JSON.stringify(x)).toBe(400);
    expect(await one("orders")).toBe(0);
  });
});

describe("custom functions", () => {
  it("reach one licence only, by the computer's own signature, and go again", async () => {
    const [a, oa] = await paid(), b = new Browser(), ob = await buy(b, { email: "kamal@other.lk" }); await hook(paidEvent(ob));
    const lic = async (w: Browser, o: string) => (await w.json("GET", `/api/orders/${o}/status`)).body.licenses[0].license_id as string, la = await lic(a, oa), lb = await lic(b, ob), da = await device(), dbb = await device("Other");
    await a.req("POST", "/api/activation/request", { license_id: la, request: await da.make() }); await b.req("POST", "/api/activation/request", { license_id: lb, request: await dbb.make() });
    const again = async (id: string, d: Any) => new Browser().json("POST", "/api/activation/refresh", { license_id: id, request: await d.make() }), has = async (id: string, d: Any) => (await openLicense((await again(id, d)).body, env.LICENSE_KEY_ID, env.LICENSE_PUBLIC_KEY) as Any).features.includes("x_sample");
    const { a: adm, code } = await adminLogin("owner"), set = async (functions: string[], totp?: string) => (await adm.req("POST", `/api/admin/licenses/${la}/functions`, { functions, totp: totp ?? (await code()) })).status;
    expect(await has(la, da)).toBe(false); expect(await set(["x_sample"], "000000")).toBe(403); expect(await set(["x_made_up"])).toBe(400); expect(await set(["x_sample"])).toBe(200);
    expect([await has(la, da), await has(lb, dbb)]).toEqual([true, false]);
    expect((await again(la, dbb)).status).toBe(404); expect((await again(la, await device("Stranger"))).status).toBe(404); expect(await one("activations")).toBe(2);
    expect(await set([])).toBe(200); expect(await has(la, da)).toBe(false);
  });
});

describe("visit totals", () => {
  it("count what happened and keep nothing about who", async () => {
    const b = new Browser(), say = async (x: object, h = {}) => (await b.req("POST", "/api/seen", x, h)).status;
    expect(await say({ what: "visit", lang: "si", source: "chatgpt" })).toBe(204); expect(await say({ what: "visit", lang: "si", source: "chatgpt" })).toBe(204); expect(await say({ what: "demo", lang: "en", source: "" })).toBe(204);
    expect(await say({ what: "visit", lang: "en", source: "someone@example.com" })).toBe(400); expect(await say({ what: "anything", lang: "en", source: "" })).toBe(400);
    const rows = (await env.DB.prepare("SELECT * FROM visit_counts ORDER BY what").all()).results; expect(rows).toHaveLength(2); expect(Object.keys(rows[0]).sort()).toEqual(["day", "lang", "n", "source", "what"]); expect(rows[1].n).toBe(2);
    expect((await new Browser().req("GET", "/api/admin/visits")).status).toBe(401); const { a } = await adminLogin("owner"); expect((await a.json("GET", "/api/admin/visits")).body.sources).toEqual([{ source: "chatgpt", n: 2 }]);
    let last = 0; for (let i = 0; i < 45; i++) last = await say({ what: "demo", lang: "en", source: "" }); expect(last).toBe(429);
  });
});

describe("hardening", () => {
  const routes = () => [...new Set(adminApi.routes.filter((r) => r.method !== "ALL").map((r) => `${r.method} /api/admin${r.path.replace(/^\/api\/admin/, "")}`))];
  it("every admin address refuses a visitor and a signed-in customer", async () => {
    await paid(); const list = routes(); expect(list.length).toBeGreaterThan(30);
    for (const who of [new Browser(), await inAs("nimal@example.com")]) for (const r of list) { const [m, p] = r.split(" "); expect((await who.req(m, p.replace(/:\w+/g, "x"), m === "GET" ? undefined : {})).status, r).toBe(401); }
  });
  it("each role opens only its own part, and a refusal is written down", async () => {
    const can: Record<string, string[]> = { support: ["orders", "customers", "licenses", "tickets", "email"], finance: ["orders", "customers", "audit"], release: ["releases"], admin: ["orders", "customers", "licenses", "tickets", "email", "products", "releases", "audit"] };
    for (const [role, ok] of Object.entries(can)) {
      const { a } = await adminLogin(role);
      for (const p of ["orders", "customers", "licenses", "tickets", "email", "products", "releases", "audit", "settings", "policies", "portfolio"]) expect((await a.req("GET", `/api/admin/${p}`)).status, `${role} ${p}`).toBe(ok.includes(p) ? 200 : 403);
    }
    expect(await num("SELECT COUNT(*) n FROM audit_logs WHERE action = 'access_refused' AND actor = 'adm_support' AND reason = 'settings.edit'")).toBeGreaterThan(0);
  });
  it("large requests are refused, with or without a stated length", async () => {
    const big = JSON.stringify({ x: "y".repeat(70_000) });
    for (const p of ["/api/quote", "/api/checkout", "/api/support", "/api/activation/complete"]) expect((await new Browser().req("POST", p, big)).status, p).toBe(413);
    const s = new ReadableStream({ start(c) { for (let i = 0; i < 8; i++) c.enqueue(new Uint8Array(10_000).fill(32)); c.close(); } }), x = createExecutionContext();
    expect((await worker.fetch(new Request(`${env.APP_URL}/api/quote`, { method: "POST", body: s, headers: { Origin: env.APP_URL, "Content-Type": "application/json" } }) as Any, env, x)).status).toBe(413); await waitOnExecutionContext(x);
  });
  it("private answers are not cached, framed or indexed; the price list may be indexed", async () => {
    const h = (await new Browser().req("GET", "/api/account")).headers;
    expect([h.get("Cache-Control"), h.get("X-Frame-Options"), h.get("X-Robots-Tag"), h.get("X-Content-Type-Options")]).toEqual(["no-store", "DENY", "noindex", "nosniff"]); expect(h.get("Content-Security-Policy")).toContain("frame-ancestors 'none'"); expect(h.get("Access-Control-Allow-Origin")).toBeNull();
    expect((await new Browser().req("GET", "/llms.txt")).headers.get("X-Robots-Tag")).toBeNull();
  });
  it("the workers.dev address serves only the release build", async () => {
    const get = async (p: string) => { const x = createExecutionContext(), r = await worker.fetch(new Request(`https://tillvora.example.workers.dev${p}`) as Any, env, x); await waitOnExecutionContext(x); return r.status; };
    expect(await get("/api/catalog")).toBe(404); expect(await get("/api/admin/me")).toBe(404); expect(await get("/api/ci/file")).toBe(401);
  });
  it("one IPv6 network counts as one visitor", async () => {
    expect([network("2001:db8:1:2:aaaa::1"), network("2001:db8:1:2:bbbb:1:2:3")]).toEqual(["2001:db8:1:2::/64", "2001:db8:1:2::/64"]);
    expect(network("2001:db8::1")).toBe("2001:db8:0:0::/64"); expect(network("203.0.113.9")).toBe("203.0.113.9"); expect(network("::1")).toBe("0:0:0:0::/64");
    let last = 0; for (let i = 0; i < 6; i++) last = (await new Browser().req("POST", "/api/support", { email: "a@b.lk", subject: "Hello", message: "A question here" }, { "CF-Connecting-IP": `2001:db8:9:9::${i}` })).status;
    expect(last).toBe(429);
  });
  it("signing out everywhere ends the other sign-ins, and only of that person", async () => {
    await paid(); const o = await buy(new Browser(), { email: "kamal@other.lk" }); expect(o).toBeTruthy();
    const a = await inAs("nimal@example.com"), a2 = await inAs("nimal@example.com"), k = await inAs("kamal@other.lk");
    expect((await a.req("POST", "/api/auth/logout-all", {})).status).toBe(200);
    expect([(await a2.req("GET", "/api/account")).status, (await k.req("GET", "/api/account")).status]).toEqual([401, 200]);
  });
  it("a switched-off administrator loses access at once", async () => { const { a } = await adminLogin("owner"); await env.DB.prepare("UPDATE admin_users SET active = 0").run(); expect((await a.req("GET", "/api/admin/orders")).status).toBe(401); });
  it("a discount code needs a fresh authenticator code", async () => {
    const { a, code } = await adminLogin("owner"), c = { code: "NEW10", percent_bps: 1000, amount_cents: 0, max_uses: 1, expires_at: null, active: true };
    expect((await a.req("POST", "/api/admin/coupons", c)).status).toBe(400); expect((await a.req("POST", "/api/admin/coupons", { ...c, totp: "000000" })).status).toBe(403);
    expect((await a.req("POST", "/api/admin/coupons", { ...c, totp: await code() })).status).toBe(200);
  });
  it("repeated refused sign-ins reach the owner once, without private details", async () => {
    await adminLogin("owner"); mails.length = 0;
    await env.DB.batch(Array.from({ length: 6 }, () => env.DB.prepare("INSERT INTO audit_logs (actor, action, target, outcome, created_at) VALUES ('adm_owner','admin_signin_failed','203.0.113.9','refused',?)").bind(Math.floor(Date.now() / 1000))));
    await cron(env); await cron(env); await sendMail(env);
    const m = mails.filter((x) => /needs your attention/.test(x.subject)); expect(m).toHaveLength(1); expect(m[0].text).not.toContain("203.0.113.9");
  });
  it("the daily copy has the orders, but no sign-ins, links or codes, and old copies go", async () => {
    await paid(); await inAs("nimal@example.com"); await env.RELEASES!.put("backups/2020-01-01.json.gz", "old"); await env.RELEASES!.put("releases/keep", "x");
    const r = (await backup(env))!, o = await env.RELEASES!.get(r.key), d = JSON.parse(await new Response(o!.body.pipeThrough(new DecompressionStream("gzip"))).text());
    expect(d.tables.orders).toHaveLength(1); expect(d.counts.licenses).toBe(1);
    for (const t of ["sessions", "email_verification_tokens", "activation_codes", "download_grants"]) expect(d.tables[t]).toBeUndefined();
    expect(JSON.stringify(d)).not.toContain("#token="); expect(await env.RELEASES!.head("backups/2020-01-01.json.gz")).toBeNull(); expect(await env.RELEASES!.head("releases/keep")).not.toBeNull();
  });
});

describe("licence contract", () => {
  it("agrees with the vectors the desktop checks in Rust", async () => {
    const v = env.VECTORS; for (const c of v.canonical) expect(canonical(c.value)).toBe(c.text);
    for (const e of v.envelopes) expect(!!(await openLicense(e.envelope, v.key_id, v.public_key)), e.name).toBe(e.valid);
  });
});
it("nothing sensitive is written to the event store or audit log", async () => { const ord = await buy(new Browser()); await hook(paidEvent(ord, { card: { scheme: "visa", last4: "4242" }, customer: { name: "Nimal", email: "nimal@example.com" } })); const t = JSON.stringify([(await env.DB.prepare("SELECT * FROM payment_events").all()).results, (await env.DB.prepare("SELECT * FROM audit_logs").all()).results]); expect(t).not.toMatch(/4242|visa|nimal|sk_test|whsec/i); });

describe("admin news", () => {
  it("lists paid orders and questions to an admin only, and tells each event once to known push services only", async () => {
    expect((await new Browser().json("GET", "/api/admin/news")).status).toBe(401);
    const { a } = await adminLogin("owner"), since = Math.floor(Date.now() / 1000) - 60;
    await new Browser().req("POST", "/api/support", { email: "q@example.com", subject: "Printer", message: "Which printer works with it?" });
    const n = (await a.json("GET", `/api/admin/news?since=${since}`)).body.items; expect(n.map((x: any) => x.kind)).toContain("tickets"); expect(JSON.stringify(n)).not.toContain("q@example.com");
    const key = (await a.json("GET", "/api/admin/push")).body.key; expect(key).toMatch(/^[A-Za-z0-9_-]{87}$/); expect((await a.json("GET", "/api/admin/push")).body.key).toBe(key);
    for (const endpoint of ["https://evil.example.com/x", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.com/x"]) expect((await a.json("POST", "/api/admin/push", { endpoint })).status, endpoint).toBe(400);
    expect((await a.json("POST", "/api/admin/push", { endpoint: "https://web.push.apple.com/abc" })).status).toBe(200);
    const sent: { url: string; auth: string }[] = []; vi.stubGlobal("fetch", async (u: string, i: RequestInit) => { sent.push({ url: u, auth: new Headers(i.headers).get("Authorization") ?? "" }); return new Response("", { status: 201 }); });
    await env.DB.prepare("UPDATE push_state SET told_at = ?").bind(since).run();
    await tellAdmin(env); await tellAdmin(env);
    expect(sent.length).toBe(1); expect(sent[0].url).toBe("https://web.push.apple.com/abc"); expect(sent[0].auth).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);
  });
});
