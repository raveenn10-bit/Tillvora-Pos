import React, { useState } from "react";
import { useApp } from "@/store";
import { call, pickFile, pickFolder, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { Btn, Check, Field, Input, Note, Select, useAction, useLoad } from "@/ui";
import { DEFAULTS, FEATURES, TYPES } from "@/profiles";

const Shell: React.FC<{ children: React.ReactNode; wide?: boolean }> = ({ children, wide }) => {
  const { lang, set } = useApp();
  return (
    <div className="h-screen overflow-y-auto bg-navy-950 p-4 flex">
      <div className={`m-auto w-full ${wide ? "max-w-4xl" : "max-w-sm"}`}>
        <div className="mb-4 flex items-center justify-between text-white">
          <div className="flex items-center gap-3"><img src="/branding/tillvora-logo.svg" alt="" className="w-10 h-10" /><div><div className="font-bold tracking-wide">TILLVORA POS</div><div className="text-xs text-slate-300">{t("One System. Every Business.")}</div></div></div>
          <button type="button" className="text-xs text-slate-200 underline" onClick={() => set({ lang: lang === "en" ? "si" : "en" })}>{lang === "en" ? "සිංහල" : "English"}</button>
        </div>
        <div className="panel p-5">{children}</div>
      </div>
    </div>
  );
};

const KeyCard: React.FC<{ k: string; onDone: () => void }> = ({ k, onDone }) => {
  const [ok, setOk] = useState(false);
  return (
    <div className="space-y-4">
      <h1 className="text-base font-semibold">{t("Recovery key")}</h1>
      <p className="text-xs">Write this down and keep it away from the computer. It is the only way to reset a forgotten password. It is shown once.</p>
      <div data-testid="recovery-key" className="select-all rounded border border-slate-300 dark:border-slate-600 p-3 text-center font-mono text-base">{k}</div>
      <Check label="I have written the key down" checked={ok} onChange={setOk} />
      <Btn kind="primary" disabled={!ok} className="w-full" onClick={onDone}>{t("Open TILLVORA POS")}</Btn>
    </div>
  );
};

export const Login: React.FC = () => {
  const { boot, loadConfig } = useApp();
  const [mode, setMode] = useState<"password" | "pin" | "recover">("password");
  const [f, setF] = useState({ username: "", secret: "", key: "", pw: "" });
  const [err, setErr] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const up = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      if (mode === "recover") setNewKey((await call("recover", { username: f.username, recovery_key: f.key.toUpperCase(), new_password: f.pw })).offline_recovery_key);
      else { await call("login", { username: f.username, secret: f.secret, pin: mode === "pin" }); await loadConfig(); }
    } catch (x) { setErr((x as Error).message); setF({ ...f, secret: "" }); } finally { setBusy(false); }
  };
  if (newKey) return <Shell><KeyCard k={newKey} onDone={() => { setNewKey(null); setMode("password"); }} /></Shell>;
  return (
    <Shell>
      <form onSubmit={go} className="space-y-3">
        <h1 className="text-base font-semibold">{boot?.store_name}</h1>
        <div className="flex gap-1">{([["password", "Password"], ["pin", "PIN"], ["recover", "Forgot password"]] as const).map(([k, l]) => <Btn key={k} kind={mode === k ? "primary" : "plain"} className="flex-1" aria-pressed={mode === k} onClick={() => { setMode(k); setErr(null); }}>{t(l)}</Btn>)}</div>
        {err && <Note kind="bad">{err}</Note>}
        <Field label="Username"><Input autoFocus required value={f.username} onChange={up("username")} autoComplete="username" /></Field>
        {mode === "recover" ? <>
          <Field label="Recovery key"><Input required className="font-mono" value={f.key} onChange={up("key")} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" /></Field>
          <Field label="New password"><Input required type="password" minLength={8} value={f.pw} onChange={up("pw")} /></Field>
        </> : <Field label={mode === "pin" ? "PIN" : "Password"}><Input required type="password" inputMode={mode === "pin" ? "numeric" : undefined} value={f.secret} onChange={up("secret")} autoComplete="current-password" /></Field>}
        <Btn kind="primary" type="submit" busy={busy} className="w-full">{t(mode === "recover" ? "Reset password" : "Sign in")}</Btn>
      </form>
    </Shell>
  );
};

const STEPS = ["Business type", "Your store", "Administrator", "Printers", "Finish"];
export const Setup: React.FC = () => {
  const { lang, loadBoot } = useApp();
  const act = useAction();
  const [step, setStep] = useState(-1);
  const [type, setType] = useState("GENERAL_RETAIL");
  const [feat, setFeat] = useState<string[]>(DEFAULTS.GENERAL_RETAIL);
  const [b, setB] = useState({ store_name: "", registration_name: "", address: "", phone: "", email: "", tax_registration_no: "", invoice_prefix: "INV", invoice_start_number: "1" });
  const [a, setA] = useState({ name: "", user: "admin", pw: "", pw2: "", pin: "" });
  const [pr, setPr] = useState({ RECEIPT: "", BARCODE: "", A4: "", paper: "THERMAL_80MM" });
  const [bk, setBk] = useState({ daily: true, exit: true, days: "30", ext: "" });
  const [demo, setDemo] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<{ path: string; pass: string; info: Row | null }>({ path: "", pass: "", info: null });
  const printers = useLoad<Row[]>("printers");
  const bi = (k: keyof typeof b, l: string, o: React.InputHTMLAttributes<HTMLInputElement> = {}) => <Field label={l}><Input value={b[k]} onChange={(e) => setB({ ...b, [k]: e.target.value })} {...o} /></Field>;
  const problem = (n: number) => {
    if (n === 1 && !b.store_name.trim()) return "Enter the store name.";
    if (n === 1 && !/^[A-Za-z0-9]{1,12}$/.test(b.invoice_prefix)) return "The invoice prefix may use letters and digits only.";
    if (n === 2 && !a.name.trim()) return "Enter the administrator's name.";
    if (n === 2 && a.pw.length < 8) return "The password needs at least 8 characters.";
    if (n === 2 && a.pw !== a.pw2) return "The two passwords are different.";
    if (n === 2 && !/^\d{4,6}$/.test(a.pin)) return "The PIN needs 4 to 6 digits.";
    return null;
  };
  const next = () => { const p = problem(step); setErr(p); if (!p) setStep(step + 1); };
  const finish = () => act.run(async () => {
    setErr(null);
    try {
      const r = await call("setup", {
        business: { ...b, business_type: type, currency_code: "LKR", timezone: "Asia/Colombo", invoice_start_number: Number(b.invoice_start_number) || 1, language: lang },
        admin_full_name: a.name, admin_username: a.user, admin_password: a.pw, admin_pin: a.pin, enabled_features: feat, load_demo_data: demo,
        printers: (["RECEIPT", "BARCODE", "A4"] as const).filter((r) => pr[r]).map((role) => ({ role, printer_name: pr[role], paper_size: role === "RECEIPT" ? pr.paper : role === "A4" ? "A4" : "LABEL", copies: 1, auto_print: false })),
        settings: { backup_daily: bk.daily, backup_on_exit: bk.exit, backup_retention_days: bk.days, backup_external_dir: bk.ext },
      });
      setKey(r.offline_recovery_key);
    } catch (e) { setErr((e as Error).message); }
  });
  if (key) return <Shell><KeyCard k={key} onDone={() => void loadBoot()} /></Shell>;
  if (step === -1) return (
    <Shell wide>
      <h1 className="text-lg font-semibold mb-1">{t("Welcome")}</h1>
      <p className="text-xs mb-4 text-slate-600 dark:text-slate-300">Everything is stored on this computer. No internet is needed for billing.</p>
      {err && <div className="mb-3"><Note kind="bad">{err}</Note></div>}
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="panel p-4 space-y-3"><h2 className="font-semibold text-sm">New store</h2><p className="text-xs">Set up your store and administrator account. Takes about five minutes.</p><Btn kind="primary" onClick={() => setStep(0)}>{t("Next")}</Btn></div>
        <div className="panel p-4 space-y-3"><h2 className="font-semibold text-sm">{t("Restore from a backup")}</h2><p className="text-xs">Moving from another computer? Choose your .tvbak file.</p>
          <Btn onClick={async () => { const p = await pickFile("TILLVORA backup", ["tvbak"]); if (p) setRes({ path: p, pass: "", info: null }); }}>{t("Choose backup file")}</Btn>
          {res.path && <><p className="text-xs break-all">{res.path}</p><Field label="Backup password (if you set one)"><Input type="password" value={res.pass} onChange={(e) => setRes({ ...res, pass: e.target.value })} /></Field>
            {res.info ? <><Note kind="ok">{res.info.contents.store_name}: {res.info.contents.sales} invoices, {res.info.contents.products} products</Note><Btn kind="primary" busy={act.busy} onClick={() => act.run(async () => { await call("setup_restore", { path: res.path, passphrase: res.pass }); await loadBoot(); })}>{t("Restore")}</Btn></>
              : <Btn busy={act.busy} onClick={() => act.run(async () => setRes({ ...res, info: await call("setup_verify", { path: res.path, passphrase: res.pass }) }))}>Check file</Btn>}</>}
        </div>
      </div>
    </Shell>
  );
  return (
    <Shell wide>
      <ol className="flex flex-wrap gap-x-4 gap-y-1 mb-4 text-xs">{STEPS.map((s, i) => <li key={s} aria-current={i === step ? "step" : undefined} className={i === step ? "font-semibold text-blue-700 dark:text-blue-300" : "text-slate-500"}>{t(s)}</li>)}</ol>
      {err && <div className="mb-3"><Note kind="bad">{err}</Note></div>}
      {step === 0 && <div className="grid grid-cols-2 md:grid-cols-4 gap-2">{TYPES.map(([c, en, si]) => <button key={c} type="button" aria-pressed={type === c} onClick={() => { setType(c); setFeat(DEFAULTS[c]); }} className={`rounded border p-3 text-left ${type === c ? "border-blue-600 bg-blue-50 dark:bg-blue-950" : "border-slate-300 dark:border-slate-600 hover:border-slate-500"}`}><span className="block text-sm font-semibold">{en}</span><span className="block text-xs text-slate-600 dark:text-slate-300">{si}</span></button>)}
        <div className="col-span-full pt-2"><h2 className="text-xs font-semibold mb-1">{t("Modules")}</h2><div className="grid sm:grid-cols-3 gap-x-4">{FEATURES.map(([k, l]) => <Check key={k} label={l} checked={feat.includes(k)} onChange={(v) => setFeat(v ? [...feat, k] : feat.filter((x) => x !== k))} />)}</div></div></div>}
      {step === 1 && <div className="grid sm:grid-cols-2 gap-3">{bi("store_name", "Store name", { autoFocus: true })}{bi("registration_name", "Registered name (optional)")}{bi("address", "Address")}{bi("phone", "Phone")}{bi("email", "Email")}{bi("tax_registration_no", "Tax number (optional)")}{bi("invoice_prefix", "Invoice prefix")}{bi("invoice_start_number", "First invoice number", { type: "number", min: 1 })}</div>}
      {step === 2 && <div className="grid sm:grid-cols-2 gap-3">{([["name", "Name", "text"], ["user", "Username", "text"], ["pw", "Password", "password"], ["pw2", "Repeat password", "password"], ["pin", "PIN", "password"]] as const).map(([k, l, ty]) => <Field key={k} label={l}><Input type={ty} value={a[k]} onChange={(e) => setA({ ...a, [k]: e.target.value })} autoComplete="new-password" /></Field>)}</div>}
      {step === 3 && <div className="grid sm:grid-cols-2 gap-3">
        {printers.data?.length === 0 && <div className="col-span-full"><Note>No Windows printer was found. You can choose printers later in Settings.</Note></div>}
        {([["RECEIPT", "Receipt printer"], ["BARCODE", "Label printer"], ["A4", "A4 printer"]] as const).map(([r, l]) => <Field key={r} label={l}><Select value={pr[r]} onChange={(e) => setPr({ ...pr, [r]: e.target.value })}><option value="">Windows print dialog</option>{printers.data?.map((p) => <option key={p.name}>{p.name}</option>)}</Select></Field>)}
        <Field label="Receipt paper"><Select value={pr.paper} onChange={(e) => setPr({ ...pr, paper: e.target.value })}><option value="THERMAL_80MM">80 mm</option><option value="THERMAL_58MM">58 mm</option></Select></Field>
        <div className="col-span-full border-t border-slate-200 dark:border-slate-700 pt-3 grid sm:grid-cols-2 gap-3"><div><Check label="Back up once a day" checked={bk.daily} onChange={(v) => setBk({ ...bk, daily: v })} /><Check label="Back up when closing" checked={bk.exit} onChange={(v) => setBk({ ...bk, exit: v })} /></div>
          <Field label="Keep automatic backups (days)"><Input type="number" min={1} value={bk.days} onChange={(e) => setBk({ ...bk, days: e.target.value })} /></Field>
          <Field label="Second copy on a USB drive or other folder"><div className="flex gap-2"><Input value={bk.ext} onChange={(e) => setBk({ ...bk, ext: e.target.value })} /><Btn onClick={async () => { const p = await pickFolder(); if (p) setBk({ ...bk, ext: p }); }}>…</Btn></div></Field></div></div>}
      {step === 4 && <div className="space-y-3 text-xs"><p><b>{b.store_name}</b>, {TYPES.find((x) => x[0] === type)![1]}. {a.user}</p><Check label="Fill the store with sample products to try the program" checked={demo} onChange={setDemo} />{demo && <Note kind="warn">A sample store is marked “Demo data”. Set up a new store before real billing.</Note>}</div>}
      <div className="mt-5 flex justify-between"><Btn onClick={() => { setErr(null); setStep(step - 1); }}>{t("Back")}</Btn>{step < 4 ? <Btn kind="primary" onClick={next}>{t("Next")}</Btn> : <Btn kind="primary" busy={act.busy} onClick={finish}>{t("Create store")}</Btn>}</div>
    </Shell>
  );
};
