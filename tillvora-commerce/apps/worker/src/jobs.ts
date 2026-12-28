import { LocalMail, render, ResendMail, type EmailProvider } from "../../../packages/email";
import { type Env, isLocal, log, now } from "./env";
import { mailCode } from "./licensing";
import { reconcile, releaseHeld } from "./orders";
type Row = Record<string, any>;
export function mailer(e: Env): EmailProvider | null {
  const key = e.EMAIL_PROVIDER_API_KEY || e.RESEND_API_KEY;
  if (key && e.EMAIL_FROM) return new ResendMail(key, e.EMAIL_FROM);
  return isLocal(e) ? new LocalMail() : null;
}
/** Adds the licence to the receipt email at the moment it is sent, so no working code sits in the message table. */
async function withLicence(e: Env, m: Row) {
  const d = JSON.parse(m.data_json); if (m.template !== "paid") return d;
  const day = (t: number | null) => (t ? new Date(t * 1000).toLocaleDateString("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "long", year: "numeric" }) : "");
  const l = (await e.DB.prepare("SELECT l.* FROM licenses l JOIN entitlements n ON n.id = l.entitlement_id WHERE n.order_id = ? AND l.state = 'active' AND n.state = 'active' ORDER BY n.unit_index").bind(d.order).all<Row>()).results, r = await e.DB.prepare("SELECT number FROM receipts WHERE order_id = ?").bind(d.order).first<number>("number");
  const codes: string[] = []; for (const x of l) codes.push(await mailCode(e, x.id, m.id));
  return { ...d, receipt: r ? `R-${r}` : "", licences: l.map((x) => x.id).join("\n"), codes: codes.join("\n"), computers: String(l.reduce((a, x) => a + x.max_devices, 0) || ""), updates: day(l[0]?.updates_until), support: day(l[0]?.support_until), test: l[0]?.environment === "test" ? "1" : "", guide: `${e.APP_URL}${m.locale === "si" ? "/si" : ""}/how-to-buy` };
}
/** Sends what is due. A lease stops two runs taking the same message; the job key makes a resend safe at the provider. */
export async function sendMail(e: Env, p = mailer(e)) {
  if (!p) return; // nothing is lost: messages stay queued until a provider is configured
  const t = now();
  const due = await e.DB.prepare("UPDATE email_outbox SET state = 'sending', lease_until = ?1, attempts = attempts + 1 WHERE id IN (SELECT id FROM email_outbox WHERE (state = 'queued' AND next_at <= ?2) OR (state = 'sending' AND lease_until < ?2) ORDER BY next_at LIMIT 20) RETURNING *").bind(t + 120, t).all<Row>();
  for (const m of due.results) {
    try {
      const id = await p.send(render(m.template, m.locale, await withLicence(e, m), m.job_key, m.to_email));
      // Sign-in links are removed once sent; a stored link would be a stored password
      await e.DB.prepare("UPDATE email_outbox SET state = 'sent', provider_id = ?1, lease_until = NULL, last_error = NULL, data_json = CASE WHEN template = 'magic_link' AND ?3 = 0 THEN '{}' ELSE data_json END WHERE id = ?2").bind(id, m.id, isLocal(e) ? 1 : 0).run();
    } catch (x) {
      const dead = m.attempts >= 8;
      log("email_failed", { job: m.id, attempts: m.attempts });
      await e.DB.prepare("UPDATE email_outbox SET state = ?1, next_at = ?2, lease_until = NULL, last_error = ?3 WHERE id = ?4").bind(dead ? "dead" : "queued", t + Math.min(6 * 3600, 60 * 2 ** m.attempts), String(x).slice(0, 200), m.id).run();
    }
  }
}
export async function cron(e: Env) {
  const t = now();
  await releaseHeld(e);
  if (e.PAYMENTS_MODE !== "off") {
    const r = await e.DB.prepare("SELECT DISTINCT order_id FROM payment_attempts WHERE state IN ('open','unknown','failed') AND created_at > ?1 AND created_at < ?2 AND last_checked_at < ?3 LIMIT 20").bind(t - 3 * 86400, t - 180, t - 600).all<Row>();
    for (const x of r.results) await reconcile(e, x.order_id, "cron");
  }
  await sendMail(e);
  await e.DB.batch([
    e.DB.prepare("DELETE FROM rate_limits WHERE resets_at < ?").bind(t), e.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(t), e.DB.prepare("DELETE FROM download_grants WHERE expires_at < ?").bind(t),
    e.DB.prepare("DELETE FROM email_verification_tokens WHERE expires_at < ?").bind(t - 86400), e.DB.prepare("UPDATE coupon_redemptions SET state = 'released' WHERE state = 'reserved' AND reserved_until < ?").bind(t),
  ]);
  const w = await e.DB.prepare("SELECT (SELECT COUNT(*) FROM payment_events WHERE state = 'held') held, (SELECT COUNT(*) FROM email_outbox WHERE state = 'dead') dead, (SELECT COUNT(*) FROM orders WHERE review_flag IS NOT NULL) review").first<Row>();
  if (w && (w.held || w.dead || w.review)) log("needs_attention", w as Record<string, number>);
}
