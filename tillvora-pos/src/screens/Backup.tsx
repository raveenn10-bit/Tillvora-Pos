import React, { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useApp } from "@/store";
import { call, pickFile, pickFolder, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { Btn, Field, Input, Note, Page, Table, useAction, useLoad } from "@/ui";
import { when } from "@/lib/print";

/** The password every automatic backup gets. The database itself is always encrypted for this computer. */
const Protect: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const { toast } = useApp(), { data: d, reload } = useLoad("backup_protection"), act = useAction();
  const [f, setF] = useState({ a: "", b: "", pw: "" }), [open, setOpen] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const save = (remove: boolean) => act.run(async () => {
    if (!remove && f.a !== f.b) throw new Error(t("The two passwords are not the same."));
    const r = await call("backup_password", { passphrase: remove ? "" : f.a, admin_password: f.pw });
    toast(remove ? t("New backups are made without a password.") : `${t("Backups now need this password.")} (${r.protected})`); setF({ a: "", b: "", pw: "" }); setOpen(false); await reload(); onDone();
  });
  if (!d) return null;
  return <section className="panel p-4 space-y-3"><h2 className="text-sm font-semibold flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-emerald-600" />{t("Protection")}</h2>
    {d.database_encrypted && <Note kind="ok">{t("The store database is encrypted. A copied file does not open on another computer.")}</Note>}
    <Note kind={d.password_set ? "ok" : "warn"}>{d.password_set ? t("Automatic backups are protected with your password.") : t("Backups can be opened by anyone who takes the file. Set a password for them.")}</Note>
    {!open ? <Btn kind={d.password_set ? "plain" : "primary"} onClick={() => setOpen(true)}>{t(d.password_set ? "Change backup password" : "Set backup password")}</Btn> : <>
      <Note kind="warn">{t("Write this password on paper and keep it safe. If this computer breaks, your backups open only with it. Nobody can recover it, not even us.")}</Note>
      <div className="grid sm:grid-cols-3 gap-3"><Field label="New backup password" hint={t("At least 8 characters")}><Input type="password" value={f.a} onChange={set("a")} autoComplete="new-password" /></Field><Field label="Type it again"><Input type="password" value={f.b} onChange={set("b")} autoComplete="new-password" /></Field><Field label="Your sign-in password"><Input type="password" value={f.pw} onChange={set("pw")} autoComplete="current-password" /></Field></div>
      <div className="flex flex-wrap gap-2"><Btn kind="primary" busy={act.busy} disabled={f.a.length < 8 || !f.b || !f.pw} onClick={() => save(false)}>{t("Protect all backups")}</Btn><Btn onClick={() => setOpen(false)}>{t("Cancel")}</Btn>{d.password_set && <Btn kind="danger" className="ml-auto" busy={act.busy} disabled={!f.pw} onClick={() => save(true)}>{t("Stop using a password")}</Btn>}</div></>}
  </section>;
};

export const Backup: React.FC = () => {
  const { config, toast, signOut, loadBoot } = useApp();
  const { data, error, reload } = useLoad<Row[]>("backup_list");
  const [dir, setDir] = useState("");
  const [pass, setPass] = useState("");
  const [r, setR] = useState<{ path: string; pass: string; pw: string; info: Row | null } | null>(null);
  const act = useAction();
  const s = config!.settings;
  const check = (path: string, pw: string) => act.run(async () => setR({ path, pass: pw, pw: "", info: await call("backup_verify", { path, passphrase: pw }) }));
  return (
    <Page title="Backup">
      {error && <Note kind="bad">{error}</Note>}
      {s.backup_external_last === "FAILED" && <Note kind="bad">The last automatic copy to {s.backup_external_dir} failed. Check that the drive is connected.</Note>}
      <Protect onDone={reload} />
      <div className="grid lg:grid-cols-2 gap-4">
        <section className="panel p-4 space-y-3"><h2 className="text-sm font-semibold">{t("Back up now")}</h2>
          <Field label="Folder or USB drive" hint="Left empty, the backup is kept on this computer"><div className="flex gap-2"><Input value={dir} onChange={(e) => setDir(e.target.value)} /><Btn onClick={async () => { const p = await pickFolder(); if (p) setDir(p); }}>…</Btn></div></Field>
          <Field label="Backup password (optional)" hint="For this one backup only. Without it the backup cannot be opened, and it cannot be recovered."><Input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" /></Field>
          <Btn kind="primary" busy={act.busy} onClick={() => act.run(async () => { const b = await call("backup_create", { dir, passphrase: pass }); toast(`Backup checked and saved: ${b.backup_path}`); setPass(""); await reload(); })}>{t("Back up now")}</Btn>
          <p className="text-xs text-slate-600 dark:text-slate-400">Automatic: {s.backup_daily === "0" ? "off" : "once a day"}, {s.backup_on_exit === "0" ? "not on closing" : "and on closing"}. Kept {s.backup_retention_days ?? 30} days. {s.backup_external_dir ? `Copied to ${s.backup_external_dir}.` : "No second copy is set; choose a USB drive in Settings."}</p></section>
        <section className="panel p-4 space-y-3"><h2 className="text-sm font-semibold">{t("Restore")}</h2>
          <Btn busy={act.busy} onClick={async () => { const p = await pickFile("TILLVORA backup", ["tvbak"]); if (p) void check(p, ""); }}>{t("Choose backup file")}</Btn>
          {r && <><p className="text-xs break-all">{r.path}</p>
            {r.info?.encrypted && !r.info.contents ? <><Field label="Backup password"><Input type="password" value={r.pass} onChange={(e) => setR({ ...r, pass: e.target.value })} /></Field><Btn busy={act.busy} onClick={() => check(r.path, r.pass)}>Check file</Btn></>
              : r.info?.contents && <><Note kind="ok">{r.info.contents.store_name}, made {new Date(r.info.created_at).toLocaleString("en-GB")}. {r.info.contents.sales} invoices, {r.info.contents.products} products, {r.info.contents.customers} customers.</Note><Note kind="warn">This replaces everything in the store now. A safety backup of the current data is made first.</Note><Field label="Your password"><Input type="password" value={r.pw} onChange={(e) => setR({ ...r, pw: e.target.value })} autoComplete="current-password" /></Field>
                <Btn kind="danger" busy={act.busy} disabled={!r.pw} onClick={() => act.run(async () => { await call("backup_restore", { path: r.path, passphrase: r.pass, admin_password: r.pw }); toast("Restored. Sign in with an account from the backup."); signOut(); await loadBoot(); })}>Replace store with this backup</Btn></>}</>}
        </section>
      </div>
      <h2 className="text-sm font-semibold pt-2">Backups made on this computer</h2>
      <Table rows={data ?? []} empty="No backups yet." cols={[{ key: "created_at", label: "Date", render: (b) => when(b.created_at, config!.business.timezone) }, { key: "backup_type", label: "Type", render: (b) => b.backup_type.toLowerCase().replace(/_/g, " ") }, { key: "p", label: "File", render: (b) => <span className="break-all">{b.backup_path}</span> }, { key: "s", label: "Size", right: true, render: (b) => `${(b.file_size_bytes / 1024).toFixed(0)} KB` }, { key: "a", label: "", render: (b) => (b.exists ? <Btn className="!py-1" onClick={() => check(b.backup_path, "")}>{t("Restore")}</Btn> : <span className="text-slate-500">Moved or removed</span>) }]} />
    </Page>
  );
};
