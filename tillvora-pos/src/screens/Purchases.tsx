import React, { useState } from "react";
import { useApp } from "@/store";
import { call, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { money, plain, plainQty, qty, toCents, toMicro } from "@/lib/units";
import { Btn, Check, Field, Input, Modal, newId, Note, Num, Page, Select, Table, Tabs, useAction, useLoad } from "@/ui";
import { sheet } from "@/lib/print";
import { SheetModal } from "./Documents";
import { StatusTag } from "./Sales";

const need = (v: number | null, w: string) => { if (v === null) throw new Error(`Check the ${w}`); return v; };
export const Purchases: React.FC = () => {
  const cfg = useApp((s) => s.config)!;
  const [tab, setTab] = useState("g");
  const { data, error, reload, setData } = useLoad("purchase_list");
  const [form, setForm] = useState<{ po: boolean; from?: Row } | null>(null);
  const [g, setG] = useState<Row | null>(null);
  const [doc, setDoc] = useState<Row | null>(null);
  const act = useAction();
  return (
    <Page title="Purchases" actions={<><Btn onClick={() => setForm({ po: true })}>New purchase order</Btn><Btn kind="primary" onClick={() => setForm({ po: false })}>Receive goods</Btn></>}>
      <Tabs value={tab} onChange={setTab} tabs={[["g", "Goods received"], ["o", "Purchase orders"], ["r", "Returns to supplier"]]} />
      {error && <Note kind="bad">{error}</Note>}
      {tab === "g" && <Table rows={data?.grns ?? []} onRow={(r) => act.run(async () => setG(await call("grn_get", { id: r.id })))} cols={[{ key: "grn_number", label: "Code" }, { key: "purchase_date", label: "Date" }, { key: "supplier_name", label: "Supplier" }, { key: "supplier_invoice_no", label: "Invoice" }, { key: "due_date", label: "Due" }, { key: "total_cents", label: "Total", right: true, render: (r) => money(r.total_cents) }, { key: "paid_cents", label: "Paid", right: true, render: (r) => money(r.paid_cents) }]} />}
      {tab === "o" && <Table rows={data?.orders ?? []} cols={[{ key: "po_number", label: "Code" }, { key: "expected_date", label: "Date" }, { key: "supplier_name", label: "Supplier" }, { key: "status", label: "Status", render: (r) => <StatusTag s={r.status} /> }, { key: "total_cents", label: "Total", right: true, render: (r) => money(r.total_cents) }, { key: "a", label: "", render: (r) => <div className="flex gap-1 justify-end"><Btn className="!py-1" onClick={() => act.run(async () => setDoc(await call("po_get", { id: r.id })))}>{t("Print")}</Btn>{["SENT", "PARTIAL"].includes(r.status) && <Btn className="!py-1" kind="primary" onClick={() => act.run(async () => setForm({ po: false, from: await call("po_get", { id: r.id }) }))}>Receive</Btn>}{r.status === "SENT" && <Btn className="!py-1" kind="danger" onClick={() => act.run(async () => { await call("document_status", { entity: "po", id: r.id, status: "CANCELLED" }); await reload(); })}>{t("Cancel")}</Btn>}</div> }]} />}
      {tab === "r" && <Table rows={data?.returns ?? []} cols={[{ key: "return_number", label: "Code" }, { key: "supplier_name", label: "Supplier" }, { key: "product_name", label: "Item" }, { key: "reason", label: "Reason" }, { key: "q", label: "Qty", right: true, render: (r) => qty(r.qty_base_micro) }, { key: "c", label: "Amount", right: true, render: (r) => money(r.refund_cents) }]} />}
      {form && <PurchaseForm {...form} onClose={() => setForm(null)} onDone={() => { setForm(null); setTab(form.po ? "o" : "g"); void reload(); }} />}
      {g && <GrnView g={g} onClose={() => setG(null)} onReturned={(d) => { setData(d as Row); setG(null); setTab("r"); }} />}
      {doc && <SheetModal title={doc.po_number} name={doc.po_number} onClose={() => setDoc(null)} build={(paper) => sheet(cfg, { paper, title: `Purchase order ${doc.po_number}`, meta: [[t("Supplier"), doc.supplier_name], [t("Address"), doc.supplier_address ?? ""], ["Expected", doc.expected_date ?? ""]], cols: [{ label: t("Item"), w: 0.55 }, { label: t("Qty"), w: 0.15, right: true }, { label: t("Cost price"), w: 0.15, right: true }, { label: t("Amount"), w: 0.15, right: true }], rows: doc.items.map((i: Row) => [`${i.product_code} ${i.name}`, `${qty(i.qty_micro)} ${i.unit_symbol}`, money(i.unit_cost_cents), money(Math.round((i.qty_micro * i.unit_cost_cents) / 1e6))]), totals: [[t("Total"), money(doc.total_cents)]], foot: doc.notes ?? "", sign: true })} />}
    </Page>
  );
};

const PurchaseForm: React.FC<{ po: boolean; from?: Row; onClose: () => void; onDone: () => void }> = ({ po, from, onClose, onDone }) => {
  const cfg = useApp((s) => s.config)!;
  const sup = useLoad<Row[]>("supplier_list");
  const [id] = useState(newId);
  const [h, setH] = useState<Row>({ supplier_id: from?.supplier_id ?? "", date: po ? "" : cfg.today, inv: "", discount: "", tax: "", paid: "", drawer: false, notes: "" });
  const [lines, setLines] = useState<Row[]>(() => ((from?.items ?? []) as Row[]).filter((i) => i.received_base_micro < i.base_qty_micro).map((i) => ({ product_id: i.product_id, name: i.name, tb: i.track_batches, ts: i.track_serials, unit_id: i.unit_id, units: [{ unit_id: i.unit_id, symbol: i.unit_symbol }], variants: [], qty: plainQty(Math.round(((i.base_qty_micro - i.received_base_micro) / i.base_qty_micro) * i.qty_micro)), cost: plain(i.unit_cost_cents) })));
  const [q, setQ] = useState("");
  const found = useLoad("product_list", { query: q, limit: 8 }, q.trim().length > 1);
  const act = useAction();
  const L = (i: number, p: Row) => setLines(lines.map((x, n) => (n === i ? { ...x, ...p } : x)));
  const total = lines.reduce((a, l) => a + Math.round(((toMicro(l.qty) ?? 0) * (toCents(l.cost || "0") ?? 0)) / 1e6), 0);
  const save = () => act.run(async () => {
    const base = (l: Row) => ({ product_id: l.product_id, unit_id: l.unit_id, qty_micro: need(toMicro(l.qty), `quantity of ${l.name}`), unit_cost_cents: need(toCents(l.cost || "0"), `cost of ${l.name}`) });
    if (!h.supplier_id) throw new Error("Choose the supplier");
    if (po) await call("po_create", { supplier_id: Number(h.supplier_id), expected_date: h.date || null, notes: h.notes, items: lines.map(base) });
    else await call("grn_create", { client_request_id: id, supplier_id: Number(h.supplier_id), po_id: from?.id ?? null, supplier_invoice_no: h.inv, purchase_date: h.date, discount_cents: need(toCents(h.discount || "0"), "discount"), tax_cents: need(toCents(h.tax || "0"), "tax"), paid_cents: need(toCents(h.paid || "0"), "paid amount"), paid_from_drawer: h.drawer, items: lines.map((l) => ({ ...base(l), variant_id: l.variant_id, batch_number: l.batch, expiry_date: l.exp || null, serials: (l.serials ?? "").split(/[\n,]/), new_retail_cents: l.retail ? need(toCents(l.retail), `retail price of ${l.name}`) : null })) });
    onDone();
  }, "Saved.");
  return (
    <Modal wide title={po ? "New purchase order" : from ? `Receive ${from.po_number}` : "Receive goods"} onClose={onClose} footer={<><span className="mr-auto text-sm font-semibold tabular-nums self-center">{t("Total")} {money(total)}</span><Btn kind="primary" busy={act.busy} disabled={!lines.length} onClick={save}>{t("Save")}</Btn></>}>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3"><Field label="Supplier"><Select disabled={!!from} value={h.supplier_id} onChange={(e) => setH({ ...h, supplier_id: e.target.value })}><option value="" />{sup.data?.filter((s) => s.is_active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field><Field label={po ? "Expected date" : "Date"}><Input type="date" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} /></Field>{po ? <Field label="Notes" className="col-span-2"><Input value={h.notes} onChange={(e) => setH({ ...h, notes: e.target.value })} /></Field> : <><Field label="Supplier invoice number"><Input value={h.inv} onChange={(e) => setH({ ...h, inv: e.target.value })} /></Field></>}</div>
      {sup.data?.length === 0 && <div className="mt-2"><Note kind="warn">Add the supplier first, under Suppliers.</Note></div>}
      <div className="relative my-3"><Input aria-label="Find product" placeholder={`${t("Add product")}…`} value={q} onChange={(e) => setQ(e.target.value)} />{q.trim().length > 1 && found.data && <div className="absolute z-10 left-0 right-0 panel shadow-lg">{found.data.items.map((p: Row) => <button key={p.id} type="button" className="row" onClick={() => { setLines([...lines, { product_id: p.id, name: p.name, tb: p.track_batches, ts: p.track_serials, unit_id: p.base_unit_id, units: p.units, variants: p.variants, qty: "1", cost: p.cost_per_base_cents ? plain(p.cost_per_base_cents) : "" }]); setQ(""); }}><span>{p.name}</span><span className="text-slate-500">{p.product_code}</span></button>)}{!found.data.items.length && <div className="px-3 py-2 text-xs">{t("Nothing found")}</div>}</div>}</div>
      {lines.map((l, i) => <div key={i} className="panel p-2 mb-2 flex flex-wrap gap-2 items-end"><div className="w-44 text-xs font-medium pb-2">{l.name}</div><Field label="Qty" className="w-20"><Num qty value={l.qty} onChange={(v) => L(i, { qty: v })} /></Field><Field label="Unit" className="w-20"><Select value={l.unit_id} onChange={(e) => L(i, { unit_id: Number(e.target.value) })}>{l.units.map((u: Row) => <option key={u.unit_id} value={u.unit_id}>{u.symbol}</option>)}</Select></Field><Field label="Cost price" className="w-24"><Num value={l.cost} onChange={(v) => L(i, { cost: v })} /></Field>
        {!po && <><Field label="New retail price" className="w-28"><Num value={l.retail ?? ""} onChange={(v) => L(i, { retail: v })} /></Field>{l.variants.length > 0 && <Field label="Size / colour" className="w-32"><Select value={l.variant_id ?? ""} onChange={(e) => L(i, { variant_id: Number(e.target.value) || undefined })}><option value="" />{l.variants.map((v: Row) => <option key={v.id} value={v.id}>{v.variant_name}</option>)}</Select></Field>}{!!l.tb && <><Field label="Batch number" className="w-28"><Input value={l.batch ?? ""} onChange={(e) => L(i, { batch: e.target.value })} /></Field><Field label="Expiry" className="w-36"><Input type="date" value={l.exp ?? ""} onChange={(e) => L(i, { exp: e.target.value })} /></Field></>}{!!l.ts && <Field label="Serial / IMEI, one on each line" className="w-56"><textarea className="input h-16" value={l.serials ?? ""} onChange={(e) => L(i, { serials: e.target.value })} /></Field>}</>}
        <Btn className="ml-auto" onClick={() => setLines(lines.filter((_, n) => n !== i))}>{t("Delete")}</Btn></div>)}
      {!po && <div className="grid grid-cols-2 md:grid-cols-4 gap-3 items-end"><Field label="Discount"><Num value={h.discount} onChange={(v) => setH({ ...h, discount: v })} /></Field><Field label="Tax"><Num value={h.tax} onChange={(v) => setH({ ...h, tax: v })} /></Field><Field label="Paid"><Num value={h.paid} onChange={(v) => setH({ ...h, paid: v })} /></Field><Check label="Paid from the cash drawer" checked={h.drawer} onChange={(v) => setH({ ...h, drawer: v })} /></div>}
    </Modal>
  );
};

const GrnView: React.FC<{ g: Row; onClose: () => void; onReturned: (d: Row) => void }> = ({ g, onClose, onReturned }) => {
  const [r, setR] = useState<Row | null>(null);
  const p = useLoad("product_get", { id: r?.product_id }, !!r);
  const act = useAction();
  return <Modal wide title={`${g.grn_number}  ${g.supplier_name}`} onClose={onClose}>
    <Table rows={g.items} cols={[{ key: "name", label: "Item" }, { key: "batch_number", label: "Batch number", render: (i) => [i.batch_number, i.expiry_date].filter(Boolean).join(", ") }, { key: "q", label: "Qty", right: true, render: (i) => `${qty(i.qty_micro)} ${i.unit_symbol}` }, { key: "c", label: "Cost price", right: true, render: (i) => money(i.unit_cost_cents) }, { key: "t", label: "Total", right: true, render: (i) => money(i.line_total_cents) }, { key: "a", label: "", render: (i) => <Btn className="!py-1" onClick={() => setR({ product_id: i.product_id, name: i.name, batch_id: i.batch_id, unit_id: i.unit_id, cost: i.unit_cost_cents, q: "", refund: "", reason: "" })}>Return</Btn> }]} />
    <div className="text-right text-sm font-semibold mt-2 tabular-nums">{t("Total")} {money(g.total_cents)}</div>
    {r && <div className="panel p-3 mt-3 grid grid-cols-2 md:grid-cols-4 gap-3 items-end"><b className="col-span-full text-xs">Return {r.name}</b><Field label="Qty"><Num qty value={r.q} onChange={(v) => setR({ ...r, q: v, refund: plain(Math.round(((toMicro(v) ?? 0) * r.cost) / 1e6)) })} /></Field><Field label="Refund"><Num value={r.refund} onChange={(v) => setR({ ...r, refund: v })} /></Field>{!!p.data?.track_serials && <Field label="Serial / IMEI"><Select value={r.serial_id ?? ""} onChange={(e) => setR({ ...r, serial_id: Number(e.target.value) })}><option value="" />{p.data.serials.filter((s: Row) => s.purchase_id === g.id && s.status === "IN_STOCK").map((s: Row) => <option key={s.id} value={s.id}>{s.serial_no}</option>)}</Select></Field>}{p.data && p.data.variants.length > 0 && <Field label="Size / colour"><Select value={r.variant_id ?? ""} onChange={(e) => setR({ ...r, variant_id: Number(e.target.value) })}><option value="" />{p.data.variants.map((v: Row) => <option key={v.id} value={v.id}>{v.variant_name}</option>)}</Select></Field>}<Field label="Reason"><Input value={r.reason} onChange={(e) => setR({ ...r, reason: e.target.value })} /></Field><Btn kind="primary" busy={act.busy} onClick={() => act.run(async () => onReturned(await call("purchase_return", { purchase_id: g.id, product_id: r.product_id, batch_id: r.batch_id, serial_id: r.serial_id, variant_id: r.variant_id, unit_id: r.unit_id, qty_micro: need(toMicro(r.q), "quantity"), refund_cents: need(toCents(r.refund), "refund"), reason: r.reason })), "Return recorded.")}>{t("Save")}</Btn></div>}
  </Modal>;
};
