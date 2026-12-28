import React, { useEffect, useMemo, useRef, useState } from "react";
import { BUSINESSES, L, LEGAL, type Lang } from "./content";
import { I, NavCtx, Pic, Shot, useMotion, useNav } from "./ui";
import { shopIcon, Till } from "./demo";
import { Guide } from "./guide";
import { Faq, FeatureGrid, Gallery, Home, Printing, Shops, Steps } from "./home";
import { api, date, money, useApi } from "./api";
import { Checkout, OrderPage } from "./checkout";
const Account = React.lazy(() => import("./account")), Admin = React.lazy(() => import("./admin"));

export interface Route { path: string; title: string; titleSi?: string; desc: string; descSi?: string; si?: boolean; index?: boolean }
export const ROUTES: Route[] = [
  { path: "/", title: "TILLVORA POS: offline billing software for Sri Lankan shops", titleSi: "TILLVORA POS: අන්තර්ජාලය නැතිව ක්‍රියා කරන බිල්පත් මෘදුකාංගය", desc: "Windows billing, stock and customer accounts for grocery, hardware, pharmacy and other shops. Works without internet. Pay once.", descSi: "සිල්ලර, දෘඩාංග, ඔසුසල් සහ වෙනත් කඩ සඳහා Windows බිල්පත් සහ තොග මෘදුකාංගය. එක් වරක් ගෙවන්න.", si: true, index: true },
  { path: "/features", title: "What TILLVORA POS does", titleSi: "TILLVORA POS කරන දේ", desc: "Billing, receipts in Sinhala and English, stock, purchases, credit, reports, labels and backups.", descSi: "බිල්පත්, සිංහල රිසිට්පත්, තොග, ණය, වාර්තා, ලේබල් සහ උපස්ථ.", si: true, index: true },
  { path: "/pricing", title: "Pricing: one payment, no subscription", titleSi: "මිල: එක් වරක් ගෙවන්න", desc: "Compare the editions of TILLVORA POS.", descSi: "TILLVORA POS සංස්කරණ සසඳන්න.", si: true, index: true },
  { path: "/demo", title: "Try the counter", titleSi: "කවුන්ටරය අත්හදා බලන්න", desc: "A small demonstration of billing by weight, length and piece.", descSi: "බර, දිග සහ ගණන අනුව බිල් කිරීමේ කුඩා ආදර්ශනයක්.", si: true, index: true },
  { path: "/industries", title: "POS software for every kind of shop", titleSi: "සෑම කඩ වර්ගයකටම POS මෘදුකාංගය", desc: "Grocery, supermarket, hardware, paint, books, pharmacy, electronics, wholesale, fashion and spare parts.", descSi: "සිල්ලර, සුපිරි වෙළඳසැල්, දෘඩාංග, තීන්ත, පොත්, ඔසුසල්, ඉලෙක්ට්‍රොනික, තොග, ඇඳුම් සහ අමතර කොටස්.", si: true, index: true },
  { path: "/guide", title: "How to use TILLVORA POS", titleSi: "TILLVORA POS භාවිත කරන හැටි", desc: "Video and step by step guide: set up, products, billing, credit, purchases, reports, backup and licence.", descSi: "වීඩියෝව සහ පියවරෙන් පියවර: සැකසීම, භාණ්ඩ, බිල්, ණය, මිලදී ගැනීම්, වාර්තා, උපස්ථ සහ බලපත්‍රය.", si: true, index: true },
  { path: "/faq", title: "Questions and answers", titleSi: "ප්‍රශ්න සහ පිළිතුරු", desc: "Internet, fees, data, broken computers, card payments.", descSi: "අන්තර්ජාලය, ගාස්තු, දත්ත, කාඩ් ගෙවීම්.", si: true, index: true },
  ...BUSINESSES.map((b) => ({ path: `/business/${b.slug}`, title: `${b.en} POS software for Windows`, titleSi: `${b.si} සඳහා POS මෘදුකාංගය`, desc: `${b.lead} ${b.points[0]}.`, descSi: b.leadSi, si: true, index: true })),
  { path: "/download", title: "Download", desc: "The current version and its checksum.", index: true }, { path: "/requirements", title: "What you need", desc: "Computer, printer and scanner requirements.", index: true }, { path: "/changelog", title: "Versions", desc: "What changed in each version.", index: true },
  { path: "/support", title: "Support", desc: "Send us a question.", index: true }, { path: "/contact", title: "Contact", desc: "How to reach the publisher.", index: true },
  ...Object.entries(LEGAL).map(([k, v]) => ({ path: `/${k}`, title: v.t[0], titleSi: v.t[1], desc: `${v.t[0]} for TILLVORA POS`, descSi: v.t[1], si: true, index: true })),
  { path: "/checkout", title: "Checkout", desc: "" }, { path: "/orders/return", title: "Your order", desc: "" }, { path: "/account", title: "Your account", desc: "" }, { path: "/admin", title: "Admin", desc: "" }, { path: "/404", title: "Page not found", desc: "" },
];
const siPaths = new Set(ROUTES.filter((r) => r.si).map((r) => r.path));
const href = (lang: Lang, p: string) => (lang === "si" && siPaths.has(p) ? (p === "/" ? "/si" : `/si${p}`) : p);
export const A: React.FC<React.AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }> = ({ to, ...p }) => { const { lang } = useNav(); const [path, q] = to.split("?"); return <a href={href(lang, path) + (q ? `?${q}` : "")} {...p} />; };

let catalogue: Promise<Cat> | null = null;
/** One request for the whole page, shared by the header and the prices. */
export const useCat = () => { const [data, setData] = useState<Cat | null>(null), [error, setError] = useState<string | null>(null); useEffect(() => { (catalogue ??= api<Cat>("GET", "/api/catalog")).then(setData, (e) => { catalogue = null; setError(e.message); }); }, []); return { data, error, open: !!data?.purchasable && !data.test }; };

const Header: React.FC = () => {
  const { lang, path } = useNav(), T = (e: string, s: string) => L(lang, e, s), { open: selling } = useCat();
  const [menu, setMenu] = useState(false), [mega, setMega] = useState(false), ref = useRef<HTMLElement>(null);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") { if (mega) ref.current?.querySelector<HTMLElement>(".mega-b")?.focus(); setMega(false); setMenu(false); } }, c = (e: MouseEvent) => { if (!(e.target as Element).closest?.(".mega, .mega-b")) setMega(false); }; addEventListener("keydown", k); addEventListener("click", c); return () => { removeEventListener("keydown", k); removeEventListener("click", c); }; }, [mega]);
  useEffect(() => { document.documentElement.classList.toggle("locked", menu); }, [menu]);
  const link = (p: string, e: string, s: string) => <A to={p} aria-current={path === p ? "page" : undefined}>{T(e, s)}</A>;
  return (
    <header className="head" ref={ref}><a className="skip" href="#main">{T("Skip to content", "අන්තර්ගතයට යන්න")}</a>
      <div className="wrap head-in"><A to="/" className="brand" aria-label="TILLVORA POS"><img src="/logo.png" alt="" width="40" height="40" /><span>TILLVORA <em>POS</em></span></A>
        <nav id="nav" className={menu ? "open" : ""} aria-label={T("Main", "ප්‍රධාන")}>{link("/features", "Features", "විශේෂාංග")}
          <div className="mega-w"><button type="button" className="mega-b" aria-expanded={mega} aria-controls="mega" onClick={() => setMega(!mega)}>{T("Industries", "කඩ වර්ග")}<svg width="12" height="8" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" /></svg></button>
            <div id="mega" className="mega" hidden={!mega}><ul>{BUSINESSES.map((b) => <li key={b.slug}><A to={`/business/${b.slug}`} aria-current={path === `/business/${b.slug}` ? "page" : undefined}><I n={shopIcon[b.slug]} s={30} /><span><b>{L(lang, b.en, b.si)}</b><small>{L(lang, b.lead, b.leadSi)}</small></span></A></li>)}</ul></div></div>
          {link("/demo", "Live demo", "අත්හදා බලන්න")}{link("/pricing", "Pricing", "මිල")}{link("/guide", "Guide", "උපදෙස්")}{link("/support", "Support", "සහාය")}<a href="/account" aria-current={path === "/account" ? "page" : undefined}>{T("Customer login", "පිවිසුම")}</a>
          <a className="lang" href={siPaths.has(path) ? href(lang === "si" ? "en" : "si", path) : lang === "si" ? "/" : "/si"} hrefLang={lang === "si" ? "en" : "si"} lang={lang === "si" ? "en" : "si"}>{lang === "si" ? "English" : "සිංහල"}</a></nav>
        <A to="/pricing" className="btn head-c">{selling ? T("Buy now", "මිලදී ගන්න") : T("See prices", "මිල බලන්න")}</A>
        <button type="button" className="menu" aria-expanded={menu} aria-controls="nav" onClick={() => setMenu(!menu)}>{menu ? T("Close", "වසන්න") : T("Menu", "මෙනුව")}</button>
      </div></header>
  );
};
const Footer: React.FC = () => {
  const { lang } = useNav(), T = (e: string, s: string) => L(lang, e, s);
  return <footer className="foot"><div className="wrap foot-in"><div className="foot-b"><b className="brand"><img src="/logo.png" alt="" width="40" height="40" /><span>TILLVORA <em>POS</em></span></b><p>One System. Every Business.</p><p>{T("Made by Harsh Apex Digital Solutions, Galle, Sri Lanka", "නිර්මාණය: Harsh Apex Digital Solutions, ගාල්ල, ශ්‍රී ලංකාව")}</p><p><a href="https://wa.me/94770663154" rel="noopener">WhatsApp 077 066 3154</a></p></div>
    <div><h2>{T("Shops", "කඩ වර්ග")}</h2>{BUSINESSES.map((b) => <A key={b.slug} to={`/business/${b.slug}`}>{L(lang, b.en, b.si)}</A>)}</div>
    <div><h2>{T("Product", "නිෂ්පාදනය")}</h2><A to="/features">{T("Features", "විශේෂාංග")}</A><A to="/pricing">{T("Pricing", "මිල")}</A><A to="/demo">{T("Live demo", "අත්හදා බලන්න")}</A><A to="/guide">{T("Guide and video", "මාර්ගෝපදේශය සහ වීඩියෝව")}</A><A to="/faq">{T("Questions", "ප්‍රශ්න")}</A><a href="/download">{T("Download", "බාගත කරන්න")}</a><a href="/requirements">{T("What you need", "අවශ්‍යතා")}</a><a href="/changelog">{T("Versions", "සංස්කරණ")}</a><a href="/contact">{T("Contact", "සම්බන්ධ වන්න")}</a></div>
    <div><h2>{T("Terms", "කොන්දේසි")}</h2>{Object.entries(LEGAL).map(([k, v]) => <A key={k} to={`/${k}`}>{L(lang, ...v.t)}</A>)}</div></div></footer>;
};

export interface Cat { editions: { id: string; name: string; summary: string; summary_si: string; highlights_en: string; highlights_si: string; support_months: number | null; update_months: number | null; amount_cents: number; regular_cents: number | null; promo_ends_at: number | null; max_devices: number }[]; purchasable: boolean; test: boolean; tax_bps: number }
const period = (lang: Lang, m: number | null) => (m == null ? L(lang, "see policy", "ප්‍රතිපත්තිය බලන්න") : m === 0 ? L(lang, "not included", "ඇතුළත් නැත") : m % 12 === 0 ? L(lang, `${m / 12} ${m === 12 ? "year" : "years"}`, `වසර ${m / 12}`) : L(lang, `${m} months`, `මාස ${m}`));
export const Prices: React.FC = () => {
  const { lang } = useNav(), T = (e: string, s: string) => L(lang, e, s), { data, error, open } = useCat();
  const eds = data?.editions ?? ([{ id: "standard", name: "Standard", summary: "", summary_si: "", highlights_en: "", highlights_si: "" }, { id: "professional", name: "Professional", summary: "", summary_si: "", highlights_en: "", highlights_si: "" }] as unknown as Cat["editions"]), top = eds.length > 1 ? eds[eds.length - 1].id : "";
  const rows: [string, (e: Cat["editions"][number]) => React.ReactNode][] = [[T("Billing, stock, credit, reports, labels, backups", "බිල්පත්, තොග, ණය, වාර්තා, ලේබල්, උපස්ථ"), () => T("All included", "සියල්ල ඇතුළත්")], [T("Computers", "පරිගණක"), (e) => e.max_devices ?? 1], [T("New versions", "අලුත් සංස්කරණ"), (e) => period(lang, e.update_months ?? null)], [T("Support", "සහාය"), (e) => period(lang, e.support_months ?? null)], [T("Setting up", "ස්ථාපනය"), (e) => (e.id === "professional" ? T("We help you", "අපි උදව් කරමු") : T("With the guides", "උපදෙස් පොත් සමඟ"))], [T("Monthly fee", "මාසික ගාස්තුව"), () => T("None", "නැත")]];
  return <><div className="plans">{eds.map((e) => <section key={e.id} className={`plan ${e.id === top ? "top" : ""}`} aria-label={e.name}>
    <div className="split"><h3>{e.name}</h3>{data && !open && <span className="soon">{T("Opening soon", "ළඟදීම")}</span>}</div><p className="plan-s">{T(e.summary, e.summary_si) || "\u00a0"}</p>
    <p className="price"><small>LKR</small> <b>{e.amount_cents ? money(e.amount_cents) : "\u00a0"}</b></p>{e.regular_cents && <p className="small">{T("Normal price", "සාමාන්‍ය මිල")} <s>{money(e.regular_cents)}</s>. {T(`This price ends on ${date(e.promo_ends_at! - 1)}.`, `මෙම මිල ${date(e.promo_ends_at! - 1)} දක්වා.`)}</p>}<p className="small">{data?.tax_bps ? T(`One payment, plus ${data.tax_bps / 100}% tax`, `එක් ගෙවීමක්, බදු ${data.tax_bps / 100}% එකතු වේ`) : T("One payment. No monthly fee.", "එක් ගෙවීමක්. මාසික ගාස්තුවක් නැත.")}</p>
    {open ? <a className="btn" href={`/checkout?edition=${e.id}`}>{T(`Buy ${e.name}`, `${e.name} මිලදී ගන්න`)}</a> : <a className="btn" href="/support?about=sales">{T("Tell me when sales open", "විකිණීම ආරම්භ වූ විට දන්වන්න")}</a>}
    <ul className="ticks">{T(e.highlights_en, e.highlights_si).split("\n").filter(Boolean).map((h) => <li key={h}>{h}</li>)}</ul>
    {data?.purchasable && data.test && <p className="small"><a href={`/checkout?edition=${e.id}`}>{T(`Test checkout for ${e.name}`, `${e.name} පරීක්ෂණ ගෙවීම`)}</a> {T("(no real payment)", "(ඇත්ත ගෙවීමක් නොවේ)")}</p>}</section>)}</div>
    {error && <p role="alert" className="note bad">{error}</p>}{data && !open && <p className="note">{T("These prices are proposals and may change before sales open.", "මෙම මිල යෝජනා මට්ටමේ ඇත. විකිණීම ආරම්භ වීමට පෙර වෙනස් විය හැකිය.")}</p>}
    {data && <div className="scroll"><table className="cmp"><caption>{T("Compare the packages", "පැකේජ සසඳන්න")}</caption><thead><tr><th scope="col"><span className="vh">{T("What you get", "ලැබෙන දේ")}</span></th>{eds.map((e) => <th scope="col" key={e.id}>{e.name}</th>)}</tr></thead><tbody>{rows.map(([l, f]) => <tr key={l}><th scope="row">{l}</th>{eds.map((e) => <td key={e.id}>{f(e)}</td>)}</tr>)}</tbody></table></div>}
    <p className="small">{T("Terms of", "කොන්දේසි:")} <A to="/license-agreement">{T("the licence", "බලපත්‍රය")}</A>, <A to="/update-policy">{T("updates", "යාවත්කාලීන")}</A>, <A to="/support-policy">{T("support", "සහාය")}</A>, <A to="/activation-policy">{T("changing computers", "පරිගණක මාරුව")}</A>, <A to="/refund-policy">{T("refunds", "ආපසු ගෙවීම්")}</A></p></>;
};
const SHOP_SCREENS: Record<string, string[]> = { grocery: ["billing", "products"], "food-city": ["billing", "invoices"], hardware: ["credit", "purchases"], paint: ["product-new", "ledger"], books: ["billing", "labels"], pharmacy: ["products", "purchases"], electronics: ["invoices", "receipt-a4"], wholesale: ["credit", "suppliers"], fashion: ["products", "labels"], "spare-parts": ["products", "ledger"] };
const Business: React.FC<{ slug: string }> = ({ slug }) => {
  const { lang } = useNav(), T = (e: string, s: string) => L(lang, e, s), b = BUSINESSES.find((x) => x.slug === slug)!, ref = useRef<HTMLDivElement>(null); useMotion(ref, slug);
  return <div ref={ref}><section className="dark shop-h"><div className="wrap"><div><p className="shop-n"><I n={shopIcon[slug]} s={30} />{L(lang, b.en, b.si)}</p><h1>{L(lang, b.lead, b.leadSi)}</h1><ul className="ticks">{L(lang, b.points, b.pointsSi).map((p) => <li key={p}>{p}</li>)}</ul><p className="acts"><A to="/pricing" className="btn">{T("Explore pricing", "මිල බලන්න")}</A><a href="#try" className="btn ghost">{T("Try this counter", "කවුන්ටරය අත්හදා බලන්න")}</a></p></div><Pic name={`shop-${slug}`} ws={[480, 960, 1600]} w={1600} h={1200} eager alt={T(`${b.en} shop with goods on the shelves`, `${b.si}`)} sizes="(max-width: 900px) 100vw, 640px" /></div></section>
    {slug === "pharmacy" && <section className="wrap sec thin"><p className="note">{T("Stock control only. The program gives no medical advice, and a pharmacy must follow the rules of the National Medicines Regulatory Authority.", "තොග පාලනය සඳහා පමණි. මෘදුකාංගය වෛද්‍ය උපදෙස් නොදෙයි. ඔසුසල් ජාතික ඖෂධ නියාමන අධිකාරියේ නීති පිළිපැදිය යුතුය.")}</p></section>}
    <section className="wrap sec" id="try"><h2>{T("Try the counter", "කවුන්ටරය අත්හදා බලන්න")}</h2><Till key={slug} initial={slug} fixed /></section>
    <section className="white"><div className="wrap sec"><h2>{T("Screens you will use every day", "ඔබ දිනපතා භාවිත කරන තිර")}</h2><div className="pair">{SHOP_SCREENS[slug].map((f) => <Shot key={f} name={f} alt={T("Screen from the program with sample goods", "උදාහරණ භාණ්ඩ සහිත මෘදුකාංගයේ තිරයක්")} sizes="(max-width: 900px) 94vw, 580px" />)}</div></div></section></div>;
};

interface Rel { version: string; notes: string; requirements: string; released_at: number; size: number; sha256: string; signature_status: string; is_sample: number }
const Download: React.FC = () => { const { data, error } = useApi<Rel[]>("/api/releases/public"), r = data?.[0]; return <section className="wrap sec top narrow"><h1>Download</h1>{error && <p className="note bad" role="alert">{error}</p>}{data && !r && <p className="note">No version is published yet.</p>}{r && <><p className="lead">Version {r.version} for 64-bit Windows 10 and 11{r.is_sample ? " (sample entry for testing, not a real installer)" : ""}.</p><dl className="facts"><dt>Size</dt><dd>{(r.size / 1048576).toFixed(1)} MB</dd><dt>Published</dt><dd>{date(r.released_at)}</dd><dt>Windows signature</dt><dd>{r.signature_status === "signed" ? "Signed" : "Not signed"}</dd><dt>SHA-256</dt><dd><code>{r.sha256}</code></dd></dl></>}<p>Bought it already? <a href="/account">Open your account</a> to download. The installer is available after payment.</p></section>; };
const Changelog: React.FC = () => { const { data } = useApi<Rel[]>("/api/releases/public"); return <section className="wrap sec top narrow"><h1>Versions</h1>{data?.length === 0 && <p className="note">No version is published yet.</p>}{data?.map((r) => <article key={r.version}><h2>{r.version}</h2><p>{date(r.released_at)}</p><p className="pre">{r.notes}</p></article>)}</section>; };
const Requirements: React.FC = () => <section className="wrap sec top narrow"><h1>What you need</h1><dl className="facts"><dt>Computer</dt><dd>64-bit Windows 10 or 11, 4 GB memory, 1 GB free space, screen 1366 x 768 or larger</dd><dt>Receipts</dt><dd>80 mm or 58 mm printer that accepts ESC/POS, or any Windows printer through the print window</dd><dt>Labels</dt><dd>Label printer that accepts TSPL, or any Windows printer</dd><dt>Scanner</dt><dd>Any USB scanner that types like a keyboard and ends with Enter</dd><dt>Backup</dt><dd>A USB drive kept away from the computer</dd></dl><p className="note">We have not yet tested particular printer models. Try your own printer during the evaluation period before you buy.</p></section>;
const Support: React.FC = () => { useEffect(() => { if (new URLSearchParams(location.search).get("about") === "sales") setF((x) => ({ ...x, subject: "Tell me when sales open", message: "Please email me when TILLVORA POS is on sale." })); }, []); const [f, setF] = useState({ email: "", subject: "", message: "" }), [st, setSt] = useState<string | null>(null), [ok, setOk] = useState(false); return <section className="wrap sec top narrow"><h1>Support</h1><p>Tell us what you were doing and what the screen said. Never send your password, PIN or recovery key.</p><p>You can also write on <a href="https://wa.me/94770663154" rel="noopener">WhatsApp, 077 066 3154</a>. The <a href="/guide">guide and video</a> show each step, and common questions are on the <a href="/faq">questions page</a>.</p>{ok ? <p className="note ok" role="status">Received. We will answer by email.</p> : <form onSubmit={(e) => { e.preventDefault(); setSt(null); api("POST", "/api/support", f).then(() => setOk(true), (x) => setSt(x.message)); }}>{st && <p className="note bad" role="alert">{st}</p>}<label className="field"><span>Your email</span><input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></label><label className="field"><span>Subject</span><input required minLength={3} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></label><label className="field"><span>Message</span><textarea required minLength={10} rows={7} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></label><button className="btn">Send message</button></form>}</section>; };

export const Text: React.FC<{ body: string }> = ({ body }) => <>{body.split(/\n{2,}/).map((b, i) => { const ls = b.split("\n"), h = ls[0].startsWith("## ") ? ls.shift()!.slice(3) : null, li = ls.filter((x) => x.startsWith("- ")), p = ls.filter((x) => x && !x.startsWith("- ")); return <React.Fragment key={i}>{h && <h2>{h}</h2>}{p.length > 0 && <p>{p.join(" ")}</p>}{li.length > 0 && <ul>{li.map((x) => <li key={x}>{x.slice(2)}</li>)}</ul>}</React.Fragment>; })}</>;
const Policy: React.FC<{ slug: string }> = ({ slug }) => {
  const { lang } = useNav(), l = LEGAL[slug], { data: p, error } = useApi<{ version: string; approved_at: number | null; body_en: string; body_si: string }>(`/api/policies/${l.kind}`);
  return <section className="wrap sec top narrow"><h1>{L(lang, ...l.t)}</h1>{error && <p className="note bad" role="alert">{error}</p>}{p && (p.approved_at ? <p className="small">{L(lang, `Version ${p.version}, in force since ${date(p.approved_at)}`, `සංස්කරණය ${p.version}, ${date(p.approved_at)} සිට`)}</p> : <p className="note">{L(lang, "Draft for the owner's review. Not in force until approved.", "හිමිකරුගේ සමාලෝචනය සඳහා කෙටුම්පතකි. අනුමත වන තෙක් බලාත්මක නොවේ.")}</p>)}{p && <Text body={L(lang, p.body_en, p.body_si)} />}</section>;
};

const Page: React.FC<{ t: string; d?: string; children: React.ReactNode }> = ({ t, d, children }) => { const ref = useRef<HTMLDivElement>(null); useMotion(ref, t); return <div ref={ref}><section className="dark page-h"><div className="wrap"><h1>{t}</h1>{d && <p className="lead">{d}</p>}</div></section>{children}</div>; };
function Body({ path }: { path: string }) {
  const { lang } = useNav();
  const seg = path.slice(1);
  if (path === "/") return <Home />;
  if (path === "/features") return <Page t={L(lang, "Everything the counter needs", "කවුන්ටරයට අවශ්‍ය සියල්ල")} d={L(lang, "All of it is in both packages, and all of it works without internet.", "පැකේජ දෙකේම මේ සියල්ල ඇත. සියල්ල අන්තර්ජාලය නැතිව ක්‍රියා කරයි.")}><section className="wrap sec"><FeatureGrid /></section><section className="white"><div className="wrap sec"><h2>{L(lang, "See the real program", "ඇත්ත මෘදුකාංගය බලන්න")}</h2><Gallery /></div></section><section className="wrap sec"><Printing /></section></Page>;
  if (path === "/industries") return <Page t={L(lang, "Set up for your kind of shop", "ඔබේ කඩ වර්ගයට සැකසූ")} d={L(lang, "Choose your trade when you install. The units, stock rules and screens change to fit it.", "ස්ථාපනය කරන විට ඔබේ ව්‍යාපාරය තෝරන්න. ඒකක, තොග නීති සහ තිර ඊට ගැළපේ.")}><section className="wrap sec"><Shops /></section></Page>;
  if (path === "/pricing") return <Page t={L(lang, "Pay once, keep it", "එක් වරක් ගෙවන්න, ඔබේම කරගන්න")} d={L(lang, "Both packages have the same functions. Professional adds help with setting up and longer support.", "පැකේජ දෙකේම ක්‍රියාකාරකම් සමානයි. Professional සමඟ ස්ථාපන සහාය සහ දිගු සහාය කාලයක් ලැබේ.")}><section className="wrap sec"><Prices /></section><section className="white"><div className="wrap sec"><h2>{L(lang, "From payment to first bill", "ගෙවීමේ සිට පළමු බිල්පත දක්වා")}</h2><Steps /></div></section><section className="wrap sec narrow"><h2>{L(lang, "Questions", "ප්‍රශ්න")}</h2><Faq /></section></Page>;
  if (path === "/demo") return <Page t={L(lang, "Try the counter", "කවුන්ටරය අත්හදා බලන්න")} d={L(lang, "Pick a shop, press the goods, take the money. The receipt prints here.", "කඩයක් තෝරා, භාණ්ඩ ඔබා, මුදල් ගන්න. රිසිට්පත මෙහිම මුද්‍රණය වේ.")}><section className="wrap sec"><Till /></section><section className="white"><div className="wrap sec"><h2>{L(lang, "The real program does much more", "ඇත්ත මෘදුකාංගය තව බොහෝ දේ කරයි")}</h2><Gallery /></div></section></Page>;
  if (path === "/guide") return <Guide />;
  if (path === "/faq") return <Page t={L(lang, "Questions and answers", "ප්‍රශ්න සහ පිළිතුරු")}><section className="wrap sec narrow"><Faq /></section></Page>;
  if (path.startsWith("/business/")) return <Business slug={path.split("/")[2]} />;
  if (path === "/download") return <Download />;
  if (path === "/changelog") return <Changelog />;
  if (path === "/requirements") return <Requirements />;
  if (path === "/support") return <Support />;
  if (path === "/contact") return <section className="wrap sec top narrow"><h1>Contact</h1><p>TILLVORA POS is published by Harsh Apex Digital Solutions, Galle, Sri Lanka.</p><p>For questions, use the <a href="/support">support form</a>. WhatsApp: <a href="https://wa.me/94770663154" rel="noopener">077 066 3154</a>. The registered business address will be added here before sales open.</p></section>;
  if (LEGAL[seg]) return <Policy key={seg} slug={seg} />;
  if (path === "/checkout") return <Checkout />;
  if (path === "/orders/return") return <OrderPage />;
  return <section className="wrap sec top narrow"><h1>Page not found</h1><p>The address may be old. <a href="/">Go to the first page</a>.</p></section>;
}
export const Site: React.FC<{ lang: Lang; path: string }> = ({ lang, path }) => {
  const ctx = useMemo(() => ({ lang, path }), [lang, path]);
  const [live, setLive] = useState(false);
  useEffect(() => setLive(true), []);
  if (path === "/admin") return live ? <React.Suspense fallback={null}><Admin /></React.Suspense> : null;
  return <NavCtx.Provider value={ctx}><Header /><main id="main">{path === "/account" ? (live ? <React.Suspense fallback={<div className="wrap sec top">Loading</div>}><Account /></React.Suspense> : <div className="wrap sec top" />) : <Body path={path} />}</main><Footer /></NavCtx.Provider>;
};
