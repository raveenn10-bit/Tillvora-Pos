import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HelpCircle, Layers, PauseCircle, LayoutGrid, Minus, Percent, PlayCircle, Plus, Printer, ReceiptText, Search, Trash2, UserCheck, X } from "lucide-react";
import { useApp } from "@/store";
import { demo } from "@/lib/edition";
import { call, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { money, plain, plainQty, qty, toCents, toMicro } from "@/lib/units";
import { Btn, CustomerPick, Field, Input, Modal, newId, Note, Num, Select, useAction, useLoad, withApproval } from "@/ui";
import { methodName } from "@/lib/print";
import { ReceiptModal } from "./Receipt";
import { notesFor, Tiles } from "./Tiles";

interface Line { uid: string; kind: "PRODUCT" | "SERVICE"; product?: Row; name: string; unit_id?: number; qty: string; disc: string; price: string; variant_id?: number; batch_id?: number; serial_id?: number; serial_no?: string; service_id?: number; service?: Row }
interface Pay { method: string; amount: string; ref: string }
interface Bill { cart: Line[]; customer: Row | null; mode: "RETAIL" | "WHOLESALE"; discount: string; extra: string; pays: Pay[]; notes: string; rx: { patient_ref: string; prescriber_name: string }; id: string; quotation_id?: number }
const blank = (): Bill => ({ cart: [], customer: null, mode: "RETAIL", discount: "", extra: "", pays: [{ method: "CASH", amount: "", ref: "" }], notes: "", rx: { patient_ref: "", prescriber_name: "" }, id: newId() });
const METHODS = ["CASH", "CARD_RECORDED", "QR_RECORDED", "BANK_TRANSFER", "CREDIT"];

/** "10%" or "50" -> what the engine expects; null when it is not a number */
const disc = (s: string): { bps: number; cents: number } | null => {
  if (!s.trim()) return { bps: 0, cents: 0 };
  if (s.trim().endsWith("%")) { const b = toCents(s.trim().slice(0, -1)); return b === null || b > 10_000 ? null : { bps: b, cents: 0 }; }
  const c = toCents(s); return c === null ? null : { bps: 0, cents: c };
};

export function toRequest(b: Bill): Row | string {
  const items: Row[] = [];
  for (const l of b.cart) {
    const q = l.service?.pages ? 0 : toMicro(l.qty), d = disc(l.disc), p = l.price.trim() ? toCents(l.price) : undefined;
    if (q === null || (q === 0 && !l.service?.pages)) return `Check the quantity of ${l.name}`;
    if (!d || p === null) return `Check the price or discount of ${l.name}`;
    items.push({ item_kind: l.kind, product_id: l.product?.id, service_id: l.service_id, unit_id: l.kind === "PRODUCT" ? l.unit_id : undefined, qty_micro: q, variant_id: l.variant_id, batch_id: l.batch_id, serial_id: l.serial_id, discount_bps: d.bps, discount_cents: d.cents, price_override_cents: p, service: l.service });
  }
  const inv = b.discount.trim() ? toCents(b.discount) : 0, extra = b.extra.trim() ? toCents(b.extra) : 0;
  if (inv === null || extra === null) return "Check the bill discount and extra charge";
  return { client_request_id: b.id, customer_id: b.customer?.id ?? null, pricing_mode: b.mode, items, invoice_discount_cents: inv, extra_charges_cents: extra, notes: b.notes || null, prescription: b.rx.patient_ref ? b.rx : null, quotation_id: b.quotation_id ?? null };
}

export const Pos: React.FC = () => {
  const app = useApp();
  const { config, toast, revising, has, can } = app;
  const [bill, setBill] = useState<Bill>(blank);
  const [ready, setReady] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [entry, setEntry] = useState("");
  const [hits, setHits] = useState<Row[] | null>(null);
  const [hi, setHi] = useState(0);
  const [quote, setQuote] = useState<Row | null>(null);
  const [qErr, setQErr] = useState<string | null>(null);
  const [modal, setModal] = useState<null | "customer" | "service" | "held" | "help" | "clear" | "pick" | "reason">(null);
  const [pick, setPick] = useState<{ p: Row; qty: string } | null>(null);
  const [done, setDone] = useState<Row | null>(null);
  const [reason, setReason] = useState("");
  const [old, setOld] = useState<Row | null>(null);
  const [grid, setGrid] = useState(() => { if (demo) return true; try { return localStorage.getItem("tillvora-tiles") !== "off"; } catch { return true; } });
  const [sold, setSold] = useState(0);
  const scan = useRef<HTMLInputElement>(null), cash = useRef<HTMLInputElement>(null), dref = useRef<HTMLInputElement>(null);
  const act = useAction();
  const patch = (p: Partial<Bill>) => setBill((b) => ({ ...b, ...p }));
  const setLine = (uid: string, p: Partial<Line>) => setBill((b) => ({ ...b, cart: b.cart.map((l) => (l.uid === uid ? { ...l, ...p } : l)) }));
  const latest = useRef(bill); latest.current = bill;

  // Restore the unfinished bill, a correction, or a quotation being billed
  useEffect(() => {
    let on = true;
    (async () => {
      try {
        const src = useApp.getState().revising ?? useApp.getState().quoteToBill;
        if (src) {
          const cart: Line[] = [];
          for (const i of src.items as Row[]) {
            const product = i.product_id ? await call("product_get", { id: i.product_id }) : undefined;
            const meta = i.metadata_json ? JSON.parse(i.metadata_json) : {};
            if (product && i.serial_id && i.serial_no) product.serials = [...product.serials.filter((s: Row) => s.id !== i.serial_id), { id: i.serial_id, serial_no: i.serial_no, status: "IN_STOCK" }];
            cart.push({ uid: newId(), kind: i.product_id ? "PRODUCT" : "SERVICE", product, name: product?.name ?? i.description, unit_id: i.unit_id, qty: plainQty(i.qty_micro), disc: i.discount_cents > 0 && i.line_total_cents === 0 ? "100%" : "", price: meta.price_override ? plain(i.unit_price_cents) : "", variant_id: i.variant_id ?? undefined, batch_id: undefined, serial_id: i.serial_id ?? undefined, serial_no: i.serial_no, service_id: i.service_id ?? undefined, service: i.service_id && meta.pages ? meta : undefined });
          }
          const customer = src.customer_id ? ((await call<Row[]>("customer_list", { query: src.customer_phone ?? src.customer_name ?? "" })).find((c) => c.id === src.customer_id) ?? null) : null;
          if (on) setBill({ ...blank(), cart, customer, mode: src.pricing_mode === "WHOLESALE" ? "WHOLESALE" : "RETAIL", discount: src.invoice_discount_cents ? plain(src.invoice_discount_cents) : "", quotation_id: src.quote_number ? src.id : undefined });
        } else {
          const d = await call<Bill | null>("draft_load");
          if (on && d?.cart?.length) setBill({ ...blank(), ...d });
        }
      } catch (e) { toast((e as Error).message, true); }
      if (on) setReady(true);
    })();
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const saved = useRef("");
  const saveDraft = useCallback(() => {
    if (useApp.getState().revising || !useApp.getState().config) return;
    const b = latest.current, body = b.cart.length ? JSON.stringify(b) : "null";
    if (body === saved.current) return;
    saved.current = body;
    call("draft_save", { payload: JSON.parse(body) }).catch(() => { saved.current = ""; });
  }, []);
  useEffect(() => { if (!ready) return; const h = setTimeout(saveDraft, 900); return () => clearTimeout(h); }, [bill, ready, saveDraft]);
  useEffect(() => { if (!ready) return; return () => saveDraft(); }, [ready, saveDraft]);

  // The engine prices the bill; the screen only shows the answer
  const seq = useRef(0);
  const req = useMemo(() => (bill.cart.length ? toRequest(bill) : null), [bill]);
  const reqKey = JSON.stringify(req);
  useEffect(() => {
    const n = ++seq.current;
    if (!req) { setQuote(null); setQErr(null); return; }
    if (typeof req === "string") { setQuote(null); setQErr(req); return; }
    const h = setTimeout(async () => {
      try { const r = await call("sale_quote", { ...req, payments: [] }); if (n === seq.current) { setQuote({ ...r, key: reqKey }); setQErr(null); } } catch (e) { if (n === seq.current) { setQuote(null); setQErr((e as Error).message); } }
    }, 60);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reqKey]);
  const current = quote?.key === reqKey ? quote : null;
  const net = current?.net_total_cents ?? 0;
  const amounts = bill.pays.map((p) => (p.amount.trim() ? toCents(p.amount) : 0));
  const given = amounts.reduce<number>((a, x) => a + (x ?? 0), 0);
  const nonCash = bill.pays.reduce((a, p, i) => a + (p.method === "CASH" ? 0 : amounts[i] ?? 0), 0);
  const change = Math.max(0, Math.min(given - net, given - nonCash)), due = Math.max(0, net - given);

  const focusScan = () => { if (!demo || matchMedia("(pointer: fine)").matches) setTimeout(() => scan.current?.focus(), 0); }; // On a phone the keyboard would cover the goods
  const add = (p: Row, o: { qty?: string; serial_id?: number; serial_no?: string; variant_id?: number } = {}) => {
    const n = o.qty ?? (entry.trim() || "1");
    if ((p.variants.length && !o.variant_id) || (p.track_serials && !o.serial_id)) { void call("product_get", { id: p.id }).then((full) => { setPick({ p: full, qty: n }); setModal("pick"); }).catch((e) => toast(e.message, true)); return; }
    setBill((b) => {
      const same = b.cart.find((l) => l.product?.id === p.id && l.unit_id === p.base_unit_id && l.variant_id === o.variant_id && !l.serial_id && !o.serial_id && !l.price && !l.batch_id && l.disc !== "100%");
      const more = toMicro(n);
      if (same && more !== null) { const have = toMicro(same.qty) ?? 0; setSel(same.uid); return { ...b, cart: b.cart.map((l) => (l === same ? { ...l, qty: plainQty(have + more) } : l)) }; }
      const uid = newId(); setSel(uid);
      const v = p.variants.find((x: Row) => x.id === o.variant_id);
      return { ...b, cart: [...b.cart, { uid, kind: "PRODUCT", product: p, name: v ? `${p.name} — ${v.variant_name}` : p.name, unit_id: p.base_unit_id, qty: n, disc: "", price: "", variant_id: o.variant_id, serial_id: o.serial_id, serial_no: o.serial_no }] };
    });
    focusScan();
  };
  const choose = (p: Row) => { setQ(""); setHits(null); setEntry(""); add(p); };
  const submitScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hits && hits[hi]) return choose(hits[hi]);
    const code = q.trim();
    if (!code) return;
    const n = entry.trim() || "1";
    // Empty the box at once: a scanner can send the next code before this lookup returns
    setQ(""); setHits(null); setEntry("");
    try {
      const r = await call("scan", { code });
      if (r) return add(r.product, { qty: r.qty_micro ? plainQty(r.qty_micro) : n, serial_id: r.serial_id, serial_no: r.serial_no });
      const l = (await call("product_list", { query: code, limit: 12 })).items as Row[];
      if (l.length === 1) return add(l[0], { qty: n });
      if (scan.current?.value) { toast(`${t("Nothing found")}: ${code}`, true); return; }
      setQ(code); setHits(l); setHi(0);
    } catch (x) { toast((x as Error).message, true); }
  };
  // Typing a name shows matches; a scanner finishes with Enter before this fires
  useEffect(() => {
    if (q.trim().length < 2 || /^\d{6,}$/.test(q.trim())) { setHits(null); return; }
    let on = true;
    const h = setTimeout(() => call("product_list", { query: q, limit: 12 }).then((r) => { if (on) { setHits(r.items); setHi(0); } }).catch(() => {}), 220);
    return () => { on = false; clearTimeout(h); };
  }, [q]);

  const reset = () => { setBill(blank()); setSel(null); setReason(""); app.set({ revising: null, quoteToBill: null }); focusScan(); };
  const setPay = (i: number, p: Partial<Pay>) => patch({ pays: bill.pays.map((x, n) => (n === i ? { ...x, ...p } : x)) });
  const method = (m: string) => {
    const empty = bill.pays.length === 1 && !bill.pays[0].amount.trim();
    const amount = m === "CASH" ? "" : plain(empty ? net : due);
    if (empty) patch({ pays: [{ method: m, amount, ref: "" }] }); else if (due > 0 && !bill.pays.some((p) => p.method === m)) patch({ pays: [...bill.pays, { method: m, amount, ref: "" }] });
    if (m === "CASH") setTimeout(() => cash.current?.focus(), 0);
    if (m === "CREDIT" && !bill.customer) setModal("customer");
  };
  const finished = useRef(""); // A second F9 before the screen redraws must not open the same bill again
  const queued = useRef(""); // F9 pressed while the total was still being worked out: save as soon as it is there
  const finalize = () => {
    if (finished.current === bill.id) return;
    if (!current || typeof req === "string" || !req) { if (qErr) toast(qErr, true); else if (req) queued.current = reqKey; return; }
    if (amounts.some((a) => a === null)) return toast("Check the payment amounts", true);
    if (due > 0) { toast(`${t("Still to pay")}: ${money(due)}`, true); cash.current?.focus(); return; }
    if (revising && !reason.trim()) return setModal("reason");
    void act.run(async () => {
      const sale = { ...req, payments: bill.pays.map((p, i) => ({ method: p.method, amount_cents: amounts[i], reference_no: p.ref || null })).filter((p) => p.amount_cents) };
      if (demo) { setDone(await call("sale_preview", sale)); return; } // The website's demo shows the receipt of the open bill and saves nothing
      const r = await withApproval((approvals) => (revising ? call("sale_revise", { id: revising.id, reason, sale: { ...sale, approvals } }) : call("sale_finalize", { ...sale, approvals })));
      if (!r) return null;
      finished.current = bill.id;
      setDone(r); setSold((n) => n + 1);
      reset();
    });
  };
  useEffect(() => { const q = queued.current; if (!q || !current) return; queued.current = ""; if (q === reqKey) finalize(); }, [current]); // eslint-disable-line react-hooks/exhaustive-deps
  const showTiles = (v: boolean) => { setGrid(v); if (!demo) try { localStorage.setItem("tillvora-tiles", v ? "on" : "off"); } catch { /* kept for this session only */ } focusScan(); };
  const lastBill = () => act.run(async () => { const [r] = await call<Row[]>("sale_search", { query: "" }); if (!r) throw new Error(t("No bills yet.")); setOld(await call("sale_get", { id: r.id })); });
  const step = (l: Line, by: number) => { const v = (toMicro(l.qty) ?? 0) + by * 1_000_000; if (v > 0) setLine(l.uid, { qty: plainQty(v) }); };
  const hold = () => { if (!bill.cart.length) return; void act.run(async () => { await call("hold", { label: bill.customer?.full_name ?? `${bill.cart[0].name} +${bill.cart.length - 1}`, payload: bill }); reset(); }, t("Bill held.")); };

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (document.querySelector("[role=dialog]")) return;
    const f: Record<string, () => void> = {
      F1: () => setModal("help"), F2: () => { scan.current?.focus(); scan.current?.select(); }, F3: () => bill.cart.length && setModal("clear"), F4: hold, F5: () => setModal("held"), F6: () => setModal("customer"),
      F7: () => dref.current?.focus(), F8: () => (cash.current ?? scan.current)?.focus(), F9: finalize, F10: () => (bill.cart.length ? hold() : reset()),
    };
    if (demo) for (const k of ["F1", "F4", "F5", "F10"]) delete f[k]; // These belong to the browser there
    const typing = ["INPUT", "SELECT", "TEXTAREA"].includes((e.target as HTMLElement).tagName);
    if (f[e.key]) { e.preventDefault(); f[e.key](); } else if (e.key === "Delete" && sel && (!typing || (e.target === scan.current && !q))) { e.preventDefault(); patch({ cart: bill.cart.filter((l) => l.uid !== sel) }); setSel(null); } else if (!demo && e.ctrlKey && e.key.toLowerCase() === "r") { e.preventDefault(); app.go("sales"); }
  };
  useEffect(() => { const h = (e: KeyboardEvent) => keys.current(e); window.addEventListener("keydown", h); focusScan(); return () => window.removeEventListener("keydown", h); }, []);
  const restricted = bill.cart.some((l) => l.product?.is_restricted_sale);
  const methods = [...METHODS, ...(bill.customer && bill.customer.current_balance_cents < 0 ? ["ADVANCE"] : []), ...(has("loyalty") && bill.customer?.loyalty_points > 0 ? ["LOYALTY"] : [])];

  return (
    <div className="h-full flex flex-col">
      {revising && <div className="bg-amber-400 text-slate-950 px-3 py-1.5 text-xs flex justify-between items-center"><span>Correcting <b>{revising.invoice_number}</b>. Saving cancels it and creates a new linked invoice.</span><Btn className="!py-1" onClick={reset}>{t("Cancel")}</Btn></div>}
      <div className="pos-body flex-1 flex min-h-0">
        <section className="pos-goods flex-1 min-w-0 flex flex-col">
          <form onSubmit={submitScan} className="relative p-2 flex gap-2 border-b border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
            <div className="relative flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" /><Input ref={scan} aria-label="Scan" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (!hits?.length) return; if (e.key === "ArrowDown") { e.preventDefault(); setHi((hi + 1) % hits.length); } if (e.key === "ArrowUp") { e.preventDefault(); setHi((hi - 1 + hits.length) % hits.length); } if (e.key === "Escape") setHits(null); }} placeholder={t("Scan barcode or type a name, then Enter (F2)")} className="!pl-10 !py-2.5 !text-base !border-blue-600 !border-2" autoComplete="off" /></div>
            <label className="flex items-center gap-1.5 text-xs">{t("Qty")}<Num qty aria-label="Entry quantity" className="!w-20 !py-2.5 !text-base" value={entry} onChange={setEntry} placeholder="1" /></label>
            {has("service_billing") && <Btn onClick={() => setModal("service")}><Layers className="w-4 h-4" />{t("Print / service")}</Btn>}
            <Btn aria-pressed={grid} title={t("Quick items")} aria-label="Quick items" className={grid ? "!border-blue-600 !text-blue-700 dark:!text-blue-300" : ""} onClick={() => showTiles(!grid)}><LayoutGrid className="w-5 h-5" /></Btn>
            <button type="submit" className="sr-only" tabIndex={-1}>{t("Add")}</button>
            {hits && <div className="absolute left-2 right-2 top-full z-20 panel shadow-xl max-h-80 overflow-auto" role="listbox">{hits.length === 0 && <div className="px-3 py-3 text-xs text-slate-500">{t("Nothing found")}</div>}
              {hits.map((p, i) => <button type="button" role="option" aria-selected={i === hi} key={p.id} onClick={() => choose(p)} className={`row ${i === hi ? "bg-blue-50 dark:bg-slate-800" : ""}`}><span className="min-w-0"><b>{p.name}</b> <span className="text-slate-500">{p.product_code} {p.name_si} {p.paint_color_code}</span></span><span className="tabular-nums whitespace-nowrap">{p.sellable_micro > 0 ? <span className="text-slate-500">{qty(p.sellable_micro)} {p.base_unit_symbol} </span> : <span className="text-rose-700 dark:text-rose-400">{t("Out of stock")} </span>}<b>{money(p.retail_price_cents)}</b></span></button>)}</div>}
          </form>
          <div className={`${grid && !bill.cart.length ? "shrink-0" : "flex-1"} overflow-auto bg-white dark:bg-slate-900`}>
            <table className="w-full text-sm">
              <thead><tr>{[["#", "w-8"], ["Item", ""], ["Unit", "w-[5.2rem]"], ["Qty", "w-[9.2rem] text-center"], ["Price", "w-[6.6rem] text-right"], ["Discount", "w-[5.6rem] text-right"], ["Total", "w-[7rem] text-right"], ["", "w-9"]].map(([h, c], i) => <th key={i} className={`th text-left ${c}`}>{t(h)}</th>)}</tr></thead>
              <tbody>
                {!bill.cart.length && <tr><td colSpan={8} className={`${grid ? "py-4" : "py-20"} text-center text-slate-500`}>{t("Scan the first item to start a bill.")}</td></tr>}
                {bill.cart.map((l, i) => {
                  const pr = current?.lines[i] ?? quote?.lines?.[i];
                  const over = l.product && !l.serial_id && pr && pr.base_qty_micro > (l.variant_id ? l.product.variants.find((v: Row) => v.id === l.variant_id)?.stock_micro ?? 0 : l.product.sellable_micro);
                  return (
                    <tr key={l.uid} data-testid="line" onClick={() => setSel(l.uid)} onFocus={() => setSel(l.uid)} className={`border-t border-slate-100 dark:border-slate-800 ${sel === l.uid ? "bg-blue-50 dark:bg-slate-800" : ""}`}>
                      <td className="td text-slate-500">{i + 1}</td>
                      <td className="td"><div className="font-semibold">{pr?.description ?? l.name}</div><div className="text-tiny text-slate-500">{l.product?.product_code}{l.serial_no && ` S/N ${l.serial_no}`}{pr?.discount_reason && pr.discount_reason !== "Manual" && ` ${pr.discount_reason} −${money(pr.discount_cents)}`}{over && <span className="text-rose-700 dark:text-rose-400"> {qty(l.product!.sellable_micro)} {l.product!.base_unit_symbol} {t("in stock")}</span>}</div></td>
                      <td className="td">{l.product ? <Select aria-label="Unit" className="!px-1 !py-1.5" value={l.unit_id} disabled={!!l.serial_id} onChange={(e) => setLine(l.uid, { unit_id: Number(e.target.value) })}>{l.product.units.map((u: Row) => <option key={u.unit_id} value={u.unit_id}>{u.symbol}</option>)}</Select> : l.service?.pages ? "pages" : "job"}</td>
                      <td className="td">{l.service?.pages ? <div className="text-right tabular-nums">{pr ? qty(pr.qty_micro) : ""}</div> : <div className="flex items-center gap-1"><button type="button" tabIndex={-1} aria-label="Less" className="step" disabled={!!l.serial_id} onClick={() => step(l, -1)}><Minus className="w-4 h-4" /></button><Num qty aria-label="Quantity" className="!px-1 !py-1.5 !text-center font-semibold" disabled={!!l.serial_id} value={l.qty} onChange={(v) => setLine(l.uid, { qty: v })} onKeyDown={(e) => { if (e.key === "Enter") focusScan(); }} /><button type="button" tabIndex={-1} aria-label="More" className="step" disabled={!!l.serial_id} onClick={() => step(l, 1)}><Plus className="w-4 h-4" /></button></div>}</td>
                      <td className="td"><Num aria-label="Price" className="!px-1.5 !py-1.5" value={l.price} placeholder={pr ? money(pr.unit_price_cents) : ""} onChange={(v) => setLine(l.uid, { price: v })} /></td>
                      <td className="td"><Input aria-label="Discount" className="!px-1.5 !py-1.5 text-right" value={l.disc} placeholder="0 / %" onChange={(e) => setLine(l.uid, { disc: e.target.value })} /></td>
                      <td className="td text-right font-semibold tabular-nums">{l.disc === "100%" ? t("Free") : pr ? money(pr.line_total_cents) : "…"}{bill.mode === "WHOLESALE" && l.product && !l.serial_id && l.disc !== "100%" && <button type="button" className="block ml-auto text-tiny font-semibold text-blue-700 dark:text-blue-300 underline" onClick={(e) => { e.stopPropagation(); const n = { ...l, uid: newId(), qty: "1", disc: "100%" }; patch({ cart: [...bill.cart.slice(0, i + 1), n, ...bill.cart.slice(i + 1)] }); setSel(n.uid); }}>{t("Add free issue")}</button>}</td>
                      <td className="td"><button type="button" aria-label="Remove" className="text-slate-500 hover:text-rose-700" onClick={() => patch({ cart: bill.cart.filter((x) => x.uid !== l.uid) })}><X className="w-4 h-4" /></button></td>
                    </tr>);
                })}
              </tbody>
            </table>
          </div>
          {grid && <div className={`${bill.cart.length ? "h-[36%] shrink-0" : "flex-1 min-h-0"} border-t border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-950`}><Tiles version={sold} wholesale={bill.mode === "WHOLESALE"} onPick={choose} /></div>}
          {qErr && <div className="p-2"><Note kind="bad">{qErr}</Note></div>}
          {restricted && <div className="p-2 grid grid-cols-2 gap-2 bg-amber-50 dark:bg-amber-950"><Input aria-label="Prescription or patient reference" placeholder="Prescription or patient reference (required)" value={bill.rx.patient_ref} onChange={(e) => patch({ rx: { ...bill.rx, patient_ref: e.target.value } })} /><Input placeholder="Prescriber" value={bill.rx.prescriber_name} onChange={(e) => patch({ rx: { ...bill.rx, prescriber_name: e.target.value } })} /></div>}
        </section>

        <aside className="pos-side w-[23rem] shrink-0 border-l border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto p-3 pb-2 flex flex-col gap-2.5">
          <button type="button" onClick={() => setModal("customer")} className="panel px-3 py-2 text-left text-xs flex justify-between items-center"><span><b>{bill.customer?.full_name ?? t("Walk-in customer")}</b>{bill.customer && <span className="block text-slate-500">{t("Balance")} {money(bill.customer.current_balance_cents)}{has("loyalty") && `, ${bill.customer.loyalty_points} ${t("Points")}`}</span>}</span><UserCheck className="w-4 h-4 text-blue-700 dark:text-blue-300" /></button>
          {has("wholesale_pricing") && <div className="grid grid-cols-2 gap-1">{(["RETAIL", "WHOLESALE"] as const).map((m) => <Btn key={m} aria-pressed={bill.mode === m} kind={bill.mode === m ? "primary" : "plain"} className="!py-1.5" onClick={() => patch({ mode: m })}>{t(m === "RETAIL" ? "Retail" : "Wholesale")}</Btn>)}</div>}
          <dl className="text-sm space-y-1.5 tabular-nums">
            <div className="flex justify-between"><dt>{t("Subtotal")}</dt><dd>{money(current?.subtotal_cents)}</dd></div>
            {!!current?.line_discount_cents && <div className="flex justify-between"><dt>{t("Item discounts")}</dt><dd>−{money(current.line_discount_cents)}</dd></div>}
            {!!current?.tax_cents && <div className="flex justify-between"><dt>{t("Tax")}{current.tax_inclusive ? " (incl.)" : ""}</dt><dd>{money(current.tax_cents)}</dd></div>}
            <div className="flex justify-between items-center"><dt>{t("Bill discount")}</dt><dd><Num aria-label="Bill discount" className="!w-28 !py-1.5" value={bill.discount} onChange={(v) => patch({ discount: v })} inputRef={dref} /></dd></div>
            <div className="flex justify-between items-center"><dt>{t("Delivery / extra")}</dt><dd><Num aria-label="Extra charge" className="!w-28 !py-1.5" value={bill.extra} onChange={(v) => patch({ extra: v })} /></dd></div>
          </dl>
          <div className="rounded-md bg-navy-900 text-white px-3.5 py-2.5"><div className="text-xs font-medium text-slate-300">{t("TO PAY")} ({config!.business.currency_code})</div><div data-testid="net-total" className={`text-right text-4xl font-bold tabular-nums ${bill.cart.length && !current ? "opacity-50" : ""}`}>{money(net)}</div></div>
          <div className="grid grid-cols-3 gap-1">{methods.map((m) => <Btn key={m} className="!py-2 !px-1" aria-pressed={bill.pays.some((p) => p.method === m)} kind={bill.pays.some((p) => p.method === m) ? "primary" : "plain"} disabled={!net} onClick={() => method(m)}>{methodName(m)}</Btn>)}</div>
          {bill.pays.map((p, i) => (
            <div key={i} className="space-y-1">
              <div className="flex items-center gap-2 text-xs"><span className="w-14 font-medium">{methodName(p.method)}</span><Num inputRef={p.method === "CASH" ? cash : undefined} aria-label={`${p.method} amount`} className="!text-xl !font-semibold !py-1.5" value={p.amount} onChange={(v) => setPay(i, { amount: v })} placeholder="0.00" onKeyDown={(e) => { if (e.key === "Enter") finalize(); }} />
                {p.method === "CASH" && <Btn className="!px-2" disabled={!net} onClick={() => setPay(i, { amount: plain(Math.max(0, net - (given - (amounts[i] ?? 0)))) })}>{t("Exact")}</Btn>}
                {bill.pays.length > 1 && <button type="button" aria-label="Remove payment" onClick={() => patch({ pays: bill.pays.filter((_, n) => n !== i) })}><X className="w-4 h-4" /></button>}</div>
              {p.method === "CASH" && net > 0 && bill.pays.length === 1 && <div className="grid grid-cols-4 gap-1" aria-label="Quick cash">{notesFor(net).map((n) => <Btn key={n} className="!px-1 !py-1.5 tabular-nums" onClick={() => { setPay(i, { amount: plain(n) }); cash.current?.focus(); }}>{(n / 100).toLocaleString("en-US")}</Btn>)}</div>}
              {["CARD_RECORDED", "QR_RECORDED", "BANK_TRANSFER"].includes(p.method) && <Input aria-label="Reference" className="!text-xs !py-1" placeholder="Slip or reference number" value={p.ref} onChange={(e) => setPay(i, { ref: e.target.value })} />}
            </div>))}
          {bill.pays.some((p) => ["CARD_RECORDED", "QR_RECORDED"].includes(p.method)) && <p className="text-tiny text-slate-600 dark:text-slate-400">Take the payment on your card machine or bank app first. This only records it.</p>}
          </div>
          <div className="pos-pay shrink-0 border-t border-slate-200 dark:border-slate-700 p-3 pt-2 space-y-2">
          <div className="flex justify-between text-lg font-bold tabular-nums">{due > 0 ? <><span>{t("Still to pay")}</span><span className="text-rose-700 dark:text-rose-400">{money(due)}</span></> : <><span>{t("Change")}</span><span className="text-emerald-700 dark:text-emerald-400">{money(change)}</span></>}</div>
          <Btn kind="primary" busy={act.busy} disabled={!current} className="w-full !py-3.5 !text-base" onClick={finalize}>{demo ? <ReceiptText className="w-5 h-5" /> : <Printer className="w-5 h-5" />}{t(demo ? "Preview bill" : "Save & print")} <span className="pos-f9">(F9)</span></Btn>
          </div>
        </aside>
      </div>
      <div className={`pos-keys shrink-0 bg-navy-950 p-1.5 grid gap-1.5 ${demo ? "grid-cols-3" : "grid-cols-8"}`}>
        {([[HelpCircle, "Help", "F1", () => setModal("help"), false], [Trash2, "Clear", "F3", () => setModal("clear"), !bill.cart.length], [PauseCircle, "Hold", "F4", hold, !bill.cart.length], [PlayCircle, "Held bills", "F5", () => setModal("held"), false], [UserCheck, "Customer", "F6", () => setModal("customer"), false], [Percent, "Discount", "F7", () => dref.current?.focus(), false]] as const).filter(([, l]) => !demo || ["Clear", "Customer", "Discount"].includes(l)).map(([I, l, k, f, d]) => <button key={k} type="button" className="fkey" disabled={d} onClick={f}><I className="w-4 h-4" />{t(l)} <span className="text-slate-400">{k}</span></button>)}
        {!demo && <button type="button" className="fkey" onClick={lastBill}><ReceiptText className="w-4 h-4" />{t("Last bill")}</button>}
        {!demo && <button type="button" className="fkey" disabled={!current || !can("quotes.manage") || !has("quotations")} onClick={() => act.run(async () => { const r = await withApproval((approvals) => call("quote_save", { sale: { ...(req as Row), approvals } })); if (!r) return null; reset(); app.go("documents"); return r; }, "Quotation saved.")}>{t("Save as quotation")}</button>}
      </div>

      {modal === "customer" && <Modal title={t("Customer")} onClose={() => setModal(null)}><CustomerPick value={bill.customer} onPick={(customer) => { patch({ customer, mode: customer?.customer_type === "WHOLESALE" && has("wholesale_pricing") ? "WHOLESALE" : bill.mode }); setModal(null); focusScan(); }} /></Modal>}
      {modal === "clear" && <Modal title={t("Clear this bill?")} onClose={() => setModal(null)} footer={<><Btn onClick={() => setModal(null)}>{t("Keep bill")}</Btn><Btn kind="danger" data-autofocus onClick={() => { setModal(null); reset(); }}>{t("Clear bill")}</Btn></>}><p className="text-xs">{bill.cart.length} items, {money(net)}</p></Modal>}
      {modal === "held" && <Held onClose={() => setModal(null)} onRecall={async (id) => { if (bill.cart.length) return toast("Hold or finish the current bill first.", true); const b = await call<Bill>("recall", { id }); setBill({ ...blank(), ...b, id: newId() }); setModal(null); focusScan(); }} />}
      {modal === "service" && <ServiceModal onClose={() => { setModal(null); focusScan(); }} onAdd={(l) => { patch({ cart: [...bill.cart, l] }); setModal(null); focusScan(); }} />}
      {modal === "pick" && pick && <Picker {...pick} used={bill.cart.map((l) => l.serial_id)} onClose={() => { setModal(null); focusScan(); }} onPick={(o) => { setModal(null); add(pick.p, { qty: pick.p.track_serials ? "1" : pick.qty, ...o }); }} />}
      {modal === "reason" && <Modal title={t("Reason")} onClose={() => setModal(null)} footer={<Btn kind="primary" disabled={!reason.trim()} onClick={() => { setModal(null); setTimeout(finalize, 0); }}>{t("Save")}</Btn>}><Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field></Modal>}
      {modal === "help" && <Modal title={t("Help")} onClose={() => setModal(null)}><table className="w-full text-xs"><tbody>{[["F2", "Scan box"], ["F3", "Clear bill"], ["F4", "Hold bill"], ["F5", "Held bills"], ["F6", "Choose customer"], ["F7", "Bill discount"], ["F8", "Cash received"], ["F9", "Save and print"], ["F10", "New bill (holds the current one)"], ["Del", "Remove the selected line"], ["Ctrl+R", "Find a saved invoice"], ["10%", "Type a percent sign in a discount box for a percentage"]].map(([k, v]) => <tr key={k}><td className="py-1 pr-4 font-semibold">{k}</td><td>{v}</td></tr>)}</tbody></table></Modal>}
      {old && <ReceiptModal sale={old} onClose={() => { setOld(null); focusScan(); }} />}
      {done && <ReceiptModal fresh sale={done} onNew={() => { setDone(null); reset(); }} onClose={() => { setDone(null); focusScan(); }} />}
    </div>
  );
};

const Held: React.FC<{ onClose: () => void; onRecall: (id: number) => Promise<void> }> = ({ onClose, onRecall }) => {
  const { data, error } = useLoad<Row[]>("held_list");
  const act = useAction();
  return <Modal title={t("Held bills")} onClose={onClose}>{error && <Note kind="bad">{error}</Note>}{data?.length === 0 && <p className="text-xs">{t("Nothing is held.")}</p>}<div className="panel divide-y divide-slate-100 dark:divide-slate-800">{data?.map((h) => <button type="button" key={h.id} className="row" onClick={() => act.run(() => onRecall(h.id))}><span><b>{h.hold_label}</b> <span className="text-slate-500">{h.line_count} items, {h.cashier_name}</span></span><span className="text-blue-700 dark:text-blue-300 font-semibold">{t("Recall")}</span></button>)}</div></Modal>;
};

const Picker: React.FC<{ p: Row; qty: string; used: (number | undefined)[]; onClose: () => void; onPick: (o: { variant_id?: number; serial_id?: number; serial_no?: string }) => void }> = ({ p, used, onClose, onPick }) => (
  <Modal title={p.name} onClose={onClose}><div className="panel max-h-80 overflow-auto divide-y divide-slate-100 dark:divide-slate-800">
    {p.track_serials ? (p.serials as Row[]).filter((s) => ["IN_STOCK", "RETURNED"].includes(s.status) && !used.includes(s.id)).map((s) => <button type="button" key={s.id} className="row" onClick={() => onPick({ serial_id: s.id, serial_no: s.serial_no })}>{s.serial_no}</button>)
      : (p.variants as Row[]).map((v) => <button type="button" key={v.id} className="row" onClick={() => onPick({ variant_id: v.id })}><span>{v.variant_name}</span><span className="text-slate-500">{qty(v.stock_micro)} {t("in stock")}</span></button>)}
  </div></Modal>
);

const ServiceModal: React.FC<{ onClose: () => void; onAdd: (l: Line) => void }> = ({ onClose, onAdd }) => {
  const { data } = useLoad<Row[]>("service_list");
  const [id, setId] = useState(0);
  const [o, setO] = useState({ paper_size: "A4", color_mode: "BW", print_side: "SINGLE", pages: "1", copies: "1" });
  const [n, setN] = useState("1");
  const [price, setPrice] = useState<Row | string | null>(null);
  const s = data?.find((x) => x.id === id) ?? data?.[0];
  const paged = s && ["PRINTING", "PHOTOCOPY", "SCAN"].includes(s.category);
  const line: Line | null = s ? { uid: newId(), kind: "SERVICE", name: s.name, service_id: s.id, qty: paged ? "1" : n, disc: "", price: "", service: paged ? { ...o, pages: Number(o.pages), copies: Number(o.copies) } : undefined } : null;
  const key = JSON.stringify([s?.id, o, n]);
  useEffect(() => {
    if (!line) return;
    const r = toRequest({ ...blank(), cart: [line] });
    if (typeof r === "string") return setPrice(r);
    let on = true;
    call("sale_quote", r).then((x) => on && setPrice(x)).catch((e) => on && setPrice(e.message));
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const sel = (k: "paper_size" | "color_mode" | "print_side", l: string, v: [string, string][]) => <Field label={l}><Select value={o[k]} onChange={(e) => setO({ ...o, [k]: e.target.value })}>{v.map(([a, b]) => <option key={a} value={a}>{t(b)}</option>)}</Select></Field>;
  if (data && !data.length) return <Modal title={t("Print / service")} onClose={onClose}><Note>Add your services and rates first, under “Services &amp; rates”.</Note></Modal>;
  return (
    <Modal title={t("Print / service")} onClose={onClose} footer={<Btn kind="primary" disabled={!line || !price || typeof price === "string"} onClick={() => line && onAdd(line)}>{t("Add to bill")}</Btn>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Service" className="col-span-2"><Select value={s?.id} onChange={(e) => setId(Number(e.target.value))}>{data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
        {paged ? <><Field label="Pages"><Num qty value={o.pages} onChange={(v) => setO({ ...o, pages: v })} /></Field><Field label="Copies"><Num qty value={o.copies} onChange={(v) => setO({ ...o, copies: v })} /></Field>
          {sel("paper_size", "Paper", [["A4", "A4"], ["A3", "A3"], ["LEGAL", "Legal"], ["LETTER", "Letter"]])}{sel("color_mode", "Colour", [["BW", "Black & white"], ["COLOR", "Colour"]])}{sel("print_side", "Sides", [["SINGLE", "One side"], ["DOUBLE", "Both sides"]])}</> : <Field label="Qty"><Num qty value={n} onChange={setN} /></Field>}
      </div>
      <div className="mt-4 flex justify-between text-sm font-semibold">{typeof price === "string" ? <span className="text-rose-700 dark:text-rose-400 text-xs">{price}</span> : <span className="text-xs font-normal">{price ? `${money(price.lines[0].unit_price_cents)} each` : ""}</span>}<span className="tabular-nums">{typeof price === "object" && price ? money(price.net_total_cents) : ""}</span></div>
    </Modal>
  );
};
