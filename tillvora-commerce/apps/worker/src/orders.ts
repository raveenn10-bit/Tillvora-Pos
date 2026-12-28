import type { CheckoutInput, GatewayPayment } from "../../../packages/contracts";
import { GatewayPayment as PaymentSchema, GatewayRefund } from "../../../packages/contracts";
import { GatewayError, PaymentsLk, safeCheckoutUrl, type CheckoutBody } from "../../../packages/payments";
import { audit, channel, creds, type Env, Fail, isLocal, log, type Mode, mode, money, now, PROVIDER, rid, setting, sha, token } from "./env";
import { fixtureFetch } from "./fixture";

type Row = Record<string, any>;
export function gateway(e: Env, m: Mode): PaymentsLk {
  if (m === "test" && e.PAYMENTS_MODE === "fixture" && isLocal(e)) return new PaymentsLk("fixture", (u, i) => fixtureFetch(e, u, i));
  const k = e.PAYMENTS_MODE === "fixture" ? null : creds(e, m).payKey;
  if (!k || !k.startsWith(m === "live" ? "sk_live_" : "sk_test_")) throw new Fail(503, "PAYMENTS_OFF", "Online payment is not available yet.");
  return new PaymentsLk(k);
}

/** What must be true before anyone can pay. Live sales need every owner approval on record. */
export async function saleBlockers(e: Env): Promise<string[]> {
  const out: string[] = [], m = mode(e), k = creds(e, m);
  if (e.PAYMENTS_MODE === "off") out.push("payments are off");
  if ((await setting(e, "sales_enabled")) !== "1") out.push("sales are not switched on");
  const rel = await e.DB.prepare("SELECT r.is_sample, a.signature_status FROM releases r JOIN release_artifacts a ON a.release_id = r.id AND a.kind = 'installer' WHERE r.state = 'published' AND r.channel = ? ORDER BY r.released_at DESC LIMIT 1").bind(channel(m)).first<Row>();
  if (!rel) out.push("no installer is published");
  if (e.PAYMENTS_MODE === "live") {
    if (!k.payKey) out.push("the live payment key is not set");
    if (!k.hooks[0]) out.push("the live webhook secret is not set");
    if (rel && (rel.is_sample || (rel.signature_status !== "signed" && (await setting(e, "allow_unsigned_installer")) !== "1"))) out.push("the published installer is not signed");
    if (await e.DB.prepare("SELECT 1 FROM prices p JOIN editions e ON e.id = p.edition_id WHERE p.active = 1 AND e.visible = 1 AND p.owner_approved_at IS NULL").first()) out.push("prices are not approved");
    if ((await e.DB.prepare("SELECT COUNT(DISTINCT kind) n FROM policy_versions WHERE approved_at IS NOT NULL").first<number>("n")) !== 9) out.push("policies are not approved");
  }
  if (!k.seed || !k.keyId || !k.pub) out.push("licence signing is not configured");
  return out;
}

/** The promotion running at this moment, if any. The lowest price wins if two overlap. */
const PROMO = "LEFT JOIN promotions o ON o.id = (SELECT x.id FROM promotions x WHERE x.edition_id = e.id AND x.ended_at IS NULL AND x.starts_at <= ?1 AND x.ends_at > ?1 AND x.amount_cents < p.amount_cents ORDER BY x.amount_cents LIMIT 1)";
export async function catalog(e: Env) {
  const r = await e.DB.prepare(`SELECT e.id, e.name, e.summary, e.summary_si, e.highlights_en, e.highlights_si, e.support_months, e.update_months, e.max_devices, COALESCE(o.amount_cents, p.amount_cents) amount_cents, CASE WHEN o.id IS NULL THEN NULL ELSE p.amount_cents END regular_cents, o.ends_at AS promo_ends_at, p.currency, p.owner_approved_at IS NOT NULL AS approved FROM editions e JOIN prices p ON p.edition_id = e.id AND p.active = 1 ${PROMO} WHERE e.visible = 1 ORDER BY e.sort`).bind(now()).all<Row>();
  return { editions: r.results, tax_bps: Number(await setting(e, "tax_bps")), purchasable: (await saleBlockers(e)).length === 0, test: e.PAYMENTS_MODE !== "live" };
}

async function price(e: Env, i: CheckoutInput) {
  const ed = await e.DB.prepare(`SELECT e.*, COALESCE(o.amount_cents, p.amount_cents) amount_cents, p.amount_cents AS regular_cents, p.currency FROM editions e JOIN prices p ON p.edition_id = e.id AND p.active = 1 ${PROMO} WHERE e.id = ?2 AND e.visible = 1`).bind(now(), i.edition).first<Row>();
  if (!ed) throw new Fail(400, "EDITION", "That edition is not on sale.");
  const subtotal = ed.amount_cents * i.quantity;
  let discount = 0;
  if (i.coupon) {
    const t = now();
    const c = await e.DB.prepare("SELECT * FROM coupons WHERE code = ?1 AND active = 1 AND (starts_at IS NULL OR starts_at <= ?2) AND (expires_at IS NULL OR expires_at > ?2) AND (max_uses IS NULL OR max_uses > (SELECT COUNT(*) FROM coupon_redemptions r WHERE r.code = coupons.code AND (r.state = 'used' OR (r.state = 'reserved' AND r.reserved_until > ?2))))").bind(i.coupon, t).first<Row>();
    if (!c) throw new Fail(400, "COUPON", "This code is not valid or has expired.");
    discount = Math.min(Math.round((subtotal * c.percent_bps) / 10_000) + c.amount_cents, subtotal - 100);
  }
  const taxBps = Number(await setting(e, "tax_bps")), tax = Math.round(((subtotal - discount) * taxBps) / 10_000);
  return { ed, subtotal, discount, tax, total: subtotal - discount + tax, taxBps };
}

export async function quote(e: Env, i: Pick<CheckoutInput, "edition" | "quantity" | "coupon">) { const p = await price(e, i as CheckoutInput); return { subtotal: p.subtotal, discount: p.discount, tax: p.tax, total: p.total, currency: p.ed.currency }; }

export async function createOrder(e: Env, i: CheckoutInput) {
  const blocked = await saleBlockers(e);
  if (blocked.length) { log("checkout_blocked", { reasons: blocked.join("; ") }); throw new Fail(503, "SALES_CLOSED", "Sales are not open yet."); }
  const hash = await sha(JSON.stringify(i));
  const seen = await e.DB.prepare("SELECT id, request_hash FROM orders WHERE client_request_id = ?").bind(i.clientRequestId).first<Row>();
  if (seen) throw new Fail(409, seen.request_hash === hash ? "ALREADY_STARTED" : "REQUEST_REUSED", "This checkout was already started. Reload the page to begin again.");
  const p = await price(e, i), t = now(), access = token(), id = rid("ord"), cust = rid("cus"), item = rid("itm");
  const snapshot = { edition: i.edition, name: p.ed.name, unit_cents: p.ed.amount_cents, regular_cents: p.ed.regular_cents, support_months: p.ed.support_months, update_months: p.ed.update_months, quantity: i.quantity, max_devices: p.ed.max_devices, tax_bps: p.taxBps, coupon: i.coupon ?? null, customer: { name: i.name, phone: i.phone ?? null, company: i.company ?? null }, locale: i.locale };
  const s: D1PreparedStatement[] = [
    // One customer per email address; the address itself is proven later by a sign-in link
    e.DB.prepare("INSERT INTO customers (id, name, phone, company, locale, created_at) SELECT ?1,?2,?3,?4,?5,?6 WHERE NOT EXISTS (SELECT 1 FROM customer_emails WHERE email = ?7)").bind(cust, i.name, i.phone ?? null, i.company ?? null, i.locale, t, i.email),
    e.DB.prepare("INSERT INTO customer_emails (email, customer_id, created_at) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM customers WHERE id = ?2) ON CONFLICT(email) DO NOTHING").bind(i.email, cust, t),
    e.DB.prepare("INSERT INTO orders (id, customer_id, email, client_request_id, request_hash, access_hash, environment, currency, subtotal_cents, discount_cents, tax_cents, total_cents, coupon_code, snapshot_json, created_at) SELECT ?1, customer_id, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14 FROM customer_emails WHERE email = ?2")
      .bind(id, i.email, i.clientRequestId, hash, await sha(access), mode(e), p.ed.currency, p.subtotal, p.discount, p.tax, p.total, i.coupon ?? null, JSON.stringify(snapshot), t),
    e.DB.prepare("INSERT INTO order_items VALUES (?,?,?,?,?,?,?)").bind(item, id, i.edition, i.quantity, p.ed.amount_cents, p.ed.max_devices, p.ed.max_major_version),
    e.DB.prepare("INSERT INTO policy_acceptances SELECT ?1, id, ?2 FROM policy_versions v WHERE v.id = (SELECT id FROM policy_versions x WHERE x.kind = v.kind ORDER BY approved_at IS NULL, approved_at DESC LIMIT 1)").bind(id, t),
  ];
  // The use limit is checked again inside the insert, so two buyers cannot both take the last use
  if (i.coupon) s.push(e.DB.prepare("INSERT INTO coupon_redemptions SELECT ?1, c.code, 'reserved', ?2 FROM coupons c WHERE c.code = ?3 AND (c.max_uses IS NULL OR c.max_uses > (SELECT COUNT(*) FROM coupon_redemptions r WHERE r.code = c.code AND (r.state = 'used' OR (r.state = 'reserved' AND r.reserved_until > ?4))))").bind(id, t + 3600, i.coupon, t));
  let done: D1Result[];
  try { done = await e.DB.batch(s); } catch (x) { if (String(x).includes("client_request_id")) throw new Fail(409, "ALREADY_STARTED", "This checkout was already started. Reload the page to begin again."); throw x; }
  if (i.coupon && !done[done.length - 1].meta.changes) { await e.DB.prepare("UPDATE orders SET payment_state = 'cancelled', review_flag = 'coupon ran out' WHERE id = ?").bind(id).run(); throw new Fail(400, "COUPON", "This code has just been used up."); }
  return { ...(await startAttempt(e, id)), order: id, access };
}

export async function startAttempt(e: Env, orderId: string): Promise<{ url: string }> {
  const o = await e.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(orderId).first<Row>();
  if (!o) throw new Fail(404, "NOT_FOUND", "Order not found.");
  if (o.payment_state === "paid") throw new Fail(409, "ALREADY_PAID", "This order is already paid.");
  if (o.environment !== mode(e)) throw new Fail(409, "ENVIRONMENT", "This order cannot be paid here.");
  const t = now();
  const open = await e.DB.prepare("SELECT * FROM payment_attempts WHERE order_id = ? AND state IN ('open','created','unknown') ORDER BY created_at DESC LIMIT 1").bind(orderId).first<Row>();
  if (open?.state === "open" && open.expires_at > t + 60) return { url: open.checkout_url };
  let a = open && open.state !== "open" && open.created_at > t - 80_000 ? open : null; // the provider remembers a key for 24 hours
  if (!a) {
    const snap = JSON.parse(o.snapshot_json);
    const body: CheckoutBody = { amountCents: o.total_cents, currency: "LKR", description: `TILLVORA POS ${snap.name} x ${snap.quantity}`, reference: o.id, successUrl: `${e.APP_URL}/orders/return?order=${o.id}`, cancelUrl: `${e.APP_URL}/orders/return?order=${o.id}&cancelled=1`, locale: snap.locale, customer: { name: snap.customer.name, email: o.email, ...(snap.customer.phone ? { phone: snap.customer.phone } : {}) } };
    a = { id: rid("att"), request_json: JSON.stringify(body) } as Row;
    a.idempotency_key = a.id;
    // Saved before the gateway is called: a crash here leaves something to reconcile, never an unknown charge
    await e.DB.prepare("INSERT INTO payment_attempts (id, order_id, provider, mode, idempotency_key, request_json, amount_cents, currency, created_at) VALUES (?,?,?,?,?,?,?,?,?)").bind(a.id, o.id, PROVIDER, mode(e), a.id, a.request_json, o.total_cents, o.currency, t).run();
  }
  try {
    const c = await gateway(e, o.environment).create(a.request_json, a.idempotency_key); // same key and same bytes on every retry
    const okUrl = safeCheckoutUrl(c.url) || (isLocal(e) && c.url.startsWith(`${e.APP_URL}/__fixture/`));
    if (c.mode !== mode(e) || c.payment.amountCents !== o.total_cents || c.payment.currency !== o.currency || c.payment.reference !== o.id || !okUrl) {
      await e.DB.batch([e.DB.prepare("UPDATE payment_attempts SET state = 'rejected', error_code = 'MISMATCH', checkout_id = ?1 WHERE id = ?2").bind(c.id, a.id), audit(e, "system", "checkout_mismatch", o.id, { outcome: "refused" })]);
      throw new Fail(502, "GATEWAY", "The payment page could not be opened. You have not been charged.");
    }
    await e.DB.prepare("UPDATE payment_attempts SET state = 'open', checkout_id = ?1, payment_id = ?2, checkout_url = ?3, expires_at = ?4 WHERE id = ?5 AND state IN ('created','unknown')").bind(c.id, c.payment.id, c.url, Math.floor(Date.parse(c.expiresAt) / 1000) || t + 1800, a.id).run();
    await releaseHeld(e, o.id);
    return { url: c.url };
  } catch (x) {
    if (!(x instanceof GatewayError)) throw x;
    log("gateway_error", { order: o.id, kind: x.kind, code: x.code });
    await e.DB.prepare("UPDATE payment_attempts SET state = ?1, error_code = ?2 WHERE id = ?3").bind(x.kind === "rejected" || x.kind === "config" ? "rejected" : "unknown", x.code, a.id).run();
    throw new Fail(x.kind === "config" ? 503 : 502, "GATEWAY", x.kind === "rejected" ? "The payment provider did not accept this order. You have not been charged." : "The payment provider is not answering. Try again in a minute.");
  }
}

/** Null means the package sets no limit. */
const addMonths = (t: number, m: number | null | undefined) => { if (m == null) return null; const d = new Date(t * 1000); d.setUTCMonth(d.getUTCMonth() + m); return Math.floor(d.getTime() / 1000); };
/**
 * The only road to a paid order. The webhook and the return-page check both end here with a payment the provider
 * itself reported. Everything is one atomic batch guarded by unique keys, so repeating it changes nothing.
 */
export async function finalizeVerifiedPayment(e: Env, attempt: Row, p: GatewayPayment, by: string): Promise<"paid" | "duplicate" | "mismatch" | "not_paid"> {
  if (p.status !== "succeeded") return "not_paid";
  const o = await e.DB.prepare("SELECT o.*, i.id AS item_id, i.quantity, i.edition_id, i.max_devices, i.max_major_version FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.id = ?").bind(attempt.order_id).first<Row>();
  if (!o || p.mode !== o.environment || p.mode !== attempt.mode || p.reference !== o.id || p.amountCents !== o.total_cents || p.amountCents !== attempt.amount_cents || p.currency !== o.currency || (attempt.payment_id && attempt.payment_id !== p.id)) {
    await e.DB.batch([audit(e, by, "payment_mismatch", attempt.order_id, { outcome: "refused", data: { payment: p.id, amount: p.amountCents, currency: p.currency, mode: p.mode } }), e.DB.prepare("UPDATE orders SET review_flag = 'payment does not match' WHERE id = ?").bind(attempt.order_id)]);
    return "mismatch";
  }
  const t = now(), snap = JSON.parse(o.snapshot_json);
  const s: D1PreparedStatement[] = [
    e.DB.prepare("INSERT INTO payment_transactions SELECT ?1,?2,?3,?4,?5,?6,?7,?8, EXISTS (SELECT 1 FROM payment_transactions x WHERE x.order_id = ?2 AND x.payment_id <> ?6), ?9, ?10 WHERE true ON CONFLICT(provider, mode, payment_id) DO NOTHING").bind(rid("txn"), o.id, attempt.id, PROVIDER, p.mode, p.id, p.amountCents, p.currency, by, t),
    e.DB.prepare("UPDATE payment_attempts SET state = 'succeeded', payment_id = ?1 WHERE id = ?2").bind(p.id, attempt.id),
    e.DB.prepare("UPDATE orders SET review_flag = 'charged more than once' WHERE id = ?1 AND EXISTS (SELECT 1 FROM payment_transactions WHERE order_id = ?1 AND is_duplicate = 1)").bind(o.id),
    e.DB.prepare("UPDATE orders SET payment_state = 'paid', paid_at = ?1 WHERE id = ?2 AND payment_state <> 'paid'").bind(t, o.id),
    e.DB.prepare("INSERT INTO receipts SELECT ?1, ?2, (SELECT COALESCE(MAX(number), 1000) + 1 FROM receipts), ?3 WHERE true ON CONFLICT(order_id) DO NOTHING").bind(rid("rcp"), o.id, t),
    e.DB.prepare("UPDATE coupon_redemptions SET state = 'used' WHERE order_id = ?").bind(o.id),
    e.DB.prepare("INSERT INTO fulfillment_jobs VALUES (?1, ?2, 'done', ?3) ON CONFLICT DO NOTHING").bind(`fulfil:${o.id}`, o.id, t),
    e.DB.prepare("INSERT INTO email_outbox (id, job_key, to_email, template, locale, data_json, next_at, created_at) VALUES (?1,?2,?3,'paid',?4,?5,?6,?6) ON CONFLICT(job_key) DO NOTHING").bind(rid("eml"), `paid:${o.id}`, o.email, snap.locale, JSON.stringify({ order: o.id, name: snap.customer.name, item: `TILLVORA POS ${snap.name} x ${snap.quantity}`, total: money(o.total_cents), url: `${e.APP_URL}/account` }), t),
  ];
  for (let n = 0; n < o.quantity; n++) {
    s.push(e.DB.prepare("INSERT INTO entitlements (id, order_item_id, unit_index, order_id, customer_id, edition_id, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7) ON CONFLICT(order_item_id, unit_index) DO NOTHING").bind(rid("ent"), o.item_id, n, o.id, o.customer_id, o.edition_id, t));
    s.push(e.DB.prepare("INSERT INTO licenses (id, entitlement_id, environment, max_devices, max_major_version, created_at, updates_until, support_until) SELECT ?1, id, ?2, ?3, ?4, ?5, ?8, ?9 FROM entitlements WHERE order_item_id = ?6 AND unit_index = ?7 ON CONFLICT(entitlement_id) DO NOTHING").bind(rid("lic"), o.environment, o.max_devices, o.max_major_version, t, o.item_id, n, addMonths(t, snap.update_months), addMonths(t, snap.support_months)));
  }
  const r = await e.DB.batch(s);
  const dup = await e.DB.prepare("SELECT is_duplicate FROM payment_transactions WHERE payment_id = ? AND mode = ?").bind(p.id, p.mode).first<number>("is_duplicate");
  if (r[0].meta.changes) await audit(e, by, dup ? "duplicate_payment" : "payment_verified", o.id, { data: { payment: p.id } }).run();
  return dup ? "duplicate" : "paid";
}

async function attemptFor(e: Env, p: GatewayPayment): Promise<Row | null> {
  const m = await e.DB.prepare("SELECT * FROM payment_attempts WHERE provider = ?1 AND mode = ?2 AND (payment_id = ?3 OR checkout_id = ?4)").bind(PROVIDER, p.mode, p.id, p.checkoutId ?? "").first<Row>();
  return m ?? null;
}

/** Acts on one signed, stored event. Returns the state to store for it. */
export async function applyEvent(e: Env, type: string, data: unknown): Promise<{ state: "processed" | "ignored" | "held" | "rejected"; note?: string }> {
  if (type.startsWith("payment.")) {
    const p = PaymentSchema.safeParse(data);
    if (!p.success) return { state: "rejected", note: "unexpected payment fields" };
    const a = await attemptFor(e, p.data);
    if (type === "payment.succeeded") {
      if (!a) {
        const known = p.data.reference && (await e.DB.prepare("SELECT 1 FROM orders WHERE id = ? AND environment = ?").bind(p.data.reference, p.data.mode).first());
        return known ? { state: "held", note: "waiting for the checkout to be recorded" } : { state: "rejected", note: "unknown order" };
      }
      const r = await finalizeVerifiedPayment(e, a, p.data, "webhook");
      return r === "mismatch" || r === "not_paid" ? { state: "rejected", note: r } : { state: "processed", note: r };
    }
    if (type === "payment.failed" && a) {
      await e.DB.batch([e.DB.prepare("UPDATE payment_attempts SET state = 'failed' WHERE id = ? AND state <> 'succeeded'").bind(a.id), e.DB.prepare("UPDATE orders SET payment_state = 'failed' WHERE id = ? AND payment_state = 'pending'").bind(a.order_id)]);
      return { state: "processed" };
    }
    return { state: "ignored" }; // authorised holds are not money received
  }
  if (type === "checkout.expired") {
    const cid = (data as Row)?.id;
    const a = typeof cid === "string" ? await e.DB.prepare("SELECT * FROM payment_attempts WHERE provider = ? AND checkout_id = ?").bind(PROVIDER, cid).first<Row>() : null;
    if (a) await e.DB.batch([e.DB.prepare("UPDATE payment_attempts SET state = 'expired' WHERE id = ? AND state IN ('open','unknown')").bind(a.id), e.DB.prepare("UPDATE orders SET payment_state = 'expired' WHERE id = ? AND payment_state = 'pending'").bind(a.order_id)]);
    return { state: a ? "processed" : "ignored" };
  }
  if (type.startsWith("refund.")) {
    const f = GatewayRefund.safeParse(data);
    if (!f.success) return { state: "rejected", note: "unexpected refund fields" };
    const st = { "refund.succeeded": "succeeded", "refund.failed": "failed", "refund.canceled": "canceled" }[type];
    if (!st) return { state: "ignored" };
    const tx = await e.DB.prepare("SELECT t.*, o.total_cents, o.email, o.snapshot_json FROM payment_transactions t JOIN orders o ON o.id = t.order_id WHERE t.payment_id = ? AND t.mode = ?").bind(f.data.paymentId, f.data.mode).first<Row>();
    if (!tx) return { state: "held", note: "payment not recorded yet" };
    const t = now();
    // An approved local request for the same amount becomes this refund; otherwise it was made in the provider's dashboard
    const local = await e.DB.prepare("SELECT id FROM refunds WHERE order_id = ? AND provider_refund_id IS NULL AND state = 'approved' AND amount_cents = ? LIMIT 1").bind(tx.order_id, f.data.amountCents).first<string>("id");
    const s = [
      ...(local ? [e.DB.prepare("UPDATE refunds SET provider_refund_id = ?1, payment_id = ?2 WHERE id = ?3 AND NOT EXISTS (SELECT 1 FROM refunds WHERE provider_refund_id = ?1)").bind(f.data.id, tx.payment_id, local)] : []),
      e.DB.prepare("INSERT INTO refunds (id, order_id, payment_id, provider_refund_id, amount_cents, state, requested_by, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,?6,'provider',?7,?7) ON CONFLICT(provider_refund_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at WHERE refunds.state <> 'succeeded'").bind(rid("ref"), tx.order_id, tx.payment_id, f.data.id, f.data.amountCents, st, t),
      e.DB.prepare("UPDATE orders SET refund_state = CASE WHEN (SELECT COALESCE(SUM(r.amount_cents), 0) FROM refunds r WHERE r.order_id = orders.id AND r.state = 'succeeded') >= (SELECT SUM(x.amount_cents) FROM payment_transactions x WHERE x.order_id = orders.id) THEN 'full' WHEN EXISTS (SELECT 1 FROM refunds r WHERE r.order_id = orders.id AND r.state = 'succeeded') THEN 'partial' ELSE 'none' END WHERE id = ?").bind(tx.order_id),
      // A fully refunded order gets no new activations or downloads. A computer that is already activated offline keeps working.
      e.DB.prepare("UPDATE entitlements SET state = 'disabled' WHERE order_id = ?1 AND (SELECT refund_state FROM orders WHERE id = ?1) = 'full'").bind(tx.order_id),
      e.DB.prepare("UPDATE licenses SET state = 'activation_disabled' WHERE entitlement_id IN (SELECT id FROM entitlements WHERE order_id = ? AND state = 'disabled')").bind(tx.order_id),
      ...(st === "succeeded" ? [e.DB.prepare("INSERT INTO email_outbox (id, job_key, to_email, template, locale, data_json, next_at, created_at) VALUES (?1,?2,?3,'refund',?4,?5,?6,?6) ON CONFLICT(job_key) DO NOTHING").bind(rid("eml"), `refund:${f.data.id}`, tx.email, JSON.parse(tx.snapshot_json).locale, JSON.stringify({ order: tx.order_id, total: money(f.data.amountCents) }), t)] : []),
      audit(e, "webhook", type, tx.order_id, { data: { refund: f.data.id, amount: f.data.amountCents } }),
    ];
    await e.DB.batch(s);
    return { state: "processed" };
  }
  return { state: "ignored" };
}

/** Events that arrived before their checkout was saved, or whose processing was interrupted. */
export async function releaseHeld(e: Env, orderId?: string) {
  const r = await e.DB.prepare("SELECT * FROM payment_events WHERE state IN ('held','received') AND received_at > ? ORDER BY received_at LIMIT 50").bind(now() - 14 * 86400).all<Row>();
  for (const ev of r.results) {
    const data = JSON.parse(ev.facts_json);
    if (orderId && data.reference !== orderId) continue;
    const x = await applyEvent(e, ev.type, data);
    await e.DB.prepare("UPDATE payment_events SET state = ?1, note = ?2 WHERE provider = ?3 AND mode = ?4 AND event_id = ?5").bind(x.state, x.note ?? null, ev.provider, ev.mode, ev.event_id).run();
  }
}

/** Asks the provider about this order's own saved checkouts. A browser never names the checkout. */
export async function reconcile(e: Env, orderId: string, by: string) {
  const list = await e.DB.prepare("SELECT * FROM payment_attempts WHERE order_id = ? AND checkout_id IS NOT NULL AND state NOT IN ('succeeded','rejected') ORDER BY created_at DESC LIMIT 5").bind(orderId).all<Row>();
  for (const a of list.results) {
    await e.DB.prepare("UPDATE payment_attempts SET last_checked_at = ? WHERE id = ?").bind(now(), a.id).run();
    try {
      const c = await gateway(e, a.mode).get(a.checkout_id);
      if (c.id !== a.checkout_id) continue;
      if (c.payment.status === "succeeded" && c.status === "completed") await finalizeVerifiedPayment(e, a, c.payment, by);
      else if (c.status === "expired" || c.status === "canceled") await e.DB.batch([e.DB.prepare("UPDATE payment_attempts SET state = ? WHERE id = ? AND state <> 'succeeded'").bind(c.status === "expired" ? "expired" : "cancelled", a.id), e.DB.prepare("UPDATE orders SET payment_state = ? WHERE id = ? AND payment_state = 'pending'").bind(c.status === "expired" ? "expired" : "cancelled", orderId)]);
    } catch (x) { if (x instanceof GatewayError) log("reconcile_error", { order: orderId, code: x.code }); else throw x; }
  }
}
