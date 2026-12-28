import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useApp } from "@/store";
import { call, AppError, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { toCents, toMicro } from "@/lib/units";

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "plain" | "danger" | "ghost"; busy?: boolean };
export const Btn: React.FC<BtnProps> = ({ kind = "plain", busy, className = "", disabled, ...p }) => (
  <button type="button" disabled={disabled || busy} className={`btn btn-${kind} ${busy ? "opacity-60" : ""} ${className}`} {...p} />
);

export const Field: React.FC<{ label: string; hint?: string; className?: string; children: React.ReactNode }> = ({ label, hint, className = "", children }) => (
  <label className={`block ${className}`}>
    <span className="block mb-1 text-xs font-medium text-slate-600 dark:text-slate-300">{t(label)}</span>
    {children}
    {hint && <span className="block mt-1 text-[11px] text-slate-500 dark:text-slate-400">{hint}</span>}
  </label>
);
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className = "", ...p }, r) => <input ref={r} className={`input ${className}`} {...p} />);
export const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({ className = "", ...p }) => <select className={`input ${className}`} {...p} />;
export const Check: React.FC<{ label: string; checked: boolean; onChange: (v: boolean) => void }> = ({ label, checked, onChange }) => (
  <label className="flex items-center gap-2 py-1 text-xs cursor-pointer"><input type="checkbox" className="accent-blue-600 w-4 h-4" checked={checked} onChange={(e) => onChange(e.target.checked)} />{t(label)}</label>
);

/** Holds what the user typed; marks it when it is not a valid number instead of silently using zero. */
export const Num: React.FC<{ value: string; onChange: (v: string) => void; qty?: boolean; className?: string; inputRef?: React.Ref<HTMLInputElement> } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">> = ({ value, onChange, qty, className = "", inputRef, ...p }) => {
  const bad = value.trim() !== "" && (qty ? toMicro(value) : toCents(value)) === null;
  return <input ref={inputRef} inputMode="decimal" aria-invalid={bad} value={value} onChange={(e) => onChange(e.target.value)} className={`input text-right tabular-nums ${bad ? "!border-rose-600" : ""} ${className}`} {...p} />;
};

export const Modal: React.FC<{ title: string; onClose: () => void; wide?: boolean; children: React.ReactNode; footer?: React.ReactNode }> = ({ title, onClose, wide, children, footer }) => {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = ref.current!;
    (el.querySelector<HTMLElement>("[autofocus],[data-autofocus]") ?? el.querySelector<HTMLElement>("input,select,textarea") ?? el.querySelector<HTMLElement>("button"))?.focus();
    const key = (e: KeyboardEvent) => {
      if (document.querySelectorAll("[role=dialog]").item(document.querySelectorAll("[role=dialog]").length - 1) !== el) return;
      if (e.key === "Escape") { e.stopPropagation(); close.current(); }
      if (e.key === "Tab") {
        const f = [...el.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),select,textarea,a[href]")];
        const [a, z] = [f[0], f[f.length - 1]];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z?.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a?.focus(); }
      }
    };
    window.addEventListener("keydown", key, true);
    return () => { window.removeEventListener("keydown", key, true); before?.focus?.(); };
  }, []);
  return (
    <div className="fixed inset-0 z-40 bg-slate-950/55 flex items-center justify-center p-4">
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={`panel w-full ${wide ? "max-w-5xl" : "max-w-lg"} max-h-[92vh] flex flex-col shadow-2xl`}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-700">
          <h2 className="text-sm font-semibold">{title}</h2>
          <button type="button" aria-label={t("Close")} onClick={onClose} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-4 overflow-y-auto">{children}</div>
        {footer && <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-700 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
};

export interface Col { key: string; label: string; right?: boolean; render?: (r: Row) => React.ReactNode; className?: string }
export const Table: React.FC<{ cols: Col[]; rows: Row[]; onRow?: (r: Row) => void; empty?: React.ReactNode; selected?: number }> = ({ cols, rows, onRow, empty, selected }) => (
  <div className="panel overflow-auto">
    <table className="w-full text-xs">
      <thead><tr>{cols.map((c) => <th key={c.key} scope="col" className={`th ${c.right ? "text-right" : "text-left"} ${c.className ?? ""}`}>{t(c.label)}</th>)}</tr></thead>
      <tbody>
        {rows.length === 0 && <tr><td colSpan={cols.length} className="py-10 px-4 text-center text-slate-500">{empty ?? t("Nothing found")}</td></tr>}
        {rows.map((r, i) => (
          <tr key={r.id ?? i} tabIndex={onRow ? 0 : undefined} onClick={() => onRow?.(r)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onRow?.(r); }}
            className={`border-t border-slate-100 dark:border-slate-800 ${onRow ? "cursor-pointer hover:bg-blue-50 dark:hover:bg-slate-800 focus:outline-none focus-visible:bg-blue-50 dark:focus-visible:bg-slate-800" : ""} ${selected !== undefined && selected === r.id ? "bg-blue-50 dark:bg-slate-800" : ""}`}>
            {cols.map((c) => <td key={c.key} className={`td ${c.right ? "text-right tabular-nums whitespace-nowrap" : ""} ${c.className ?? ""}`}>{c.render ? c.render(r) : r[c.key] ?? ""}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const Page: React.FC<{ title: string; actions?: React.ReactNode; children: React.ReactNode }> = ({ title, actions, children }) => (
  <div className="h-full overflow-y-auto p-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-base font-semibold">{t(title)}</h1><div className="flex flex-wrap gap-2">{actions}</div></div>
    {children}
  </div>
);
export const Tabs: React.FC<{ tabs: [string, string][]; value: string; onChange: (v: string) => void }> = ({ tabs, value, onChange }) => (
  <div role="tablist" className="flex flex-wrap gap-1 border-b border-slate-300 dark:border-slate-700">
    {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={k === value} type="button" onClick={() => onChange(k)} className={`px-3 py-2 text-xs font-medium border-b-2 -mb-px ${k === value ? "border-blue-600 text-blue-700 dark:text-blue-300" : "border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}>{t(l)}</button>)}
  </div>
);
export const Note: React.FC<{ kind?: "info" | "warn" | "bad" | "ok"; children: React.ReactNode }> = ({ kind = "info", children }) => (
  <div role={kind === "bad" ? "alert" : undefined} className={`rounded px-3 py-2 text-xs border ${{ info: "bg-blue-50 border-blue-200 text-blue-900 dark:bg-blue-950 dark:border-blue-800 dark:text-blue-100", warn: "bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-950 dark:border-amber-800 dark:text-amber-100", bad: "bg-rose-50 border-rose-300 text-rose-900 dark:bg-rose-950 dark:border-rose-800 dark:text-rose-100", ok: "bg-emerald-50 border-emerald-300 text-emerald-900 dark:bg-emerald-950 dark:border-emerald-800 dark:text-emerald-100" }[kind]}`}>{children}</div>
);

/** Loads data, shows failures as failures, and reloads on demand. */
export function useLoad<T = Row>(cmd: string, args: Row = {}, enabled = true) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(args);
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const n = ++seq.current;
    try {
      const d = await call<T>(cmd, JSON.parse(key));
      if (n === seq.current) { setData(d); setError(null); }
    } catch (e) { if (n === seq.current) setError((e as Error).message); }
  }, [cmd, key]);
  useEffect(() => { if (enabled) void reload(); }, [reload, enabled]);
  return { data, error, reload, setData };
}

interface Ask { permission: string; resolve: (t: string | null) => void }
let ask: ((a: Ask) => void) | null = null;
const LABEL: Record<string, string> = { "pos.price_override": "Change a selling price", "pos.discount.line": "Give an item discount", "pos.discount.invoice": "Give a bill discount", "pos.void_or_revise": "Cancel or correct a saved invoice", "pos.return": "Accept a return", "pos.credit_override": "Go over the customer's credit limit", "pos.credit_sale": "Sell on credit", "pos.restricted_sale": "Sell a restricted product" };
/** Runs an action; whenever the engine asks for approval, collects a manager's signature and tries again. */
export async function withApproval<T>(run: (approvals: string[]) => Promise<T>): Promise<T | null> {
  const tokens: string[] = [];
  for (let i = 0; i < 6; i++) {
    try { return await run(tokens); } catch (e) {
      const x = e as AppError;
      if (x.code !== "NEEDS_APPROVAL" || !x.permission || !ask) throw e;
      const tok = await new Promise<string | null>((resolve) => ask!({ permission: x.permission!, resolve }));
      if (!tok) return null;
      tokens.push(tok);
    }
  }
  throw new AppError("NEEDS_APPROVAL", "Too many approvals were needed for one action.");
}
export const ApprovalHost: React.FC = () => {
  const [a, setA] = useState<Ask | null>(null);
  const [user, setUser] = useState("");
  const [secret, setSecret] = useState("");
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { ask = (x) => { setSecret(""); setErr(null); setA(x); }; return () => { ask = null; }; }, []);
  if (!a) return null;
  const done = (v: string | null) => { setA(null); a.resolve(v); };
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    try { done((await call("approve", { username: user, secret, pin: /^\d{4,6}$/.test(secret), permission: a.permission })).token); } catch (x) { setErr((x as Error).message); setSecret(""); }
  };
  return (
    <Modal title={t("Manager approval")} onClose={() => done(null)}>
      <form onSubmit={go} className="space-y-3">
        <p className="text-xs">{t("A manager must sign to continue.")} <b>{t(LABEL[a.permission] ?? a.permission)}</b></p>
        {err && <Note kind="bad">{err}</Note>}
        <Field label="Username"><Input value={user} onChange={(e) => setUser(e.target.value)} autoComplete="off" /></Field>
        <Field label="Password"><Input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={t("PIN")} autoComplete="off" /></Field>
        <div className="flex justify-end gap-2"><Btn onClick={() => done(null)}>{t("Cancel")}</Btn><Btn kind="primary" type="submit">{t("Approve")}</Btn></div>
      </form>
    </Modal>
  );
};

/** Button-press wrapper: disables while running and reports errors. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const toast = useApp((s) => s.toast);
  const run = async (f: () => Promise<unknown>, ok?: string) => {
    if (lock.current) return false;
    lock.current = true; setBusy(true);
    try { const r = await f(); if (ok && r !== null) toast(ok); return r !== null; } catch (e) { toast((e as Error).message, true); return false; } finally { lock.current = false; setBusy(false); }
  };
  return { busy, run };
}

export const CustomerPick: React.FC<{ value: Row | null; onPick: (c: Row | null) => void }> = ({ value, onPick }) => {
  const [q, setQ] = useState("");
  const { data } = useLoad<Row[]>("customer_list", { query: q });
  return (
    <div className="space-y-2">
      <Input data-autofocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search")} />
      <div className="max-h-72 overflow-auto panel divide-y divide-slate-100 dark:divide-slate-800">
        <button type="button" className="row" onClick={() => onPick(null)}>{t("Walk-in customer")}{!value && " ✓"}</button>
        {data?.filter((c) => c.is_active).map((c) => <button type="button" key={c.id} className="row" onClick={() => onPick(c)}><span>{c.full_name} <span className="text-slate-500">{c.phone}</span></span><span className="tabular-nums">{c.customer_code}</span></button>)}
      </div>
    </div>
  );
};
export const newId = () => crypto.randomUUID();
