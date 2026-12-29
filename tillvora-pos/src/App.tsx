import React, { useEffect, useState } from "react";
import { BarChart3, FileText, HardDrive, ALargeSmall, Languages, LayoutDashboard, Lock, LogOut, Maximize2, Moon, Package, Printer, ReceiptText, Settings2, ShoppingCart, Sun, Truck, UserRound, Users, Wallet, Wrench } from "lucide-react";
import { SIZES, useApp, type Screen } from "@/store";
import { available, call, openDownload, setAuthHandler } from "@/lib/ipc";
import { t } from "@/i18n";
import { ApprovalHost, Note } from "@/ui";
import { Setup, Login } from "@/screens/Entry";
import { Pos } from "@/screens/Pos";
import { Sales } from "@/screens/Sales";
import { Documents, Repairs } from "@/screens/Documents";
import { Inventory, Services } from "@/screens/Inventory";
import { Purchases } from "@/screens/Purchases";
import { Parties } from "@/screens/Parties";
import { Shifts } from "@/screens/Shifts";
import { Dashboard, Reports } from "@/screens/Reports";
import { PrintDesign } from "@/screens/PrintDesign";
import { Backup } from "@/screens/Backup";
import { Settings } from "@/screens/Settings";

const NAV: { id: Screen; label: string; icon: React.ElementType; any: string[]; feature?: string[] }[] = [
  { id: "pos", label: "Billing", icon: ShoppingCart, any: ["pos.bill"] },
  { id: "sales", label: "Invoices", icon: ReceiptText, any: ["sales.view"] },
  { id: "documents", label: "Quotes & delivery", icon: FileText, any: ["quotes.manage"], feature: ["quotations", "delivery_notes"] },
  { id: "inventory", label: "Products & stock", icon: Package, any: ["inventory.view", "inventory.manage"] },
  { id: "services", label: "Services & rates", icon: Printer, any: ["inventory.manage"], feature: ["service_billing"] },
  { id: "purchases", label: "Purchases", icon: Truck, any: ["purchases.manage"] },
  { id: "customers", label: "Customers", icon: Users, any: ["customers.view", "customers.manage"] },
  { id: "suppliers", label: "Suppliers", icon: UserRound, any: ["suppliers.manage"] },
  { id: "shifts", label: "Shift & cash", icon: Wallet, any: ["shift.manage"] },
  { id: "repairs", label: "Repairs", icon: Wrench, any: ["repairs.manage"], feature: ["repair_jobs"] },
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, any: ["reports.financial"] },
  { id: "reports", label: "Reports", icon: BarChart3, any: ["reports.financial"] },
  { id: "printing", label: "Print design", icon: Printer, any: ["settings.manage", "inventory.manage"] },
  { id: "backup", label: "Backup", icon: HardDrive, any: ["backup.manage"] },
  { id: "settings", label: "Settings", icon: Settings2, any: ["settings.manage", "users.manage"] },
];

const Toasts: React.FC = () => {
  const list = useApp((s) => s.toasts);
  return <div aria-live="polite" className="fixed bottom-16 left-48 z-50 space-y-2 pointer-events-none">{list.map((x) => <div key={x.id} role={x.bad ? "alert" : "status"} className={`rounded px-4 py-2.5 text-xs font-medium shadow-lg text-white max-w-xl ${x.bad ? "bg-rose-700" : "bg-slate-900 dark:bg-slate-700"}`}>{x.text}</div>)}</div>;
};

/** A newer version on the website: told once when the program starts, and again every six hours while it stays open. */
const Update: React.FC = () => {
  const [u, setU] = useState<{ version: string; notes: string } | null>(null);
  useEffect(() => {
    let later = "";
    const look = () => call<{ available: boolean; version: string; notes: string }>("update_check").then((r) => { if (r.available && r.version !== later) setU(r); }, () => {});
    void look(); const timer = setInterval(look, 6 * 3600_000);
    const close = (e: Event) => { later = (e as CustomEvent<string>).detail; };
    addEventListener("update-later", close);
    return () => { clearInterval(timer); removeEventListener("update-later", close); };
  }, []);
  if (!u) return null;
  return (
    <div role="status" className="fixed right-4 bottom-20 z-50 w-80 rounded-lg border border-slate-300 bg-white text-slate-900 shadow-xl p-4 text-sm">
      <b>{t("A new version is ready")}: {u.version}</b>
      <p className="mt-1 text-xs whitespace-pre-line max-h-32 overflow-auto">{u.notes}</p>
      <p className="mt-2 text-xs">{t("Your data stays. Finish your bills, make a backup, then install it.")}</p>
      <div className="mt-3 flex gap-2">
        <button type="button" className="rounded bg-blue-600 text-white px-3 py-1.5 text-xs font-semibold" onClick={() => void openDownload()}>{t("Download")}</button>
        <button type="button" className="rounded border border-slate-300 px-3 py-1.5 text-xs" onClick={() => { dispatchEvent(new CustomEvent("update-later", { detail: u.version })); setU(null); }}>{t("Later")}</button>
      </div>
    </div>
  );
};

export const App: React.FC = () => {
  const s = useApp();
  const [fail, setFail] = useState<string | null>(null);
  useEffect(() => {
    setAuthHandler(() => useApp.getState().signOut());
    s.loadBoot().catch((e) => setFail(e.message));
    // Notices an inactivity lock even when nobody touches the keyboard
    const timer = setInterval(() => { if (useApp.getState().config) call("session").catch(() => {}); }, 30_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!available()) return <Center><Note kind="warn">TILLVORA POS runs as a Windows application. Nothing can be billed from a web browser.</Note></Center>;
  if (fail) return <Center><Note kind="bad">{fail}</Note></Center>;
  if (!s.boot) return <Center>…</Center>;
  if (!s.boot.initialized) return <><Setup /><Toasts /></>;
  if (!s.config) return <><Login /><Toasts /></>;
  const nav = NAV.filter((n) => n.any.some(s.can) && (!n.feature || n.feature.some(s.has)));
  const V: Record<Screen, React.ReactNode> = {
    pos: <Pos />, sales: <Sales />, documents: <Documents />, inventory: <Inventory />, services: <Services />, purchases: <Purchases />, customers: <Parties key="c" kind="customer" />, suppliers: <Parties key="s" kind="supplier" />,
    shifts: <Shifts />, repairs: <Repairs />, dashboard: <Dashboard />, reports: <Reports />, printing: <PrintDesign />, backup: <Backup />, settings: <Settings />,
  };
  const icon = "p-1.5 rounded text-slate-300 hover:text-white hover:bg-navy-800 flex items-center gap-1 text-xs";
  return (
    <div className="h-screen flex flex-col">
      <Update />
      {!s.full && (
        <header className="h-12 shrink-0 px-3 bg-navy-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm min-w-0"><img src="/branding/tillvora-icon.png" alt="" className="w-7 h-7" /><b className="tracking-wide">TILLVORA</b><span className="text-slate-300 truncate">{s.config.business.store_name}</span>{!!s.config.business.is_demo && <span className="rounded bg-amber-400 text-slate-900 px-1.5 text-tiny font-semibold">Demo data</span>}</div>
          <div className="flex items-center gap-1">
            <span className="text-xs text-slate-300 mr-2">{s.config.session.full_name}</span>
            <button type="button" className={icon} onClick={() => s.set({ lang: s.lang === "en" ? "si" : "en" })}><Languages className="w-4 h-4" />{s.lang === "en" ? "සිංහල" : "English"}</button>
            <button type="button" className={icon} title={t("Text size")} aria-label="Text size" onClick={() => s.set({ size: SIZES[(SIZES.indexOf(s.size) + 1) % SIZES.length] })}><ALargeSmall className="w-5 h-5" />{Math.round(s.size * 100)}%</button>
            <button type="button" className={icon} aria-label="Light or dark" onClick={() => s.set({ theme: s.theme === "light" ? "dark" : "light" })}>{s.theme === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}</button>
            <button type="button" className={icon} aria-label="Full-screen billing" onClick={() => s.set({ full: true, screen: "pos" })}><Maximize2 className="w-4 h-4" /></button>
            <button type="button" className={icon} onClick={() => call("lock").then(s.signOut)}><Lock className="w-4 h-4" />{t("Lock")}</button>
            <button type="button" className={icon} aria-label={t("Sign out")} onClick={() => call("logout").then(s.signOut)}><LogOut className="w-4 h-4" /></button>
          </div>
        </header>
      )}
      <div className="flex-1 flex min-h-0">
        {!s.full && <nav aria-label="Main" className="w-44 shrink-0 bg-navy-900 p-2 space-y-0.5 overflow-y-auto">{nav.map((n) => <button key={n.id} type="button" aria-current={s.screen === n.id ? "page" : undefined} onClick={() => s.go(n.id)} className={`nav ${s.screen === n.id ? "!bg-blue-600 !text-white" : ""}`}><n.icon className="w-4 h-4 shrink-0" />{t(n.label)}</button>)}</nav>}
        <main className="flex-1 min-w-0">{V[s.screen]}</main>
      </div>
      {s.full && <button type="button" onClick={() => s.set({ full: false })} className="fixed top-2 right-2 z-30 btn btn-plain !py-1">Exit full screen</button>}
      <ApprovalHost /><Toasts />
    </div>
  );
};
const Center: React.FC<{ children: React.ReactNode }> = ({ children }) => <div className="h-screen flex items-center justify-center p-6">{children}</div>;
