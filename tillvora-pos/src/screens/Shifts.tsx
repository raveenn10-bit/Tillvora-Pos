import React, { useState } from "react";
import { Printer } from "lucide-react";
import { useApp } from "@/store";
import { call, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { money, toCents } from "@/lib/units";
import { Btn, Check, Field, Input, Modal, Note, Num, Page, Select, Table, Tabs, useAction, useLoad } from "@/ui";
import { methodName, output, slip, when } from "@/lib/print";

const MOVE: Record<string, string> = { OPENING: "Opening cash", CASH_IN: "Cash in", CASH_OUT: "Cash out", SALE_CASH: "Cash sales", REFUND: "Refund", PETTY_CASH: "Expense" };
/** X report while the shift is open, Z report once it is closed. */
async function report(id: number, cfg: Row) {
  const r = await call("shift_report", { id }), tz = cfg.business.timezone, closed = r.status === "CLOSED";
  const title = (k: string) => t(MOVE[k] ?? k[0] + k.slice(1).toLowerCase().replace(/_/g, " "));
  const p = await slip(cfg, t(closed ? "Shift report (Z)" : "Shift report (X)"), [
    [t("Cashier"), r.cashier_name], [t("Opened"), when(r.opened_at, tz)], ...(closed ? [[t("Closed"), when(r.closed_at, tz)] as [string, string]] : []), ["", ""],
    [t("Invoices"), String(r.sales.invoices)], [t("Cancelled bills"), String(r.voided)], [t("Discounts given"), money(r.sales.discount_cents)], [t("Net sales"), money(r.sales.net_cents), true], ["", ""],
    ...(r.payments as Row[]).map((x) => [`${methodName(x.method)} (${x.n})`, money(x.amount_cents)] as [string, string]), ["", ""],
    ...(r.moves as Row[]).map((x) => [title(x.kind), money(x.amount_cents)] as [string, string]),
    [t("Expected cash"), money(r.expected_cash_cents), true], ...(closed ? [[t("Counted cash"), money(r.actual_cash_cents), true], [t("Difference"), money(r.discrepancy_cents), true]] as [string, string, boolean][] : []),
  ], r.notes ?? "");
  return output(p.pages, p.paper, cfg);
}

const DENOMS = [5000, 2000, 1000, 500, 100, 50, 20, 10, 5, 2, 1];
export const Shifts: React.FC = () => {
  const { config, can } = useApp();
  const tz = config!.business.timezone;
  const [tab, setTab] = useState("s");
  const { data, error, reload, setData } = useLoad("shift_status");
  const [open, setOpen] = useState("");
  const [count, setCount] = useState<Record<string, string> | null>(null);
  const [notes, setNotes] = useState("");
  const [mv, setMv] = useState<Row | null>(null);
  const [z, setZ] = useState<Row | null>(null);
  const act = useAction();
  const c = data?.current as Row | null;
  const counted = count ? DENOMS.reduce((a, d) => a + d * (Number(count[d]) || 0) * 100, 0) : 0;
  return (
    <Page title="Shift & cash">
      <Tabs value={tab} onChange={setTab} tabs={[["s", "Shift & cash"], ...(can("expenses.manage") ? [["e", "Expenses & income"] as [string, string]] : [])]} />
      {error && <Note kind="bad">{error}</Note>}
      {tab === "s" && data && <>
        {!c ? <form className="panel p-4 flex gap-3 items-end max-w-md" onSubmit={(e) => { e.preventDefault(); void act.run(async () => { const v = toCents(open || "0"); if (v === null) throw new Error("Check the opening cash"); setData(await call("shift_open", { opening_cents: v })); setOpen(""); }); }}><Field label="Opening cash" className="flex-1"><Num value={open} onChange={setOpen} /></Field><Btn kind="primary" type="submit" busy={act.busy}>{t("Open shift")}</Btn></form>
          : <div className="panel p-4 space-y-3"><div className="flex flex-wrap gap-8 text-xs">{[["Opened", when(c.opened_at, tz)], ["Opening cash", money(c.opening_cash_cents)], ["Expected cash", money(c.expected_cash_cents)]].map(([a, b]) => <div key={a}><div className="text-slate-500">{t(a)}</div><b className="text-sm tabular-nums">{b}</b></div>)}<div className="ml-auto flex gap-2"><Btn busy={act.busy} onClick={() => act.run(() => report(c.id, config!))}><Printer className="w-4 h-4" />{t("Shift report")}</Btn><Btn onClick={() => setMv({ direction: "IN", amount: "", note: "" })}>{t("Cash in")}</Btn><Btn onClick={() => setMv({ direction: "OUT", amount: "", note: "" })}>{t("Cash out")}</Btn><Btn kind="primary" onClick={() => setCount({})}>{t("Close shift")}</Btn></div></div>
            <Table rows={c.movements} cols={[{ key: "created_at", label: "Date", render: (r) => when(r.created_at, tz) }, { key: "description", label: "Description" }, { key: "a", label: "Amount", right: true, render: (r) => money(r.amount_cents) }]} /></div>}
        <h2 className="text-sm font-semibold pt-2">Closed shifts</h2>
        <Table rows={data.history} onRow={setZ} cols={[{ key: "closed_at", label: "Date", render: (r) => when(r.closed_at, tz) }, { key: "cashier_name", label: "Cashier" }, { key: "e", label: "Expected cash", right: true, render: (r) => money(r.expected_cash_cents) }, { key: "a", label: "Counted cash", right: true, render: (r) => money(r.actual_cash_cents) }, { key: "d", label: "Difference", right: true, render: (r) => <b className={r.discrepancy_cents ? "text-rose-700 dark:text-rose-400" : ""}>{money(r.discrepancy_cents)}</b> }]} />
      </>}
      {tab === "e" && <Money />}
      {count && <Modal title={t("Close shift")} onClose={() => setCount(null)} footer={<Btn kind="primary" busy={act.busy} onClick={() => act.run(async () => { const r = await call("shift_close", { denominations: Object.fromEntries(DENOMS.map((d) => [d, Number(count[d]) || 0])), notes }); setCount(null); setNotes(""); setZ(r); await reload(); })}>{t("Close shift")}</Btn>}>
        <div className="grid grid-cols-3 gap-2">{DENOMS.map((d) => <label key={d} className="flex items-center gap-2 text-xs"><span className="w-10 text-right tabular-nums">{d}</span><Input type="number" min={0} value={count[d] ?? ""} onChange={(e) => setCount({ ...count, [d]: e.target.value })} /></label>)}</div>
        <div className="flex justify-between font-semibold mt-3 text-sm tabular-nums"><span>{t("Counted cash")}</span><span>{money(counted)}</span></div><Field label="Notes" className="mt-2"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field></Modal>}
      {mv && <Modal title={t(mv.direction === "IN" ? "Cash in" : "Cash out")} onClose={() => setMv(null)} footer={<Btn kind="primary" busy={act.busy} onClick={() => act.run(async () => { setData(await call("drawer_move", { direction: mv.direction, amount_cents: toCents(mv.amount) ?? 0, note: mv.note })); setMv(null); })}>{t("Save")}</Btn>}><div className="space-y-3"><Field label="Amount"><Num value={mv.amount} onChange={(v) => setMv({ ...mv, amount: v })} /></Field><Field label="Reason"><Input value={mv.note} onChange={(e) => setMv({ ...mv, note: e.target.value })} /></Field></div></Modal>}
      {z && <Modal title={`${z.cashier_name}, ${when(z.closed_at, tz)}`} onClose={() => setZ(null)} footer={<Btn kind="primary" busy={act.busy} onClick={() => act.run(() => report(z.id, config!))}><Printer className="w-4 h-4" />{t("Print shift report")}</Btn>}><dl className="text-sm space-y-2 tabular-nums">{[["Opening cash", z.opening_cash_cents], ["Expected cash", z.expected_cash_cents], ["Counted cash", z.actual_cash_cents], ["Difference", z.discrepancy_cents]].map(([a, b]) => <div key={a} className="flex justify-between"><dt>{t(a)}</dt><dd className="font-semibold">{money(b)}</dd></div>)}</dl>{z.notes && <p className="text-xs mt-3">{z.notes}</p>}</Modal>}
    </Page>
  );
};

const Money: React.FC = () => {
  const cfg = useApp((s) => s.config)!;
  const { data, setData, error } = useLoad<Row[]>("money_list");
  const blank = { kind: "EXPENSE", category: "", description: "", amount: "", date: cfg.today, drawer: false };
  const [f, setF] = useState(blank);
  const act = useAction();
  return <>
    {error && <Note kind="bad">{error}</Note>}
    <div className="panel p-3 grid grid-cols-2 md:grid-cols-4 gap-3 items-end"><Field label="Type"><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="EXPENSE">{t("Expense")}</option><option value="INCOME">{t("Income")}</option></Select></Field><Field label="Category"><Input list="money-cat" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} /></Field><datalist id="money-cat">{["Rent", "Electricity", "Water", "Salaries", "Transport", "Internet and phone", "Maintenance"].map((x) => <option key={x} value={x} />)}</datalist><Field label="Description"><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field><Field label="Amount"><Num value={f.amount} onChange={(v) => setF({ ...f, amount: v })} /></Field><Field label="Date"><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field><Check label="Cash drawer" checked={f.drawer} onChange={(v) => setF({ ...f, drawer: v })} /><Btn kind="primary" busy={act.busy} onClick={() => act.run(async () => { setData(await call("money_record", { kind: f.kind, category: f.category, description: f.description, amount_cents: toCents(f.amount) ?? 0, date: f.date, from_drawer: f.drawer })); setF(blank); }, "Saved.")}>{t("Save")}</Btn></div>
    <Table rows={(data ?? []).map((r) => ({ ...r, id: `${r.kind}${r.id}` }))} cols={[{ key: "date", label: "Date" }, { key: "kind", label: "Type", render: (r) => t(r.kind === "INCOME" ? "Income" : "Expense") }, { key: "category", label: "Category" }, { key: "description", label: "Description" }, { key: "a", label: "Amount", right: true, render: (r) => money(r.amount_cents) }]} />
  </>;
};
