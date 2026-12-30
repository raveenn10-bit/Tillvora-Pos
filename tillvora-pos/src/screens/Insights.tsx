import React, { useRef, useState } from "react";
import { GripVertical, LayoutGrid, Lock, Plus, RefreshCw, ShoppingCart, X } from "lucide-react";
import { useApp, type Screen } from "@/store";
import { demo } from "@/lib/edition";
import { call, openDownload, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { money, qty } from "@/lib/units";
import { Btn, Field, Input, Note, Page, Select, useAction, useLoad } from "@/ui";
import { methodName, when } from "@/lib/print";

/** What a Standard licence sees in place of the Professional dashboard. */
export const ProLock: React.FC = () => (
  <section className="panel p-4 flex flex-wrap items-center gap-4" data-testid="pro-lock">
    <span className="rounded-lg p-2.5 bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"><Lock className="w-5 h-5" /></span>
    <div className="flex-1 min-w-[16rem]"><h2 className="text-sm font-semibold">{t("More with Professional")}</h2><ul className="text-xs text-slate-600 dark:text-slate-300 mt-1 flex flex-wrap gap-x-5 gap-y-1">{["Compare any dates with the period before", "See your busiest hours and days", "Arrange the dashboard your own way"].map((x) => <li key={x}>{t(x)}</li>)}</ul></div>
    {!demo && <Btn onClick={() => void openDownload(true)}>{t("See Professional")}</Btn>}
  </section>
);

interface Card { id: string; w: number; h: number }
const TITLES: Record<string, string> = { net: "Net sales", profit: "Gross profit", bills: "Bills", average: "Average bill", trend: "Sales and profit", payments: "How customers paid", products: "Top products", categories: "Sales by category", receivable: "Customers owe", payable: "We owe suppliers", drawer: "Cash in drawers", stock: "Stock value", hours: "Busiest hours", days: "Busiest days", latest: "Latest bills", expiry: "Expiring soon", staff: "Sales by staff", low: "Low and out of stock" };
const LINKS: Record<string, Screen> = { receivable: "customers", payable: "suppliers", drawer: "shifts", stock: "inventory", latest: "sales", expiry: "reports", low: "inventory" };
const c = (id: string, w: number, h: number): Card => ({ id, w, h });
const FIRST: Card[] = [c("net", 1, 1), c("profit", 1, 1), c("bills", 1, 1), c("average", 1, 1), c("trend", 3, 2), c("payments", 1, 2), c("products", 2, 2), c("categories", 2, 2), c("receivable", 1, 1), c("payable", 1, 1), c("drawer", 1, 1), c("stock", 1, 1), c("hours", 2, 2), c("days", 2, 2), c("latest", 1, 2), c("low", 1, 2), c("expiry", 1, 2), c("staff", 1, 2)];
const read = (s?: string): Card[] => { try { const l = (JSON.parse(s || "null") as Card[] | null)?.filter((x) => x.id in TITLES); return l ?? FIRST; } catch { return FIRST; } };

const DAY = 864e5, at = (d: string) => Date.parse(`${d}T00:00:00Z`), iso = (n: number) => new Date(n).toISOString().slice(0, 10);
const span = (from: string, to: string) => Array.from({ length: Math.round((at(to) - at(from)) / DAY) + 1 }, (_, i) => iso(at(from) + i * DAY));
const short = (d: string) => new Date(at(d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const hour = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
const brief = (cents: number) => { const n = cents / 100, a = Math.abs(n); return a >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : a >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : n.toFixed(0); };
const Empty: React.FC<{ s?: string }> = ({ s = "No sales in this period." }) => <p className="text-sm text-slate-500 dark:text-slate-400 m-auto text-center">{t(s)}</p>;
const Tip: React.FC<{ children: React.ReactNode; right?: boolean }> = ({ children, right }) => <div className={`absolute top-0 ${right ? "left-0" : "right-0"} z-10 rounded-md bg-navy-950 text-white text-xs px-3 py-2 shadow-lg pointer-events-none tabular-nums`}>{children}</div>;
const Pick2: React.FC<{ v: string; set: (v: string) => void; o: [string, string][] }> = ({ v, set, o }) => <span className="flex rounded-md bg-slate-100 dark:bg-slate-800 p-0.5">{o.map(([k, l]) => <button key={k} type="button" aria-pressed={v === k} className={`px-2 py-0.5 rounded text-xs font-semibold ${v === k ? "bg-white dark:bg-slate-600 shadow-sm" : "text-slate-500 dark:text-slate-400"}`} onClick={() => set(k)}>{t(l)}</button>)}</span>;

const Trend: React.FC<{ d: Row; compare: boolean; by: string }> = ({ d, compare, by }) => {
  const [on, setOn] = useState<number | null>(null);
  const days = span(d.from, d.to), old = span(d.prev_from, d.prev_to), k = by === "bills" ? "bills" : "net_cents", f = (n: number) => (by === "bills" ? String(n) : money(n));
  const map = (l: Row[], ds: string[], key: string) => { const m = new Map(l.map((r) => [r.day, r[key]])); return ds.map((x) => Number(m.get(x) ?? 0)); };
  const a = map(d.daily, days, k), p = by === "bills" ? null : map(d.daily, days, "profit_cents"), b = compare ? map(d.daily_before, old, k) : null;
  const all = [...a, ...(p ?? []), ...(b ?? [])], hi = Math.max(1, ...all), lo = Math.min(0, ...all), W = 1000, H = 300, n = days.length;
  const x = (i: number) => (n === 1 ? W / 2 : (i / (n - 1)) * W), y = (v: number) => H - ((v - lo) / (hi - lo)) * H, path = (v: number[]) => v.map((q, i) => `${i ? "L" : "M"}${x(i)},${y(q)}`).join("");
  const ticks = [hi, (hi + lo) / 2, lo], few = [...new Set([0, Math.floor((n - 1) / 4), Math.floor((n - 1) / 2), Math.floor((3 * (n - 1)) / 4), n - 1])];
  return <div className="flex-1 min-h-0 flex flex-col">
    <div className="flex flex-wrap gap-x-4 text-xs text-slate-600 dark:text-slate-300 mb-2"><span><i className="inline-block w-3 h-0.5 bg-blue-600 align-middle mr-1.5" />{t(by === "bills" ? "Bills" : "Net sales")}</span>{p && <span><i className="inline-block w-3 h-0.5 bg-orange-600 align-middle mr-1.5" />{t("Profit")}</span>}{b && <span><i className="inline-block w-3 border-t-2 border-dashed border-slate-400 align-middle mr-1.5" />{t("Previous period")}</span>}</div>
    <div className="flex-1 min-h-0 flex gap-2"><div className="flex flex-col justify-between text-xs text-slate-500 dark:text-slate-400 text-right tabular-nums w-10 shrink-0">{ticks.map((v, i) => <span key={i}>{by === "bills" ? Math.round(v) : brief(v)}</span>)}</div>
      <div className="relative flex-1 min-w-0" onPointerLeave={() => setOn(null)} onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setOn(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1))))); }}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible" role="img" aria-label={days.map((q, i) => `${short(q)} ${f(a[i])}`).join(", ")}>
          {[0, H / 2, H].map((g) => <line key={g} x1={0} x2={W} y1={g} y2={g} className="stroke-slate-200 dark:stroke-slate-700" vectorEffect="non-scaling-stroke" />)}
          {n > 1 && <path d={`${path(a)}L${W},${y(0)}L0,${y(0)}Z`} className="fill-blue-600/10" />}
          {b && <path d={path(b)} fill="none" strokeDasharray="5 5" strokeWidth={2} className="stroke-slate-400" vectorEffect="non-scaling-stroke" />}
          {p && <path d={path(p)} fill="none" strokeWidth={2} className="stroke-orange-600" vectorEffect="non-scaling-stroke" />}
          <path d={path(a)} fill="none" strokeWidth={2.5} className="stroke-blue-600" vectorEffect="non-scaling-stroke" />
          {on !== null && <line x1={x(on)} x2={x(on)} y1={0} y2={H} className="stroke-slate-400" vectorEffect="non-scaling-stroke" />}
        </svg>
        {n === 1 && [[a[0], "bg-blue-600"], ...(p ? [[p[0], "bg-orange-600"]] : [])].map(([v, k2], i) => <i key={i} className={`absolute w-3 h-3 -ml-1.5 -mt-1.5 rounded-full ${k2}`} style={{ left: "50%", top: `${(y(v as number) / H) * 100}%` }} />)}
        {on !== null && <Tip right={on > n / 2}><b>{short(days[on])}</b><br />{t(by === "bills" ? "Bills" : "Net sales")}: {f(a[on])}{p && <><br />{t("Profit")}: {f(p[on])}</>}{b && <><br />{short(old[on])}: {f(b[on])}</>}</Tip>}
      </div></div>
    <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400 pl-12 pt-1">{few.map((i) => <span key={i}>{short(days[i])}</span>)}</div>
  </div>;
};

const Bars: React.FC<{ list: { l: string; v: number; tip: string }[] }> = ({ list }) => {
  const [on, setOn] = useState<number | null>(null), top = Math.max(1, ...list.map((x) => x.v));
  return <div className="relative flex-1 min-h-0 flex items-stretch gap-1.5" role="img" aria-label={list.map((x) => `${x.l} ${x.tip}`).join(", ")} onPointerLeave={() => setOn(null)}>
    {list.map((x, i) => <div key={x.l} className="flex-1 min-w-0 flex flex-col items-center" onPointerEnter={() => setOn(i)}><div className={`flex-1 min-h-0 w-full flex items-end justify-center rounded ${on === i ? "bg-slate-100 dark:bg-slate-800" : ""}`}><div className={`w-full max-w-[2.4rem] rounded-t ${x.v === top ? "bg-blue-600" : "bg-blue-300 dark:bg-blue-800"}`} style={{ height: `${x.v > 0 ? Math.max(2, (x.v / top) * 100) : 0}%` }} /></div><span className="text-xs text-slate-500 dark:text-slate-400 pt-1 whitespace-nowrap overflow-hidden">{list.length > 12 && i % 3 ? "\u00a0" : x.l}</span></div>)}
    {on !== null && list[on] && <Tip right={on > list.length / 2}><b>{list[on].l}</b><br />{list[on].tip}</Tip>}
  </div>;
};

const Rank: React.FC<{ list: { a: string; sub?: string; b: string; v: number }[]; empty?: string }> = ({ list, empty }) => {
  const top = Math.max(1, ...list.map((x) => x.v));
  return list.length ? <ol className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">{list.map((x, i) => <li key={i} className="text-sm"><div className="flex justify-between gap-3"><span className="truncate">{x.a}</span><b className="tabular-nums whitespace-nowrap">{x.b}</b></div>{x.sub && <div className="text-xs text-slate-500 dark:text-slate-400">{x.sub}</div>}<div className="h-1 rounded bg-slate-100 dark:bg-slate-800 mt-1"><div className="h-1 rounded bg-blue-600" style={{ width: `${Math.max(0, (x.v / top) * 100)}%` }} /></div></li>)}</ol> : <Empty s={empty} />;
};
const List: React.FC<{ list: { a: React.ReactNode; sub?: React.ReactNode; b: React.ReactNode }[]; empty: string }> = ({ list, empty }) => list.length ? <ul className="flex-1 min-h-0 overflow-y-auto pr-1">{list.map((x, i) => <li key={i} className="flex justify-between gap-3 py-1.5 text-sm border-t first:border-0 border-slate-100 dark:border-slate-800"><span className="min-w-0"><span className="block truncate">{x.a}</span>{x.sub && <span className="block text-xs text-slate-500 dark:text-slate-400">{x.sub}</span>}</span><b className="tabular-nums whitespace-nowrap">{x.b}</b></li>)}</ul> : <Empty s={empty} />;

export const Insights: React.FC = () => {
  const { go, can, config, toast } = useApp(), day = config!.today as string, act = useAction();
  const [preset, setPreset] = useState("7"), [own, setOwn] = useState({ from: iso(at(day) - 6 * DAY), to: day }), [compare, setCompare] = useState(true), [view, setView] = useState<Record<string, string>>({ trend: "money", products: "net_cents", categories: "net_cents", hours: "net_cents" });
  const from = preset === "own" ? own.from : preset === "month" ? `${day.slice(0, 8)}01` : iso(at(day) - (Number(preset) - 1) * DAY), to = preset === "own" ? own.to : day;
  const { data: d, error, reload } = useLoad("insights", { from, to }), now = useLoad("dashboard"), low = useLoad<Row[]>("report_table", { kind: "low_stock", from: day, to: day }), exp = useLoad<Row[]>("report_table", { kind: "expiry", from: day, to: day }), last = useLoad<Row[]>("sale_search", { query: "" });
  const [saved, setSaved] = useState(() => read(config!.settings.dashboard_layout)), [draft, setDraft] = useState<Card[] | null>(null), cards = draft ?? saved, grid = useRef<HTMLDivElement>(null);
  const all = () => { void reload(); void now.reload(); void low.reload(); void exp.reload(); void last.reload(); };
  const missing = Object.keys(TITLES).filter((id) => !cards.some((x) => x.id === id));
  const save = (l: Card[] | null) => act.run(async () => { await call("layout_save", { layout: l }); config!.settings.dashboard_layout = l ? JSON.stringify(l) : ""; setSaved(l ?? FIRST); setDraft(null); toast(t("Saved.")); return 1; });

  // Pointer events, because the installed window does not pass on the browser's own drag and drop
  const follow = (e: React.PointerEvent, move: (e: PointerEvent) => void) => { e.preventDefault(); const stop = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", stop); removeEventListener("pointercancel", stop); }; addEventListener("pointermove", move); addEventListener("pointerup", stop); addEventListener("pointercancel", stop); };
  const shift = (id: string, to2: number) => setDraft((l) => { if (!l) return l; const i = l.findIndex((x) => x.id === id), n = [...l]; if (to2 < 0 || to2 >= l.length || i === to2) return l; n.splice(to2, 0, n.splice(i, 1)[0]); return n; });
  const size = (id: string, w: number, h: number) => setDraft((l) => l && l.map((x) => (x.id === id ? { id, w: Math.max(1, Math.min(4, w)), h: Math.max(1, Math.min(4, h)) } : x)));
  const drag = (e: React.PointerEvent, id: string) => { let over = id; follow(e, (m) => { const o = (document.elementFromPoint(m.clientX, m.clientY)?.closest("[data-card]") as HTMLElement | null)?.dataset.card; if (!o || o === over) return; over = o; if (o !== id) setDraft((l) => { if (!l) return l; const i = l.findIndex((x) => x.id === id), j = l.findIndex((x) => x.id === o), n = [...l]; n.splice(j, 0, n.splice(i, 1)[0]); return n; }); }); };
  const pull = (e: React.PointerEvent, id: string) => { const box = (e.currentTarget as HTMLElement).closest("[data-card]")!.getBoundingClientRect(), g = grid.current!.getBoundingClientRect(), one = g.width / 4, row = parseFloat(getComputedStyle(grid.current!).gridAutoRows) + 12; follow(e, (m) => size(id, Math.round((m.clientX - box.left) / one), Math.round((m.clientY - box.top) / row))); };

  const move = (a: number, b: number) => (!compare ? null : b === 0 ? <span className="text-slate-500 dark:text-slate-400">{t("Nothing in the last period")}</span> : <span className={a >= b ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}>{a >= b ? "▲" : "▼"} {Math.abs(((a - b) / Math.abs(b)) * 100).toFixed(1)}%</span>);
  const Big: React.FC<{ v: string; children?: React.ReactNode }> = ({ v, children }) => <div className="flex-1 flex flex-col justify-center min-h-0"><p className="text-2xl font-bold tabular-nums truncate">{v}</p><p className="text-xs mt-1 flex flex-wrap gap-x-3 truncate">{children}</p></div>;
  const pick = (id: string, o: [string, string][]) => <Pick2 v={view[id]} set={(v) => setView({ ...view, [id]: v })} o={o} />;
  const tool = (id: string) => id === "trend" ? pick(id, [["money", "Money"], ["bills", "Bills"]]) : id === "products" ? pick(id, [["net_cents", "Sales"], ["qty_micro", "Quantity"], ["profit_cents", "Profit"]]) : id === "categories" ? pick(id, [["net_cents", "Sales"], ["profit_cents", "Profit"]]) : id === "hours" ? pick(id, [["net_cents", "Sales"], ["bills", "Bills"]]) : null;
  const val = (r: Row, k: string) => (k === "qty_micro" ? qty(r[k]) : k === "bills" ? String(r[k]) : money(r[k]));
  const rank = (l: Row[], k: string, name: string) => [...l].sort((a, b) => b[k] - a[k]).slice(0, 20).map((r) => ({ a: r[name], b: val(r, k), v: r[k] }));

  const body = (id: string): React.ReactNode => {
    const s = now.data;
    if (s && id === "receivable") return <Big v={money(s.receivable_cents)} />;
    if (s && id === "payable") return <Big v={money(s.payable_cents)} />;
    if (s && id === "stock") return <Big v={money(s.stock_value_cents)} />;
    if (s && id === "drawer") return <Big v={money(s.drawer_cash_cents)}><span className="text-slate-500 dark:text-slate-400">{t("Open shifts")}: {s.open_shifts}</span></Big>;
    if (id === "latest") return <List empty="No sales yet." list={(last.data ?? []).slice(0, 12).map((r) => ({ a: r.invoice_number, sub: `${when(r.created_at, config!.business.timezone)}${r.customer_name ? `, ${r.customer_name}` : ""}`, b: money(r.net_total_cents) }))} />;
    if (id === "low") return <List empty="Nothing is low." list={(low.data ?? []).slice(0, 30).map((r) => ({ a: r.name, sub: r.supplier ?? undefined, b: <span className="text-rose-700 dark:text-rose-400">{qty(r.stock_micro)} {r.unit}</span> }))} />;
    if (id === "expiry") return <List empty="Nothing expires soon." list={(exp.data ?? []).slice(0, 30).map((r) => ({ a: r.name, sub: r.expiry_date, b: qty(r.stock_micro) }))} />;
    if (!d) return null;
    const a = d.now as Row, b = d.before as Row, avg = (x: Row) => (x.invoice_count ? Math.round(x.net_sales_cents / x.invoice_count) : 0);
    if (id === "net") return <Big v={money(a.net_sales_cents)}>{move(a.net_sales_cents, b.net_sales_cents)}</Big>;
    if (id === "profit") return <Big v={money(a.gross_profit_cents)}>{move(a.gross_profit_cents, b.gross_profit_cents)}{a.net_sales_cents > 0 && <span className="text-slate-500 dark:text-slate-400">{t("Margin")} {((a.gross_profit_cents / a.net_sales_cents) * 100).toFixed(1)}%</span>}</Big>;
    if (id === "bills") return <Big v={String(a.invoice_count)}>{move(a.invoice_count, b.invoice_count)}</Big>;
    if (id === "average") return <Big v={money(avg(a))}>{move(avg(a), avg(b))}</Big>;
    if (id === "trend") return a.invoice_count || a.total_returns_cents || (compare && b.invoice_count) ? <Trend d={d} compare={compare} by={view.trend} /> : <Empty />;
    if (id === "products") return <Rank list={rank(d.products, view.products, "item")} />;
    if (id === "categories") return <Rank list={rank(d.categories, view.categories, "category")} />;
    if (id === "payments") { const sum = (d.payments as Row[]).reduce((n, r) => n + r.amount_cents, 0); return <Rank list={(d.payments as Row[]).map((r) => ({ a: methodName(r.method), sub: `${sum ? Math.round((r.amount_cents / sum) * 100) : 0}%`, b: money(r.amount_cents), v: r.amount_cents }))} />; }
    if (id === "staff") return <Rank list={(d.cashiers as Row[]).map((r) => ({ a: r.cashier, sub: `${t("Bills")}: ${r.invoices}`, b: money(r.sales_cents), v: r.sales_cents }))} />;
    if (id === "hours") {
      const h = d.hours as Row[], k = view.hours; if (!h.length) return <Empty />;
      const lo = h[0].hour, hi = Math.max(h[h.length - 1].hour, lo + 1), best = h.reduce((x, y) => (y[k] > x[k] ? y : x));
      return <><p className="text-xs text-slate-600 dark:text-slate-300 mb-2">{t("Busiest")}: <b>{hour(best.hour)} – {hour((best.hour + 1) % 24)}</b></p><Bars list={Array.from({ length: hi - lo + 1 }, (_, i) => { const r = h.find((x) => x.hour === lo + i) ?? { net_cents: 0, bills: 0 }; return { l: hour(lo + i), v: r[k], tip: `${money(r.net_cents)}, ${t("Bills")}: ${r.bills}` }; })} /></>;
    }
    if (id === "days") {
      const m = new Map((d.daily as Row[]).map((r) => [r.day, r.net_cents as number])), w = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((l) => ({ l, n: 0, v: 0 })); if (!m.size) return <Empty />;
      for (const x of span(d.from, d.to)) { const q = w[(new Date(at(x)).getUTCDay() + 6) % 7]; q.n++; q.v += m.get(x) ?? 0; }
      const l = w.map((x) => ({ l: t(x.l), v: x.n ? Math.round(x.v / x.n) : 0 })), best = l.reduce((x, y) => (y.v > x.v ? y : x));
      return <><p className="text-xs text-slate-600 dark:text-slate-300 mb-2">{t("Average sales for each day")}. {t("Busiest")}: <b>{best.l}</b></p><Bars list={l.map((x) => ({ ...x, tip: money(x.v) }))} /></>;
    }
    return null;
  };

  return (
    <Page title="Dashboard" actions={<>{can("pos.bill") && <Btn kind="primary" onClick={() => go("pos")}><ShoppingCart className="w-4 h-4" />{t("New bill")}</Btn>}{!draft && <Btn onClick={() => setDraft(saved)}><LayoutGrid className="w-4 h-4" />{t("Customise")}</Btn>}<Btn onClick={all}><RefreshCw className="w-4 h-4" />{t("Refresh")}</Btn></>}>
      {error && <Note kind="bad">{error}</Note>}
      {draft && <div className="panel p-3 flex flex-wrap items-center gap-3 !border-blue-400 !bg-blue-50 dark:!bg-slate-800"><p className="flex-1 min-w-[18rem] text-xs">{t("Drag a card by its title to move it, drag its corner to resize it, or press × to remove it.")}</p>
        {missing.length ? <Select aria-label={t("Add card")} className="!w-52" value="" onChange={(e) => e.target.value && setDraft([{ ...FIRST.find((x) => x.id === e.target.value)! }, ...draft])}><option value="">{t("Add card")}</option>{missing.map((id) => <option key={id} value={id}>{t(TITLES[id])}</option>)}</Select> : <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1"><Plus className="w-3.5 h-3.5" />{t("All cards are shown.")}</span>}
        <Btn onClick={() => save(null)}>{t("Reset")}</Btn><Btn onClick={() => setDraft(null)}>{t("Cancel")}</Btn><Btn kind="primary" busy={act.busy} onClick={() => save(draft)}>{t("Save layout")}</Btn></div>}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Period"><Select className="!w-44" value={preset} onChange={(e) => { if (e.target.value === "own") setOwn({ from, to }); setPreset(e.target.value); }}>{[["1", "Today"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["month", "This month"], ["own", "Choose dates"]].map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</Select></Field>
        {preset === "own" && <><Field label="From"><Input type="date" value={own.from} max={own.to} onChange={(e) => e.target.value && setOwn({ ...own, from: e.target.value })} /></Field><Field label="To"><Input type="date" value={own.to} min={own.from} onChange={(e) => e.target.value && setOwn({ ...own, to: e.target.value })} /></Field></>}
        <label className="flex items-center gap-2 text-xs pb-2.5"><input type="checkbox" className="w-4 h-4 accent-blue-600" checked={compare} onChange={(e) => setCompare(e.target.checked)} />{t("Compare with")}{d && ` ${short(d.prev_from)} – ${short(d.prev_to)}`}</label>
      </div>
      <div ref={grid} className="grid grid-cols-4 gap-3 grid-flow-row-dense" style={{ gridAutoRows: "8.5rem" }}>
        {cards.map((x, i) => <section key={x.id} data-card={x.id} aria-label={t(TITLES[x.id])} className={`panel p-4 relative flex flex-col min-w-0 overflow-hidden ${draft ? "!border-blue-400" : ""}`} style={{ gridColumn: `span ${x.w}`, gridRow: `span ${x.h}` }}>
          <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
            {draft ? <button type="button" aria-label={`${t("Move")}: ${t(TITLES[x.id])}`} className="flex items-center gap-1.5 text-sm font-semibold cursor-grab touch-none select-none min-w-0 flex-1 text-left" onPointerDown={(e) => drag(e, x.id)} onKeyDown={(e) => { const s = e.shiftKey, k = e.key; if (!k.startsWith("Arrow")) return; e.preventDefault(); if (s) size(x.id, x.w + (k === "ArrowRight" ? 1 : k === "ArrowLeft" ? -1 : 0), x.h + (k === "ArrowDown" ? 1 : k === "ArrowUp" ? -1 : 0)); else shift(x.id, i + (k === "ArrowRight" || k === "ArrowDown" ? 1 : -1)); }}><GripVertical className="w-4 h-4 shrink-0 text-slate-400" /><span className="truncate">{t(TITLES[x.id])}</span></button> : <h2 className="text-sm font-semibold truncate">{t(TITLES[x.id])}</h2>}
            {draft ? <button type="button" aria-label={`${t("Remove")}: ${t(TITLES[x.id])}`} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => setDraft(draft.filter((y) => y.id !== x.id))}><X className="w-4 h-4" /></button> : LINKS[x.id] ? <button type="button" className="text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline whitespace-nowrap" onClick={() => go(LINKS[x.id])}>{t("See all")}</button> : tool(x.id)}
          </div>
          {body(x.id)}
          {draft && <span title={t("Resize")} data-resize={x.id} className="absolute right-0 bottom-0 w-6 h-6 cursor-nwse-resize touch-none border-r-4 border-b-4 border-blue-600 rounded-br" onPointerDown={(e) => pull(e, x.id)} />}
        </section>)}
      </div>
    </Page>
  );
};
