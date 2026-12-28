import React, { useState } from "react";
import { useApp } from "@/store";
import { call, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { money, plainQty, qty, toMicro } from "@/lib/units";
import { Btn, Field, Input, Modal, newId, Note, Num, Page, Select, Table, useAction, useLoad, withApproval } from "@/ui";
import { when } from "@/lib/print";
import { ReceiptModal } from "./Receipt";

export const StatusTag: React.FC<{ s: string }> = ({ s }) => <span className={`tag ${["VOIDED", "REVISED", "CANCELLED", "EXPIRED"].includes(s) ? "!bg-rose-100 !text-rose-800 dark:!bg-rose-950 dark:!text-rose-200" : ""}`}>{s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ")}</span>;

export const Sales: React.FC = () => {
  const { config, set, go, can, toast, has } = useApp();
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const { data, error, reload } = useLoad<Row[]>("sale_search", { query: q, from: from && to ? from : null, to: from && to ? to : null });
  const [s, setS] = useState<Row | null>(null);
  const [m, setM] = useState<null | "print" | "void" | "return" | "deliver">(null);
  const [reason, setReason] = useState("");
  const act = useAction();
  const open = (r: Row) => act.run(async () => setS(await call("sale_get", { id: r.id })));
  const today = s?.local_date === config!.today;
  const after = async (msg: string) => { toast(msg); setM(null); setReason(""); if (s) setS(await call("sale_get", { id: s.id })); await reload(); };
  return (
    <Page title="Invoices" actions={<><Input aria-label="Search" autoFocus className="!w-64" placeholder={`${t("Invoice")}, ${t("Customer")}, ${t("Phone")}`} value={q} onChange={(e) => setQ(e.target.value)} /><Input aria-label="From" type="date" className="!w-36" value={from} onChange={(e) => setFrom(e.target.value)} /><Input aria-label="To" type="date" className="!w-36" value={to} onChange={(e) => setTo(e.target.value)} /></>}>
      {error && <Note kind="bad">{error}</Note>}
      <Table rows={data ?? []} onRow={open} cols={[{ key: "invoice_number", label: "Invoice" }, { key: "created_at", label: "Date", render: (r) => when(r.created_at, config!.business.timezone) }, { key: "customer_name", label: "Customer" }, { key: "cashier_name", label: "Cashier" }, { key: "status", label: "Status", render: (r) => <StatusTag s={r.status} /> }, { key: "credit_cents", label: "Credit", right: true, render: (r) => (r.credit_cents ? money(r.credit_cents) : "") }, { key: "net_total_cents", label: "Total", right: true, render: (r) => money(r.net_total_cents) }]} />
      {s && !m && <Modal wide title={`${s.invoice_number}`} onClose={() => setS(null)} footer={<>
        {can("quotes.manage") && has("delivery_notes") && ["COMPLETED", "PARTIALLY_RETURNED"].includes(s.status) && <Btn onClick={() => setM("deliver")}>{t("Delivery note")}</Btn>}
        {["COMPLETED", "PARTIALLY_RETURNED"].includes(s.status) && <Btn onClick={() => setM("return")}>{t("Return items")}</Btn>}
        {s.status === "COMPLETED" && today && <><Btn onClick={() => { set({ revising: s }); go("pos"); }}>{t("Correct")}</Btn><Btn kind="danger" onClick={() => setM("void")}>{t("Cancel invoice")}</Btn></>}
        <Btn kind="primary" onClick={() => setM("print")}>{t("Print")}</Btn></>}>
        <div className="flex flex-wrap gap-4 text-xs mb-3"><StatusTag s={s.status} /><span>{when(s.created_at, config!.business.timezone)}</span><span>{s.customer_name ?? t("Walk-in customer")}</span><span>{t("Cashier")}: {s.cashier_name}</span>{s.closed_reason && <span>{t("Reason")}: {s.closed_reason}</span>}{s.replaced_by_invoice && <span>→ {s.replaced_by_invoice}</span>}</div>
        <Table rows={s.items} cols={[{ key: "description", label: "Item", render: (i) => <>{i.description}<div className="text-slate-500">{i.serial_no} {i.batches}</div></> }, { key: "qty_micro", label: "Qty", right: true, render: (i) => `${qty(i.qty_micro)} ${i.unit_symbol ?? ""}` }, { key: "returned_micro", label: "Refund", right: true, render: (i) => (i.returned_micro ? qty(i.returned_micro) : "") }, { key: "unit_price_cents", label: "Price", right: true, render: (i) => money(i.unit_price_cents) }, { key: "discount_cents", label: "Discount", right: true, render: (i) => money(i.discount_cents) }, { key: "line_total_cents", label: "Total", right: true, render: (i) => money(i.line_total_cents) }]} />
        <div className="text-right mt-3 text-sm font-semibold tabular-nums">{t("Total")} {money(s.net_total_cents)}</div>
        {s.returns.map((r: Row) => <div key={r.return_number} className="text-right text-xs">{r.return_number}: −{money(r.refund_total_cents)} ({r.reason})</div>)}
      </Modal>}
      {s && m === "print" && <ReceiptModal sale={s} onClose={() => { setM(null); void open(s); }} />}
      {s && m === "void" && <Modal title={t("Cancel invoice")} onClose={() => setM(null)} footer={<Btn kind="danger" busy={act.busy} disabled={!reason.trim()} onClick={() => act.run(async () => { const r = await withApproval((approvals) => call("sale_void", { id: s.id, reason, approvals })); if (r) await after(`${s.invoice_number} cancelled. Stock and balances were put back.`); return r; })}>{t("Cancel invoice")}</Btn>}><Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field></Modal>}
      {s && m === "return" && <ReturnModal s={s} onClose={() => setM(null)} onDone={(r) => after(`${r.return_number}: ${money(r.refund_total_cents)}`)} />}
      {s && m === "deliver" && <DeliverModal s={s} onClose={() => setM(null)} onDone={() => { setM(null); setS(null); go("documents"); }} />}
    </Page>
  );
};

const ReturnModal: React.FC<{ s: Row; onClose: () => void; onDone: (r: Row) => void }> = ({ s, onClose, onDone }) => {
  const act = useAction();
  const [id] = useState(newId);
  const [l, setL] = useState<Record<number, { q: string; c: string }>>({});
  const [method, setMethod] = useState(s.credit_cents > 0 ? "CREDIT_NOTE" : "CASH");
  const [reason, setReason] = useState("");
  const items = Object.entries(l).filter(([, v]) => v.q.trim()).map(([k, v]) => ({ sale_item_id: Number(k), qty_micro: toMicro(v.q) ?? -1, condition: v.c }));
  return (
    <Modal wide title={`${t("Return items")}: ${s.invoice_number}`} onClose={onClose} footer={<Btn kind="primary" busy={act.busy} disabled={!items.length || !reason.trim()} onClick={() => act.run(async () => { const r = await withApproval((approvals) => call("sale_return", { client_request_id: id, sale_id: s.id, method, reason, items, approvals })); if (r) onDone(r); return r; })}>{t("Refund")}</Btn>}>
      <Table rows={(s.items as Row[]).filter((i) => i.qty_micro > i.returned_micro)} cols={[{ key: "description", label: "Item" }, { key: "x", label: "Stock", right: true, render: (i) => `${qty(i.qty_micro - i.returned_micro)} ${i.unit_symbol ?? ""}` },
        { key: "q", label: "Qty", render: (i) => <Num qty aria-label={`Return ${i.description}`} className="!w-24 !py-1" value={l[i.id]?.q ?? ""} placeholder={plainQty(i.qty_micro - i.returned_micro)} onChange={(q) => setL({ ...l, [i.id]: { c: l[i.id]?.c ?? "GOOD", q } })} /> },
        { key: "c", label: "Status", render: (i) => i.item_kind === "PRODUCT" && <Select className="!py-1" value={l[i.id]?.c ?? "GOOD"} onChange={(e) => setL({ ...l, [i.id]: { q: l[i.id]?.q ?? "", c: e.target.value } })}><option value="GOOD">{t("Good")}</option><option value="DAMAGED">{t("Damaged")}</option><option value="EXPIRED">{t("Expired")}</option></Select> }]} />
      <div className="grid grid-cols-2 gap-3 mt-3"><Field label="Refund"><Select value={method} onChange={(e) => setMethod(e.target.value)}><option value="CASH">{t("Cash refund")}</option>{s.customer_id && <option value="CREDIT_NOTE">{t("Credit to account")}</option>}</Select></Field><Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div>
    </Modal>
  );
};

const DeliverModal: React.FC<{ s: Row; onClose: () => void; onDone: () => void }> = ({ s, onClose, onDone }) => {
  const act = useAction();
  const items = (s.items as Row[]).filter((i) => i.item_kind === "PRODUCT");
  const [q, setQ] = useState<Record<number, string>>(() => Object.fromEntries(items.map((i) => [i.id, plainQty(i.qty_micro - i.returned_micro)])));
  const [address, setAddress] = useState(s.customer_address ?? "");
  return <Modal wide title={t("Delivery note")} onClose={onClose} footer={<Btn kind="primary" busy={act.busy} onClick={() => act.run(async () => { await call("delivery_create", { sale_id: s.id, address, items: items.map((i) => ({ sale_item_id: i.id, qty_micro: q[i.id].trim() ? toMicro(q[i.id]) ?? -1 : 0 })) }); onDone(); }, "Delivery note created.")}>{t("Save")}</Btn>}>
    <Table rows={items} cols={[{ key: "description", label: "Item" }, { key: "q", label: "Qty", render: (i) => <Num qty className="!w-28 !py-1" value={q[i.id]} onChange={(v) => setQ({ ...q, [i.id]: v })} /> }]} />
    <Field label="Address" className="mt-3"><Input value={address} onChange={(e) => setAddress(e.target.value)} /></Field></Modal>;
};
