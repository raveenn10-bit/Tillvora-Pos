import React, { useState } from "react";
import CUSTOM from "../../../shared/custom-features.json";
import { useApp } from "@/store";
import { call, inTauri, pickFolder, pickSave, readFile, type Row } from "@/lib/ipc";
import { lang, t } from "@/i18n";
import { Btn, Check, Field, Input, Modal, Note, Page, Select, Table, Tabs, useAction, useLoad } from "@/ui";
import { DEFAULTS, FEATURES, TYPES } from "@/profiles";
import { when } from "@/lib/print";
import { plain, toCents } from "@/lib/units";

export const Settings: React.FC = () => {
  const { can } = useApp();
  const m = can("settings.manage");
  const [tab, setTab] = useState(m ? "b" : "u");
  return <Page title="Settings"><Tabs value={tab} onChange={setTab} tabs={[...(m ? ([["b", "Business"], ["m", "Modules"], ["r", "Rules"], ["p", "Printers"]] as [string, string][]) : []), ...(can("users.manage") ? [["u", "Users"] as [string, string]] : []), ...(m ? [["l", "Licence"] as [string, string]] : [])]} />
    {tab === "b" && <Business />}{tab === "m" && <Modules />}{tab === "r" && <Rules />}{tab === "p" && <Printers />}{tab === "u" && <Users />}{tab === "l" && <Licence />}</Page>;
};
const useSave = () => { const setConfig = useApp((s) => s.setConfig); const act = useAction(); return { busy: act.busy, run: act.run, save: (p: Row) => act.run(async () => setConfig(await call("config_save", p)), "Saved.") }; };

const Business: React.FC = () => {
  const { config, setConfig, set } = useApp();
  const [b, setB] = useState<Row>(() => ({ ...config!.business }));
  const { save, busy, run } = useSave();
  const T = (k: string, l: string) => <Field label={l}><Input value={b[k] ?? ""} onChange={(e) => setB({ ...b, [k]: e.target.value })} /></Field>;
  return <div className="panel p-4 space-y-4 max-w-4xl"><div className="grid sm:grid-cols-3 gap-3">{T("store_name", "Store name")}{T("registration_name", "Registered name")}{T("address", "Address")}{T("phone", "Phone")}{T("email", "Email")}{T("tax_registration_no", "Tax number")}{T("invoice_prefix", "Invoice prefix")}<Field label="Language"><Select value={b.language} onChange={(e) => setB({ ...b, language: e.target.value })}><option value="en">English</option><option value="si">සිංහල</option></Select></Field><Field label="Store logo"><input type="file" accept="image/png,image/jpeg" className="text-xs" onChange={(e) => { const f = e.target.files?.[0]; if (f) void run(async () => setConfig(await call("logo_save", { data: await readFile(f) })), "Logo saved."); }} />{config!.logo && <div className="flex items-center gap-2 mt-2"><img src={config!.logo} alt="Store logo" className="h-10 bg-white rounded" /><Btn className="!py-1" onClick={() => run(async () => setConfig(await call("logo_save", {})))}>{t("Delete")}</Btn></div>}</Field></div>
    <Btn kind="primary" busy={busy} onClick={async () => { if (await save({ business: pickBiz(b) })) set({ lang: b.language }); }}>{t("Save")}</Btn></div>;
};
const pickBiz = (b: Row) => Object.fromEntries(["store_name", "registration_name", "business_type", "address", "phone", "email", "currency_code", "timezone", "tax_registration_no", "invoice_prefix", "invoice_start_number", "language"].map((k) => [k, b[k]]));

const Modules: React.FC = () => {
  const { config } = useApp();
  const [type, setType] = useState<string>(config!.business.business_type);
  const [f, setF] = useState<string[]>(config!.features);
  const { save, busy } = useSave();
  return <div className="panel p-4 space-y-4 max-w-4xl"><Field label="Business type" hint="Changing this only changes which screens and fields you see. Products, invoices and balances stay as they are."><Select className="!w-72" value={type} onChange={(e) => { setType(e.target.value); setF(DEFAULTS[e.target.value]); }}>{TYPES.map(([c, e, s]) => <option key={c} value={c}>{e} / {s}</option>)}</Select></Field><div className="grid sm:grid-cols-2 gap-x-6">{FEATURES.map(([k, l]) => <Check key={k} label={l} checked={f.includes(k)} onChange={(v) => setF(v ? [...f, k] : f.filter((x) => x !== k))} />)}</div><Btn kind="primary" busy={busy} onClick={() => save({ business: pickBiz({ ...config!.business, business_type: type }), features: f })}>{t("Save")}</Btn></div>;
};

const Rules: React.FC = () => {
  const { config, toast } = useApp();
  const s = config!.settings;
  const [f, setF] = useState({ idle_lock_minutes: s.idle_lock_minutes ?? "10", prices_include_tax: s.prices_include_tax === "1", service_tax: s.service_tax_bps ? plain(Number(s.service_tax_bps)) : "", earn: plain(Number(s.loyalty_cents_per_point ?? 10000)), worth: plain(Number(s.loyalty_point_value_cents ?? 100)), scale_prefix: s.scale_prefix ?? "", scale_value: s.scale_value ?? "WEIGHT", backup_daily: s.backup_daily !== "0", backup_on_exit: s.backup_on_exit !== "0", backup_retention_days: s.backup_retention_days ?? "30", backup_external_dir: s.backup_external_dir ?? "" });
  const { save, busy } = useSave();
  const T = (k: "idle_lock_minutes" | "service_tax" | "earn" | "worth" | "scale_prefix" | "backup_retention_days", l: string, h?: string) => <Field label={l} hint={h}><Input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>;
  return <div className="panel p-4 space-y-4 max-w-4xl"><div className="grid sm:grid-cols-3 gap-3">{T("idle_lock_minutes", "Lock after inactivity (minutes)", "0 turns this off")}{T("service_tax", "Tax on services %")}<Check label="Selling prices already include tax" checked={f.prices_include_tax} onChange={(v) => setF({ ...f, prices_include_tax: v })} />{T("earn", "Spend for one loyalty point")}{T("worth", "Value of one point")}<span />{T("scale_prefix", "Scale label prefix", "Two digits, for example 20. Empty: scale labels are off")}<Field label="Scale label holds"><Select value={f.scale_value} onChange={(e) => setF({ ...f, scale_value: e.target.value })}><option value="WEIGHT">Weight in grams</option><option value="PRICE">Price</option></Select></Field><span />{T("backup_retention_days", "Keep automatic backups (days)")}<Field label="Second backup copy" className="sm:col-span-2"><div className="flex gap-2"><Input value={f.backup_external_dir} onChange={(e) => setF({ ...f, backup_external_dir: e.target.value })} /><Btn onClick={async () => { const p = await pickFolder(); if (p) setF({ ...f, backup_external_dir: p }); }}>…</Btn></div></Field><Check label="Back up once a day" checked={f.backup_daily} onChange={(v) => setF({ ...f, backup_daily: v })} /><Check label="Back up when closing" checked={f.backup_on_exit} onChange={(v) => setF({ ...f, backup_on_exit: v })} /></div>
    <Btn kind="primary" busy={busy} onClick={() => { const [a, b, c] = [toCents(f.service_tax || "0"), toCents(f.earn), toCents(f.worth)]; if (a === null || !b || !c) return toast("Check the tax and loyalty amounts", true); void save({ settings: { idle_lock_minutes: f.idle_lock_minutes, prices_include_tax: f.prices_include_tax, service_tax_bps: a, loyalty_cents_per_point: b, loyalty_point_value_cents: c, scale_prefix: f.scale_prefix, scale_value: f.scale_value, backup_daily: f.backup_daily, backup_on_exit: f.backup_on_exit, backup_retention_days: f.backup_retention_days, backup_external_dir: f.backup_external_dir } }); }}>{t("Save")}</Btn></div>;
};

const Printers: React.FC = () => {
  const { config } = useApp();
  const list = useLoad<Row[]>("printers");
  const at = (r: string) => (config!.printers as Row[]).find((p) => p.role === r);
  const [f, setF] = useState<Row>(() => Object.fromEntries((["RECEIPT", "BARCODE", "A4"] as const).map((r) => [r, { printer_name: at(r)?.printer_name ?? "", paper_size: at(r)?.paper_size ?? { RECEIPT: "THERMAL_80MM", BARCODE: "LABEL", A4: "A4" }[r], copies: at(r)?.copies ?? 1, auto_print: !!at(r)?.auto_print }])));
  const { save, busy } = useSave();
  const names = (r: string) => [...new Set([...(list.data ?? []).map((p) => p.name as string), f[r].printer_name].filter(Boolean))];
  const up = (r: string, p: Row) => setF({ ...f, [r]: { ...f[r], ...p } });
  return <div className="panel p-4 space-y-4 max-w-4xl">{list.error && <Note kind="bad">{list.error}</Note>}{list.data?.length === 0 && <Note kind="warn">{inTauri() ? "Windows has no printer installed. Install the printer driver, then open this page again." : "Printers can be chosen only in the Windows application."}</Note>}
    {([["RECEIPT", "Receipt printer (ESC/POS)"], ["BARCODE", "Label printer (TSPL)"]] as const).map(([r, l]) => <div key={r} className="grid sm:grid-cols-4 gap-3 items-end"><Field label={l} className="sm:col-span-2"><Select value={f[r].printer_name} onChange={(e) => up(r, { printer_name: e.target.value })}><option value="">Windows print dialog</option>{names(r).map((n) => <option key={n}>{n}</option>)}</Select></Field>{r === "RECEIPT" && <><Field label="Copies"><Input type="number" min={1} max={5} value={f[r].copies} onChange={(e) => up(r, { copies: Number(e.target.value) })} /></Field><Check label="Print as soon as a bill is saved" checked={f[r].auto_print} onChange={(v) => up(r, { auto_print: v })} /></>}</div>)}
    <p className="text-xs text-slate-600 dark:text-slate-400">A4 and A5 pages always open the Windows print dialog. Try “Test print” under Print design after saving.</p>
    <Btn kind="primary" busy={busy} onClick={() => save({ printers: (["RECEIPT", "BARCODE"] as const).map((role) => ({ role, ...f[role] })) })}>{t("Save")}</Btn></div>;
};

const Users: React.FC = () => {
  const { config } = useApp();
  const { data, error, setData } = useLoad("user_list");
  const [e, setE] = useState<Row | null>(null);
  const act = useAction();
  return <div className="space-y-3">{error && <Note kind="bad">{error}</Note>}<Btn kind="primary" onClick={() => setE({ full_name: "", username: "", password: "", pin: "", roles: ["CASHIER"], active: true })}>Add user</Btn>
    <Table rows={data?.users ?? []} onRow={(u) => setE({ id: u.id, full_name: u.full_name, username: u.username, password: "", pin: "", roles: (u.roles ?? "").split(","), active: !!u.is_active })} cols={[{ key: "full_name", label: "Name" }, { key: "username", label: "Username" }, { key: "roles", label: "Role", render: (u) => (u.roles ?? "").toLowerCase().replace(/_/g, " ").replace(/,/g, ", ") }, { key: "is_active", label: "Status", render: (u) => (u.is_active ? "Active" : "Disabled") }, { key: "l", label: "Last sign-in", render: (u) => (u.last_login_at ? when(u.last_login_at, config!.business.timezone) : "") }]} />
    <h2 className="text-sm font-semibold pt-2">Sign-in activity</h2><Table rows={data?.events ?? []} cols={[{ key: "created_at", label: "Date", render: (r) => when(r.created_at, config!.business.timezone) }, { key: "username", label: "Username" }, { key: "event_type", label: "Description", render: (r) => r.event_type.toLowerCase().replace(/_/g, " ") }, { key: "success", label: "Status", render: (r) => (r.success ? "OK" : "Refused") }]} />
    {e && <Modal title={e.full_name || "Add user"} onClose={() => setE(null)} footer={<Btn kind="primary" busy={act.busy} onClick={() => act.run(async () => { setData(await call("user_save", e)); setE(null); }, "Saved.")}>{t("Save")}</Btn>}><div className="grid grid-cols-2 gap-3"><Field label="Name"><Input value={e.full_name} onChange={(x) => setE({ ...e, full_name: x.target.value })} /></Field><Field label="Username"><Input value={e.username} onChange={(x) => setE({ ...e, username: x.target.value })} /></Field><Field label={e.id ? "New password (leave empty to keep)" : "Password"}><Input type="password" autoComplete="new-password" value={e.password} onChange={(x) => setE({ ...e, password: x.target.value })} /></Field><Field label={e.id ? "New PIN (leave empty to keep)" : "PIN"}><Input type="password" value={e.pin} onChange={(x) => setE({ ...e, pin: x.target.value })} /></Field></div><fieldset className="mt-3"><legend className="text-xs font-medium mb-1">Role</legend>{data?.roles.map((r: Row) => <Check key={r.code} label={`${r.name}: ${r.description}`} checked={e.roles.includes(r.code)} onChange={(v) => setE({ ...e, roles: v ? [...e.roles, r.code] : e.roles.filter((x: string) => x !== r.code) })} />)}</fieldset><Check label="Can sign in" checked={e.active} onChange={(v) => setE({ ...e, active: v })} /></Modal>}</div>;
};

const Licence: React.FC = () => {
  const { data: d, error, setData } = useLoad("license_status");
  const [tok, setTok] = useState("");
  const { toast, config, setConfig } = useApp();
  const act = useAction();
  const L = d?.license, made = CUSTOM.filter((x) => L?.features?.includes(x.id)).map((x) => (lang === "si" ? x.name_si : x.name));
  return <div className="panel p-4 space-y-4 max-w-2xl">{error && <Note kind="bad">{error}</Note>}{d && <>
    {d.state === "ACTIVE" && <><Note kind="ok">This computer is activated. It keeps working without internet.{L.environment !== "live" && " This is a test licence."}</Note>
      <dl className="text-xs grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1">{[["Package", L.edition], ["Licence", L.license_id], ["Activated on", new Date(L.issued_at * 1000).toLocaleDateString("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "long", year: "numeric" })], ["Computer", config!.business.store_name], ["Updates", L.updates_until ? `until ${new Date(L.updates_until * 1000).toLocaleDateString("en-GB", { timeZone: "Asia/Colombo" })}. This version keeps working after that.` : "see your package"], ...(made.length ? [["Made for you", made.join(", ")]] : [])].map(([k, v]) => <div key={k} className="contents"><dt className="font-semibold">{k}</dt><dd className="select-all">{v}</dd></div>)}</dl>{d.online_available && <Btn busy={act.busy} onClick={() => act.run(async () => { setData(await call("license_refresh", { label: config!.business.store_name })); setConfig(await call("config")); }, "Your licence is up to date.")}>{t("Check for licence changes")}</Btn>}</>}
    {d.state === "EVALUATION" && <Note>Evaluation: {d.days_left} days left. Activate this computer to keep creating invoices after that.</Note>}
    {d.state === "EXPIRED" && <Note kind="bad">The evaluation period has ended. New invoices are stopped until this computer is activated. Your data, reports and backups stay available.</Note>}
    {d.state === "NOT_CONFIGURED" && <Note kind="warn">This build has no licence key, so licensing is switched off. A build for sale must include the publisher's public key.</Note>}
    {d.problem && <Note kind="bad">{d.problem}</Note>}
    <p className="text-xs">Computer ID: <span className="font-mono select-all">{d.installation_id}</span></p>
    {d.state !== "ACTIVE" && d.enforced && <>
      {d.online_available && <div className="flex gap-2 items-end"><Field label="Activation code" className="flex-1"><Input className="font-mono" value={tok} onChange={(e) => setTok(e.target.value)} /></Field><Btn kind="primary" busy={act.busy} disabled={!tok.trim()} onClick={() => act.run(async () => setData(await call("license_activate", { token: tok, label: config!.business.store_name })), "Activated.")}>Activate online</Btn></div>}
      <div className="space-y-2"><h3 className="text-xs font-semibold">No internet on this computer?</h3><ol className="text-xs list-decimal pl-5 space-y-1"><li>Save the request file and copy it to a computer or phone with internet.</li><li>Sign in to your TILLVORA account there, open Licences and upload the request.</li><li>Bring the licence file back and open it here.</li></ol>
        <div className="flex gap-2 items-center"><Btn busy={act.busy} onClick={() => act.run(async () => { const r = await call("license_request", { label: config!.business.store_name }); const path = await pickSave("activation.tillvora-request"); if (path === undefined) return null; toast(`Saved to ${(await call("save_file", { path, name: "activation.tillvora-request", data: btoa(JSON.stringify(r)) })).path}`); return 1; })}>Save request file</Btn>
          <label className="btn btn-plain cursor-pointer">Open licence file<input type="file" accept=".tillvora" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void act.run(async () => setData(await call("license_install", { body: await f.text() })), "Activated."); }} /></label></div></div></>}
    </>}</div>;
};
