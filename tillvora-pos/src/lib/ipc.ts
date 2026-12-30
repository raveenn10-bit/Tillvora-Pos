import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export class AppError extends Error {
  constructor(public code: string, message: string, public permission?: string) {
    super(message);
  }
}
export const inTauri = () => "__TAURI_INTERNALS__" in window;
const bridge = import.meta.env.DEV ? import.meta.env.VITE_DEV_BRIDGE : undefined;
export const available = () => inTauri() || !!bridge;

let onAuth: () => void = () => {};
export const setAuthHandler = (f: () => void) => { onAuth = f; };

/** Every screen talks to the engine through here. There is no simulated data path. */
export async function call<T = Row>(cmd: string, args: Row = {}): Promise<T> {
  try {
    if (inTauri()) return await invoke<T>("core_invoke", { cmd, args });
    if (!bridge) throw new AppError("NO_ENGINE", "Open this in the TILLVORA POS application.");
    const r = await (await fetch(`${bridge}/${cmd}`, { method: "POST", body: JSON.stringify(args) })).json();
    if (r.err) throw r.err;
    return r.ok as T;
  } catch (e) {
    const x = e as { code?: string; message?: string; permission?: string };
    const err = e instanceof AppError ? e : new AppError(x.code ?? "UNKNOWN", x.message ?? String(e), x.permission ?? undefined);
    if (err.code === "AUTH" && !["login", "recover", "approve", "backup_restore", "boot"].includes(cmd)) onAuth();
    throw err;
  }
}

/** Opens WhatsApp with a message ready to send. Sri Lankan numbers such as 077 123 4567 become 94771234567. */
export async function whatsapp(phone: string, text: string): Promise<void> {
  const d = phone.replace(/\D/g, ""), to = d.startsWith("0") ? `94${d.slice(1)}` : d.length === 9 ? `94${d}` : d;
  if (to.length < 10 || to.length > 15) throw new AppError("VALIDATION", "Check the phone number");
  const body = encodeURIComponent(text);
  if (inTauri()) { try { await invoke("open_whatsapp", { phone: to, text: body }); } catch (e) { throw new AppError("WHATSAPP", (e as { message?: string }).message ?? String(e)); } }
  else window.open(`https://wa.me/${to}?text=${body}`, "_blank");
}
export async function pickFile(name: string, extensions: string[]): Promise<string | null> {
  if (inTauri()) return (await open({ multiple: false, directory: false, filters: [{ name, extensions }] })) as string | null;
  return window.prompt(`Path to ${name}`);
}
export async function pickFolder(): Promise<string | null> {
  if (inTauri()) return (await open({ directory: true, multiple: false })) as string | null;
  return window.prompt("Folder path");
}
/** undefined: the user cancelled. null: no dialog here, use the store's Reports folder. */
export async function pickSave(name: string): Promise<string | null | undefined> {
  if (!inTauri()) return null;
  const ext = name.split(".").pop()!;
  return (await save({ defaultPath: name, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] })) ?? undefined;
}
export function readFile(f: File): Promise<string> {
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] ?? "");
    r.onerror = () => no(r.error);
    r.readAsDataURL(f);
  });
}

export async function openDownload(prices = false) {
  if (inTauri()) await invoke("open_download", { prices });
}
