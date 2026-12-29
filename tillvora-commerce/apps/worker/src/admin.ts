import { Hono } from "hono";
import { z } from "zod";
import { admin, type App, stepUp } from "./auth";
import { store, audit, creds, setting, type Env, Fail, log, now, rid } from "./env";
import { FILES } from "./ci";
import CUSTOM from "../../../../shared/custom-features.json";
import { reconcile, saleBlockers } from "./orders";
import { sendMail } from "./jobs";
type Row = Record<string, any>;
export const adminApi = new Hono<App>();
const list = async (e: Env, sql: string, ...b: unknown[]) => (await e.DB.prepare(sql).bind(...b).all<Row>()).results;
const body = async <T extends z.ZodType>(c: { req: { json: () => Promise<unknown> } }, s: T): Promise<z.infer<T>> => { const r = s.safeParse(await c.req.json().catch(() => null)); if (!r.success) throw new Fail(400, "INVALID", `Check: ${r.error.issues.map((i) => i.path.join(".")).join(", ")}`); return r.data; };
const reason = z.string().trim().min(3).max(300);

adminApi.get("/me", async (c) => { const a = await admin(c, ""); return c.json({ name: a.name, email: a.email, permissions: [...a.permissions], mode: c.env.PAYMENTS_MODE }); });
adminApi.get("/summary", async (c) => {
  await admin(c, "orders.view");
  const from = Number(c.req.query("from") ?? 0), to = Number(c.req.query("to") ?? now()), env = c.env.PAYMENTS_MODE === "live" ? "live" : "test";
  const one = (sql: string) => c.env.DB.prepare(sql).bind(env, from, to).first<Row>();
  const pay = await one("SELECT COUNT(*) n, COALESCE(SUM(t.amount_cents),0) c FROM payment_transactions t WHERE t.mode = ?1 AND t.created_at BETWEEN ?2 AND ?3"), ref = await one("SELECT COALESCE(SUM(r.amount_cents),0) c FROM refunds r JOIN orders o ON o.id = r.order_id WHERE o.environment = ?1 AND r.state = 'succeeded' AND r.updated_at BETWEEN ?2 AND ?3");
  const act = await one("SELECT COUNT(*) n FROM activations a JOIN licenses l ON l.id = a.license_id WHERE l.environment = ?1 AND a.issued_at BETWEEN ?2 AND ?3"), ord = await one("SELECT COUNT(*) n FROM orders WHERE environment = ?1 AND created_at BETWEEN ?2 AND ?3");
  // The same length of time just before, a line for the chart, what sold, and how the licences stand
  const span = to - from, step = span <= 90_000 ? 3600 : 86_400, was = (sql: string) => c.env.DB.prepare(sql).bind(env, from - span, from - 1).first<Row>();
  const prev = { received_cents: (await was("SELECT COALESCE(SUM(amount_cents),0) c FROM payment_transactions WHERE mode = ?1 AND created_at BETWEEN ?2 AND ?3"))!.c, payments: (await was("SELECT COUNT(*) n FROM payment_transactions WHERE mode = ?1 AND created_at BETWEEN ?2 AND ?3"))!.n, orders: (await was("SELECT COUNT(*) n FROM orders WHERE environment = ?1 AND created_at BETWEEN ?2 AND ?3"))!.n, activations: (await was("SELECT COUNT(*) n FROM activations a JOIN licenses l ON l.id = a.license_id WHERE l.environment = ?1 AND a.issued_at BETWEEN ?2 AND ?3"))!.n };
  const series = await list(c.env, "SELECT CAST((created_at + 19800) / ?4 AS INTEGER) b, SUM(amount_cents) c, COUNT(*) n FROM payment_transactions WHERE mode = ?1 AND created_at BETWEEN ?2 AND ?3 GROUP BY b ORDER BY b", env, from, to, step);
  const packages = await list(c.env, "SELECT e.name, COUNT(t.id) n, COALESCE(SUM(t.amount_cents),0) c FROM editions e LEFT JOIN order_items i ON i.edition_id = e.id LEFT JOIN payment_transactions t ON t.order_id = i.order_id AND t.mode = ?1 AND t.created_at BETWEEN ?2 AND ?3 WHERE e.visible = 1 GROUP BY e.id ORDER BY e.sort", env, from, to);
  const now_ = await c.env.DB.prepare("SELECT (SELECT COUNT(*) FROM licenses WHERE environment = ?1 AND state = 'active') licences, (SELECT COALESCE(SUM(max_devices),0) FROM licenses WHERE environment = ?1 AND state = 'active') places, (SELECT COUNT(*) FROM activations a JOIN licenses l ON l.id = a.license_id WHERE l.environment = ?1 AND l.state = 'active' AND a.state = 'active') used, (SELECT COUNT(*) FROM customers) customers, (SELECT COUNT(*) FROM transfer_requests WHERE state = 'requested') changes, (SELECT COUNT(*) FROM support_tickets WHERE state = 'open') questions").bind(env).first<Row>();
  return c.json({ from, to, step, prev, series, packages, current: now_, environment: env, currency: "LKR", orders: ord!.n, payments: pay!.n, received_cents: pay!.c, refunded_cents: ref!.c, net_cents: pay!.c - ref!.c, activations: act!.n, blockers: await saleBlockers(c.env), review: await list(c.env, "SELECT id, review_flag FROM orders WHERE review_flag IS NOT NULL LIMIT 20"), held_events: await c.env.DB.prepare("SELECT COUNT(*) n FROM payment_events WHERE state IN ('held','rejected')").first("n"), dead_mail: await c.env.DB.prepare("SELECT COUNT(*) n FROM email_outbox WHERE state = 'dead'").first("n") });
});
adminApi.get("/orders", async (c) => { await admin(c, "orders.view"); const q = `%${(c.req.query("q") ?? "").replace(/[%_]/g, "")}%`; return c.json(await list(c.env, "SELECT id, email, environment, total_cents, currency, payment_state, refund_state, review_flag, created_at FROM orders WHERE id LIKE ?1 OR email LIKE ?1 ORDER BY created_at DESC LIMIT 100", q)); });
adminApi.get("/orders/:id", async (c) => {
  await admin(c, "orders.view"); const id = c.req.param("id");
  const o = await c.env.DB.prepare("SELECT id, email, environment, currency, subtotal_cents, discount_cents, tax_cents, total_cents, coupon_code, snapshot_json, payment_state, refund_state, review_flag, paid_at, created_at FROM orders WHERE id = ?").bind(id).first<Row>();
  if (!o) throw new Fail(404, "NOT_FOUND", "Order not found.");
  return c.json({ ...o, snapshot_json: undefined, snapshot: JSON.parse(o.snapshot_json), attempts: await list(c.env, "SELECT id, state, error_code, checkout_id, payment_id, created_at FROM payment_attempts WHERE order_id = ?", id), transactions: await list(c.env, "SELECT payment_id, amount_cents, currency, is_duplicate, verified_by, created_at FROM payment_transactions WHERE order_id = ?", id), refunds: await list(c.env, "SELECT * FROM refunds WHERE order_id = ?", id), licenses: await list(c.env, "SELECT l.id, l.state, l.max_devices, (SELECT COUNT(*) FROM activations a WHERE a.license_id = l.id AND a.state = 'active') used FROM licenses l JOIN entitlements n ON n.id = l.entitlement_id WHERE n.order_id = ?", id), emails: await list(c.env, "SELECT id, template, state, attempts, last_error, created_at FROM email_outbox WHERE job_key IN (?1, ?2) OR job_key LIKE ?3", `paid:${id}`, `refund:${id}`, `resend:${id}:%`) });
});
// There is deliberately no "mark as paid". This asks the provider.
adminApi.post("/orders/:id/reconcile", async (c) => { const a = await admin(c, "orders.act"); await reconcile(c.env, c.req.param("id"), `admin:${a.id}`); await audit(c.env, a.id, "reconcile", c.req.param("id")).run(); return c.json({ ok: true }); });
adminApi.post("/orders/:id/resend", async (c) => {
  const a = await admin(c, "orders.act"), id = c.req.param("id"), t = now();
  const r = await c.env.DB.prepare("INSERT INTO email_outbox (id, job_key, to_email, template, locale, data_json, next_at, created_at) SELECT ?1, ?2, to_email, template, locale, data_json, ?3, ?3 FROM email_outbox WHERE job_key = ?4 ON CONFLICT(job_key) DO NOTHING").bind(rid("eml"), `resend:${id}:${Math.floor(t / 300)}`, t, `paid:${id}`).run();
  if (!r.meta.changes) throw new Fail(409, "RECENT", "Nothing to send, or it was sent in the last few minutes.");
  await audit(c.env, a.id, "resend_receipt", id).run(); c.executionCtx.waitUntil(sendMail(c.env)); return c.json({ ok: true });
});
adminApi.post("/orders/:id/refund-request", async (c) => {
  const a = await admin(c, "refunds.request"), id = c.req.param("id"), b = await body(c, z.object({ amount_cents: z.number().int().positive(), reason }));
  const r = await c.env.DB.prepare("INSERT INTO refunds (id, order_id, amount_cents, reason, state, requested_by, created_at, updated_at) SELECT ?1, o.id, ?2, ?3, 'requested', ?4, ?5, ?5 FROM orders o WHERE o.id = ?6 AND o.payment_state = 'paid' AND ?2 <= (SELECT SUM(amount_cents) FROM payment_transactions WHERE order_id = o.id) - (SELECT COALESCE(SUM(amount_cents),0) FROM refunds WHERE order_id = o.id AND state IN ('requested','approved','pending','succeeded'))").bind(rid("ref"), b.amount_cents, b.reason, a.id, now(), id).run();
  if (!r.meta.changes) throw new Fail(409, "REFUND", "More than the amount that can still be refunded.");
  await audit(c.env, a.id, "refund_requested", id, { reason: b.reason, data: { amount: b.amount_cents } }).run(); return c.json({ ok: true });
});
/** Approval records the decision. The money is sent from the Payments.lk dashboard; its signed event completes the record. */
adminApi.post("/refunds/:id/decide", async (c) => {
  const a = await admin(c, "refunds.approve"), b = await body(c, z.object({ approve: z.boolean(), reason, totp: z.string() }));
  await stepUp(c, a, b.totp);
  const r = await c.env.DB.prepare("UPDATE refunds SET state = ?1, decided_by = ?2, updated_at = ?3 WHERE id = ?4 AND state = 'requested' AND requested_by <> ?2").bind(b.approve ? "approved" : "declined", a.id, now(), c.req.param("id")).run();
  if (!r.meta.changes) throw new Fail(409, "REFUND", "Already decided, or you made this request yourself. Another person must decide it.");
  await audit(c.env, a.id, b.approve ? "refund_approved" : "refund_declined", c.req.param("id"), { reason: b.reason }).run(); return c.json({ ok: true });
});
adminApi.get("/customers", async (c) => { await admin(c, "customers.view"); const q = `%${(c.req.query("q") ?? "").replace(/[%_]/g, "")}%`; return c.json(await list(c.env, "SELECT u.id, u.name, m.email, m.verified_at IS NOT NULL verified, u.created_at, u.deletion_requested_at, (SELECT COUNT(*) FROM orders o WHERE o.customer_id = u.id AND o.payment_state = 'paid') orders FROM customers u JOIN customer_emails m ON m.customer_id = u.id WHERE u.name LIKE ?1 OR m.email LIKE ?1 ORDER BY u.created_at DESC LIMIT 100", q)); });
adminApi.get("/licenses", async (c) => { await admin(c, "licenses.view"); return c.json({ licenses: await list(c.env, "SELECT l.id, l.environment, l.state, l.max_devices, n.edition_id, n.order_id, o.email, (SELECT COUNT(*) FROM activations a WHERE a.license_id = l.id AND a.state = 'active') used, (SELECT GROUP_CONCAT(f.feature) FROM license_features f WHERE f.license_id = l.id) custom FROM licenses l JOIN entitlements n ON n.id = l.entitlement_id JOIN orders o ON o.id = n.order_id ORDER BY l.created_at DESC LIMIT 200"), custom_functions: CUSTOM, transfers: await list(c.env, "SELECT t.*, a.license_id, a.device_label, o.email FROM transfer_requests t JOIN activations a ON a.id = t.activation_id JOIN licenses l ON l.id = a.license_id JOIN entitlements n ON n.id = l.entitlement_id JOIN orders o ON o.id = n.order_id ORDER BY t.state = 'requested' DESC, t.created_at DESC LIMIT 100"), history: await list(c.env, "SELECT a.id, a.license_id, a.device_label, a.app_version, a.issued_at, a.state, a.released_at, l.environment, o.email FROM activations a JOIN licenses l ON l.id = a.license_id JOIN entitlements n ON n.id = l.entitlement_id JOIN orders o ON o.id = n.order_id ORDER BY a.issued_at DESC LIMIT 200"), keys: await list(c.env, "SELECT key_id, environment, state, created_at FROM signing_key_metadata") }); });
adminApi.post("/transfers/:id/decide", async (c) => {
  const a = await admin(c, "licenses.act"), b = await body(c, z.object({ approve: z.boolean(), reason, totp: z.string() })), id = c.req.param("id"), t = now();
  await stepUp(c, a, b.totp);
  const x = await c.env.DB.prepare("SELECT t.activation_id, o.email, o.snapshot_json FROM transfer_requests t JOIN activations a ON a.id = t.activation_id JOIN licenses l ON l.id = a.license_id JOIN entitlements n ON n.id = l.entitlement_id JOIN orders o ON o.id = n.order_id WHERE t.id = ? AND t.state = 'requested'").bind(id).first<Row>();
  if (!x) throw new Fail(409, "DECIDED", "This request was already decided.");
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE transfer_requests SET state = ?1, decided_by = ?2, decision_note = ?3, decided_at = ?4 WHERE id = ?5 AND state = 'requested'").bind(b.approve ? "approved" : "declined", a.id, b.reason, t, id),
    c.env.DB.prepare("UPDATE activations SET state = 'released', released_at = ?1 WHERE id = ?2 AND ?3 = 1").bind(t, x.activation_id, b.approve ? 1 : 0),
    c.env.DB.prepare("INSERT INTO email_outbox (id, job_key, to_email, template, locale, data_json, next_at, created_at) VALUES (?1,?2,?3,'transfer',?4,?5,?6,?6) ON CONFLICT DO NOTHING").bind(rid("eml"), `transfer:${id}`, x.email, JSON.parse(x.snapshot_json).locale, JSON.stringify({ result: b.approve ? "approved" : "declined", note: b.reason, url: `${c.env.APP_URL}/account` }), t),
    audit(c.env, a.id, b.approve ? "transfer_approved" : "transfer_declined", id, { reason: b.reason }),
  ]);
  return c.json({ ok: true });
});
/** Which custom functions this one licence has. The customer's computer gets them at its next licence check. */
adminApi.post("/licenses/:id/functions", async (c) => {
  const a = await admin(c, "licenses.act"), b = await body(c, z.object({ functions: z.array(z.string()).max(50), totp: z.string() })), id = c.req.param("id"), t = now();
  if (b.functions.some((f) => !CUSTOM.some((x) => x.id === f))) throw new Fail(400, "FUNCTION", "That function does not exist in the program.");
  await stepUp(c, a, b.totp);
  if (!(await c.env.DB.prepare("SELECT 1 FROM licenses WHERE id = ?").bind(id).first())) throw new Fail(404, "NOT_FOUND", "Licence not found.");
  await c.env.DB.batch([c.env.DB.prepare("DELETE FROM license_features WHERE license_id = ?").bind(id), ...[...new Set(b.functions)].map((f) => c.env.DB.prepare("INSERT INTO license_features VALUES (?,?,?,?)").bind(id, f, a.id, t)), audit(c.env, a.id, "custom_functions_changed", id, { data: { functions: b.functions } })]);
  return c.json({ ok: true, note: "Saved. The customer now installs the latest version, opens Settings, Licence and presses Check for licence changes." });
});
adminApi.post("/licenses/:id/disable", async (c) => { const a = await admin(c, "licenses.act"), b = await body(c, z.object({ reason, totp: z.string() })); await stepUp(c, a, b.totp); await c.env.DB.batch([c.env.DB.prepare("UPDATE licenses SET state = 'activation_disabled' WHERE id = ?").bind(c.req.param("id")), audit(c.env, a.id, "license_disabled", c.req.param("id"), { reason: b.reason })]); return c.json({ ok: true, note: "New activations are stopped. A computer that is already activated keeps working offline." }); });

adminApi.get("/products", async (c) => { await admin(c, "products.edit"); return c.json({ editions: await list(c.env, "SELECT e.*, p.amount_cents, p.owner_approved_at FROM editions e LEFT JOIN prices p ON p.edition_id = e.id AND p.active = 1 ORDER BY e.sort"), promotions: await list(c.env, "SELECT * FROM promotions WHERE ended_at IS NULL AND ends_at > ? ORDER BY starts_at", now()), coupons: await list(c.env, "SELECT c.*, (SELECT COUNT(*) FROM coupon_redemptions r WHERE r.code = c.code AND r.state = 'used') used FROM coupons c ORDER BY created_at DESC") }); });
const months = z.number().int().min(0).max(120).nullable();
/** Saves a package. A new one starts hidden, with a price that still needs approval. Orders already made keep their own terms. */
adminApi.post("/editions", async (c) => {
  const a = await admin(c, "products.edit"), b = await body(c, z.object({ id: z.string().regex(/^[a-z]{3,30}$/), name: z.string().trim().min(2).max(60), summary: z.string().trim().min(2).max(300), summary_si: z.string().trim().min(2).max(300), highlights_en: z.string().trim().max(1500), highlights_si: z.string().trim().max(1500), max_devices: z.number().int().min(1).max(50), support_months: months, update_months: months, visible: z.boolean(), sort: z.number().int().min(0).max(99), amount_cents: z.number().int().min(10_000).max(100_000_000).optional(), totp: z.string() })), t = now();
  await stepUp(c, a, b.totp);
  const old = await c.env.DB.prepare("SELECT id FROM editions WHERE id = ?").bind(b.id).first();
  if (!old && !b.amount_cents) throw new Fail(400, "PRICE", "A new package needs a price.");
  const s = [c.env.DB.prepare("INSERT INTO editions (id, product_id, name, summary, summary_si, max_devices, visible, sort, support_months, update_months, highlights_en, highlights_si) VALUES (?1,'tillvora-pos',?2,?3,?4,?5,?6,?7,?8,?9,?10,?11) ON CONFLICT(id) DO UPDATE SET name = ?2, summary = ?3, summary_si = ?4, max_devices = ?5, visible = ?6, sort = ?7, support_months = ?8, update_months = ?9, highlights_en = ?10, highlights_si = ?11").bind(b.id, b.name, b.summary, b.summary_si, b.max_devices, old && b.visible ? 1 : 0, b.sort, b.support_months, b.update_months, b.highlights_en, b.highlights_si)];
  if (!old) s.push(c.env.DB.prepare("INSERT INTO prices VALUES (?,?,'LKR',?,1,NULL,?)").bind(rid("prc"), b.id, b.amount_cents!, t), c.env.DB.prepare("INSERT INTO edition_features VALUES (?, 'core')").bind(b.id), c.env.DB.prepare("INSERT INTO release_entitlements SELECT id, ? FROM releases").bind(b.id));
  await c.env.DB.batch([...s, audit(c.env, a.id, old ? "package_changed" : "package_created", b.id, { data: { ...b, totp: undefined } })]);
  return c.json({ ok: true, note: old ? "Saved." : "Draft package created. Approve its price, then switch it on." });
});
adminApi.post("/promotions", async (c) => {
  const a = await admin(c, "settings.edit"), b = await body(c, z.object({ edition: z.string(), amount_cents: z.number().int().min(10_000), starts_at: z.number().int(), ends_at: z.number().int(), totp: z.string() }));
  await stepUp(c, a, b.totp);
  const r = b.ends_at > Math.max(now(), b.starts_at) ? await c.env.DB.prepare("INSERT INTO promotions (id, edition_id, amount_cents, starts_at, ends_at, created_by, created_at) SELECT ?1, p.edition_id, ?2, ?3, ?4, ?5, ?6 FROM prices p WHERE p.edition_id = ?7 AND p.active = 1 AND p.amount_cents > ?2").bind(rid("pro"), b.amount_cents, b.starts_at, b.ends_at, a.id, now(), b.edition).run() : null;
  if (!r?.meta.changes) throw new Fail(400, "PROMOTION", "The price must be lower than the normal price, and the last day must be in the future.");
  await audit(c.env, a.id, "promotion_started", b.edition, { data: { ...b, totp: undefined } }).run(); return c.json({ ok: true });
});
adminApi.post("/promotions/:id/end", async (c) => { const a = await admin(c, "settings.edit"); await c.env.DB.batch([c.env.DB.prepare("UPDATE promotions SET ended_at = ? WHERE id = ? AND ended_at IS NULL").bind(now(), c.req.param("id")), audit(c.env, a.id, "promotion_ended", c.req.param("id"))]); return c.json({ ok: true }); });
adminApi.get("/policies", async (c) => { await admin(c, "settings.edit"); return c.json(await list(c.env, "SELECT * FROM policy_versions ORDER BY kind, approved_at IS NULL DESC, approved_at DESC")); });
/** Edits the open draft, or starts the next version. An approved text never changes, because buyers accepted it. */
adminApi.post("/policies", async (c) => {
  const a = await admin(c, "settings.edit"), b = await body(c, z.object({ kind: z.enum(["terms", "privacy", "refund", "license", "delivery", "support", "updates", "activation", "backup"]), body_en: z.string().trim().min(20).max(20_000), body_si: z.string().trim().min(20).max(20_000) }));
  const d = await c.env.DB.prepare("SELECT id FROM policy_versions WHERE kind = ? AND approved_at IS NULL").bind(b.kind).first<string>("id"), n = await c.env.DB.prepare("SELECT COUNT(*) n FROM policy_versions WHERE kind = ?").bind(b.kind).first<number>("n");
  await c.env.DB.batch([d ? c.env.DB.prepare("UPDATE policy_versions SET body_en = ?, body_si = ?, created_at = ?, created_by = ? WHERE id = ?").bind(b.body_en, b.body_si, now(), a.id, d) : c.env.DB.prepare("INSERT INTO policy_versions (id, kind, version, body_en, body_si, created_at, created_by) VALUES (?,?,?,?,?,?,?)").bind(rid("pol"), b.kind, `v${n! + 1}`, b.body_en, b.body_si, now(), a.id), audit(c.env, a.id, "policy_draft_saved", b.kind)]);
  return c.json({ ok: true });
});
adminApi.post("/products/:id/price", async (c) => {
  const a = await admin(c, "products.edit"), b = await body(c, z.object({ amount_cents: z.number().int().min(10_000).max(100_000_000), approve: z.boolean(), totp: z.string() })), id = c.req.param("id");
  if (b.approve && !a.permissions.has("settings.edit")) throw new Fail(403, "ROLE", "Only the owner can approve a price for sale.");
  await stepUp(c, a, b.totp);
  // Old orders keep their own price snapshot; a price row is never edited
  await c.env.DB.batch([c.env.DB.prepare("UPDATE prices SET active = 0 WHERE edition_id = ? AND active = 1").bind(id), c.env.DB.prepare("INSERT INTO prices VALUES (?,?,'LKR',?,1,?,?)").bind(rid("prc"), id, b.amount_cents, b.approve ? now() : null, now()), audit(c.env, a.id, "price_changed", id, { data: { amount: b.amount_cents, approved: b.approve } })]);
  return c.json({ ok: true });
});
adminApi.post("/coupons", async (c) => { const a = await admin(c, "products.edit"), b = await body(c, z.object({ code: z.string().toUpperCase().regex(/^[A-Z0-9-]{3,30}$/), percent_bps: z.number().int().min(0).max(9000), amount_cents: z.number().int().min(0), max_uses: z.number().int().positive().nullable(), expires_at: z.number().int().nullable(), active: z.boolean(), totp: z.string() })); await stepUp(c, a, b.totp); if (!b.percent_bps && !b.amount_cents) throw new Fail(400, "INVALID", "Enter a percentage or an amount."); await c.env.DB.batch([c.env.DB.prepare("INSERT INTO coupons (code, percent_bps, amount_cents, max_uses, expires_at, active, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7) ON CONFLICT(code) DO UPDATE SET percent_bps = ?2, amount_cents = ?3, max_uses = ?4, expires_at = ?5, active = ?6").bind(b.code, b.percent_bps, b.amount_cents, b.max_uses, b.expires_at, b.active ? 1 : 0, now()), audit(c.env, a.id, "coupon_saved", b.code)]); return c.json({ ok: true }); });

adminApi.get("/portfolio", async (c) => { await admin(c, "settings.edit"); return c.json(await list(c.env, "SELECT * FROM portfolio ORDER BY sort")); });
/** Showing a project needs the owner's word that the client agreed; the date is kept. */
adminApi.post("/portfolio/:id", async (c) => {
  const t = z.string().trim().max(1500), a = await admin(c, "settings.edit"), id = c.req.param("id"), b = await body(c, z.object({ name: t.min(2), category_en: t.min(2), category_si: t.min(2), body_en: t.min(2), body_si: t.min(2), features_en: t, features_si: t, status_en: t, status_si: t, visible: z.boolean(), consent: z.boolean(), totp: z.string() }));
  await stepUp(c, a, b.totp);
  if (b.visible && !b.consent) throw new Fail(400, "CONSENT", "Confirm that the client agreed before you show this project.");
  const r = await c.env.DB.prepare("UPDATE portfolio SET name = ?1, category_en = ?2, category_si = ?3, body_en = ?4, body_si = ?5, features_en = ?6, features_si = ?7, status_en = ?8, status_si = ?9, visible = ?10, consent_at = CASE WHEN ?10 = 1 THEN COALESCE(consent_at, ?11) END WHERE id = ?12").bind(b.name, b.category_en, b.category_si, b.body_en, b.body_si, b.features_en, b.features_si, b.status_en, b.status_si, b.visible ? 1 : 0, now(), id).run();
  if (!r.meta.changes) throw new Fail(404, "NOT_FOUND", "Not found.");
  await audit(c.env, a.id, "portfolio_changed", id, { data: { visible: b.visible } }).run(); return c.json({ ok: true });
});
adminApi.get("/releases", async (c) => { await admin(c, "releases.edit"); return c.json(await Promise.all((await list(c.env, "SELECT * FROM releases ORDER BY created_at DESC")).map(async (r) => ({ ...r, artifacts: await list(c.env, "SELECT id, kind, filename, size, sha256, signature_status, malware_scan FROM release_artifacts WHERE release_id = ?", r.id) })))); });
adminApi.post("/releases", async (c) => { const a = await admin(c, "releases.edit"), b = await body(c, z.object({ version: z.string().regex(/^\d+\.\d+\.\d+$/), notes: z.string().max(5000), requirements: z.string().max(1000) })), id = rid("rel"); await c.env.DB.batch([c.env.DB.prepare("INSERT INTO releases (id, version, major, notes, requirements, created_at) VALUES (?,?,?,?,?,?)").bind(id, b.version, Number(b.version.split(".")[0]), b.notes, b.requirements, now()), c.env.DB.prepare("INSERT INTO release_entitlements SELECT ?, id FROM editions").bind(id), audit(c.env, a.id, "release_created", b.version)]); return c.json({ id }); });
/** Streams to private storage. The caller states size and SHA-256; both are checked against the bytes that arrived. */
adminApi.put("/releases/:id/artifacts/:kind", async (c) => {
  const a = await admin(c, "releases.edit"), id = c.req.param("id"), kind = c.req.param("kind"), rule = FILES[kind];
  const name = c.req.query("filename") ?? "", want = c.req.query("sha256") ?? "", size = Number(c.req.header("Content-Length") ?? 0);
  if (!rule || !rule[0].test(name) || !/^[0-9a-f]{64}$/.test(want) || !size || size > 95_000_000 || !c.req.raw.body) throw new Fail(400, "INVALID", "Check the file name, checksum and size. Files over 95 MB are uploaded with the release script.");
  const rel = await c.env.DB.prepare("SELECT version FROM releases WHERE id = ? AND state = 'draft'").bind(id).first<Row>();
  if (!rel) throw new Fail(409, "STATE", "Files can be added only to a draft release.");
  const key = `releases/${rel.version}/${rid("f")}/${name}`;
  try { await store(c.env).put(key, c.req.raw.body, { sha256: want, httpMetadata: { contentType: rule[1] } }); } catch { throw new Fail(400, "CHECKSUM", "The uploaded file does not match its checksum."); }
  const o = await store(c.env).get(key, { range: { offset: 0, length: 4 } }), h = o && "body" in o ? new Uint8Array(await o.arrayBuffer()) : new Uint8Array();
  const magic = { exe: "4d5a", zip: "504b0304", pdf: "25504446" }[name.split(".").pop()!]!;
  if (![...h].map((b) => b.toString(16).padStart(2, "0")).join("").startsWith(magic)) { await store(c.env).delete(key); throw new Fail(400, "TYPE", "The file is not what its name says."); }
  await c.env.DB.batch([c.env.DB.prepare("DELETE FROM release_artifacts WHERE release_id = ? AND kind = ?").bind(id, kind), c.env.DB.prepare("INSERT INTO release_artifacts (id, release_id, kind, filename, r2_key, content_type, size, sha256, signature_status) VALUES (?,?,?,?,?,?,?,?,?)").bind(rid("art"), id, kind, name, key, rule[1], size, want, kind === "installer" ? "unsigned" : "not_applicable"), audit(c.env, a.id, "artifact_uploaded", id, { data: { kind, sha256: want } })]);
  return c.json({ ok: true });
});
adminApi.post("/releases/:id/state", async (c) => {
  await admin(c, "releases.edit"); // before the request is read, so a stranger learns nothing from the answer
  const b = await body(c, z.object({ state: z.enum(["verified", "published", "withdrawn"]), signed: z.boolean().optional(), malware_scan: z.string().max(200).optional(), reason, totp: z.string() })), id = c.req.param("id");
  const a = await admin(c, b.state === "verified" ? "releases.edit" : "releases.publish");
  await stepUp(c, a, b.totp);
  const from = { verified: "draft", published: "verified", withdrawn: "published" }[b.state];
  const r = await c.env.DB.prepare("SELECT * FROM releases WHERE id = ? AND state = ?").bind(id, from).first<Row>();
  if (!r) throw new Fail(409, "STATE", `Only a ${from} release can be ${b.state}.`);
  const s = [];
  if (b.state === "verified") {
    if (!b.malware_scan) throw new Fail(400, "SCAN", "Record the malware scan result.");
    s.push(c.env.DB.prepare("UPDATE release_artifacts SET malware_scan = ?1, signature_status = CASE WHEN kind = 'installer' THEN ?2 ELSE signature_status END WHERE release_id = ?3").bind(b.malware_scan, b.signed ? "signed" : "unsigned", id));
  }
  if (b.state === "published" && !(await c.env.DB.prepare("SELECT 1 FROM release_artifacts WHERE release_id = ? AND kind = 'installer' AND (signature_status = 'signed' OR ?2 = '1') AND malware_scan IS NOT NULL").bind(id, await setting(c.env, "allow_unsigned_installer")).first())) throw new Fail(409, "UNSIGNED", "Publishing needs a scanned installer that is signed. The owner can allow an unsigned one in Settings.");
  s.push(c.env.DB.prepare("UPDATE releases SET state = ?1, released_at = COALESCE(released_at, ?2) WHERE id = ?3 AND state = ?4").bind(b.state, b.state === "published" ? now() : null, id, from), audit(c.env, a.id, `release_${b.state}`, id, { reason: b.reason }));
  await c.env.DB.batch(s); return c.json({ ok: true });
});
adminApi.get("/tickets", async (c) => { await admin(c, "tickets.act"); return c.json(await list(c.env, "SELECT * FROM support_tickets ORDER BY state = 'open' DESC, created_at DESC LIMIT 200")); });
adminApi.post("/tickets/:id/close", async (c) => { const a = await admin(c, "tickets.act"); await c.env.DB.batch([c.env.DB.prepare("UPDATE support_tickets SET state = 'closed' WHERE id = ?").bind(c.req.param("id")), audit(c.env, a.id, "ticket_closed", c.req.param("id"))]); return c.json({ ok: true }); });
adminApi.get("/email", async (c) => { await admin(c, "orders.act"); return c.json(await list(c.env, "SELECT id, to_email, template, state, attempts, last_error, created_at FROM email_outbox ORDER BY created_at DESC LIMIT 200")); });
adminApi.post("/email/:id/retry", async (c) => { const a = await admin(c, "orders.act"); await c.env.DB.batch([c.env.DB.prepare("UPDATE email_outbox SET state = 'queued', attempts = 0, next_at = ? WHERE id = ? AND state = 'dead'").bind(now(), c.req.param("id")), audit(c.env, a.id, "email_retry", c.req.param("id"))]); return c.json({ ok: true }); });
adminApi.get("/visits", async (c) => { await admin(c, "audit.view"); const from = new Date(Date.now() + 198e5 - 29 * 864e5).toISOString().slice(0, 10); return c.json({ steps: await list(c.env, "SELECT what, SUM(n) n FROM visit_counts WHERE day >= ? GROUP BY what", from), sources: await list(c.env, "SELECT source, SUM(n) n FROM visit_counts WHERE day >= ? AND what = 'visit' GROUP BY source ORDER BY n DESC", from), days: await list(c.env, "SELECT day, SUM(CASE WHEN what = 'visit' THEN n ELSE 0 END) visits, SUM(CASE WHEN what = 'demo' THEN n ELSE 0 END) demo, SUM(CASE WHEN what = 'pricing' THEN n ELSE 0 END) pricing, SUM(CASE WHEN what = 'whatsapp' THEN n ELSE 0 END) whatsapp FROM visit_counts WHERE day >= ? GROUP BY day ORDER BY day DESC", from) }); });
adminApi.get("/audit", async (c) => { await admin(c, "audit.view"); return c.json(await list(c.env, "SELECT * FROM audit_logs ORDER BY id DESC LIMIT 300")); });
adminApi.get("/settings", async (c) => { await admin(c, "settings.edit"); return c.json({ settings: await list(c.env, "SELECT key, value FROM application_settings WHERE key NOT LIKE 'fixture:%'"), policies: await list(c.env, "SELECT id, kind, version, approved_at FROM policy_versions"), blockers: await saleBlockers(c.env), payments_mode: c.env.PAYMENTS_MODE, webhooks: { test: `${c.env.APP_URL}/api/webhooks/payments-lk`, live: `${c.env.APP_URL}/api/webhooks/payments-lk/live` }, configured: { ...Object.fromEntries((["test", "live"] as const).flatMap((m) => { const k = creds(c.env, m), n = m === "test" ? "Sandbox" : "Live"; return [[`${n} payment key`, !!k.payKey && k.payKey.startsWith(`sk_${m}_`)], [`${n} webhook secret`, !!k.hooks[0]], [`${n} licence key`, !!(k.seed && k.keyId && k.pub)]]; })), "File storage": !!c.env.RELEASES, Email: !!(c.env.EMAIL_PROVIDER_API_KEY || c.env.RESEND_API_KEY) && !!c.env.EMAIL_FROM } }); });
adminApi.post("/settings", async (c) => {
  const a = await admin(c, "settings.edit"), b = await body(c, z.object({ sales_enabled: z.enum(["0", "1"]).optional(), tax_bps: z.string().regex(/^\d{1,4}$/).optional(), download_ttl_seconds: z.string().regex(/^(3\d\d|[4-8]\d\d|900)$/).optional(), allow_unsigned_installer: z.enum(["0", "1"]).optional(), approve_policy: z.string().optional(), totp: z.string() }));
  await stepUp(c, a, b.totp); log("settings_changed");
  const s = (["sales_enabled", "tax_bps", "download_ttl_seconds", "allow_unsigned_installer"] as const).filter((k) => b[k] !== undefined).map((k) => c.env.DB.prepare("INSERT INTO application_settings VALUES (?1,?2) ON CONFLICT(key) DO UPDATE SET value = ?2").bind(k, b[k]!));
  if (b.approve_policy) s.push(c.env.DB.prepare("UPDATE policy_versions SET approved_at = ? WHERE id = ? AND approved_at IS NULL AND body_en <> ''").bind(now(), b.approve_policy));
  await c.env.DB.batch([...s, audit(c.env, a.id, "settings_changed", "settings", { data: { ...b, totp: undefined } })]); return c.json({ ok: true });
});
