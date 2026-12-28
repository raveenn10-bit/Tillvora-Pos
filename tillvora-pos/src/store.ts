import { create } from "zustand";
import { call, type Row } from "@/lib/ipc";
import { setLang, type Lang } from "@/i18n";

export type Screen = "pos" | "sales" | "documents" | "inventory" | "services" | "purchases" | "customers" | "suppliers" | "shifts" | "repairs" | "dashboard" | "reports" | "printing" | "backup" | "settings";
interface Toast { id: number; text: string; bad?: boolean }
interface State {
  boot: Row | null; config: Row | null; screen: Screen; lang: Lang; theme: "light" | "dark"; full: boolean; toasts: Toast[];
  revising: Row | null; quoteToBill: Row | null;
  loadBoot: () => Promise<void>; loadConfig: () => Promise<void>; setConfig: (c: Row) => void; signOut: () => void;
  go: (s: Screen) => void; set: (p: Partial<State>) => void; toast: (text: string, bad?: boolean) => void;
  can: (p: string) => boolean; has: (f: string) => boolean;
}
let n = 0;
export const useApp = create<State>((set, get) => ({
  boot: null, config: null, screen: "pos", lang: "en", theme: "light", full: false, toasts: [], revising: null, quoteToBill: null,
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
  set: (p) => { if (p.lang) setLang(p.lang); if (p.theme) document.documentElement.classList.toggle("dark", p.theme === "dark"); set(p); },
  toast: (text, bad) => {
    const id = ++n;
    set({ toasts: [...get().toasts.slice(-3), { id, text, bad }] });
    setTimeout(() => set({ toasts: get().toasts.filter((t) => t.id !== id) }), bad ? 7000 : 3500);
  },
  can: (p) => !!get().config?.session.permissions.includes(p),
  has: (f) => !!get().config?.features.includes(f),
}));
