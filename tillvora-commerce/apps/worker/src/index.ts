import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { ci } from "./ci";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { CheckoutInput, email, GatewayEvent } from "../../../packages/contracts";
import { verifySignature } from "../../../packages/payments";
import { esc } from "../../../packages/email";
import { adminApi } from "./admin";
import { admin, type App, customer, enrollAdmin, loginAdmin, logout, requestLink, verifyAdmin, verifyCustomer } from "./auth";
import { audit, channel, creds, type Env, Fail, isLocal, limit, log, type Mode, mode, money, network, now, PROVIDER, rid, setting, sha, store, token } from "./env";
import { FIXTURE_SECRET, fixtureDecide, fixturePage } from "./fixture";
import { cron, sendMail } from "./jobs";
import { activate, makeCode, redeem, refresh } from "./licensing";
import { news, pushKey, pushService, tellAdmin } from "./push";
import { applyEvent, catalog, createOrder, quote, reconcile, startAttempt } from "./orders";
type Row = Record<string, any>;
const app = new Hono<App>();

app.onError((x, c) => {
  if (x instanceof Fail) return c.json({ error: { code: x.code, message: x.message } }, x.status);
  const id = crypto.randomUUID();
  log("unhandled", { id, path: new URL(c.req.url).pathname, message: String(x).slice(0, 200) });
  return c.json({ error: { code: "INTERNAL", message: `Something went wrong. Reference ${id.slice(0, 8)}.` } }, 500);
});
app.notFound((c) => c.json({ error: { code: "NOT_FOUND", message: "Not found." } }, 404));
app.use("*", async (c, next) => {
  c.set("ip", network(c.req.header("CF-Connecting-IP") ?? "local"));
  // The second address (workers.dev) exists for the release build only. Everything else answers on the shop's own domain
  if (!isLocal(c.env) && new URL(c.req.url).host !== new URL(c.env.APP_URL).host && !/^\/api\/(ci|webhooks)\//.test(c.req.path)) throw new Fail(404, "NOT_FOUND", "Not found.");
  await next();
  // A payment, question or request may just have arrived
  if (c.req.method === "POST" && c.req.path !== "/api/seen" && !c.req.path.startsWith("/api/admin/")) c.executionCtx.waitUntil(tellAdmin(c.env));
  const api = /^\/(api|__fixture)\//.test(c.req.path);
  c.header("Cache-Control", c.res.headers.get("Cache-Control") ?? "no-store");
  c.header("X-Content-Type-Options", "nosniff"); c.header("Strict-Transport-Security", "max-age=31536000"); c.header("X-Frame-Options", "DENY");
  if (api) { c.header("Referrer-Policy", "no-referrer"); c.header("X-Robots-Tag", "noindex"); if (c.req.path.startsWith("/api/") && !c.res.headers.has("Content-Security-Policy")) c.header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'"); }
});
/** Nothing here needs a large request, except files from the release build and from the release screen in admin. */
const size = (n: number) => bodyLimit({ maxSize: n, onError: () => { throw new Fail(413, "SIZE", "Too large."); } }), small = size(64_000), policy = size(300_000);
app.use("/api/*", (c, next) => (c.req.path === "/api/ci/part" || /^\/api\/admin\/releases\/[^/]+\/artifacts\//.test(c.req.path) ? next() : c.req.path.startsWith("/api/admin/") || c.req.path.startsWith("/api/webhooks/") ? policy(c, next) : small(c, next)));

/** Payments.lk events. Reads the exact bytes first; nothing is parsed until the signature holds. */
const webhook = (m: Mode) => async (c: Context<App>) => {
  if (!(c.req.header("Content-Type") ?? "").toLowerCase().startsWith("application/json")) throw new Fail(415, "TYPE", "JSON only.");
  if (Number(c.req.header("Content-Length") ?? 0) > 100_000) throw new Fail(413, "SIZE", "Too large.");
  const raw = new Uint8Array(await c.req.arrayBuffer());
  if (raw.length > 100_000) throw new Fail(413, "SIZE", "Too large.");
  const e = c.env, fixture = m === "test" && e.PAYMENTS_MODE === "fixture" && isLocal(e);
  const secrets = fixture ? [FIXTURE_SECRET] : creds(e, m).hooks.map((x) => x ?? "");
  if (!(await verifySignature(raw, c.req.header("Payments-Signature") ?? null, secrets))) { log("webhook_refused", { mode: m }); throw new Fail(400, "SIGNATURE", "Invalid signature."); }
  let ev: z.infer<typeof GatewayEvent>;
  try { ev = GatewayEvent.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw))); } catch { throw new Fail(400, "PAYLOAD", "Unexpected event."); }
  if (ev.mode !== m) throw new Fail(400, "MODE", "Wrong environment.");
  const hash = await sha(raw);
  // Only the fields used here are kept; the customer's name, email and card details in the event are not stored
  const d = ev.data as Row, facts = { id: d.id, mode: d.mode, status: d.status, amountCents: d.amountCents, currency: d.currency, reference: d.reference ?? null, checkoutId: d.checkoutId ?? null, paymentId: d.paymentId };
  const ins = await e.DB.prepare("INSERT INTO payment_events VALUES (?,?,?,?,?,?,'received',NULL,?) ON CONFLICT DO NOTHING").bind(PROVIDER, ev.mode, ev.id, ev.type, hash, JSON.stringify(facts), now()).run();
  if (!ins.meta.changes) {
    const old = await e.DB.prepare("SELECT body_hash, state FROM payment_events WHERE provider = ? AND mode = ? AND event_id = ?").bind(PROVIDER, ev.mode, ev.id).first<Row>();
    if (old?.body_hash !== hash) { await audit(e, "webhook", "event_body_changed", ev.id, { outcome: "refused" }).run(); throw new Fail(409, "EVENT_CHANGED", "This event id was already received with different contents."); }
    if (old.state !== "received") return c.json({ received: true });
  }
  const r = await applyEvent(e, ev.type, facts);
  await e.DB.prepare("UPDATE payment_events SET state = ?1, note = ?2 WHERE provider = ?3 AND mode = ?4 AND event_id = ?5").bind(r.state, r.note ?? null, PROVIDER, ev.mode, ev.id).run();
  log("webhook", { type: ev.type, state: r.state, note: r.note });
  c.executionCtx.waitUntil(sendMail(e));
  return c.json({ received: true });
};
app.post("/api/webhooks/payments-lk", webhook("test"));
app.post("/api/webhooks/payments-lk/live", webhook("live"));

/** Every other write must come from this site's own pages, except the desktop program's activation call. */
app.use("/api/*", async (c, next) => {
  if (!["GET", "HEAD"].includes(c.req.method) && !["/api/webhooks/payments-lk", "/api/webhooks/payments-lk/live", "/api/activation/complete", "/api/activation/refresh"].includes(c.req.path) && !c.req.path.startsWith("/api/ci/")) {
    if (c.req.header("Origin") !== c.env.APP_URL) throw new Fail(403, "ORIGIN", "This request did not come from the TILLVORA website.");
    if (!c.req.path.includes("/artifacts/") && !(c.req.header("Content-Type") ?? "").startsWith("application/json")) throw new Fail(415, "TYPE", "JSON only.");
  }
  await next();
});
const input = async <T extends z.ZodType>(c: { req: { json: () => Promise<unknown> } }, s: T): Promise<z.infer<T>> => {
  const r = s.safeParse(await c.req.json().catch(() => null));
  if (!r.success) throw new Fail(400, "INVALID", `Check these fields: ${[...new Set(r.error.issues.map((i) => i.path[0] ?? "form"))].join(", ")}`);
  return r.data;
};

app.get("/api/catalog", async (c) => { c.header("Cache-Control", "public, max-age=60"); return c.json(await catalog(c.env)); });
app.get("/api/releases/public", async (c) => {
  c.header("Cache-Control", "public, max-age=60");
  const r = await c.env.DB.prepare("SELECT r.version, r.notes, r.requirements, r.released_at, r.is_sample, a.size, a.sha256, a.signature_status FROM releases r JOIN release_artifacts a ON a.release_id = r.id AND a.kind = 'installer' WHERE r.state = 'published' AND r.channel = ? ORDER BY r.released_at DESC LIMIT 20").bind(channel(mode(c.env))).all();
  return c.json(r.results);
});
app.post("/api/quote", async (c) => { await limit(c.env, `quote:${c.get("ip")}`, 60, 300); return c.json(await quote(c.env, await input(c, CheckoutInput.pick({ edition: true, quantity: true, coupon: true })))); });
const orderCookie = (id: string) => `__Host-o-${id.slice(4, 16)}`;
app.post("/api/checkout", async (c) => {
  await limit(c.env, `checkout:${c.get("ip")}`, 10, 600);
  const r = await createOrder(c.env, await input(c, CheckoutInput));
  setCookie(c, orderCookie(r.order), r.access, { path: "/", secure: true, httpOnly: true, sameSite: "Lax", maxAge: 30 * 86400 });
  return c.json({ order: r.order, url: r.url }, 201);
});
/** The browser that placed the order, or the signed-in owner. An order number alone opens nothing. */
async function ownOrder(c: Parameters<typeof customer>[0], id: string): Promise<Row> {
  const o = /^ord_[a-z0-9]{24}$/.test(id) ? await c.env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first<Row>() : null;
  if (o) {
    const k = getCookie(c, orderCookie(id));
    if (k && (await sha(k)) === o.access_hash) return o;
    const u = await customer(c).catch(() => null);
    if (u?.id === o.customer_id) return o;
  }
  throw new Fail(404, "NOT_FOUND", "Order not found. Sign in with the email address you used to pay.");
}
const ENT = "SELECT n.id AS entitlement_id, l.id AS license_id, n.order_id, n.state, e.name AS edition, l.max_devices, l.environment, l.updates_until, l.support_until, l.state AS license_state FROM entitlements n JOIN licenses l ON l.entitlement_id = n.id JOIN editions e ON e.id = n.edition_id";
/** The newest release this licence covers. After the update period ends, the last covered version stays available. */
async function files(e: Env, env: string, until: number | null) { return (await e.DB.prepare("SELECT a.id, a.kind, a.filename, a.size, a.sha256, r.version, r.is_sample FROM release_artifacts a JOIN releases r ON r.id = a.release_id WHERE r.id = (SELECT id FROM releases WHERE state = 'published' AND channel = ?1 AND released_at <= COALESCE(?2, 9e15) ORDER BY released_at DESC LIMIT 1) ORDER BY a.kind = 'installer' DESC, a.kind").bind(channel(env), until).all<Row>()).results; }
app.get("/api/orders/:id/status", async (c) => {
  const o = await ownOrder(c, c.req.param("id"));
  const paid = o.payment_state === "paid", lic = paid ? (await c.env.DB.prepare(`${ENT} WHERE n.order_id = ?`).bind(o.id).all<Row>()).results : [];
  return c.json({ id: o.id, payment_state: o.payment_state, refund_state: o.refund_state, total_cents: o.total_cents, currency: o.currency, item: JSON.parse(o.snapshot_json).name, email: o.email, test: o.environment === "test", ...(paid ? { licenses: lic, files: await files(c.env, o.environment, lic[0]?.updates_until ?? null), receipt: await c.env.DB.prepare("SELECT id FROM receipts WHERE order_id = ?").bind(o.id).first("id") } : {}) });
});
app.post("/api/orders/:id/reconcile", async (c) => { const o = await ownOrder(c, c.req.param("id")); await limit(c.env, `reconcile:${o.id}`, 20, 600); if (o.payment_state !== "paid") await reconcile(c.env, o.id, "return"); c.executionCtx.waitUntil(sendMail(c.env)); return c.json({ ok: true }); });
app.post("/api/orders/:id/pay", async (c) => { const o = await ownOrder(c, c.req.param("id")); await limit(c.env, `pay:${o.id}`, 6, 900); await reconcile(c.env, o.id, "return"); return c.json(await startAttempt(c.env, o.id)); });

app.post("/api/auth/request-link", async (c) => { const b = await input(c, z.object({ email, locale: z.enum(["en", "si"]).default("en") })); await limit(c.env, `link-ip:${c.get("ip")}`, 12, 900); await requestLink(c.env, b.email, "customer", b.locale); c.executionCtx.waitUntil(sendMail(c.env)); return c.json({ ok: true }, 202); });
app.post("/api/auth/verify", async (c) => { await limit(c.env, `verify:${c.get("ip")}`, 20, 900); await verifyCustomer(c, (await input(c, z.object({ token: z.string().regex(/^[0-9a-f]{64}$/) }))).token); return c.json({ ok: true }); });
app.post("/api/auth/logout", async (c) => { await logout(c, "customer"); return c.json({ ok: true }); });
/** Ends every sign-in of this person, on all computers and phones. */
for (const k of ["customer", "admin"] as const) app.post(k === "admin" ? "/api/admin/auth/logout-all" : "/api/auth/logout-all", async (c) => { const u = k === "admin" ? await admin(c, "") : await customer(c); await c.env.DB.batch([c.env.DB.prepare("DELETE FROM sessions WHERE kind = ? AND subject_id = ?").bind(k, u.id), c.env.DB.prepare("DELETE FROM admin_devices WHERE admin_id = ?").bind(u.id), c.env.DB.prepare("DELETE FROM push_subscriptions WHERE admin_id = ?").bind(u.id), audit(c.env, u.id, "signed_out_everywhere", u.id)]); await logout(c, k); return c.json({ ok: true }); });
app.get("/api/admin/news", async (c) => { await admin(c, "orders.view"); const since = Number(c.req.query("since")) || now(); return c.json({ now: now(), items: await news(c.env, since) }); });
app.get("/api/admin/push", async (c) => { await admin(c, "orders.view"); return c.json({ key: (await pushKey(c.env)).public_key }); });
app.post("/api/admin/push", async (c) => { const a = await admin(c, "orders.view"), b = await input(c, z.object({ endpoint: z.string().max(600) })); if (!pushService(b.endpoint)) throw new Fail(400, "INVALID", "This browser cannot receive notifications."); await c.env.DB.prepare("INSERT INTO push_subscriptions VALUES (?1,?2,?3) ON CONFLICT(endpoint) DO UPDATE SET admin_id = ?2").bind(b.endpoint, a.id, now()).run(); return c.json({ ok: true }); });
app.post("/api/admin/auth/request-link", async (c) => { await limit(c.env, `alink-ip:${c.get("ip")}`, 8, 900); await requestLink(c.env, (await input(c, z.object({ email }))).email, "admin", "en"); c.executionCtx.waitUntil(sendMail(c.env)); return c.json({ ok: true }, 202); });
app.post("/api/admin/auth/enroll", async (c) => { await limit(c.env, `aenroll:${c.get("ip")}`, 12, 900); const r = await enrollAdmin(c.env, (await input(c, z.object({ token: z.string().regex(/^[0-9a-f]{64}$/) }))).token); return c.json(r ?? { enrolled: true }); });
app.post("/api/admin/auth/verify", async (c) => { await limit(c.env, `averify:${c.get("ip")}`, 12, 900); const b = await input(c, z.object({ token: z.string().regex(/^[0-9a-f]{64}$/), totp: z.string(), password: z.string().max(200).optional() })); await verifyAdmin(c, b.token, b.totp, b.password); return c.json({ ok: true }); });
app.post("/api/admin/auth/login", async (c) => { await limit(c.env, `alogin-ip:${c.get("ip")}`, 20, 900); const b = await input(c, z.object({ email, password: z.string().min(1).max(200), totp: z.string().max(12).optional() })); await loginAdmin(c, b.email, b.password, b.totp || undefined); c.executionCtx.waitUntil(sendMail(c.env)); return c.json({ ok: true }); });
app.post("/api/admin/auth/logout", async (c) => { await logout(c, "admin"); return c.json({ ok: true }); });
app.route("/api/admin", adminApi);
app.route("/api/ci", ci);
/** The policy in force, or the draft marked as one. Buyers accept exactly the versions shown here. */
app.get("/api/portfolio", async (c) => { c.header("Cache-Control", "public, max-age=60"); return c.json((await c.env.DB.prepare("SELECT id, name, category_en, category_si, body_en, body_si, features_en, features_si, status_en, status_si, image, logo FROM portfolio WHERE visible = 1 ORDER BY sort").all()).results); });
app.get("/api/policies/:kind", async (c) => { const p = await c.env.DB.prepare("SELECT kind, version, approved_at, body_en, body_si FROM policy_versions WHERE kind = ? ORDER BY approved_at IS NULL, approved_at DESC LIMIT 1").bind(c.req.param("kind")).first(); if (!p) throw new Fail(404, "NOT_FOUND", "Not found."); c.header("Cache-Control", "public, max-age=60"); return c.json(p); });

app.get("/api/account", async (c) => {
  const u = await customer(c), all = async (s: string) => (await c.env.DB.prepare(s).bind(u.id).all<Row>()).results;
  const best = (await all(`${ENT} WHERE n.customer_id = ? AND n.state = 'active' ORDER BY l.environment = 'live' DESC, l.updates_until IS NULL DESC, l.updates_until DESC LIMIT 1`))[0];
  return c.json({ name: u.name, email: u.email, orders: (await all("SELECT o.id, o.created_at, o.total_cents, o.currency, o.payment_state, o.refund_state, o.environment, o.snapshot_json, r.id AS receipt_id, r.number AS receipt_number FROM orders o LEFT JOIN receipts r ON r.order_id = o.id WHERE o.customer_id = ? ORDER BY o.created_at DESC")).map((o) => ({ ...o, snapshot_json: undefined, item: JSON.parse(o.snapshot_json).name })), licenses: await all(`${ENT} WHERE n.customer_id = ? ORDER BY n.created_at DESC`), devices: await all("SELECT a.id, a.license_id, a.device_label, a.app_version, a.issued_at, a.state, (SELECT t.state FROM transfer_requests t WHERE t.activation_id = a.id ORDER BY t.created_at DESC LIMIT 1) AS transfer FROM activations a JOIN licenses l ON l.id = a.license_id JOIN entitlements n ON n.id = l.entitlement_id WHERE n.customer_id = ? AND a.state = 'active'"), files: best ? await files(c.env, best.environment, best.updates_until) : [], files_entitlement: best?.entitlement_id, tickets: await all("SELECT id, subject, state, created_at FROM support_tickets WHERE customer_id = ? ORDER BY created_at DESC LIMIT 20") });
});
app.post("/api/account/delete-request", async (c) => { const u = await customer(c); await c.env.DB.batch([c.env.DB.prepare("UPDATE customers SET deletion_requested_at = ? WHERE id = ?").bind(now(), u.id), audit(c.env, u.id, "deletion_requested", u.id)]); return c.json({ ok: true }); });

/** Which customer or order cookie may use this licence. */
async function ownLicense(c: Parameters<typeof customer>[0], id: string, order?: string): Promise<Row> {
  const l = await c.env.DB.prepare(`${ENT} WHERE l.id = ?`).bind(id).first<Row>();
  if (!l || (order && l.order_id !== order)) throw new Fail(404, "NOT_FOUND", "Licence not found.");
  await ownOrder(c, l.order_id);
  return l;
}
app.post("/api/licenses/:id/activation-code", async (c) => { const l = await ownLicense(c, c.req.param("id")); await limit(c.env, `code:${l.license_id}`, 6, 3600); if (l.state !== "active" || l.license_state !== "active") throw new Fail(403, "DISABLED", "New activations are switched off for this licence."); return c.json(await makeCode(c.env, l.license_id)); });
app.post("/api/activation/request", async (c) => { const b = await input(c, z.object({ license_id: z.string().max(60), request: z.unknown() })), l = await ownLicense(c, b.license_id); await limit(c.env, `act:${l.license_id}`, 10, 3600); c.header("Content-Disposition", 'attachment; filename="license.tillvora"'); return c.json(await activate(c.env, l.license_id, b.request, "portal")); });
app.post("/api/activation/complete", async (c) => { await limit(c.env, `redeem:${c.get("ip")}`, 12, 900); const b = await input(c, z.object({ token: z.string().max(60), request: z.unknown() })); return c.json(await redeem(c.env, b.token, b.request)); });
app.post("/api/activation/refresh", async (c) => { await limit(c.env, `refresh:${c.get("ip")}`, 20, 900); const b = await input(c, z.object({ license_id: z.string().max(60), request: z.unknown() })); return c.json(await refresh(c.env, b.license_id, b.request)); });
app.post("/api/licenses/:id/transfer-request", async (c) => {
  const u = await customer(c), b = await input(c, z.object({ activation_id: z.string().max(60), reason: z.string().trim().min(5).max(500), confirm: z.literal(true) }));
  await limit(c.env, `transfer:${u.id}`, 3, 86400);
  const r = await c.env.DB.prepare("INSERT INTO transfer_requests (id, activation_id, reason, created_at) SELECT ?1, a.id, ?2, ?3 FROM activations a JOIN licenses l ON l.id = a.license_id JOIN entitlements n ON n.id = l.entitlement_id WHERE a.id = ?4 AND l.id = ?5 AND n.customer_id = ?6 AND a.state = 'active' ON CONFLICT DO NOTHING").bind(rid("trf"), b.reason, now(), b.activation_id, c.req.param("id"), u.id).run();
  if (!r.meta.changes) throw new Fail(409, "TRANSFER", "A request for this computer is already waiting.");
  await audit(c.env, u.id, "transfer_requested", b.activation_id).run(); return c.json({ ok: true });
});

app.post("/api/download-grants", async (c) => {
  const b = await input(c, z.object({ entitlement_id: z.string().max(60), artifact_id: z.string().max(60) }));
  const n = await c.env.DB.prepare("SELECT n.id, n.order_id, n.edition_id FROM entitlements n WHERE n.id = ? AND n.state = 'active'").bind(b.entitlement_id).first<Row>();
  if (!n) throw new Fail(404, "NOT_FOUND", "Download not found.");
  await ownOrder(c, n.order_id); await limit(c.env, `grant:${n.id}`, 30, 3600);
  const a = await c.env.DB.prepare("SELECT a.id, a.r2_key FROM release_artifacts a JOIN releases r ON r.id = a.release_id JOIN release_entitlements x ON x.release_id = r.id AND x.edition_id = ? JOIN licenses l ON l.entitlement_id = ? AND r.channel = CASE l.environment WHEN 'live' THEN 'stable' ELSE 'sandbox' END AND r.released_at <= COALESCE(l.updates_until, 9e15) WHERE a.id = ? AND r.state = 'published' AND r.major <= l.max_major_version").bind(n.edition_id, n.id, b.artifact_id).first<Row>();
  if (!a) throw new Fail(404, "NOT_FOUND", "That file is not available for this licence.");
  if (!(await store(c.env).head(a.r2_key))) { log("artifact_missing", { artifact: a.id }); throw new Fail(503, "MISSING", "This file is not available right now. We have been told."); }
  const tok = token(), t = now(), ttl = Number(await setting(c.env, "download_ttl_seconds")) || 600;
  await c.env.DB.prepare("INSERT INTO download_grants VALUES (?,?,?,?,?)").bind(await sha(tok), n.id, a.id, t + ttl, t).run();
  return c.json({ url: `/api/download/${tok}`, expires_at: t + ttl }, 201);
});
/** Checked on every request, including each resumed part, so a withdrawn file or refunded order stops at once. */
app.get("/api/download/:grant", async (c) => {
  const g = c.req.param("grant");
  const a = /^[0-9a-f]{64}$/.test(g) ? await c.env.DB.prepare("SELECT a.*, g.entitlement_id FROM download_grants g JOIN release_artifacts a ON a.id = g.artifact_id JOIN releases r ON r.id = a.release_id JOIN entitlements n ON n.id = g.entitlement_id WHERE g.token_hash = ? AND g.expires_at > ? AND r.state = 'published' AND n.state = 'active'").bind(await sha(g), now()).first<Row>() : null;
  if (!a) throw new Fail(404, "EXPIRED", "This download link has expired. Open your account and press Download again.");
  const range = c.req.header("Range"), m = range?.match(/^bytes=(\d*)-(\d*)$/);
  let off = 0, end = a.size - 1;
  if (range) {
    if (!m || (!m[1] && !m[2])) return c.body(null, 416 as never, { "Content-Range": `bytes */${a.size}` });
    if (m[1]) { off = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); } else off = Math.max(0, a.size - Number(m[2]));
    if (off > end) return c.body(null, 416 as never, { "Content-Range": `bytes */${a.size}` });
  }
  const o = await store(c.env).get(a.r2_key, { range: { offset: off, length: end - off + 1 } });
  if (!o) throw new Fail(503, "MISSING", "This file is not available right now.");
  if (off === 0) c.executionCtx.waitUntil(c.env.DB.prepare("INSERT INTO download_events (entitlement_id, artifact_id, range, created_at) VALUES (?,?,?,?)").bind(a.entitlement_id, a.id, range ?? null, now()).run());
  return new Response(o.body, { status: range ? 206 : 200, headers: { "Content-Type": a.content_type, "Content-Disposition": `attachment; filename="${a.filename}"`, "Content-Length": String(end - off + 1), "Accept-Ranges": "bytes", ETag: `"${a.sha256}"`, ...(range ? { "Content-Range": `bytes ${off}-${end}/${a.size}` } : {}) } });
});

app.get("/api/receipts/:id", async (c) => {
  const r = await c.env.DB.prepare("SELECT r.*, o.id AS oid FROM receipts r JOIN orders o ON o.id = r.order_id WHERE r.id = ?").bind(c.req.param("id")).first<Row>();
  if (!r) throw new Fail(404, "NOT_FOUND", "Receipt not found.");
  const o = await ownOrder(c, r.oid), s = JSON.parse(o.snapshot_json), pay = await c.env.DB.prepare("SELECT payment_id FROM payment_transactions WHERE order_id = ? AND is_duplicate = 0").bind(o.id).first("payment_id");
  const seller = await setting(c.env, "seller_block"), d = new Date(r.issued_at * 1000).toLocaleDateString("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "long", year: "numeric" });
  const row = (a: string, b: string) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`;
  c.header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  return c.html(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Invoice R-${r.number}, TILLVORA POS</title><style>*{box-sizing:border-box}body{font:15px/1.6 Arial,"Noto Sans Sinhala",sans-serif;color:#101c2c;background:#e9eef6;margin:0;padding:32px 16px;-webkit-print-color-adjust:exact;print-color-adjust:exact}main{max-width:760px;margin:auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 18px 50px -24px #0b122077}header{background:#0b1220;color:#fff;padding:30px 40px;display:flex;justify-content:space-between;align-items:center;gap:20px}header div{display:flex;align-items:center;gap:14px;font-size:20px;font-weight:700}header img{border-radius:11px}header p{margin:0;text-align:right;color:#c3cee0}h1{font-size:30px;margin:0;color:#fff;line-height:1.2}section{padding:30px 40px}.g{display:grid;grid-template-columns:1fr 1fr 1fr;gap:24px;border-bottom:1px solid #dde3ec}.g h2{font-size:13px;color:#5a6982;margin:0 0 6px;font-weight:600}.g p{margin:0;overflow-wrap:anywhere}.paid{display:inline-block;border:3px solid #0f8a57;color:#0f8a57;font-weight:800;font-size:20px;letter-spacing:.08em;border-radius:8px;padding:2px 14px;transform:rotate(-5deg);margin-top:4px}table{width:100%;border-collapse:collapse}td,th{padding:13px 0;border-bottom:1px solid #dde3ec;text-align:left;vertical-align:top}td:last-child,th:last-child{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}th{font-size:13px;color:#5a6982;font-weight:600}small{color:#5a6982;display:block;font-size:14px}.t{display:flex;justify-content:space-between;align-items:center;background:#eef2ff;border-radius:12px;padding:16px 20px;margin-top:22px;font-size:17px;font-weight:700}.t b{font-size:26px}.n{background:#fdeebf;margin:0;padding:12px 40px;font-weight:600}footer{background:#f5f7fb;padding:22px 40px;color:#51607a;font-size:14px}footer b{color:#101c2c}footer p{margin:0 0 4px}@media(max-width:600px){header,section,footer{padding-inline:22px}.n{padding-inline:22px}.g{grid-template-columns:1fr}h1{font-size:24px}header{align-items:start;flex-direction:column}header p{text-align:left}.t b{font-size:21px}}@media print{body{background:#fff;padding:0}main{box-shadow:none;border-radius:0;max-width:none}}@page{size:A4;margin:12mm}</style><main><header><div><img src="/logo.png" width="52" height="52" alt=""><span>TILLVORA POS<br><span style="font-size:14px;font-weight:400;color:#c3cee0">by Harsh Apex</span></span></div><div style="display:block"><h1>Invoice R-${r.number}</h1><p style="font-weight:400;font-size:15px">${esc(d)}</p></div></header>${o.environment === "test" ? '<p class="n">Test order. No money was paid.</p>' : ""}
<section class="g"><div><h2>Billed to</h2><p><b>${esc(s.customer.name)}</b>${s.customer.company ? `<br>${esc(s.customer.company)}` : ""}<br>${esc(o.email)}${s.customer.phone ? `<br>${esc(s.customer.phone)}` : ""}</p></div><div><h2>From</h2><p>${seller ? esc(seller) : "<b>Harsh Apex Digital Solutions</b><br>Galle, Sri Lanka<br>WhatsApp 077 066 3154"}</p></div><div><h2>Status</h2><span class="paid">${o.refund_state === "full" ? "REFUNDED" : "PAID"}</span></div></section>
<section><table><tr><th>Item</th><th>Amount</th></tr><tr><td><b>TILLVORA POS ${esc(s.name)}</b> x ${s.quantity}<small>Software licence, one payment, ${s.max_devices === 1 ? "1 Windows computer" : `up to ${s.max_devices} Windows computers`}${s.update_months ? `, updates ${s.update_months} months` : ""}${s.support_months ? `, support ${s.support_months} months` : ""}</small></td><td>${money(o.subtotal_cents)}</td></tr>${o.discount_cents ? row("Discount", `- ${money(o.discount_cents)}`) : ""}${o.tax_cents ? row("Tax", money(o.tax_cents)) : ""}</table><div class="t"><span>Total paid</span><b>${money(o.total_cents)}</b></div></section>
<footer><p>Order ${esc(o.id)}</p><p>Payment ${esc(pay)}, by card through Payments.lk</p><p>This invoice confirms your payment. It is not a tax invoice.</p><p style="margin-top:12px">A project by <b>Harsh Apex Digital Solutions</b></p></footer></main></html>`);
});
app.post("/api/support", async (c) => { await limit(c.env, `support:${c.get("ip")}`, 5, 3600); const b = await input(c, z.object({ email, subject: z.string().trim().min(3).max(120), message: z.string().trim().min(10).max(4000) })); const u = await customer(c).catch(() => null); await c.env.DB.prepare("INSERT INTO support_tickets (id, customer_id, email, subject, message, created_at) VALUES (?,?,?,?,?,?)").bind(rid("tic"), u?.id ?? null, u?.email ?? b.email, b.subject, b.message, now()).run(); return c.json({ ok: true }, 201); });
const priceLines = async (e: Env) => { const k = await catalog(e), open = k.purchasable && !k.test; return { open, k, lines: k.editions.map((x) => `${x.name}: LKR ${(x.amount_cents / 100).toLocaleString("en-US")}, one payment, ${x.max_devices} computer${x.max_devices === 1 ? "" : "s"}${x.update_months ? `, updates ${x.update_months} months` : ""}${x.support_months ? `, support ${x.support_months} months` : ""}`), note: open ? "On sale now." : k.editions.every((x) => x.approved) ? "Sales are not open yet." : "Proposed prices. Sales are not open yet and prices may change." }; };
/** The price page gets today's prices in its text too, for search and answer engines that run no scripts. */
for (const p of ["/pricing", "/si/pricing"]) app.get(p, async (c) => {
  const r = await c.env.ASSETS.fetch(c.req.raw); if (!r.ok || !(r.headers.get("Content-Type") ?? "").includes("html")) return r;
  const d = await priceLines(c.env).catch(() => null); if (!d) return r;
  const offer = d.open ? `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "Product", name: "TILLVORA POS", description: "Offline point of sale software for shops in Sri Lanka", brand: { "@type": "Brand", name: "TILLVORA" }, image: `${c.env.APP_URL}/img/og.jpg`, offers: d.k.editions.map((x) => ({ "@type": "Offer", name: x.name, price: (x.amount_cents / 100).toFixed(2), priceCurrency: "LKR", availability: "https://schema.org/InStock", url: `${c.env.APP_URL}/pricing` })) }).replace(/</g, "\\u003c")}</script>` : "";
  return new HTMLRewriter().on("head", { element(e) { if (offer) e.append(offer, { html: true }); } }).on("body", { element(e) { e.append(`<noscript><h2>TILLVORA POS prices</h2><ul>${d.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul><p>${d.note}</p></noscript>`, { html: true }); } }).transform(r);
});
/** The policies are kept in the database, so their pages get the text in force too, for readers that run no scripts. */
const POLICY: Record<string, string> = { terms: "terms", privacy: "privacy", "refund-policy": "refund", "license-agreement": "license", "delivery-policy": "delivery", "support-policy": "support", "update-policy": "updates", "activation-policy": "activation", "backup-policy": "backup" };
for (const [slug, kind] of Object.entries(POLICY)) for (const si of [false, true]) app.get(`${si ? "/si" : ""}/${slug}`, async (c) => {
  const r = await c.env.ASSETS.fetch(c.req.raw); if (!r.ok || !(r.headers.get("Content-Type") ?? "").includes("html")) return r;
  const p = await c.env.DB.prepare("SELECT body_en, body_si FROM policy_versions WHERE kind = ? AND approved_at IS NOT NULL ORDER BY approved_at DESC LIMIT 1").bind(kind).first<{ body_en: string; body_si: string }>().catch(() => null); if (!p) return r;
  const html = (si ? p.body_si : p.body_en).split(/\n+/).filter(Boolean).map((l) => (l.startsWith("## ") ? `<h2>${esc(l.slice(3))}</h2>` : `<p>${esc(l.replace(/^- /, ""))}</p>`)).join("");
  return new HTMLRewriter().on("body", { element(e) { e.append(`<noscript><div class="wrap narrow">${html}</div></noscript>`, { html: true }); } }).transform(r);
});
/** One more in today's total. Holds nothing about the visitor; the address is used only to stop one person counting many times. */
app.post("/api/seen", async (c) => {
  if (/bot|crawl|spider|lighthouse|headless|Google-InspectionTool/i.test(c.req.header("User-Agent") ?? "")) return c.body(null, 204);
  const b = await input(c, z.object({ what: z.enum(["visit", "pricing", "demo", "whatsapp", "checkout"]), lang: z.enum(["en", "si"]), source: z.enum(["", "direct", "other", "google", "bing", "duckduckgo", "chatgpt", "perplexity", "gemini", "copilot", "claude", "facebook", "instagram", "tiktok", "youtube", "whatsapp"]) }));
  await limit(c.env, `seen:${c.get("ip")}`, 40, 3600);
  await c.env.DB.prepare("INSERT INTO visit_counts VALUES (?,?,?,?,1) ON CONFLICT DO UPDATE SET n = n + 1").bind(new Date(Date.now() + 198e5).toISOString().slice(0, 10), b.what, b.source, b.lang).run();
  return c.body(null, 204);
});
app.get("/llms.txt", async (c) => {
  const d = await priceLines(c.env), u = c.env.APP_URL; c.header("Cache-Control", "public, max-age=3600");
  return c.text(`# TILLVORA POS

> Offline point of sale software for shops in Sri Lanka. It runs on Windows 10 or 11 computers, each with its own data, and does billing, stock, customer credit, purchases, profit reports, labels and receipt printing in Sinhala and English, without the internet. Made by Harsh Apex Digital Solutions, Galle, Sri Lanka.

## Facts
- Internet: needed only to buy, download and activate once. Activation also works with a file, so the shop computer can stay offline.
- Data: kept in a database on the shop's own computer. Sales, stock and customers are never uploaded.
- Payment: once, in Sri Lankan rupees. No monthly fee.
- Languages: Sinhala and English screens and receipts.
- Receipts: 58 mm and 80 mm thermal printers (ESC/POS), A5 and A4.
- Requirements: 64-bit Windows 10 or 11, 4 GB memory, 1 GB free space.
- Suits: ${["grocery", "supermarket", "hardware", "paint", "bookshop and photocopy centre", "pharmacy", "phones and electronics", "wholesale", "clothing", "vehicle spare parts"].join(", ")}.
- Does not do: stock shared between counters or branches, remote viewing from a phone, restaurant tables or kitchen tickets, taking card payments (it records them; the bank's machine takes the card).

## Prices
${d.lines.map((l) => `- ${l}`).join("\n")}
- ${d.note}

## Pages
- [Features](${u}/features)
- [Prices](${u}/pricing)
- [Kinds of shop](${u}/industries)
- [Offline or cloud POS](${u}/offline-pos)
- [Questions and answers](${u}/faq)
- [Guide and video](${u}/guide)
- [How to buy, download and activate](${u}/how-to-buy)
- [Try it in the browser](${u}/demo)
- [Requirements](${u}/requirements)
- [Sinhala site](${u}/si)

## Contact
- WhatsApp: +94 77 066 3154, in Sinhala and English
- [Support form](${u}/support)
`);
});
/** The guide video. Phones ask for it in pieces, which the static file store does not answer. */
app.get("/api/media/:f", async (c) => {
  const f = c.req.param("f"); if (!/^(guide|buy)-[a-z]{2}\.mp4$/.test(f)) throw new Fail(404, "NOT_FOUND", "Not found.");
  const r = await c.env.ASSETS.fetch(new URL(`/media/${f}`, c.req.url)); if (!r.ok) throw new Fail(404, "NOT_FOUND", "Not found.");
  const h: Record<string, string> = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=86400" }, m = c.req.header("Range")?.match(/^bytes=(\d*)-(\d*)$/);
  const b = await r.arrayBuffer(), n = b.byteLength; if (!m || (!m[1] && !m[2])) return new Response(b, { headers: { ...h, "Content-Length": String(n) } });
  const from = m[1] ? Number(m[1]) : Math.max(0, n - Number(m[2])), to = m[1] && m[2] ? Math.min(Number(m[2]), n - 1) : n - 1;
  if (from >= n || from > to) return new Response(null, { status: 416, headers: { ...h, "Content-Range": `bytes */${n}` } });
  return new Response(b.slice(from, to + 1), { status: 206, headers: { ...h, "Content-Length": String(to - from + 1), "Content-Range": `bytes ${from}-${to}/${n}` } });
});
app.get("/api/health", async (c) => { await c.env.DB.prepare("SELECT 1").first(); return c.json({ ok: true }); });

// Local payment stand-in. Both conditions are required, so it cannot exist on a public address.
app.use("/__fixture/*", async (c, next) => { if (c.env.PAYMENTS_MODE !== "fixture" || !isLocal(c.env)) return c.notFound(); await next(); });
app.get("/__fixture/pay/:id", (c) => fixturePage(c.env, c.req.param("id")));
app.post("/__fixture/pay/:id", async (c) => {
  const r = await fixtureDecide(c.env, c.req.param("id"), String((await c.req.parseBody()).r));
  if (!r) return c.text("Already finished", 409);
  if (r.raw) await app.fetch(new Request(`${c.env.APP_URL}/api/webhooks/payments-lk`, { method: "POST", body: r.raw, headers: { "Content-Type": "application/json", "Payments-Signature": r.signature! } }), c.env, c.executionCtx);
  return c.redirect(r.next, 303);
});

export default {
  fetch: app.fetch,
  async scheduled(_: ScheduledController, e: Env, x: ExecutionContext) { x.waitUntil(cron(e)); },
} satisfies ExportedHandler<Env>;
