import React, { useState } from "react";
import { useApp, type Screen } from "@/store";
import { call, pickSave, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { money, qty } from "@/lib/units";
import { Btn, Field, Input, Note, Page, Table, Tabs, useAction, useLoad } from "@/ui";
import { sheet } from "@/lib/print";
import { SheetModal } from "./Documents";

export const Dashboard: React.FC = () => {
  const { data: d, error, reload } = useLoad("dashboard");
  const { go, has } = useApp();
  const Card: React.FC<{ l: string; v: string; to?: Screen; warn?: boolean; big?: boolean }> = ({ l, v, to, warn, big }) => { const C = to ? "button" : "div"; return <C {...(to ? { type: "button" as const, onClick: () => go(to) } : {})} className={`panel p-4 text-left ${to ? "hover:border-blue-500" : ""} ${big ? "col-span-2" : ""}`}><div className="text-xs text-slate-600 dark:text-slate-400">{t(l)}</div><div className={`tabular-nums font-semibold mt-1 ${big ? "text-3xl" : "text-xl"} ${warn ? "text-rose-700 dark:text-rose-400" : ""}`}>{v}</div></C>; };
  return (
    <Page title="Dashboard" actions={<Btn onClick={reload}>{t("Refresh")}</Btn>}>
      {error && <Note kind="bad">{error}</Note>}
      {d && <><div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card big l="Net sales" v={money(d.today.net_sales_cents)} to="reports" /><Card l="Gross profit" v={money(d.today.gross_profit_cents)} to="reports" /><Card l="Invoices" v={String(d.today.invoice_count)} to="sales" />
        <Card l="Customers owe" v={money(d.receivable_cents)} to="customers" /><Card l="We owe suppliers" v={money(d.payable_cents)} to="suppliers" /><Card l="Stock value" v={money(d.stock_value_cents)} to="inventory" /><Card l="Low stock" v={String(d.low_stock)} warn={d.low_stock > 0} to="inventory" />
        {has("batch_expiry") && <Card l="Near expiry" v={String(d.expiring)} warn={d.expiring > 0} to="reports" />}{has("repair_jobs") && <Card l="Repairs" v={String(d.open_repairs)} to="repairs" />}{has("quotations") && <Card l="Quotation" v={String(d.open_quotes)} to="documents" />}
      </div><h2 className="text-sm font-semibold pt-2">Best sellers, last 30 days</h2><Table rows={d.top} empty="No sales yet." cols={[{ key: "item", label: "Item" }, { key: "n", label: "Total", right: true, render: (r) => money(r.net_cents) }]} /></>}
    </Page>
  );
};

const KINDS: [string, string][] = [["summary", "Profit"], ["daily", "By day"], ["products", "By item"], ["categories", "By category"], ["cashiers", "By cashier"], ["payments", "Payment methods"], ["returns", "Returns"], ["expenses", "Expenses"], ["stock", "Stock value"], ["low_stock", "Low stock"], ["expiry", "Near expiry"], ["receivables", "Customers owe"], ["payables", "We owe suppliers"], ["audit", "Activity log"]];
const SUMMARY: [string, string, number][] = [["Sales including tax", "total_sales_cents", 1], ["Returns", "total_returns_cents", -1], ["Tax", "tax_cents", -1], ["Net sales", "net_sales_cents", 0], ["Cost of sales", "cogs_cents", -1], ["Gross profit", "gross_profit_cents", 0], ["Income", "other_income_cents", 1], ["Expenses", "recorded_expenses_cents", -1], ["Operating profit", "operating_profit_cents", 0]];
const label = (k: string) => { const s = k.replace(/_(cents|micro)$/, "").replace(/_/g, " "); return s[0].toUpperCase() + s.slice(1); };
const show = (k: string, v: unknown) => (v === null || v === undefined ? "" : k.endsWith("_cents") ? money(v as number) : k.endsWith("_micro") ? qty(v as number) : String(v));

export const Reports: React.FC = () => {
  const cfg = useApp((s) => s.config)!, toast = useApp((s) => s.toast);
  const [kind, setKind] = useState("summary");
  const [from, setFrom] = useState(cfg.today);
  const [to, setTo] = useState(cfg.today);
  const sum = useLoad("report_summary", { from, to }, kind === "summary");
  const tab = useLoad<Row[]>("report_table", { kind, from, to }, kind !== "summary");
  const [pdf, setPdf] = useState(false);
  const act = useAction();
  const err = kind === "summary" ? sum.error : tab.error;
  const rows = kind === "summary" ? [] : tab.data ?? [], keys = rows.length ? Object.keys(rows[0]) : [];
  const num = (k: string) => /_(cents|micro|days)$|^(invoices|payments)$/.test(k);
  const name = KINDS.find((k) => k[0] === kind)![1];
  const month = cfg.today.slice(0, 8) + "01";
  const save = (format: string) => act.run(async () => { const n = `Tillvora_${kind}_${from}_${to}.${format}`; const path = await pickSave(n); if (path === undefined) return null; toast(`Saved to ${(await call("report_export", { kind, from, to, format, path })).path}`); return 1; });
  const build = (paper: string) => sheet(cfg, { paper, title: `${t(name)}`, meta: [[t("From"), from], [t("To"), to]], ...(kind === "summary" ? { cols: [{ label: "", w: 0.7 }, { label: cfg.business.currency_code, w: 0.3, right: true }], rows: SUMMARY.map(([l, k, s]) => [t(l), `${s < 0 ? "−" : ""}${money(sum.data![k])}`]) } : { cols: keys.map((k) => ({ label: label(k), w: 1 / keys.length, right: num(k) })), rows: rows.map((r) => keys.map((k) => show(k, r[k]))) }) });
  return (
    <Page title="Reports" actions={<><Btn onClick={() => { setFrom(cfg.today); setTo(cfg.today); }}>{t("Today")}</Btn><Btn onClick={() => { setFrom(month); setTo(cfg.today); }}>{t("This month")}</Btn><Btn busy={act.busy} onClick={() => save("xlsx")}>Excel</Btn><Btn busy={act.busy} onClick={() => save("csv")}>CSV</Btn><Btn kind="primary" disabled={kind === "summary" ? !sum.data : !rows.length} onClick={() => setPdf(true)}>{t("Print")} / PDF</Btn></>}>
      <div className="flex gap-3"><Field label="From"><Input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} /></Field><Field label="To"><Input type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} /></Field></div>
      <Tabs value={kind} onChange={setKind} tabs={KINDS} />
      {err && <Note kind="bad">{err}</Note>}
      {kind === "summary" && !err && sum.data && <dl className="panel p-4 max-w-xl text-sm tabular-nums">{SUMMARY.map(([l, k, s]) => <div key={k} className={`flex justify-between py-1.5 ${s === 0 ? "font-semibold border-t border-slate-300 dark:border-slate-600" : ""}`}><dt>{t(l)}</dt><dd data-testid={k}>{s < 0 && sum.data![k] ? "−" : ""}{money(sum.data![k])}</dd></div>)}<p className="text-xs text-slate-500 pt-3">{sum.data.invoice_count} invoices. Discounts given {money(sum.data.discount_cents)}. Service income {money(sum.data.service_revenue_cents)}.</p></dl>}
      {kind !== "summary" && !err && <Table rows={rows} empty={t("No records for these dates.")} cols={(keys.length ? keys : ["-"]).map((k) => ({ key: k, label: label(k), right: num(k), render: (r) => show(k, r[k]) }))} />}
      {pdf && <SheetModal title={t(name)} name={`Tillvora_${kind}_${from}_${to}`} build={build} onClose={() => setPdf(false)} />}
    </Page>
  );
};
