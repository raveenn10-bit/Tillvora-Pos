import React, { useState } from "react";
import { CalendarClock, FileText, Package, ReceiptText, RefreshCw, ShoppingCart, TrendingUp, TriangleAlert, Truck, Users, Wallet, Wrench } from "lucide-react";
import { useApp, type Screen } from "@/store";
import { demo } from "@/lib/edition";
import { call, pickSave, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { money, qty } from "@/lib/units";
import { Btn, Field, Input, Note, Page, Table, Tabs, useAction, useLoad } from "@/ui";
import { methodName, sheet, when } from "@/lib/print";
import { SheetModal } from "./Documents";
import { Insights, ProLock } from "./Insights";

const back = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const Box: React.FC<{ title: string; to?: Screen; more?: string; className?: string; children: React.ReactNode }> = ({ title, to, more, className = "", children }) => { const go = useApp((s) => s.go); return <section className={`panel p-4 ${className}`}><div className="flex items-center justify-between mb-3"><h2 className="text-sm font-semibold">{t(title)}</h2>{to && <button type="button" className="text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline" onClick={() => go(to)}>{t(more ?? "See all")}</button>}</div>{children}</section>; };
const Line2: React.FC<{ a: React.ReactNode; b: React.ReactNode; sub?: React.ReactNode }> = ({ a, b, sub }) => <li className="flex items-center justify-between gap-3 py-2 text-sm border-t first:border-0 border-slate-100 dark:border-slate-800"><span className="min-w-0"><span className="block truncate">{a}</span>{sub && <span className="block text-xs text-slate-500 dark:text-slate-400">{sub}</span>}</span><b className="tabular-nums whitespace-nowrap">{b}</b></li>;

export const Dashboard: React.FC = () => (useApp((s) => s.config!.pro) ? <Insights /> : <Basic />);
const Basic: React.FC = () => {
  const { go, has, can, config } = useApp(), day = config!.today, from = back(day, 13);
  const { data: d, error, reload } = useLoad("dashboard");
  const daily = useLoad<Row[]>("report_table", { kind: "daily", from, to: day }), pays = useLoad<Row[]>("report_table", { kind: "payments", from: day, to: day }), low = useLoad<Row[]>("report_table", { kind: "low_stock", from: day, to: day }), last = useLoad<Row[]>("sale_search", { query: "" });
  const all = () => { void reload(); void daily.reload(); void pays.reload(); void low.reload(); void last.reload(); };
  const days = Array.from({ length: 14 }, (_, i) => { const k = back(day, 13 - i); return { k, v: (daily.data ?? []).find((r) => r.day === k)?.sales_cents ?? 0 }; }), top = Math.max(1, ...days.map((x) => x.v)), yesterday = days[12].v, today = days[13].v;
  const Card: React.FC<{ l: string; v: string; icon: React.ElementType; to?: Screen; warn?: boolean; sub?: string }> = ({ l, v, icon: I, to, warn, sub }) => <button type="button" onClick={() => to && go(to)} className="panel p-4 text-left hover:border-blue-500 flex gap-3 items-start"><span className={`rounded-lg p-2.5 ${warn ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300" : "bg-blue-50 text-blue-700 dark:bg-slate-800 dark:text-blue-300"}`}><I className="w-5 h-5" /></span><span className="min-w-0"><span className="block text-xs font-medium text-slate-600 dark:text-slate-400">{t(l)}</span><span className={`block text-2xl font-bold tabular-nums leading-tight mt-0.5 ${warn ? "text-rose-700 dark:text-rose-400" : ""}`}>{v}</span>{sub && <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">{sub}</span>}</span></button>;
  return (
    <Page title="Dashboard" actions={<>{can("pos.bill") && <Btn kind="primary" onClick={() => go("pos")}><ShoppingCart className="w-4 h-4" />{t("New bill")}</Btn>}<Btn onClick={all}><RefreshCw className="w-4 h-4" />{t("Refresh")}</Btn></>}>
      {error && <Note kind="bad">{error}</Note>}
      {d && <>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card l="Sales today" icon={TrendingUp} v={money(d.today.net_sales_cents)} to="reports" sub={`${t("Yesterday")} ${money(yesterday)}`} /><Card l="Profit today" icon={Wallet} v={money(d.today.gross_profit_cents)} to="reports" /><Card l="Bills today" icon={ReceiptText} v={String(d.today.invoice_count)} to="sales" sub={d.today.invoice_count ? `${t("Average bill")} ${money(Math.round(today / d.today.invoice_count))}` : undefined} /><Card l="Low stock" icon={TriangleAlert} v={String(d.low_stock)} warn={d.low_stock > 0} to="inventory" />
          <Card l="Customers owe" icon={Users} v={money(d.receivable_cents)} to="customers" /><Card l="We owe suppliers" icon={Truck} v={money(d.payable_cents)} to="suppliers" /><Card l="Cash in drawers" icon={Wallet} v={money(d.drawer_cash_cents ?? 0)} to="shifts" sub={`${t("Open shifts")}: ${d.open_shifts ?? 0}`} /><Card l="Stock value" icon={Package} v={money(d.stock_value_cents)} to="inventory" />
          {has("batch_expiry") ? <Card l="Near expiry" icon={CalendarClock} v={String(d.expiring)} warn={d.expiring > 0} to="reports" /> : has("repair_jobs") ? <Card l="Repairs" icon={Wrench} v={String(d.open_repairs)} to="repairs" /> : has("quotations") ? <Card l="Open quotations" icon={FileText} v={String(d.open_quotes)} to="documents" /> : <Card l="Products" icon={Package} v={String(d.products)} to="inventory" />}
        </div>
        <ProLock />
        <div className="grid lg:grid-cols-3 gap-3">
          <Box title="Sales in the last 14 days" to="reports" more="Reports" className="lg:col-span-2"><div className="flex items-end gap-1.5 h-44" role="img" aria-label={days.map((x) => `${x.k} ${money(x.v)}`).join(", ")}>{days.map((x, i) => <div key={x.k} title={`${x.k}: ${money(x.v)}`} className="flex-1 min-w-0 h-full flex flex-col justify-end items-center gap-1"><div className={`w-full max-w-[2.6rem] rounded-t ${i === 13 ? "bg-blue-600" : "bg-blue-300 dark:bg-blue-800"}`} style={{ height: `${x.v ? Math.max(3, (x.v / top) * 84) : 1}%` }} /><span className={`text-tiny tabular-nums ${i === 13 ? "font-bold" : "text-slate-500 dark:text-slate-400"}`}>{x.k.slice(8)}</span></div>)}</div></Box>
          <Box title="How today's bills were paid">{pays.data?.length ? <ul>{pays.data.map((r) => <Line2 key={r.method} a={methodName(r.method)} sub={`${t("Bills")}: ${r.payments}`} b={money(r.amount_cents)} />)}</ul> : <p className="text-sm text-slate-500 py-6 text-center">{t("No sales yet.")}</p>}</Box>
          <Box title="Best sellers, last 30 days">{d.top.length ? <ul>{(d.top as Row[]).slice(0, 6).map((r) => <Line2 key={r.item} a={r.item} b={money(r.net_cents)} />)}</ul> : <p className="text-sm text-slate-500 py-6 text-center">{t("No sales yet.")}</p>}</Box>
          <Box title="Latest bills" to="sales">{last.data?.length ? <ul>{last.data.slice(0, 6).map((r) => <Line2 key={r.id} a={r.invoice_number} sub={`${when(r.created_at, config!.business.timezone)}${r.customer_name ? `, ${r.customer_name}` : ""}`} b={money(r.net_total_cents)} />)}</ul> : <p className="text-sm text-slate-500 py-6 text-center">{t("No sales yet.")}</p>}</Box>
          <Box title="Order these soon" to="inventory">{low.data?.length ? <ul>{low.data.slice(0, 6).map((r) => <Line2 key={r.code} a={r.name} sub={r.supplier ?? undefined} b={<span className="text-rose-700 dark:text-rose-400">{qty(r.stock_micro)} {r.unit}</span>} />)}</ul> : <p className="text-sm text-slate-500 py-6 text-center">{t("Nothing is low.")}</p>}</Box>
        </div>
      </>}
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
  const [from, setFrom] = useState(demo ? back(cfg.today, 29) : cfg.today);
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
    <Page title="Reports" actions={<><Btn onClick={() => { setFrom(cfg.today); setTo(cfg.today); }}>{t("Today")}</Btn><Btn onClick={() => { setFrom(month); setTo(cfg.today); }}>{t("This month")}</Btn>{!demo && <><Btn busy={act.busy} onClick={() => save("xlsx")}>Excel</Btn><Btn busy={act.busy} onClick={() => save("csv")}>CSV</Btn><Btn kind="primary" disabled={kind === "summary" ? !sum.data : !rows.length} onClick={() => setPdf(true)}>{t("Print")} / PDF</Btn></>}</>}>
      <div className="flex gap-3"><Field label="From"><Input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} /></Field><Field label="To"><Input type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} /></Field></div>
      <Tabs value={kind} onChange={setKind} tabs={KINDS} />
      {err && <Note kind="bad">{err}</Note>}
      {kind === "summary" && !err && sum.data && <dl className="panel p-4 max-w-xl text-sm tabular-nums">{SUMMARY.map(([l, k, s]) => <div key={k} className={`flex justify-between py-1.5 ${s === 0 ? "font-semibold border-t border-slate-300 dark:border-slate-600" : ""}`}><dt>{t(l)}</dt><dd data-testid={k}>{s < 0 && sum.data![k] ? "−" : ""}{money(sum.data![k])}</dd></div>)}<p className="text-xs text-slate-500 pt-3">{sum.data.invoice_count} invoices. Discounts given {money(sum.data.discount_cents)}. Service income {money(sum.data.service_revenue_cents)}.</p></dl>}
      {kind !== "summary" && !err && <Table rows={rows} empty={t("No records for these dates.")} cols={(keys.length ? keys : ["-"]).map((k) => ({ key: k, label: label(k), right: num(k), render: (r) => show(k, r[k]) }))} />}
      {pdf && <SheetModal title={t(name)} name={`Tillvora_${kind}_${from}_${to}`} build={build} onClose={() => setPdf(false)} />}
    </Page>
  );
};
