import React, { useEffect, useMemo, useRef, useState } from "react";
import { BUSINESSES, FAQ, FEATURES, L, LEGAL, type Biz, type Lang } from "./content";
import { api, date, money, useApi } from "./api";
import { Checkout, OrderPage } from "./checkout";
const Account = React.lazy(() => import("./account")), Admin = React.lazy(() => import("./admin"));

export interface Route { path: string; title: string; titleSi?: string; desc: string; descSi?: string; si?: boolean; index?: boolean }
export const ROUTES: Route[] = [
  { path: "/", title: "TILLVORA POS: offline billing software for Sri Lankan shops", titleSi: "TILLVORA POS: අන්තර්ජාලය නැතිව ක්‍රියා කරන බිල්පත් මෘදුකාංගය", desc: "Windows billing, stock and customer accounts for grocery, hardware, pharmacy and other shops. Works without internet. Pay once.", descSi: "සිල්ලර, දෘඩාංග, ඔසුසල් සහ වෙනත් කඩ සඳහා Windows බිල්පත් සහ තොග මෘදුකාංගය. එක් වරක් ගෙවන්න.", si: true, index: true },
  { path: "/features", title: "What TILLVORA POS does", titleSi: "TILLVORA POS කරන දේ", desc: "Billing, receipts in Sinhala and English, stock, purchases, credit, reports, labels and backups.", descSi: "බිල්පත්, සිංහල රිසිට්පත්, තොග, ණය, වාර්තා, ලේබල් සහ උපස්ථ.", si: true, index: true },
  { path: "/pricing", title: "Pricing: one payment, no subscription", titleSi: "මිල: එක් වරක් ගෙවන්න", desc: "Compare the editions of TILLVORA POS.", descSi: "TILLVORA POS සංස්කරණ සසඳන්න.", si: true, index: true },
  { path: "/demo", title: "Try the counter", titleSi: "කවුන්ටරය අත්හදා බලන්න", desc: "A small demonstration of billing by weight, length and piece.", descSi: "බර, දිග සහ ගණන අනුව බිල් කිරීමේ කුඩා ආදර්ශනයක්.", si: true, index: true },
  { path: "/faq", title: "Questions and answers", titleSi: "ප්‍රශ්න සහ පිළිතුරු", desc: "Internet, fees, data, broken computers, card payments.", descSi: "අන්තර්ජාලය, ගාස්තු, දත්ත, කාඩ් ගෙවීම්.", si: true, index: true },
  ...BUSINESSES.map((b) => ({ path: `/business/${b.slug}`, title: `${b.en} POS software for Windows`, titleSi: `${b.si} සඳහා POS මෘදුකාංගය`, desc: `${b.lead} ${b.points[0]}.`, descSi: b.leadSi, si: true, index: true })),
  { path: "/download", title: "Download", desc: "The current version and its checksum.", index: true }, { path: "/requirements", title: "What you need", desc: "Computer, printer and scanner requirements.", index: true }, { path: "/changelog", title: "Versions", desc: "What changed in each version.", index: true },
  { path: "/support", title: "Support", desc: "Send us a question.", index: true }, { path: "/contact", title: "Contact", desc: "How to reach the publisher.", index: true },
  ...Object.entries(LEGAL).map(([k, v]) => ({ path: `/${k}`, title: v.t[0], titleSi: v.t[1], desc: `${v.t[0]} for TILLVORA POS`, descSi: v.t[1], si: true, index: true })),
  { path: "/checkout", title: "Checkout", desc: "" }, { path: "/orders/return", title: "Your order", desc: "" }, { path: "/account", title: "Your account", desc: "" }, { path: "/admin", title: "Admin", desc: "" }, { path: "/404", title: "Page not found", desc: "" },
];
const NavCtx = React.createContext<{ lang: Lang; path: string }>({ lang: "en", path: "/" });
export const useNav = () => React.useContext(NavCtx);
const siPaths = new Set(ROUTES.filter((r) => r.si).map((r) => r.path));
const href = (lang: Lang, p: string) => (lang === "si" && siPaths.has(p) ? (p === "/" ? "/si" : `/si${p}`) : p);
export const A: React.FC<React.AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }> = ({ to, ...p }) => { const { lang } = useNav(); const [path, q] = to.split("?"); return <a href={href(lang, path) + (q ? `?${q}` : "")} {...p} />; };

const Header: React.FC = () => {
  const { lang, path } = useNav();
  const [open, setOpen] = useState(false);
  const links: [string, string, string][] = [["/features", "Features", "විශේෂාංග"], ["/pricing", "Pricing", "මිල"], ["/demo", "Try it", "අත්හදා බලන්න"], ["/faq", "Questions", "ප්‍රශ්න"], ["/support", "Support", "සහාය"]];
  return (
    <header className="head"><a className="skip" href="#main">{L(lang, "Skip to content", "අන්තර්ගතයට යන්න")}</a>
      <div className="wrap head-in"><A to="/" className="brand"><img src="/logo.svg" alt="" width="34" height="34" />TILLVORA</A>
        <button className="menu" aria-expanded={open} aria-controls="nav" onClick={() => setOpen(!open)}>{L(lang, "Menu", "මෙනුව")}</button>
        <nav id="nav" className={open ? "open" : ""} aria-label="Main">{links.map(([p, e, s]) => <A key={p} to={p} aria-current={path === p ? "page" : undefined}>{L(lang, e, s)}</A>)}<a href="/account">{L(lang, "My account", "මගේ ගිණුම")}</a>
          {siPaths.has(path) && <a href={href(lang === "si" ? "en" : "si", path)} hrefLang={lang === "si" ? "en" : "si"} lang={lang === "si" ? "en" : "si"}>{lang === "si" ? "English" : "සිංහල"}</a>}</nav>
      </div></header>
  );
};
const Footer: React.FC = () => {
  const { lang } = useNav();
  return <footer className="foot"><div className="wrap foot-in"><div><b className="brand"><img src="/logo.svg" alt="" width="28" height="28" />TILLVORA POS</b><p>One System. Every Business.</p></div>
    <div><h2>{L(lang, "Shops", "කඩ වර්ග")}</h2>{BUSINESSES.slice(0, 6).map((b) => <A key={b.slug} to={`/business/${b.slug}`}>{L(lang, b.en, b.si)}</A>)}</div>
    <div><h2>{L(lang, "Product", "නිෂ්පාදනය")}</h2><a href="/download">{L(lang, "Download", "බාගත කරන්න")}</a><a href="/requirements">{L(lang, "What you need", "අවශ්‍යතා")}</a><a href="/changelog">{L(lang, "Versions", "සංස්කරණ")}</a><a href="/contact">{L(lang, "Contact", "සම්බන්ධ වන්න")}</a></div>
    <div><h2>{L(lang, "Terms", "කොන්දේසි")}</h2>{Object.entries(LEGAL).map(([k, v]) => <A key={k} to={`/${k}`}>{L(lang, ...v.t)}</A>)}</div></div></footer>;
};

export const Shot: React.FC<{ name: string; alt: string; eager?: boolean; className?: string }> = ({ name, alt, eager, className }) => <img className={`shot ${className ?? ""}`} src={`/img/${name}.webp`} srcSet={`/img/${name}-800.webp 800w, /img/${name}.webp 1366w`} sizes="(max-width: 900px) 94vw, 760px" width="1366" height="768" alt={alt} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" />;

/** A working miniature of the counter. Invented prices, kept only in this page's memory. */
export const Till: React.FC<{ initial?: string; compact?: boolean }> = ({ initial = "grocery", compact }) => {
  const { lang } = useNav();
  const [biz, setBiz] = useState<Biz>(BUSINESSES.find((b) => b.slug === initial)!);
  const [cart, setCart] = useState<Record<number, number>>({ 0: BUSINESSES.find((b) => b.slug === initial)!.items[0].step });
  const [paid, setPaid] = useState(false);
  const lines = Object.entries(cart).filter(([, q]) => q > 0).map(([i, q]) => ({ i: Number(i), q, ...biz.items[Number(i)], total: Math.round(biz.items[Number(i)].p * q) }));
  const total = lines.reduce((a, l) => a + l.total, 0);
  const add = (i: number, d: number) => { setPaid(false); setCart({ ...cart, [i]: Math.max(0, Math.round(((cart[i] ?? 0) + d) * 100) / 100) }); };
  return (
    <div className="till" data-paid={paid}>
      <div className="till-left">
        <p className="demo-tag">{L(lang, "Demonstration. Sample items and prices.", "ආදර්ශනයකි. උදාහරණ භාණ්ඩ සහ මිල.")}</p>
        {!compact && <label className="field"><span>{L(lang, "Kind of shop", "කඩ වර්ගය")}</span><select value={biz.slug} onChange={(e) => { const b = BUSINESSES.find((x) => x.slug === e.target.value)!; setBiz(b); setCart({ 0: b.items[0].step }); setPaid(false); }}>{BUSINESSES.map((b) => <option key={b.slug} value={b.slug}>{L(lang, b.en, b.si)}</option>)}</select></label>}
        <ul className="till-items">{biz.items.map((it, i) => <li key={it.n}><span className="n">{it.n}<small>{money(it.p)} / {it.u}</small></span><span className="step"><button aria-label={`Less ${it.n}`} onClick={() => add(i, -it.step)} disabled={!cart[i]}>−</button><output>{cart[i] ?? 0} {it.u}</output><button aria-label={`More ${it.n}`} onClick={() => add(i, it.step)}>+</button></span></li>)}</ul>
        <button className="btn" disabled={!total} onClick={() => setPaid(true)}>{L(lang, "Take payment and print", "ගෙවීම ලබා මුද්‍රණය කරන්න")}</button>
      </div>
      <div className="slot"><div className="receipt" aria-live="polite">
        <p className="c"><b>{L(lang, "YOUR SHOP", "ඔබේ කඩය")}</b><br />{L(lang, "Demonstration receipt", "ආදර්ශන රිසිට්පත")}</p><hr />
        {lines.map((l) => <div key={l.i}><b>{l.n}</b><p className="r"><span>{l.q} {l.u} x {money(l.p)}</span><span>{money(l.total)}</span></p></div>)}
        {!lines.length && <p>{L(lang, "Add an item.", "භාණ්ඩයක් එක් කරන්න.")}</p>}<hr /><p className="r big"><b>{L(lang, "TOTAL", "මුළු එකතුව")}</b><b>{money(total)}</b></p>
        {paid && <p className="c">ස්තූතියි! නැවත පැමිණෙන්න.<br />Thank you. Come again!</p>}</div></div>
    </div>
  );
};

export interface Cat { editions: { id: string; name: string; summary: string; summary_si: string; highlights_en: string; highlights_si: string; support_months: number | null; update_months: number | null; amount_cents: number; regular_cents: number | null; promo_ends_at: number | null; max_devices: number }[]; purchasable: boolean; test: boolean; tax_bps: number }
const period = (lang: Lang, m: number | null) => (m == null ? L(lang, "see policy", "ප්‍රතිපත්තිය බලන්න") : m === 0 ? L(lang, "not included", "ඇතුළත් නැත") : m % 12 === 0 ? L(lang, `${m / 12} ${m === 12 ? "year" : "years"}`, `වසර ${m / 12}`) : L(lang, `${m} months`, `මාස ${m}`));
const Prices: React.FC = () => {
  const { lang } = useNav();
  const { data, error } = useApi<Cat>("/api/catalog");
  return <><div className="plans">{(data?.editions ?? [{ id: "standard", name: "Standard" }, { id: "professional", name: "Professional" }] as Cat["editions"]).map((e) => <section key={e.id} className="receipt plan" aria-label={e.name}>
    <h2>{e.name}</h2><p>{L(lang, e.summary, e.summary_si) ?? "\u00a0"}</p><hr />
    <ul className="inc">{(L(lang, e.highlights_en, e.highlights_si) ?? "").split("\n").filter(Boolean).map((h) => <li key={h}>{h}</li>)}</ul>
    <p className="r"><span>{L(lang, "Computers", "පරිගණක")}</span><span>{e.max_devices ?? 1}</span></p><p className="r"><span>{L(lang, "Updates", "යාවත්කාලීන")}</span><span>{period(lang, e.update_months)}</span></p><p className="r"><span>{L(lang, "Support", "සහාය")}</span><span>{period(lang, e.support_months)}</span></p><p className="r"><span>{L(lang, "Monthly fee", "මාසික ගාස්තුව")}</span><span>0.00</span></p><hr />
    {e.regular_cents && <p className="r"><span>{L(lang, `Normal price, until ${date(e.promo_ends_at! - 1)}`, `සාමාන්‍ය මිල, ${date(e.promo_ends_at! - 1)} දක්වා`)}</span><s>{money(e.regular_cents)}</s></p>}<p className="r big"><b>LKR</b><b>{e.amount_cents ? money(e.amount_cents) : "…"}</b></p><p className="small">{data?.tax_bps ? L(lang, `plus ${data.tax_bps / 100}% tax`, `බදු ${data.tax_bps / 100}% එකතු වේ`) : L(lang, "One payment", "එක් ගෙවීමක්")}</p>
    {data?.purchasable ? <a className="btn" href={`/checkout?edition=${e.id}`}>{L(lang, `Buy ${e.name}`, `${e.name} මිලදී ගන්න`)}</a> : <button className="btn" disabled>{data ? L(lang, "Not on sale yet", "තවම විකිණීමට නැත") : "…"}</button>}</section>)}</div>
    {error && <p role="alert" className="note bad">{error}</p>}
    {data && !data.purchasable && <p className="note">{L(lang, "These prices are proposals. Sales open after the installer, prices and terms are approved.", "මෙම මිල යෝජනා මට්ටමේ පවතී. ස්ථාපකය, මිල සහ කොන්දේසි අනුමත වූ පසු විකිණීම ආරම්භ වේ.")}</p>}
    {data?.purchasable && data.test && <p className="note">Test shop. No real payment is taken.</p>}</>;
};
const Steps: React.FC = () => { const { lang } = useNav(); const s: [string, string, string, string][] = [["Pay", "Card payment on the Payments.lk page.", "ගෙවන්න", "Payments.lk පිටුවේ කාඩ් මගින්."], ["Install", "Run the installer on your Windows 10 or 11 computer.", "ස්ථාපනය", "Windows 10 හෝ 11 පරිගණකයේ."], ["Activate", "Enter the code from your account, or carry a file from your phone.", "සක්‍රිය කරන්න", "ගිණුමේ කේතය ඇතුළත් කරන්න, නැතහොත් ගොනුවක් ගෙනෙන්න."], ["Unplug", "Bill, print and back up without internet.", "ඉවත් කරන්න", "අන්තර්ජාලය නැතිව බිල් කරන්න."]]; return <ol className="steps">{s.map(([a, b, c, d]) => <li key={a}><h3>{L(lang, a, c)}</h3><p>{L(lang, b, d)}</p></li>)}</ol>; };

const Home: React.FC = () => {
  const { lang } = useNav();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let off = () => {};
    void Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(([{ gsap }, { ScrollTrigger }]) => {
      gsap.registerPlugin(ScrollTrigger);
      // One idea: the receipt feeds out of the counter as you scroll
      const x = gsap.context(() => { gsap.fromTo(".hero .paper", { yPercent: -62 }, { yPercent: 0, ease: "none", scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom 55%", scrub: 0.6 } }); }, ref);
      off = () => x.revert();
    });
    return () => off();
  }, []);
  return <>
    <section className="hero" ref={ref}><div className="wrap hero-in">
      <div className="hero-copy"><h1>{L(lang, "The bill prints. Even when the internet doesn't work.", "අන්තර්ජාලය නැති වුණත් බිල්පත මුද්‍රණය වෙනවා.")}</h1>
        <p className="lead">{L(lang, "TILLVORA POS is billing and stock software for Sri Lankan shops. It runs on your own Windows computer. You pay once.", "TILLVORA POS යනු ශ්‍රී ලංකාවේ කඩ සඳහා බිල්පත් සහ තොග මෘදුකාංගයකි. ඔබේම Windows පරිගණකයේ ක්‍රියා කරයි. එක් වරක් ගෙවන්න.")}</p>
        <p className="acts"><A to="/pricing" className="btn">{L(lang, "See prices", "මිල බලන්න")}</A><A to="/demo" className="btn alt">{L(lang, "Try the counter", "කවුන්ටරය අත්හදා බලන්න")}</A></p></div>
      <div className="hero-art"><Shot eager name={L(lang, "billing", "billing-si")} alt={L(lang, "The billing screen: rice sold by the gram and two soaps, 301.00 to pay", "සිංහල බිල්පත් තිරය")} />
        <div className="feed" aria-hidden="true"><div className="paper receipt"><p className="c"><b>Nimal Stores</b><br />Matara Road, Galle</p><hr /><b>White Samba Rice</b><p className="r"><span>250 g x 0.24</span><span>60.00</span></p><b>Sunlight Soap</b><p className="r"><span>2 pcs x 120.50</span><span>241.00</span></p><hr /><p className="r big"><b>TOTAL</b><b>301.00</b></p><p className="r"><span>Cash</span><span>500.00</span></p><p className="r"><span>Change</span><span>199.00</span></p><p className="c">ස්තූතියි!</p></div></div></div>
    </div></section>
    <section className="wrap sec"><h2>{L(lang, "Made for the way your shop sells", "ඔබේ කඩය විකුණන විදිහටම")}</h2><ul className="shops">{BUSINESSES.map((b) => <li key={b.slug}><A to={`/business/${b.slug}`}><b>{L(lang, b.en, b.si)}</b><span>{L(lang, b.lead, b.leadSi)}</span></A></li>)}</ul></section>
    <section className="band"><div className="wrap sec"><h2>{L(lang, "Ring up a sale", "විකිණීමක් කර බලන්න")}</h2><Till /></div></section>
    <section className="wrap sec">{FEATURES.slice(1, 4).map((f) => <div className="feat" key={f.t[0]}><div><h2>{L(lang, ...f.t)}</h2><p>{L(lang, ...f.d)}</p></div><Shot name={f.img!} alt={f.alt!} /></div>)}<p><A to="/features">{L(lang, "Everything it does", "සියලු විශේෂාංග")}</A></p></section>
    <section className="band"><div className="wrap sec"><h2>{L(lang, "From payment to first bill", "ගෙවීමේ සිට පළමු බිල්පත දක්වා")}</h2><Steps /></div></section>
    <section className="wrap sec"><h2>{L(lang, "One payment", "එක් ගෙවීමක්")}</h2><Prices /></section></>;
};
const Business: React.FC<{ slug: string }> = ({ slug }) => { const { lang } = useNav(), b = BUSINESSES.find((x) => x.slug === slug)!; return <><section className="wrap sec top"><h1>{L(lang, b.lead, b.leadSi)}</h1><ul className="points">{L(lang, b.points, b.pointsSi).map((p) => <li key={p}>{p}</li>)}</ul><p className="acts"><A to="/pricing" className="btn">{L(lang, "See prices", "මිල බලන්න")}</A></p></section><section className="band"><div className="wrap sec"><h2>{L(lang, `A ${b.en.toLowerCase()} bill`, `${b.si} බිල්පතක්`)}</h2><Till key={slug} initial={slug} compact /></div></section>{slug === "pharmacy" && <section className="wrap sec"><p className="note">Stock control only. The program gives no medical advice, and a pharmacy must follow the rules of the National Medicines Regulatory Authority.</p></section>}<section className="wrap sec"><Shot name={L(lang, "billing", "billing-si")} alt="The billing screen" /></section></>; };

interface Rel { version: string; notes: string; requirements: string; released_at: number; size: number; sha256: string; signature_status: string; is_sample: number }
const Download: React.FC = () => { const { data, error } = useApi<Rel[]>("/api/releases/public"), r = data?.[0]; return <section className="wrap sec top narrow"><h1>Download</h1>{error && <p className="note bad" role="alert">{error}</p>}{data && !r && <p className="note">No version is published yet.</p>}{r && <><p className="lead">Version {r.version} for 64-bit Windows 10 and 11{r.is_sample ? " (sample entry for testing, not a real installer)" : ""}.</p><dl className="facts"><dt>Size</dt><dd>{(r.size / 1048576).toFixed(1)} MB</dd><dt>Published</dt><dd>{date(r.released_at)}</dd><dt>Windows signature</dt><dd>{r.signature_status === "signed" ? "Signed" : "Not signed"}</dd><dt>SHA-256</dt><dd><code>{r.sha256}</code></dd></dl></>}<p>Bought it already? <a href="/account">Open your account</a> to download. The installer is available after payment.</p></section>; };
const Changelog: React.FC = () => { const { data } = useApi<Rel[]>("/api/releases/public"); return <section className="wrap sec top narrow"><h1>Versions</h1>{data?.length === 0 && <p className="note">No version is published yet.</p>}{data?.map((r) => <article key={r.version}><h2>{r.version}</h2><p>{date(r.released_at)}</p><p className="pre">{r.notes}</p></article>)}</section>; };
const Requirements: React.FC = () => <section className="wrap sec top narrow"><h1>What you need</h1><dl className="facts"><dt>Computer</dt><dd>64-bit Windows 10 or 11, 4 GB memory, 1 GB free space, screen 1366 x 768 or larger</dd><dt>Receipts</dt><dd>80 mm or 58 mm printer that accepts ESC/POS, or any Windows printer through the print window</dd><dt>Labels</dt><dd>Label printer that accepts TSPL, or any Windows printer</dd><dt>Scanner</dt><dd>Any USB scanner that types like a keyboard and ends with Enter</dd><dt>Backup</dt><dd>A USB drive kept away from the computer</dd></dl><p className="note">We have not yet tested particular printer models. Try your own printer during the evaluation period before you buy.</p></section>;
const Support: React.FC = () => { const [f, setF] = useState({ email: "", subject: "", message: "" }), [st, setSt] = useState<string | null>(null), [ok, setOk] = useState(false); return <section className="wrap sec top narrow"><h1>Support</h1><p>Tell us what you were doing and what the screen said. Never send your password, PIN or recovery key.</p>{ok ? <p className="note ok" role="status">Received. We will answer by email.</p> : <form onSubmit={(e) => { e.preventDefault(); setSt(null); api("POST", "/api/support", f).then(() => setOk(true), (x) => setSt(x.message)); }}>{st && <p className="note bad" role="alert">{st}</p>}<label className="field"><span>Your email</span><input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></label><label className="field"><span>Subject</span><input required minLength={3} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></label><label className="field"><span>Message</span><textarea required minLength={10} rows={7} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></label><button className="btn">Send message</button></form>}</section>; };

export const Text: React.FC<{ body: string }> = ({ body }) => <>{body.split(/\n{2,}/).map((b, i) => { const ls = b.split("\n"), h = ls[0].startsWith("## ") ? ls.shift()!.slice(3) : null, li = ls.filter((x) => x.startsWith("- ")), p = ls.filter((x) => x && !x.startsWith("- ")); return <React.Fragment key={i}>{h && <h2>{h}</h2>}{p.length > 0 && <p>{p.join(" ")}</p>}{li.length > 0 && <ul>{li.map((x) => <li key={x}>{x.slice(2)}</li>)}</ul>}</React.Fragment>; })}</>;
const Policy: React.FC<{ slug: string }> = ({ slug }) => {
  const { lang } = useNav(), l = LEGAL[slug], { data: p, error } = useApi<{ version: string; approved_at: number | null; body_en: string; body_si: string }>(`/api/policies/${l.kind}`);
  return <section className="wrap sec top narrow"><h1>{L(lang, ...l.t)}</h1>{error && <p className="note bad" role="alert">{error}</p>}{p && (p.approved_at ? <p className="small">{L(lang, `Version ${p.version}, in force since ${date(p.approved_at)}`, `සංස්කරණය ${p.version}, ${date(p.approved_at)} සිට`)}</p> : <p className="note">{L(lang, "Draft for the owner's review. Not in force until approved.", "හිමිකරුගේ සමාලෝචනය සඳහා කෙටුම්පතකි. අනුමත වන තෙක් බලාත්මක නොවේ.")}</p>)}{p && <Text body={L(lang, p.body_en, p.body_si)} />}</section>;
};

function Body({ path }: { path: string }) {
  const { lang } = useNav();
  const seg = path.slice(1);
  if (path === "/") return <Home />;
  if (path === "/features") return <><section className="wrap sec top"><h1>{L(lang, "What it does", "එය කරන දේ")}</h1></section><section className="wrap sec">{FEATURES.map((f) => <div className={`feat ${f.img ? "" : "solo"}`} key={f.t[0]}><div><h2>{L(lang, ...f.t)}</h2><p>{L(lang, ...f.d)}</p></div>{f.img && <Shot name={f.img} alt={f.alt!} />}</div>)}</section></>;
  if (path === "/pricing") return <section className="wrap sec top"><h1>{L(lang, "One payment, yours to keep", "එක් වරක් ගෙවන්න")}</h1><Prices /></section>;
  if (path === "/demo") return <section className="wrap sec top"><h1>{L(lang, "Try the counter", "කවුන්ටරය අත්හදා බලන්න")}</h1><Till /><h2>{L(lang, "The real program", "ඇත්ත මෘදුකාංගය")}</h2><Shot name="products" alt="Product list with stock and prices" /><Shot name="setup" alt="Choosing the kind of shop during setup" /></section>;
  if (path === "/faq") return <section className="wrap sec top narrow"><h1>{L(lang, "Questions and answers", "ප්‍රශ්න සහ පිළිතුරු")}</h1>{FAQ.map((f) => <details key={f.q[0]}><summary>{L(lang, ...f.q)}</summary><p>{L(lang, ...f.a)}</p></details>)}</section>;
  if (path.startsWith("/business/")) return <Business slug={path.split("/")[2]} />;
  if (path === "/download") return <Download />;
  if (path === "/changelog") return <Changelog />;
  if (path === "/requirements") return <Requirements />;
  if (path === "/support") return <Support />;
  if (path === "/contact") return <section className="wrap sec top narrow"><h1>Contact</h1><p>TILLVORA POS is published by Harsh Apex Digital Solutions, Galle, Sri Lanka.</p><p>For questions, use the <a href="/support">support form</a>. The registered business address will be added here before sales open.</p></section>;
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
