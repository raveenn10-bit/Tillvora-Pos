import React, { useState } from "react";
import { useApp } from "@/store";
import { call, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { money, plain, qty, toCents } from "@/lib/units";
import { Btn, Field, Input, Modal, Note, Num, Page, Select, Table, Tabs, useAction, useLoad, CustomerPick } from "@/ui";
import { output, savePdf, sheet, when } from "@/lib/print";
import { Preview } from "./Receipt";
import { StatusTag } from "./Sales";

/** Preview, print and PDF for any A4/A5 document. */
export const SheetModal: React.FC<{ title: string; name: string; build: (paper: string) => Promise<HTMLCanvasElement[]>; onClose: () => void }> = ({ title, name, build, onClose }) => {
  const cfg = useApp((s) => s.config)!, toast = useApp((s) => s.toast);
  const act = useAction();
  const [paper, setPaper] = useState("A4");
  const [pages, setPages] = useState<HTMLCanvasElement[] | null>(null);
  React.useEffect(() => { let on = true; void build(paper).then((p) => on && setPages(p)); return () => { on = false; }; /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [paper]);
  return <Modal wide title={title} onClose={onClose} footer={<><Select aria-label="Paper" className="!w-24" value={paper} onChange={(e) => setPaper(e.target.value)}><option>A4</option><option>A5</option></Select><Btn busy={act.busy} onClick={() => act.run(async () => { const p = await savePdf(await build(paper), paper, name); if (p) toast(`Saved to ${p}`); })}>{t("Save PDF")}</Btn><Btn kind="primary" busy={act.busy} onClick={() => act.run(async () => output(await build(paper), paper, cfg))}>{t("Print")}</Btn></>}><div className="bg-slate-100 dark:bg-slate-950 p-4 rounded"><Preview pages={pages} width={620} /></div></Modal>;
};

export const Documents: React.FC = () => {
  const { config, set, go, has } = useApp();
  const cfg = config!, tz = cfg.business.timezone;
  const [tab, setTab] = useState(has("quotations") ? "q" : "d");
  const { data, error, reload } = useLoad("document_list");
  const [doc, setDoc] = useState<{ title: string; name: string; build: (p: string) => Promise<HTMLCanvasElement[]>; row: Row; kind: string } | null>(null);
  const act = useAction();
  const openQ = (r: Row) => act.run(async () => { const q = await call("quote_get", { id: r.id }); setDoc({ title: `${t("Quotation")} ${q.quote_number}`, name: q.quote_number, row: q, kind: "quotation", build: (paper) => sheet(cfg, { paper, title: `${t("Quotation")} ${q.quote_number}`, meta: [[t("Date"), when(q.created_at, tz)], ["Valid until", q.valid_until ?? ""], [t("Customer"), q.customer_name ?? ""], [t("Address"), q.customer_address ?? ""]], cols: [{ label: t("Item"), w: 0.52 }, { label: t("Qty"), w: 0.16, right: true }, { label: t("Price"), w: 0.16, right: true }, { label: t("Amount"), w: 0.16, right: true }], rows: (q.items as Row[]).map((i) => [i.description, `${qty(i.qty_micro)} ${i.unit_symbol ?? ""}`, money(i.unit_price_cents), money(i.line_total_cents)]), totals: [[t("Total"), money(q.total_cents, cfg.business.currency_symbol)]], foot: q.notes ?? "", sign: true }) }); });
  const openD = (r: Row) => act.run(async () => { const d = await call("delivery_get", { id: r.id }); setDoc({ title: `${t("Delivery note")} ${d.dn_number}`, name: d.dn_number, row: d, kind: "delivery", build: (paper) => sheet(cfg, { paper, title: `${t("Delivery note")} ${d.dn_number}`, meta: [[t("Date"), when(d.created_at, tz)], [t("Invoice"), d.invoice_number], [t("Customer"), d.customer_name ?? ""], [t("Address"), d.delivery_address ?? ""], ["Delivery", d.is_partial ? "Part delivery" : "Complete"]], cols: [{ label: t("Item"), w: 0.75 }, { label: t("Qty"), w: 0.25, right: true }], rows: (d.items as Row[]).map((i) => [i.description, `${qty(i.qty_micro)} ${i.unit_symbol ?? ""}`]), sign: true }) }); });
  const status = (entity: string, id: number, s: string) => act.run(async () => { await call("document_status", { entity, id, status: s }); await reload(); });
  const date = { key: "created_at", label: "Date", render: (r: Row) => when(r.created_at, tz) }, st = { key: "status", label: "Status", render: (r: Row) => <StatusTag s={r.status} /> };
  return (
    <Page title="Quotes & delivery">
      <Tabs value={tab} onChange={setTab} tabs={[...(has("quotations") ? [["q", "Quotation"] as [string, string]] : []), ...(has("delivery_notes") ? [["d", "Delivery note"] as [string, string]] : [])]} />
      {error && <Note kind="bad">{error}</Note>}
      {tab === "q" && <Table rows={data?.quotations ?? []} empty="Add items in Billing and choose “Save as quotation”." cols={[{ key: "quote_number", label: "Quotation" }, date, { key: "customer_name", label: "Customer" }, st, { key: "total_cents", label: "Total", right: true, render: (r) => money(r.total_cents) }, { key: "a", label: "", render: (r) => <div className="flex gap-1 justify-end"><Btn className="!py-1" onClick={() => openQ(r)}>{t("Print")}</Btn>{r.status === "OPEN" && <><Btn className="!py-1" kind="primary" onClick={() => act.run(async () => { set({ quoteToBill: await call("quote_get", { id: r.id }) }); go("pos"); })}>{t("Billing")}</Btn><Btn className="!py-1" kind="danger" onClick={() => status("quotation", r.id, "CANCELLED")}>{t("Cancel")}</Btn></>}{r.invoice_number}</div> }]} />}
      {tab === "d" && <Table rows={data?.delivery_notes ?? []} empty="Open an invoice and choose “Delivery note”." cols={[{ key: "dn_number", label: "Delivery note" }, date, { key: "invoice_number", label: "Invoice" }, { key: "customer_name", label: "Customer" }, st, { key: "a", label: "", render: (r) => <div className="flex gap-1 justify-end"><Btn className="!py-1" onClick={() => openD(r)}>{t("Print")}</Btn>{r.status === "DISPATCHED" && <Btn className="!py-1" onClick={() => status("delivery", r.id, "DELIVERED")}>Mark delivered</Btn>}</div> }]} />}
      {doc && <SheetModal {...doc} onClose={() => setDoc(null)} />}
    </Page>
  );
};

const RS = ["RECEIVED", "IN_PROGRESS", "READY", "DELIVERED", "CANCELLED"];
export const Repairs: React.FC = () => {
  const tz = useApp((s) => s.config)!.business.timezone;
  const { data, error, setData } = useLoad<Row[]>("repair_list");
  const [e, setE] = useState<Row | null>(null);
  const [cust, setCust] = useState(false);
  const [sn, setSn] = useState("");
  const [w, setW] = useState<Row | null | undefined>(undefined);
  const act = useAction();
  const est = e ? toCents(e.est || "0") : 0;
  return (
    <Page title="Repairs" actions={<><Input className="!w-56" placeholder="Check warranty: serial / IMEI" value={sn} onChange={(x) => { setSn(x.target.value); setW(undefined); }} onKeyDown={(x) => { if (x.key === "Enter") void act.run(async () => setW(await call("warranty_check", { serial: sn }))); }} /><Btn kind="primary" onClick={() => setE({ device_model: "", issue: "", est: "", status: "RECEIVED" })}>New repair job</Btn></>}>
      {error && <Note kind="bad">{error}</Note>}
      {w === null && <Note kind="warn">That serial number is not in this store's records.</Note>}
      {w && <Note kind={w.in_warranty ? "ok" : "warn"}>{w.name}: {w.sold_at ? `sold ${when(w.sold_at, tz)} on ${w.invoice_number}${w.customer_name ? ` to ${w.customer_name}` : ""}. ${w.warranty_months ? `Warranty until ${w.warranty_until}.` : "No warranty."}` : `not sold (${w.status}).`}</Note>}
      <Table rows={data ?? []} onRow={(r) => setE({ ...r, issue: r.issue_description, est: plain(r.estimated_cents) })} cols={[{ key: "job_number", label: "Code" }, { key: "device_model", label: "Item" }, { key: "customer_name", label: "Customer", render: (r) => <>{r.customer_name} <span className="text-slate-500">{r.customer_phone}</span></> }, { key: "issue_description", label: "Description" }, { key: "status", label: "Status", render: (r) => <StatusTag s={r.status} /> }, { key: "estimated_cents", label: "Amount", right: true, render: (r) => money(r.estimated_cents) }]} />
      {e && !cust && <Modal title={e.job_number ?? "New repair job"} onClose={() => setE(null)} footer={<Btn kind="primary" busy={act.busy} disabled={est === null} onClick={() => act.run(async () => { setData(await call("repair_save", { id: e.id, customer_id: e.customer_id, device_model: e.device_model, serial_or_imei: e.serial_or_imei, issue: e.issue, estimated_cents: est, status: e.status, notes: e.notes })); setE(null); }, "Saved.")}>{t("Save")}</Btn>}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Item"><Input value={e.device_model} onChange={(x) => setE({ ...e, device_model: x.target.value })} /></Field><Field label="Serial / IMEI"><Input value={e.serial_or_imei ?? ""} onChange={(x) => setE({ ...e, serial_or_imei: x.target.value })} /></Field>
          <Field label="Customer"><Btn className="w-full" onClick={() => setCust(true)}>{e.customer_name ?? t("Walk-in customer")}</Btn></Field><Field label="Status"><Select value={e.status} onChange={(x) => setE({ ...e, status: x.target.value })}>{RS.map((s) => <option key={s} value={s}>{s.replace("_", " ").toLowerCase()}</option>)}</Select></Field>
          <Field label="Description" className="col-span-2"><Input value={e.issue} onChange={(x) => setE({ ...e, issue: x.target.value })} /></Field><Field label="Estimate"><Num value={e.est} onChange={(v) => setE({ ...e, est: v })} /></Field><Field label="Notes"><Input value={e.notes ?? ""} onChange={(x) => setE({ ...e, notes: x.target.value })} /></Field>
        </div><p className="text-xs mt-3 text-slate-500">When it is ready, bill the work in Billing as a service with any parts used.</p></Modal>}
      {e && cust && <Modal title={t("Customer")} onClose={() => setCust(false)}><CustomerPick value={null} onPick={(c) => { setE({ ...e, customer_id: c?.id ?? null, customer_name: c?.full_name }); setCust(false); }} /></Modal>}
    </Page>
  );
};
