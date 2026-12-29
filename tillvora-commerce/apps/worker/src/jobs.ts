import { tellAdmin } from "./push";
import { LocalMail, render, ResendMail, type EmailProvider } from "../../../packages/email";
import { audit, type Env, isLocal, log, now, rid } from "./env";
import { dailyBackup } from "./backup";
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
  await tellAdmin(e);
  await e.DB.batch([
    e.DB.prepare("DELETE FROM rate_limits WHERE resets_at < ?").bind(t), e.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(t), e.DB.prepare("DELETE FROM download_grants WHERE expires_at < ?").bind(t),
    e.DB.prepare("DELETE FROM email_verification_tokens WHERE expires_at < ?").bind(t - 86400), e.DB.prepare("UPDATE coupon_redemptions SET state = 'released' WHERE state = 'reserved' AND reserved_until < ?").bind(t),
  ]);
  const w = await e.DB.prepare("SELECT (SELECT COUNT(*) FROM payment_events WHERE state = 'held') held, (SELECT COUNT(*) FROM email_outbox WHERE state = 'dead') dead, (SELECT COUNT(*) FROM orders WHERE review_flag IS NOT NULL) review").first<Row>();
  if (w && (w.held || w.dead || w.review)) log("needs_attention", w as Record<string, number>);
  // A failed copy must not stop the mail and payment work above, and it must not be silent
  let copy = 0; try { await dailyBackup(e, t); } catch (x) { copy = 1; log("backup_failed", { message: String(x).slice(0, 200) }); }
  await alertOwner(e, t, { ...(w as Record<string, number>), copy });
}
/** One email a day at most for each kind of trouble, to every owner. It carries counts only, no names or addresses. */
async function alertOwner(e: Env, t: number, w: Record<string, number>) {
  const f = (await e.DB.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action IN ('admin_signin_failed','code_refused','access_refused') AND created_at > ?").bind(t - 3600).first<number>("n")) ?? 0;
  const kinds: [string, number, string][] = [["signin", f >= 5 ? f : 0, `${f} refused admin sign-ins or actions in the last hour`], ["held", w.held, `${w.held} payment events need a person to look at them`], ["review", w.review, `${w.review} orders are marked for review`], ["mail", w.dead, `${w.dead} emails could not be sent`], ["backup", w.copy, "The daily backup failed"]];
  for (const [k, n, text] of kinds) if (n) {
    const job = `alert:${k}:${Math.floor(t / 86400)}`;
    const r = await e.DB.prepare("INSERT INTO email_outbox (id, job_key, to_email, template, locale, data_json, next_at, created_at) SELECT ?1 || substr(a.id, 1, 12), ?2 || ':' || a.id, a.email, 'alert', 'en', ?3, ?4, ?4 FROM admin_users a JOIN role_assignments x ON x.admin_id = a.id AND x.role = 'owner' WHERE a.active = 1 ON CONFLICT DO NOTHING").bind(rid("eml"), job, JSON.stringify({ text, url: `${e.APP_URL}/admin` }), t).run();
    if (r.meta.changes) await audit(e, "timer", "owner_alerted", k, { data: { n } }).run();
  }
}
