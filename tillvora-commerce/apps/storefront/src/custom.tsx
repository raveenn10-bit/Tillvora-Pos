import React, { useState } from "react";
import { BUSINESSES, L } from "./content";
import { Shot, useNav } from "./ui";

export const DEMO_URL = "https://amarasooriya-stores-pos-demo.vercel.app/", WA = "https://wa.me/94770663154";
const WANT: [string, string][] = [["Own colours and logo", "තමන්ගේ වර්ණ සහ ලාංඡනය"], ["Billing screen the way we work", "අපි වැඩ කරන විදියට බිල් තිරය"], ["Cash price and credit price", "මුදල් මිල සහ ණය මිල"], ["Credit book", "ණය පොත"], ["More than one branch", "ශාඛා කිහිපයක්"], ["See sales from the phone", "දුරකථනයෙන් විකුණුම් බැලීම"], ["Our own bill design", "අපේම බිල් මෝස්තරය"], ["Bring data from the old system", "පරණ system එකේ දත්ත ගැනීම"]];

/** A system made for one shop, open for anyone to try. The sign-in is a public one: the data is invented and stays in the visitor's browser. */
export const CustomDemo: React.FC<{ full?: boolean }> = ({ full }) => {
  const { lang } = useNav(), T = (e: string, s: string) => L(lang, e, s);
  return <div className="cust">
    <div><Shot name="demo-pos" title="Amarasooriya Stores POS (demo)" alt={T("Billing screen made for a grocery, with product pictures and two prices", "භාණ්ඩ පින්තූර සහ මිල දෙකක් සහිත, සිල්ලර කඩයකට හැදූ බිල් තිරය")} sizes="(max-width: 900px) 94vw, 680px" />
      {full && <div className="pair cust-p"><Shot name="demo-dashboard" title="Amarasooriya Stores POS (demo)" alt={T("Overview screen of the grocery demo", "සිල්ලර කඩ demo එකේ මුල් පුවරුව")} sizes="(max-width: 900px) 94vw, 330px" /><Shot name="demo-ledger" title="Amarasooriya Stores POS (demo)" alt={T("Credit book of the grocery demo", "සිල්ලර කඩ demo එකේ ණය පොත")} sizes="(max-width: 900px) 94vw, 330px" /></div>}</div>
    <div className="cust-c"><h3>{T("Try one we made: Amarasooriya Stores", "අපි හැදූ එකක් බලන්න: අමරසූරිය ස්ටෝර්ස්")}</h3>
      <p>{T("A grocery POS in the shop's own colours, with a cash price, a credit price and a credit book. It opens in the browser, on a phone or a computer.", "කඩේම වර්ණවලින් හැදූ සිල්ලර කඩ POS එකක්. මුදල් මිල, ණය මිල සහ ණය පොත ඇතුළුව. Phone එකෙන් හෝ computer එකෙන් browser එකේම බලන්න පුළුවන්.")}</p>
      <dl className="demo-key"><dt>{T("Username", "Username")}</dt><dd><code>Admin</code></dd><dt>{T("Password", "Password")}</dt><dd><code>admin2026</code></dd></dl>
      <p className="acts"><a className="btn" href={DEMO_URL} target="_blank" rel="noopener">{T("Open the demo", "Demo එක අරින්න")}</a>{!full && <a className="btn alt" href={lang === "si" ? "/si/custom-pos" : "/custom-pos"}>{T("Ask for your own", "ඔබේම එකක් ගැන අහන්න")}</a>}</p>
      <p className="small">{T("The goods, customers and bills in it are invented. What you type stays in your own browser. It is a separate system, not TILLVORA POS.", "එහි ඇති භාණ්ඩ, පාරිභෝගිකයන් සහ බිල් සියල්ල නිදසුන් පමණයි. ඔබ ටයිප් කරන දේ ඔබේ browser එකේම පවතී. මෙය TILLVORA POS නොව වෙනම හැදූ පද්ධතියක්.")}</p></div>
  </div>;
};

/** Collects the answers and opens WhatsApp with them written out. Nothing is stored on this website. */
export const CustomForm: React.FC = () => {
  const { lang } = useNav(), T = (e: string, s: string) => L(lang, e, s);
  const [f, setF] = useState({ name: "", shop: "", type: "", town: "", phone: "", pcs: "1", more: "" }), [want, setWant] = useState<number[]>([]), [sent, setSent] = useState("");
  const on = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const rows: [string, string][] = [[T("Name", "නම"), f.name], [T("Business", "ව්‍යාපාරය"), f.shop], [T("Kind", "වර්ගය"), f.type], [T("Town", "නගරය"), f.town], [T("Phone", "දුරකථනය"), f.phone], [T("Computers", "පරිගණක"), f.pcs], [T("Needs", "අවශ්‍ය දේ"), want.map((i) => L(lang, ...WANT[i])).join(", ")], [T("More", "තවත්"), f.more]];
    const url = `${WA}?text=${encodeURIComponent([T("Hello Harsh Apex, I would like a POS made for my business.", "ආයුබෝවන් Harsh Apex, මගේ business එකට ගැළපෙන POS එකක් හදාගන්න කැමතියි."), "", ...rows.filter((r) => r[1].trim()).map(([a, b]) => `*${a}:* ${b.trim()}`)].join("\n"))}`;
    setSent(url); window.open(url, "_blank", "noopener");
  };
  const In = (k: keyof typeof f, l: string, p: React.InputHTMLAttributes<HTMLInputElement> = {}) => <label className="field"><span>{l}</span><input value={f[k]} onChange={on(k)} maxLength={80} {...p} /></label>;
  return <form className="box cust-f" onSubmit={send}>
    <div className="g2">{In("name", T("Your name", "ඔබේ නම"), { required: true, autoComplete: "name" })}{In("phone", T("Phone or WhatsApp number", "දුරකථන / WhatsApp අංකය"), { required: true, type: "tel", autoComplete: "tel", pattern: "[0-9+ ()\\-]{9,20}", placeholder: "077 123 4567" })}
      {In("shop", T("Business name", "ව්‍යාපාරයේ නම"), { required: true, autoComplete: "organization" })}
      <label className="field"><span>{T("Kind of business", "ව්‍යාපාර වර්ගය")}</span><select required value={f.type} onChange={on("type")}><option value="">{T("Choose", "තෝරන්න")}</option>{BUSINESSES.map((b) => <option key={b.slug}>{L(lang, b.en, b.si)}</option>)}<option>{T("Restaurant or cafe", "ආපනශාලාව / අවන්හල")}</option><option>{T("Salon", "සැලෝන්")}</option><option>{T("Other", "වෙනත්")}</option></select></label>
      {In("town", T("Town", "නගරය"), { autoComplete: "address-level2" })}
      <label className="field"><span>{T("Computers or phones that will use it", "භාවිත කරන පරිගණක / phones ගණන")}</span><select value={f.pcs} onChange={on("pcs")}>{["1", "2 - 3", "4 - 10", "10+"].map((x) => <option key={x}>{x}</option>)}</select></label></div>
    <fieldset><legend>{T("What do you need?", "ඔබට ඕන මොනවාද?")}</legend><div className="wants">{WANT.map((w, i) => <label key={w[0]}><input type="checkbox" checked={want.includes(i)} onChange={() => setWant(want.includes(i) ? want.filter((x) => x !== i) : [...want, i])} /><span>{L(lang, ...w)}</span></label>)}</div></fieldset>
    <label className="field"><span>{T("Anything else", "තව කියන්න දෙයක්")}</span><textarea rows={4} maxLength={600} value={f.more} onChange={on("more")} /></label>
    <button className="btn wa-b">{T("Send on WhatsApp", "WhatsApp එකෙන් යවන්න")}</button>
    <p className="small">{T("WhatsApp opens with your answers written in it. Press send there. This website keeps nothing.", "ඔබේ විස්තර එක්ක WhatsApp ඇරෙයි. එතන Send ඔබන්න. මේ website එකේ කිසිවක් තබාගන්නේ නැහැ.")}</p>
    {sent && <p className="note ok" role="status">{T("WhatsApp did not open?", "WhatsApp ඇරුණේ නැද්ද?")} <a href={sent} target="_blank" rel="noopener">{T("Open it here", "මෙතනින් අරින්න")}</a>.</p>}
  </form>;
};

export const HOW: [string, string][] = [["Tell us how your shop works, on WhatsApp or with the form.", "ඔබේ කඩේ වැඩ කෙරෙන හැටි WhatsApp එකෙන් හෝ form එකෙන් කියන්න."], ["We agree on the list of functions and the price in writing before any work starts.", "වැඩ පටන් ගන්න කලින් functions ලැයිස්තුවයි මිලයි ලියවිල්ලකින් එකඟ වෙනවා."], ["You try it like the demo here, tell us what to change, and then it goes to your shop.", "මේ demo එක වගේම ඔබ බලලා වෙනස් කරන්න ඕන දේ කියනවා. ඊට පස්සේ කඩේට දානවා."]];
