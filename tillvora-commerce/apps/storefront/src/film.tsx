import React, { useEffect, useRef, useState } from "react";
import { L } from "./content";
import { A } from "./site";
import { useNav } from "./ui";

/** One sale from the first scan to the report, as a short film that repeats. Plays only while it is on the screen, can be paused, and stands still for people who asked for less movement. */
export const Film: React.FC = () => {
  const { lang } = useNav(), T = (e: string, s: string) => L(lang, e, s), box = useRef<HTMLDivElement>(null), tl = useRef<{ play: () => void; pause: () => void } | null>(null), [on, setOn] = useState<boolean | null>(null), held = useRef(false);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let gone = false, off = () => {};
    void import("gsap").then(({ gsap }) => {
      const el = box.current; if (gone || !el) return;
      const q = gsap.utils.selector(el), say = (n: number) => q(".film-say li").forEach((x, i) => x.classList.toggle("cur", i === n)), fmt = (n: number) => n.toFixed(2), count = (s: string, from: number, to: number, f: (n: number) => string) => { const o = { n: from }, e = q(s)[0]; return gsap.to(o, { n: to, duration: 0.7, ease: "power1.out", onStart: () => { o.n = from; }, onUpdate: () => { e.textContent = f(o.n); } }); };
      const ctx = gsap.context(() => {
        const t = gsap.timeline({ repeat: -1, repeatDelay: 0.6, paused: true, defaults: { ease: "power3.out", duration: 0.5 } });
        t.call(say, [0]).set(q(".f-tot b"), { textContent: "0.00" }).set(q(".f-left"), { textContent: "182.5 kg" })
          .fromTo(q(".film-app"), { opacity: 0, y: 24 }, { opacity: 1, y: 0 }, 0)
          .fromTo(q(".f-hand"), { left: "46%", top: "96%", opacity: 0 }, { left: "14%", top: "30%", opacity: 1, duration: 0.8 }, 0.3).to(q(".f-g1"), { scale: 0.93, duration: 0.12, yoyo: true, repeat: 1 }).fromTo(q(".f-r1"), { opacity: 0, x: -46 }, { opacity: 1, x: 0 }).add(count(".f-tot b", 0, 60, fmt), "<")
          .to(q(".f-hand"), { left: "34%", top: "30%", duration: 0.6 }).to(q(".f-g2"), { scale: 0.93, duration: 0.12, yoyo: true, repeat: 1 }).fromTo(q(".f-r2"), { opacity: 0, x: -46 }, { opacity: 1, x: 0 }).add(count(".f-tot b", 60, 301, fmt), "<")
          .call(say, [1], "+=0.3").to(q(".f-hand"), { left: "80%", top: "72%", duration: 0.7 }).fromTo(q(".f-note"), { opacity: 0, y: 40, rotate: 8 }, { opacity: 1, y: 0, rotate: 0 }, "-=0.2").fromTo(q(".f-chg"), { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, ease: "back.out(2)" }, "+=0.2")
          .call(say, [2], "+=0.4").to(q(".f-hand"), { opacity: 0, duration: 0.3 }).fromTo(q(".f-paper"), { yPercent: 104 }, { yPercent: 0, duration: 1.7, ease: "steps(26)" }, "<")
          .call(say, [3], "+=0.6").fromTo(q(".f-stock"), { opacity: 0, y: 26 }, { opacity: 1, y: 0 }).add(count(".f-left", 182.5, 182.25, (n) => `${Number(n.toFixed(2))} kg`), "+=0.2").fromTo(q(".f-bars i"), { scaleY: 0.05 }, { scaleY: 1, stagger: 0.07, duration: 0.6 }, "<").to({}, { duration: 2.2 }).to(q(".film-app, .f-stock, .film-slot"), { opacity: 0, duration: 0.4 }).set(q(".film-slot"), { opacity: 1 }).set(q(".f-paper"), { yPercent: 104 });
        tl.current = t; setOn(true);
        const see = new IntersectionObserver(([e]) => { if (e.isIntersecting && !held.current) t.play(); else t.pause(); }, { threshold: 0.35 }); see.observe(el);
        off = () => { see.disconnect(); };
      }, el);
      const more = off; off = () => { more(); ctx.revert(); };
    });
    return () => { gone = true; off(); };
  }, []);
  const toggle = () => { held.current = !held.current; if (held.current) tl.current?.pause(); else tl.current?.play(); setOn(!held.current); };
  return <div className="film" ref={box}>
    <ol className="film-say">{([["Tap or scan the goods", "භාණ්ඩ ඔබන්න, නැත්නම් scan කරන්න"], ["Take the money", "මුදල් ගන්න"], ["The bill prints", "බිල්පත මුද්‍රණය වෙනවා"], ["Stock and reports follow", "තොග සහ වාර්තා ඉබේම යාවත්කාලීන වෙනවා"]] as [string, string][]).map((x) => <li key={x[0]}>{T(...x)}</li>)}</ol>
    <div className="film-stage" aria-hidden="true">
      <div className="film-app"><div className="f-bar"><i /><i /><i /><span>TILLVORA POS</span></div>
        <div className="f-in"><div className="f-goods"><span className="f-g1">{T("White Samba Rice", "සුදු සම්බා සහල්")}<b>240.00</b></span><span className="f-g2">{T("Bath Soap", "නාන සබන්")}<b>120.50</b></span><span>{T("Red Dhal", "පරිප්පු")}<b>298.00</b></span><span>{T("White Sugar", "සුදු සීනි")}<b>245.00</b></span></div>
          <div className="f-bill"><p className="f-r1"><span>{T("White Samba Rice", "සුදු සම්බා සහල්")}<small>250 g</small></span><b>60.00</b></p><p className="f-r2"><span>{T("Bath Soap", "නාන සබන්")}<small>2 pcs</small></span><b>241.00</b></p>
            <div className="f-tot"><span>{T("TO PAY", "ගෙවිය යුතු")}</span><b>301.00</b></div><div className="f-pay"><span className="f-note">500.00</span><span className="f-chg">{T("Change", "ඉතිරි")} <b>199.00</b></span></div></div></div>
        <svg className="f-hand" width="30" height="30" viewBox="0 0 24 24"><path d="M5 2l14 11-6.500 1L9.500 21z" fill="#fff" stroke="#0b1220" strokeWidth="1.500" strokeLinejoin="round" /></svg></div>
      <div className="film-slot"><div className="receipt f-paper"><p className="c"><b>Sample Mini Market</b></p><hr /><b>{T("White Samba Rice", "සුදු සම්බා සහල්")}</b><p className="r"><span>250 g</span><span>60.00</span></p><b>{T("Bath Soap", "නාන සබන්")}</b><p className="r"><span>2 pcs</span><span>241.00</span></p><hr /><p className="r big"><b>{T("TOTAL", "එකතුව")}</b><b>301.00</b></p><p className="r"><span>{T("Cash", "මුදල්")}</span><span>500.00</span></p><p className="r"><span>{T("Change", "ඉතිරි")}</span><span>199.00</span></p></div></div>
      <div className="f-stock"><span>{T("White Samba Rice left", "ඉතිරි සුදු සම්බා සහල්")}<b className="f-left">182.25 kg</b></span><div className="f-bars">{[38, 52, 46, 64, 58, 80, 92].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</div></div>
    </div>
    <p className="acts"><A to="/demo" className="btn">{T("Do it yourself in the live demo", "Demo එකේ ඔබම කරලා බලන්න")}</A>{on !== null && <button type="button" className="btn ghost" onClick={toggle}>{on ? T("Pause", "නවත්වන්න") : T("Play", "ධාවනය")}</button>}</p>
  </div>;
};
