import React, { useState } from "react";
import { useApp } from "@/store";
import { call, pickFile, pickFolder, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { Btn, Field, Input, Note, Page, Table, useAction, useLoad } from "@/ui";
import { when } from "@/lib/print";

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
      <div className="grid lg:grid-cols-2 gap-4">
        <section className="panel p-4 space-y-3"><h2 className="text-sm font-semibold">{t("Back up now")}</h2>
          <Field label="Folder or USB drive" hint="Left empty, the backup is kept on this computer"><div className="flex gap-2"><Input value={dir} onChange={(e) => setDir(e.target.value)} /><Btn onClick={async () => { const p = await pickFolder(); if (p) setDir(p); }}>…</Btn></div></Field>
          <Field label="Backup password (optional)" hint="Without this password the backup cannot be opened. It cannot be recovered."><Input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" /></Field>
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
