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
type T = { subject: (d: D) => string; lines: (d: D) => string[]; rows?: (d: D) => [string, string | undefined][]; code?: (d: D) => [string, string | undefined]; after?: (d: D) => string[]; button?: (d: D) => [string, string] };
const TEMPLATES: Record<string, { en: T; si: T }> = {
  magic_link: {
    en: { subject: () => "Sign in to your TILLVORA account", lines: () => ["Use this link to sign in. It works once and expires in 15 minutes.", "If you did not ask for it, you can ignore this email."], button: (d) => ["Sign in", d.url] },
    si: { subject: () => "ඔබේ TILLVORA ගිණුමට පිවිසෙන්න", lines: () => ["පිවිසීමට මෙම සබැඳිය භාවිත කරන්න. එය එක් වරක් පමණක් වලංගු වන අතර මිනිත්තු 15කින් අවසන් වේ.", "ඔබ මෙය ඉල්ලුවේ නැත්නම් නොසලකා හරින්න."], button: (d) => ["පිවිසෙන්න", d.url] },
  },
  paid: {
    en: { subject: (d) => `Your TILLVORA POS licence: order ${d.order}`, lines: (d) => [`Thank you, ${d.name}. We received ${d.total} for ${d.item}.`, ...(d.test ? ["This is a test order. No money was paid and the licence is only for testing."] : [])],
      rows: (d) => [["Order", d.order], ["Receipt", d.receipt], ["Package", d.item], ["Paid", d.total], ["Licence number", d.licences], ["Computers", d.computers], ["Updates until", d.updates], ["Support until", d.support]], code: (d) => ["Activation code", d.codes],
      after: (d) => ["1. Open your account on the Windows computer at your counter. Sign in with this email address and download TILLVORA-POS-Setup.exe.", "2. Run it and set up your shop.", "3. In the program open Settings, then Licence. Enter the activation code and press Activate online.", ...(Number(d.computers) > 1 && !d.codes?.includes("\n") ? [`The same code works on each of your ${d.computers} computers. Each computer keeps its own stock and sales.`] : []), "The code works for 7 days. You can get a new one from your account at any time. Do not give it to anyone else.", `Video and steps: ${d.guide}`, "Help on WhatsApp: 077 066 3154"], button: (d) => ["Open my account", d.url] },
    si: { subject: (d) => `ඔබේ TILLVORA POS බලපත්‍රය: ඇණවුම ${d.order}`, lines: (d) => [`ස්තූතියි, ${d.name}. ${d.item} සඳහා ${d.total} ලැබුණා.`, ...(d.test ? ["මෙය පරීක්ෂණ ඇණවුමකි. මුදල් ගෙවා නැත. බලපත්‍රය පරීක්ෂාවට පමණි."] : [])],
      rows: (d) => [["ඇණවුම", d.order], ["රිසිට්පත", d.receipt], ["පැකේජය", d.item], ["ගෙවූ මුදල", d.total], ["බලපත්‍ර අංකය", d.licences], ["පරිගණක ගණන", d.computers], ["යාවත්කාලීන", d.updates && `${d.updates} දක්වා`], ["සහාය", d.support && `${d.support} දක්වා`]], code: (d) => ["සක්‍රිය කිරීමේ කේතය (Activation code)", d.codes],
      after: (d) => ["1. කවුන්ටරයේ Windows පරිගණකයෙන් ඔබේ ගිණුම විවෘත කරන්න. මෙම විද්‍යුත් තැපෑලෙන් පිවිස TILLVORA-POS-Setup.exe බාගන්න.", "2. එය ධාවනය කර ඔබේ කඩය සකසන්න.", "3. මෘදුකාංගයේ Settings, පසුව Licence විවෘත කරන්න. කේතය දමා Activate online ඔබන්න.", ...(Number(d.computers) > 1 && !d.codes?.includes("\n") ? [`ඔබේ පරිගණක ${d.computers}ටම මේ කේතයම භාවිත කරන්න. සෑම පරිගණකයක්ම තමන්ගේම තොග සහ විකුණුම් තබාගනී.`] : []), "කේතය දින 7ක් වලංගුයි. ඕනෑම විටක ගිණුමෙන් අලුත් එකක් ගත හැකියි. එය වෙන කිසිවෙකුට දෙන්න එපා.", `වීඩියෝව සහ පියවර: ${d.guide}`, "උදව් සඳහා WhatsApp: 077 066 3154"], button: (d) => ["මගේ ගිණුම විවෘත කරන්න", d.url] },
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
  const b = t.button?.(d), lines = t.lines(d), rows = (t.rows?.(d) ?? []).filter((r) => r[1]), c = t.code?.(d), code = c?.[1] ? c : null, after = t.after?.(d) ?? [];
  const p = (l: string) => `<p style="line-height:1.6">${esc(l).replace(/https:\/\/[\w./-]+/g, (u) => `<a href="${u}" style="color:#3159f5">${u}</a>`)}</p>`, br = (v: unknown) => esc(v).replace(/\n|&#10;/g, "<br>");
  return { to, key, subject: t.subject(d).replace(/[\r\n]/g, " "), text: [...lines, ...(rows.length ? [rows.map(([k, v]) => `${k}: ${v}`).join("\n")] : []), ...(code ? [`${code[0]}:\n${code[1]}`] : []), ...(b ? [`${b[0]}: ${b[1]}`] : []), ...after, "TILLVORA POS"].join("\n\n"),
    html: `<!doctype html><html lang="${locale}"><body style="margin:0;background:#f7f8fa;font-family:Arial,'Noto Sans Sinhala',sans-serif;color:#101c2c"><div style="max-width:560px;margin:0 auto;padding:32px 24px;background:#fff"><p style="font-weight:700;letter-spacing:.04em">TILLVORA POS</p>${lines.map(p).join("")}${rows.length ? `<table style="width:100%;border-collapse:collapse;margin:20px 0">${rows.map(([k, v]) => `<tr><td style="padding:9px 12px 9px 0;border-top:1px solid #dde3ec;color:#51607a;vertical-align:top">${esc(k)}</td><td style="padding:9px 0;border-top:1px solid #dde3ec;word-break:break-word">${br(v)}</td></tr>`).join("")}</table>` : ""}${code ? `<div style="background:#eef2ff;border-radius:8px;padding:16px 18px;margin:20px 0"><p style="margin:0 0 8px">${esc(code[0])}</p><p style="margin:0;font:700 17px/1.7 Consolas,'Courier New',monospace;word-break:break-word">${br(code[1])}</p></div>` : ""}${b ? `<p><a href="${esc(b[1])}" style="display:inline-block;background:#3159f5;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none">${esc(b[0])}</a></p>` : ""}${after.map(p).join("")}</div></body></html>` };
}
