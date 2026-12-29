import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BarChart3, ChevronLeft, Languages, Moon, Package, ShoppingCart, Sun } from "lucide-react";
import { useApp, type Screen } from "@/store";
import { t } from "@/i18n";
import { Pos } from "@/screens/Pos";
import { Inventory } from "@/screens/Inventory";
import { Reports } from "@/screens/Reports";
import { config } from "./ipc";
import "./demo.css";

const root = document.getElementById("root")!, si = root.dataset.lang === "si";
const NAV: [Screen, string, React.ElementType, React.ElementType][] = [["pos", "Billing", ShoppingCart, Pos], ["inventory", "Products & stock", Package, Inventory], ["reports", "Reports", BarChart3, Reports]];
useApp.getState().set({ lang: si ? "si" : "en" });
useApp.getState().setConfig(config());

/** The program's own window, with three of its screens. */
const Demo: React.FC = () => {
  const s = useApp(), T = (e: string, x: string) => (s.lang === "si" ? x : e), [seen, setSeen] = useState(false), V = NAV.find((n) => n[0] === s.screen)![3];
  useEffect(() => { document.documentElement.lang = s.lang; }, [s.lang]);
  useEffect(() => { document.getElementById("wait")?.remove(); const h = setTimeout(() => setSeen(true), 9000), gone = () => setSeen(true); addEventListener("pointerdown", gone, { once: true }); addEventListener("keydown", gone, { once: true }); return () => clearTimeout(h); }, []);
  const icon = "p-1.5 rounded text-slate-300 hover:text-white hover:bg-navy-800 flex items-center gap-1 text-xs";
  return <div className="shell">
    <header className="h-12 shrink-0 px-3 bg-navy-950 text-white flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 text-sm min-w-0"><a href={s.lang === "si" ? "/si" : "/"} aria-label={T("Back to the website", "වෙබ් අඩවියට")} className={icon}><ChevronLeft className="w-5 h-5" /></a><img src="/logo.png" alt="" className="w-7 h-7" /><h1 className="font-bold tracking-wide">TILLVORA</h1><span className="text-slate-300 truncate wide">{s.config!.business.store_name}</span></div>
      <div className="flex items-center gap-1 shrink-0">
        <button type="button" className={icon} onClick={() => s.set({ lang: s.lang === "en" ? "si" : "en" })}><Languages className="w-4 h-4" />{s.lang === "en" ? "සිංහල" : "English"}</button>
        <button type="button" className={icon} aria-label={T("Light or dark", "ලා හෝ අඳුරු")} onClick={() => s.set({ theme: s.theme === "light" ? "dark" : "light" })}>{s.theme === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}</button>
        <a href={s.lang === "si" ? "/si/pricing" : "/pricing"} className="btn btn-primary !py-1.5">{T("See prices", "මිල බලන්න")}</a>
      </div>
    </header>
    <p className="label" data-testid="demo-label">{T("Interactive demo · Sample data · Changes aren’t saved.", "අත්හදා බලන demo එක · උදාහරණ දත්ත · වෙනස්කම් සුරැකෙන්නේ නැත.")}</p>
    <div className="flex-1 flex min-h-0 frame">
      <nav aria-label="Main" className="side w-44 shrink-0 bg-navy-900 p-2 space-y-0.5">{NAV.map(([id, l, I]) => <button key={id} type="button" aria-current={s.screen === id ? "page" : undefined} onClick={() => s.go(id)} className={`nav ${s.screen === id ? "!bg-blue-600 !text-white" : ""}`}><I className="w-4 h-4 shrink-0" />{t(l)}</button>)}</nav>
      <main className="flex-1 min-w-0 min-h-0" data-screen={s.screen} key={s.screen}><V /></main>
    </div>
    {!seen && s.screen === "pos" && <p className="hint" role="status">{T("Tap a product, type the cash you received, then press Preview bill.", "භාණ්ඩයක් ඔබන්න, ලැබුණු මුදල ලියන්න, ඊට පස්සේ බිල්පත බලන්න ඔබන්න.")}</p>}
    <div aria-live="polite" className="toasts">{s.toasts.map((x) => <div key={x.id} role={x.bad ? "alert" : "status"} className={`rounded px-4 py-2.5 text-xs font-medium shadow-lg text-white ${x.bad ? "bg-rose-700" : "bg-slate-900"}`}>{x.text}</div>)}</div>
  </div>;
};
createRoot(root).render(<Demo />);
