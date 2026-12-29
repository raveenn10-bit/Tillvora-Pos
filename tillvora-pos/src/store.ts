import { create } from "zustand";
import { call, type Row } from "@/lib/ipc";
import { demo } from "@/lib/edition";
import { setLang, type Lang } from "@/i18n";

export type Screen = "pos" | "sales" | "documents" | "inventory" | "services" | "purchases" | "customers" | "suppliers" | "shifts" | "repairs" | "dashboard" | "reports" | "printing" | "backup" | "settings";
interface Toast { id: number; text: string; bad?: boolean }
interface State {
  boot: Row | null; config: Row | null; screen: Screen; lang: Lang; theme: "light" | "dark"; full: boolean; size: number; toasts: Toast[];
  revising: Row | null; quoteToBill: Row | null;
  loadBoot: () => Promise<void>; loadConfig: () => Promise<void>; setConfig: (c: Row) => void; signOut: () => void;
  go: (s: Screen) => void; set: (p: Partial<State>) => void; toast: (text: string, bad?: boolean) => void;
  can: (p: string) => boolean; has: (f: string) => boolean; /** A function made for this customer; see docs/CUSTOM_FUNCTIONS.md */ custom: (f: string) => boolean;
}
let n = 0;
export const SIZES = [0.9, 1, 1.12, 1.25];
const savedSize = () => { let v = 1; if (!demo) try { v = Number(localStorage.getItem("tillvora-size")) || 1; } catch { /* the size is only a convenience */ } document.documentElement.style.setProperty("--ui", String(v)); return v; };
export const useApp = create<State>((set, get) => ({
  boot: null, config: null, screen: "pos", lang: "en", theme: "light", full: false, size: savedSize(), toasts: [], revising: null, quoteToBill: null,
  loadBoot: async () => {
    const boot = await call("boot");
    if (boot.language) { setLang(boot.language); set({ lang: boot.language }); }
    const theme = boot.theme === "dark" ? "dark" : "light";
    document.documentElement.classList.toggle("dark", theme === "dark");
    set({ boot, theme });
    if (boot.signed_in) await get().loadConfig();
  },
  loadConfig: async () => get().setConfig(await call("config")),
  setConfig: (config) => {
    const s = get();
    const first = !s.config;
    set({ config });
    if (first) set({ screen: (config.session.permissions as string[]).includes("pos.bill") ? "pos" : s.can("inventory.view") ? "inventory" : "dashboard" });
  },
  signOut: () => set({ config: null, revising: null, quoteToBill: null, full: false }),
  go: (screen) => set({ screen }),
  set: (p) => { if (p.size) { document.documentElement.style.setProperty("--ui", String(p.size)); if (!demo) try { localStorage.setItem("tillvora-size", String(p.size)); } catch { /* kept for this session only */ } } if (p.lang) setLang(p.lang); if (p.theme) document.documentElement.classList.toggle("dark", p.theme === "dark"); set(p); },
  toast: (text, bad) => {
    const id = ++n;
    set({ toasts: [...get().toasts.slice(-3), { id, text, bad }] });
    setTimeout(() => set({ toasts: get().toasts.filter((t) => t.id !== id) }), bad ? 7000 : 3500);
  },
  can: (p) => !!get().config?.session.permissions.includes(p),
  custom: (f) => !!get().config?.custom?.includes(f),
  has: (f) => !!get().config?.features.includes(f),
}));
