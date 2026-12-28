export interface Mail { to: string; subject: string; text: string; html: string; key: string }
export interface EmailProvider { name: string; send(m: Mail): Promise<string> }
/** Writes nothing outside the database. Used whenever no provider key is configured. */
export class LocalMail implements EmailProvider { name = "local"; async send() { return "local-not-sent"; } }
/** Resend's HTTP API. The Idempotency-Key makes a repeated send of the same job a no-op at the provider. */
export class ResendMail implements EmailProvider {
  name = "resend";
  constructor(private key: string, private from: string, private f: typeof fetch = (...a) => fetch(...a)) {}
  async send(m: Mail) {
    const r = await this.f("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${this.key}`, "Content-Type": "application/json", "Idempotency-Key": m.key }, body: JSON.stringify({ from: this.from, to: [m.to], subject: m.subject, text: m.text, html: m.html }), signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`email provider HTTP ${r.status}`);
    return String(((await r.json()) as { id?: string }).id ?? "");
  }
}
export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
type D = Record<string, string>;
type T = { subject: (d: D) => string; lines: (d: D) => string[]; button?: (d: D) => [string, string] };
const TEMPLATES: Record<string, { en: T; si: T }> = {
  magic_link: {
    en: { subject: () => "Sign in to your TILLVORA account", lines: () => ["Use this link to sign in. It works once and expires in 15 minutes.", "If you did not ask for it, you can ignore this email."], button: (d) => ["Sign in", d.url] },
    si: { subject: () => "ඔබේ TILLVORA ගිණුමට පිවිසෙන්න", lines: () => ["පිවිසීමට මෙම සබැඳිය භාවිත කරන්න. එය එක් වරක් පමණක් වලංගු වන අතර මිනිත්තු 15කින් අවසන් වේ.", "ඔබ මෙය ඉල්ලුවේ නැත්නම් නොසලකා හරින්න."], button: (d) => ["පිවිසෙන්න", d.url] },
  },
  paid: {
    en: { subject: (d) => `Payment received: order ${d.order}`, lines: (d) => [`Thank you, ${d.name}. We received ${d.total} for ${d.item}.`, "Sign in with this email address to download the installer, get your activation code and open your receipt.", "1. Download and run the installer on the Windows computer at your counter.", "2. Open Settings, then Licence, and enter your activation code.", "After activation, billing works without internet."], button: (d) => ["Open my account", d.url] },
    si: { subject: (d) => `ගෙවීම ලැබුණා: ඇණවුම ${d.order}`, lines: (d) => [`ස්තූතියි, ${d.name}. ${d.item} සඳහා ${d.total} ලැබුණා.`, "ස්ථාපකය බාගත කිරීමට, සක්‍රිය කිරීමේ කේතය ලබා ගැනීමට සහ රිසිට්පත බැලීමට මෙම විද්‍යුත් තැපෑලෙන් පිවිසෙන්න.", "1. කවුන්ටරයේ Windows පරිගණකයේ ස්ථාපකය ධාවනය කරන්න.", "2. සැකසුම් තුළ බලපත්‍රය විවෘත කර කේතය ඇතුළත් කරන්න.", "සක්‍රිය කළ පසු අන්තර්ජාලය නැතිව බිල්පත් කළ හැකියි."], button: (d) => ["මගේ ගිණුම", d.url] },
  },
  refund: {
    en: { subject: (d) => `Refund confirmed: order ${d.order}`, lines: (d) => [`Your refund of ${d.total} has been confirmed by the payment provider. Your bank decides when it appears on your statement.`] },
    si: { subject: (d) => `මුදල් ආපසු ගෙවීම තහවුරුයි: ඇණවුම ${d.order}`, lines: (d) => [`${d.total} ක ආපසු ගෙවීම ගෙවීම් සමාගම තහවුරු කළා. ගිණුමට එකතු වන දිනය ඔබේ බැංකුව මත රඳා පවතී.`] },
  },
  transfer: {
    en: { subject: (d) => `Computer change ${d.result}`, lines: (d) => [d.result === "approved" ? "The old computer has been released. You can now activate the new one from your account." : `We could not approve the change. ${d.note}`], button: (d) => ["Open my account", d.url] },
    si: { subject: () => "පරිගණකය මාරු කිරීමේ ඉල්ලීම", lines: (d) => [d.result === "approved" ? "පැරණි පරිගණකය ඉවත් කළා. දැන් නව පරිගණකය ඔබේ ගිණුමෙන් සක්‍රිය කළ හැකියි." : `ඉල්ලීම අනුමත කළ නොහැකි විය. ${d.note}`], button: (d) => ["මගේ ගිණුම", d.url] },
  },
};
export function render(template: string, locale: string, d: D, key: string, to: string): Mail {
  const t = TEMPLATES[template]?.[locale === "si" ? "si" : "en"];
  if (!t) throw new Error(`unknown template ${template}`);
  const b = t.button?.(d), lines = t.lines(d);
  return { to, key, subject: t.subject(d).replace(/[\r\n]/g, " "), text: [...lines, ...(b ? [`${b[0]}: ${b[1]}`] : []), "TILLVORA POS"].join("\n\n"),
    html: `<!doctype html><html lang="${locale}"><body style="margin:0;background:#f7f8fa;font-family:Arial,'Noto Sans Sinhala',sans-serif;color:#101c2c"><div style="max-width:560px;margin:0 auto;padding:32px 24px;background:#fff"><p style="font-weight:700;letter-spacing:.04em">TILLVORA POS</p>${lines.map((l) => `<p style="line-height:1.6">${esc(l)}</p>`).join("")}${b ? `<p><a href="${esc(b[1])}" style="display:inline-block;background:#3159f5;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none">${esc(b[0])}</a></p>` : ""}</div></body></html>` };
}
