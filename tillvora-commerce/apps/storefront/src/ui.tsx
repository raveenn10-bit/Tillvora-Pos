import React, { useEffect, useRef, useState } from "react";
import { ICONS } from "./icons";
import { L, type Lang } from "./content";
export const NavCtx = React.createContext<{ lang: Lang; path: string }>({ lang: "en", path: "/" });
export const useNav = () => React.useContext(NavCtx);

export const I: React.FC<{ n: string; s?: number }> = ({ n, s = 28 }) => <svg className="ic" viewBox="7 7 34 34" width={s} height={s} fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[n] ?? "" }} />;
/** A picture in several sizes. The box keeps its shape before the file arrives, so nothing jumps. */
export const Pic: React.FC<{ name: string; ws: number[]; w: number; h: number; alt: string; sizes: string; eager?: boolean; className?: string }> = ({ name, ws, w, h, alt, sizes, eager, className }) => <img className={className} src={`/img/${name}-${ws[Math.min(1, ws.length - 1)]}.webp`} srcSet={ws.map((x) => `/img/${name}-${x}.webp ${x}w`).join(", ")} sizes={sizes} width={w} height={h} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" />;

/** A real screen of the program in a window. Press it to see it large. */
export const Shot: React.FC<{ name: string; alt: string; sizes?: string; title?: string; crop?: boolean }> = ({ name, alt, sizes = "(max-width: 900px) 94vw, 800px", title = "TILLVORA POS", crop }) => {
  const { lang } = useNav(), ref = useRef<HTMLDialogElement>(null), [big, setBig] = useState(false);
  return <figure className="win"><button type="button" className="win-b" aria-label={L(lang, `Enlarge: ${alt}`, `විශාල කරන්න: ${alt}`)} onClick={() => { setBig(true); ref.current?.showModal(); }}><span className="win-t" aria-hidden="true"><span>{title}</span><i>&#8211;</i><i>&#9633;</i><i>&#215;</i></span><Pic name={`app-${name}${crop ? "-c" : ""}`} ws={crop ? [480, 960] : [720, 1366, 2048]} w={crop ? 900 : 1366} h={crop ? 600 : 768} alt={alt} sizes={sizes} /></button>
    <dialog ref={ref} className="zoom" aria-label={alt} onClick={(e) => { if (e.target === e.currentTarget) ref.current?.close(); }}><button type="button" className="btn alt" onClick={() => ref.current?.close()}>{L(lang, "Close", "වසන්න")}</button>{big && <div className="zoom-in"><img src={`/img/app-${name}-2048.webp`} width="2048" height="1152" alt={alt} /></div>}</dialog></figure>;
};

/** The payment company's own mark, as they supply it, on the white it was made for. */
export const PaidBy: React.FC = () => <img className="paidby" src="/img/payable.png" width="230" height="72" loading="lazy" alt="Powered by Payable. Mastercard SecureCode, Verified by Visa, American Express SafeKey" />;
/** Movement is added only in the browser, only below the first screen, and never for people who asked for less of it. */
export const useMotion = (ref: React.RefObject<HTMLElement | null>, key = "") => {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let off = () => {}, gone = false;
    void Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(([{ gsap }, { ScrollTrigger }]) => {
      if (gone || !ref.current) return;
      gsap.registerPlugin(ScrollTrigger);
      const x = gsap.context(() => {
        const below = gsap.utils.toArray<HTMLElement>("[data-r], .sec h2, .sec .head2 p, .win, .plans > *, .versus, .three.how li, details, .help aside, .printer").filter((e) => e.getBoundingClientRect().top > innerHeight);
        gsap.set(below, { opacity: 0, y: 34 });
        ScrollTrigger.batch(below, { start: "top 90%", once: true, onEnter: (b) => gsap.to(b, { opacity: 1, y: 0, duration: 0.75, stagger: 0.08, ease: "power3.out", clearProps: "transform,opacity" }) });
        if (document.querySelector(".hx-art") && innerWidth > 1100) gsap.to(".hx-art .hx-pic", { yPercent: 6, ease: "none", scrollTrigger: { trigger: ".hx", start: "top top", end: "bottom top", scrub: 0.4 } });
        // Cards lean a little towards the pointer
        if (matchMedia("(hover: hover) and (pointer: fine)").matches) gsap.utils.toArray<HTMLElement>(".shops a").forEach((e) => { const rx = gsap.quickTo(e, "rotationX", { duration: 0.4 }), ry = gsap.quickTo(e, "rotationY", { duration: 0.4 }); gsap.set(e, { transformPerspective: 900 }); e.onpointermove = (p) => { const b = e.getBoundingClientRect(); rx(((p.clientY - b.top) / b.height - 0.5) * -7); ry(((p.clientX - b.left) / b.width - 0.5) * 7); }; e.onpointerleave = () => { rx(0); ry(0); }; });
        gsap.utils.toArray<HTMLElement>("[data-print]").forEach((e) => ScrollTrigger.create({ trigger: e, start: "top 65%", once: true, onEnter: () => e.dispatchEvent(new Event("feed")) }));
      }, ref);
      off = () => x.revert();
    });
    return () => { gone = true; off(); };
  }, [ref, key]);
};
