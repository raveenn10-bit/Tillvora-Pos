import React, { useRef, useState } from "react";
import { BUSINESSES, L } from "./content";
import { money } from "./api";
import { I, useNav } from "./ui";
export const shopIcon: Record<string, string> = { grocery: "shop-grocery", "food-city": "shop-supermarket", hardware: "shop-hardware", paint: "shop-paint", books: "shop-printing", pharmacy: "shop-pharmacy", electronics: "shop-electronics", wholesale: "shop-wholesale", fashion: "shop-fashion", "spare-parts": "shop-spare-parts" };

/** Cents and thousandths, whole numbers only, as in the program. */
export const bill = (rows: { p: number; q: number }[], pct: number) => { const sub = rows.reduce((a, r) => a + Math.round((r.p * Math.round(r.q * 1000)) / 1000), 0), off = Math.round((sub * pct) / 100); return { sub, off, total: sub - off }; };
type Pay = "cash" | "card" | "credit";
/** A working miniature of the counter. Invented goods and prices, kept only in this page's memory: nothing is sent anywhere. */
export const Till: React.FC<{ initial?: string; fixed?: boolean }> = ({ initial = "grocery", fixed }) => {
  const { lang } = useNav();
  const [slug, setSlug] = useState(initial), biz = BUSINESSES.find((b) => b.slug === slug)!;
  const start = () => ({ 0: biz.items[0].step } as Record<number, number>);
  const [cart, setCart] = useState<Record<number, number>>(start), [find, setFind] = useState(""), [pct, setPct] = useState(0), [pay, setPay] = useState<Pay>("cash"), [given, setGiven] = useState(""), [done, setDone] = useState(false), out = useRef<HTMLDivElement>(null);
  const rows = Object.entries(cart).filter(([, q]) => q > 0).map(([i, q]) => ({ i: Number(i), q, ...biz.items[Number(i)] })), b = bill(rows, pct);
  const cash = Math.round((Number(given.replace(/,/g, "")) || 0) * 100), short = pay === "cash" && cash < b.total;
  const reset = (s = slug) => { const x = BUSINESSES.find((y) => y.slug === s)!; setSlug(s); setCart({ 0: x.items[0].step }); setFind(""); setPct(0); setPay("cash"); setGiven(""); setDone(false); };
  const add = (i: number, d: number) => { if (done) { setDone(false); setGiven(""); } setCart((c) => ({ ...c, [i]: Math.max(0, Math.round(((c[i] ?? 0) + d) * 1000) / 1000) })); };
  const notes = [...new Set([b.total, ...[50000, 100000, 200000, 500000].map((n) => Math.ceil(b.total / n) * n)])].filter((n) => n > 0).sort((x, y) => x - y).slice(0, 4);
  const seen = biz.items.map((it, i) => ({ ...it, i })).filter((it) => it.n.toLowerCase().includes(find.trim().toLowerCase()));
  const T = (e: string, s: string) => L(lang, e, s);
  return <div className="till" data-paid={done}>
    <div className="till-bar"><b>{T("Demonstration", "ආදර්ශනය")}</b><span>{T("Sample goods and prices. Nothing is saved or charged.", "උදාහරණ භාණ්ඩ සහ මිල. කිසිවක් සුරැකෙන්නේ හෝ අය වන්නේ නැත.")}</span><button type="button" onClick={() => reset()}>{T("Reset", "මුල සිට")}</button></div>
    {!fixed && <div className="chips" role="group" aria-label={T("Kind of shop", "කඩ වර්ගය")}>{BUSINESSES.map((x) => <button type="button" key={x.slug} aria-pressed={x.slug === slug} onClick={() => reset(x.slug)}><I n={shopIcon[x.slug]} s={22} />{L(lang, x.en, x.si)}</button>)}</div>}
    <div className="till-in">
      <div className="till-goods"><label className="field"><span>{T("Find a product", "භාණ්ඩයක් සොයන්න")}</span><input type="search" value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && seen[0]) { add(seen[0].i, seen[0].step); setFind(""); } }} placeholder={T("Type a name, then Enter", "නම ලියා Enter ඔබන්න")} /></label>
        <ul className="goods">{seen.map((it) => <li key={it.n}><button type="button" onClick={() => add(it.i, it.step)}><b><span className="vh">{T("Add", "එක් කරන්න")} </span>{it.n}</b><span>{money(it.p)} / {it.u}</span></button></li>)}{!seen.length && <li className="none">{T("No product with that name.", "එම නමින් භාණ්ඩයක් නැත.")}</li>}</ul></div>
      <div className="till-cart"><h3>{T("Bill", "බිල්පත")}</h3>{!rows.length && <p className="none">{T("Press a product to start.", "ආරම්භ කිරීමට භාණ්ඩයක් ඔබන්න.")}</p>}
        <ul>{rows.map((r) => <li key={r.i}><span><b>{r.n}</b><small>{money(r.p)} / {r.u}</small></span><span className="step"><button type="button" aria-label={`Less ${r.n}`} onClick={() => add(r.i, -r.step)}>&#8722;</button><output>{r.q} {r.u}</output><button type="button" aria-label={`More ${r.n}`} onClick={() => add(r.i, r.step)}>+</button></span><span className="amt">{money(Math.round(r.p * r.q))}</span></li>)}</ul>
        <div className="till-set"><label>{T("Discount", "වට්ටම")}<select value={pct} onChange={(e) => { setPct(Number(e.target.value)); setDone(false); }}>{[0, 5, 10].map((x) => <option key={x} value={x}>{x}%</option>)}</select></label>
          <div className="seg3" role="group" aria-label={T("Payment", "ගෙවීම")}>{([["cash", "Cash", "මුදල්"], ["card", "Card", "කාඩ්"], ["credit", "Credit", "ණය"]] as [Pay, string, string][]).map(([k, e, s]) => <button type="button" key={k} aria-pressed={pay === k} onClick={() => { setPay(k); setDone(false); }}>{T(e, s)}</button>)}</div></div>
        <p className="due"><span>{T("To pay (LKR)", "ගෙවිය යුතු (රු.)")}</span><b data-testid="demo-total">{money(b.total)}</b></p>
        {pay === "cash" && <div className="cash"><label className="field"><span>{T("Cash given", "ලැබුණු මුදල")}</span><input inputMode="decimal" value={given} onChange={(e) => { setGiven(e.target.value.replace(/[^\d.,]/g, "")); setDone(false); }} /></label><div className="notes">{notes.map((n) => <button type="button" key={n} onClick={() => { setGiven((n / 100).toFixed(2)); setDone(false); }}>{n === b.total ? T("Exact", "හරියටම") : (n / 100).toLocaleString("en-US")}</button>)}</div></div>}
        {pay === "card" && <p className="hint">{T("The program records a card payment. Your bank's machine takes the card.", "මෘදුකාංගය කාඩ් ගෙවීම සටහන් කරයි. කාඩ් එක ගන්නේ බැංකුවේ යන්ත්‍රයයි.")}</p>}
        {pay === "credit" && <p className="hint">{T("Goes on the account of a sample customer, Perera Builders.", "උදාහරණ පාරිභෝගිකයෙකු වන Perera Builders ගිණුමට එක් වේ.")}</p>}
        <button type="button" className="btn" disabled={!b.total || short} onClick={() => { setDone(true); if (innerWidth < 1000) setTimeout(() => out.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60); }}>{T("Save and print", "සුරැක මුද්‍රණය කරන්න")}</button></div>
      <div className="slot" ref={out}><div className="receipt" key={done ? "p" : "e"} aria-live="polite">
        <p className="c"><b>{T("YOUR SHOP", "ඔබේ කඩය")}</b><br />{T("Demonstration receipt", "ආදර්ශන රිසිට්පත")}</p><hr />
        {rows.map((r) => <div key={r.i}><b>{r.n}</b><p className="r"><span>{r.q} {r.u} x {money(r.p)}</span><span>{money(Math.round(r.p * r.q))}</span></p></div>)}
        {!rows.length && <p>{T("No goods yet.", "තවම භාණ්ඩ නැත.")}</p>}<hr />{b.off > 0 && <><p className="r"><span>{T("Subtotal", "එකතුව")}</span><span>{money(b.sub)}</span></p><p className="r"><span>{T("Discount", "වට්ටම")} {pct}%</span><span>&#8722;{money(b.off)}</span></p></>}<p className="r big"><b>{T("TOTAL", "මුළු එකතුව")}</b><b>{money(b.total)}</b></p>
        {done && <>{pay === "cash" ? <><p className="r"><span>{T("Cash", "මුදල්")}</span><span>{money(cash)}</span></p><p className="r"><b>{T("Change", "ඉතිරි")}</b><b data-testid="demo-change">{money(cash - b.total)}</b></p></> : <p className="r"><span>{pay === "card" ? T("Card", "කාඩ්") : T("On account", "ණයට")}</span><span>{money(b.total)}</span></p>}<hr /><p className="c">ස්තූතියි! නැවත පැමිණෙන්න.<br />Thank you. Come again!</p></>}</div>
        {done && <button type="button" className="btn alt" onClick={() => reset()}>{T("New bill", "අලුත් බිල්පතක්")}</button>}</div>
    </div></div>;
};
