import React, { useEffect, useRef, useState } from "react";
import JsBarcode from "jsbarcode";
import { useApp } from "@/store";
import { call, inTauri, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { ean13, money, validEan13 } from "@/lib/units";
import { Btn, Check, Field, Input, Note, Page, Select, Tabs, useAction, useLoad } from "@/ui";
import { CircleCheck } from "lucide-react";
import { ACCENTS, PRESET, activeTemplate, bits, fontsReady, invoice, LANGS, output, printDialog, styleNames, templateFor, type Design, type Template } from "@/lib/print";
import { Preview } from "./Receipt";

/** Sample figures for the design preview only; marked as a sample on the page. */
const I = (description: string, name_si: string, q: number, unit_symbol: string, price: number, disc: number, code = "") => ({ product_code: code, product_id: code, unit_id: unit_symbol, description, name_si, qty_micro: q * 1e6, unit_symbol, unit_price_cents: price, discount_cents: disc, tax_cents: 0, line_total_cents: Math.round(q * price) - disc });
const ITEMS = [I("Samba rice", "සම්බා සහල්", 5, "kg", 24_000, 5_000, "10094"), I("Milk powder 400 g", "කිරිපිටි 400 g", 1, "pcs", 109_000, 0, "10380"), I("White sugar", "සුදු සීනි", 1.5, "kg", 27_000, 1_500, "10475"), I("Bath soap", "සබන්", 6, "pcs", 13_500, 1_500, "10486"), I("Bath soap", "සබන්", 1, "pcs", 13_500, 13_500, "10486"), I("Coconut oil 1 L", "පොල්තෙල් 1 L", 1, "pcs", 98_000, 3_000, "10564")];
const SUM = ITEMS.reduce((a, i) => a + i.line_total_cents, 0), CUT = ITEMS.reduce((a, i) => a + i.discount_cents, 0);
const SAMPLE = { id: 0, invoice_number: "SAMPLE-000000", created_at: "2026-12-28 06:45:00", cashier_name: "Sample", customer_name: "Sample Customer", customer_phone: "077 000 0000", customer_address: "Sample Town", loyalty: { before: 220, earned: 44, used: 0, after: 264 }, status: "COMPLETED", pricing_mode: "RETAIL", tax_inclusive: 0, subtotal_cents: SUM + CUT, line_discount_cents: CUT, invoice_discount_cents: 0, tax_cents: 0, extra_charges_cents: 0, net_total_cents: SUM, change_cents: 500_000 - SUM, notes: null, returns: [], payments: [{ payment_method: "CASH", amount_cents: SUM, tendered_cents: 500_000 }], items: ITEMS };

export const PrintDesign: React.FC = () => {
  const { can } = useApp();
  const [tab, setTab] = useState(can("settings.manage") ? "r" : "b");
  return <Page title="Print design"><Tabs value={tab} onChange={setTab} tabs={[...(can("settings.manage") ? [["r", "Receipt"] as [string, string]] : []), ["b", "Barcode labels"]]} />{tab === "r" ? <ReceiptDesign /> : <Labels />}</Page>;
};

const Thumb: React.FC<{ tpl: Template; on: boolean; name: string; pick: () => void }> = ({ tpl, on, name, pick }) => {
  const { config } = useApp(), ref = useRef<HTMLDivElement>(null), key = JSON.stringify(tpl);
  useEffect(() => { let live = true; const h = setTimeout(() => void invoice(SAMPLE, config!, tpl).then((p) => { if (live && ref.current) { p[0].style.width = "100%"; ref.current.replaceChildren(p[0]); } }), 60); return () => { live = false; clearTimeout(h); }; /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [key, config]);
  return <button type="button" aria-pressed={on} onClick={pick} className={`rounded-md border-2 p-2 text-left bg-white dark:bg-slate-900 ${on ? "border-blue-600" : "border-slate-200 dark:border-slate-700 hover:border-blue-400"}`}><div ref={ref} aria-hidden="true" className="h-44 overflow-hidden bg-white border border-slate-200" /><span className="flex items-center justify-between mt-1.5 text-xs font-semibold">{t(name)}{on && <CircleCheck className="w-4 h-4 text-blue-600" />}</span></button>;
};
const SHEET_PARTS: [keyof Design, string][] = [["showLogo", "Store logo"], ["showCode", "Item codes"], ["showSaved", "Amount saved"], ["showPoints", "Customer points"], ["showSign", "Signature lines"], ["showBarcode", "Invoice barcode"], ["showCredit", "TILLVORA line at the bottom"]];
const ROLL_PARTS: [keyof Design, string][] = [["showLogo", "Store logo"], ["showCashier", "Cashier name"], ["showCustomer", "Customer name"], ["showOurPrice", "Retail price and our price"], ["showCounts", "Item count and quantity"], ...SHEET_PARTS.slice(1)];
const ReceiptDesign: React.FC = () => {
  const { config, setConfig } = useApp();
  const [tpl, setTpl] = useState(() => activeTemplate(config!));
  const [pages, setPages] = useState<HTMLCanvasElement[] | null>(null);
  const act = useAction();
  const c = (p: Partial<Template["config"]>) => setTpl({ ...tpl, config: { ...tpl.config, ...p } });
  const sheetPaper = !tpl.paper_format.startsWith("THERMAL"), x = tpl.config;
  useEffect(() => { let on = true; const h = setTimeout(() => void invoice(SAMPLE, config!, tpl).then((p) => on && setPages(p)), 120); return () => { on = false; clearTimeout(h); }; }, [tpl, config]);
  return <div className="space-y-4">
    <div className="flex flex-wrap items-end gap-3">
      <Field label="Paper" className="w-40"><Select value={tpl.paper_format} onChange={(e) => setTpl(templateFor(config!, e.target.value))}><option value="THERMAL_58MM">58 mm</option><option value="THERMAL_80MM">80 mm</option><option value="A5">A5</option><option value="A4">A4</option></Select></Field>
      <div role="group" aria-label="Bill language" className="flex gap-1">{LANGS.map(([k, l]) => <Btn key={k} aria-pressed={x.lang === k} kind={x.lang === k ? "primary" : "plain"} onClick={() => c({ lang: k })}>{l}</Btn>)}</div>
      <div className="ml-auto flex gap-2"><Btn busy={act.busy} onClick={() => act.run(async () => output(await invoice(SAMPLE, config!, tpl), tpl.paper_format, config!), "Test page sent.")}>{t("Test print")}</Btn><Btn kind="primary" busy={act.busy} onClick={() => act.run(async () => setConfig(await call("template_save", { kind: "invoice", template: { name: "Default", ...tpl } })), "Saved.")}>{t("Save this design")}</Btn></div>
    </div>
    <div className="grid grid-cols-3 gap-3 max-w-3xl">{styleNames(tpl.paper_format).map(([k, l]) => <Thumb key={k} name={l} on={x.style === k} pick={() => { if (x.style !== k) c({ ...PRESET[k], style: k }); }} tpl={{ ...tpl, config: x.style === k ? x : { ...x, ...PRESET[k], style: k } }} />)}</div>
    <div className="flex flex-col md:flex-row gap-4">
      <div className="panel p-4 w-full md:w-80 space-y-3 shrink-0 self-start">
        {sheetPaper && x.style !== "wholesale" && <Field label="Colour"><div className="flex gap-2">{ACCENTS.map(([v, n]) => <button key={v} type="button" aria-label={n} aria-pressed={x.accent === v} onClick={() => c({ accent: v })} style={{ background: v }} className={`w-9 h-9 rounded-full ring-offset-2 ${x.accent === v ? "ring-2 ring-blue-600" : ""}`} />)}</div></Field>}
        {([["Text size", "fontScale", 80, 130], ["Store name size", "nameScale", 60, 160], ["Logo size", "logoScale", 50, 200]] as const).map(([l, k, min, max]) => (k !== "logoScale" || (x.showLogo && !!config!.logo)) && <Field key={k} label={`${t(l)} (${x[k]}%)`}><input type="range" className="w-full accent-blue-600" min={min} max={max} step={5} value={x[k]} onChange={(e) => c({ [k]: Number(e.target.value) })} /></Field>)}
        <Field label="Line under the store name"><Input maxLength={120} value={x.tagline} onChange={(e) => c({ tagline: e.target.value })} /></Field>
        <Field label="Heading on the bill" hint={t("Leave empty for the usual heading.")}><Input maxLength={60} value={x.title} onChange={(e) => c({ title: e.target.value })} /></Field>
        <fieldset><legend className="text-xs font-semibold mb-1">{t("Show on the bill")}</legend>{(sheetPaper ? SHEET_PARTS : ROLL_PARTS).filter(([k]) => k !== "showOurPrice" || x.style === "market").map(([k, l]) => <Check key={k} label={l} checked={x[k] as boolean} onChange={(v) => c({ [k]: v })} />)}</fieldset>
        <Field label="Closing line"><textarea className="input" rows={2} maxLength={200} value={x.footer} onChange={(e) => c({ footer: e.target.value })} /></Field><Field label="Closing line in Sinhala"><textarea className="input" rows={2} maxLength={200} value={x.footerSi} onChange={(e) => c({ footerSi: e.target.value })} /></Field>
        <Field label="Terms on the bill" hint={t("For example: exchange within 3 days with this bill.")}><textarea className="input" rows={3} maxLength={600} value={x.terms} onChange={(e) => c({ terms: e.target.value })} /></Field>
      </div>
      <div className="flex-1 bg-slate-200 dark:bg-slate-950 rounded p-4 overflow-auto"><p className="text-center text-xs mb-2 text-slate-600 dark:text-slate-400">{t("Sample. Real receipts use the saved invoice.")}</p><Preview pages={pages} width={{ THERMAL_58MM: 290, THERMAL_80MM: 400, A5: 560, A4: 720 }[tpl.paper_format]} /></div>
    </div>
  </div>;
};

const DOTS = 8; // 203 dpi
const Labels: React.FC = () => {
  const { config, setConfig, can } = useApp();
  const row = (config!.barcode_templates as Row[])[0];
  const saved = row ? JSON.parse(row.config_json) : {};
  const [f, setF] = useState({ columns: row?.columns ?? 1, width_mm: row?.width_mm ?? 40, height_mm: row?.height_mm ?? 25, gap_h_mm: row?.gap_h_mm ?? 2, gap_v_mm: row?.gap_v_mm ?? 2, store: saved.store ?? true, price: saved.price ?? true, shift: saved.shift ?? 0 });
  const [q, setQ] = useState("");
  const found = useLoad("product_list", { query: q, limit: 8 });
  const [p, setP] = useState<Row | null>(null);
  const [n, setN] = useState("1");
  const [pages, setPages] = useState<HTMLCanvasElement[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const act = useAction();
  const printer = (config!.printers as Row[]).find((x) => x.role === "BARCODE");
  const code = p ? p.barcode ?? p.product_code : "";
  const count = Math.max(1, Math.min(500, Number(n) || 1));
  const strip = (per: number) => {
    const W = (f.width_mm * f.columns + f.gap_h_mm * (f.columns - 1)) * DOTS, H = f.height_mm * DOTS;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = "#000"; g.textAlign = "center"; g.textBaseline = "top";
    const bar = document.createElement("canvas"), ean = validEan13(code), lw = f.width_mm * DOTS, fs = Math.round(H / 9.5);
    const cut = (s: string, font: string) => { g.font = font; let x = s; while (x.length > 1 && g.measureText(x).width > lw - 10) x = x.slice(0, -1); return x; };
    for (let m = 3; m >= 1; m--) { JsBarcode(bar, code, { format: ean ? "EAN13" : "CODE128", width: m, height: Math.round(H * 0.36), displayValue: false, margin: 0, flat: true }); if (bar.width <= lw - 16) break; }
    if (bar.width > lw - 16) throw new Error("This barcode is too long for the label width. Use a wider label or a shorter code.");
    for (let i = 0; i < per; i++) {
      const x = i * (f.width_mm + f.gap_h_mm) * DOTS + lw / 2 + f.shift; let y = 4;
      const F = '"Inter Variable","Noto Sans Sinhala",sans-serif';
      if (f.store) { g.fillText(cut(config!.business.store_name, `700 ${fs}px ${F}`), x, y); y += fs * 1.2; }
      g.fillText(cut(p!.name, `400 ${fs}px ${F}`), x, y); y += fs * 1.25;
      g.drawImage(bar, Math.round(x - bar.width / 2), y); y += bar.height + 3;
      g.fillText(cut(code, `400 ${fs}px ${F}`), x, y); y += fs * 1.1;
      if (f.price) g.fillText(cut(money(p!.retail_price_cents, config!.business.currency_symbol), `700 ${Math.round(fs * 1.35)}px ${F}`), x, y);
    }
    return c;
  };
  const key = JSON.stringify([f, p?.id, code]);
  useEffect(() => { if (!p) return; void fontsReady().then(() => { try { setPages([strip(f.columns)]); setErr(null); } catch (e) { setErr((e as Error).message); setPages(null); } }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [key]);
  const mm = f.width_mm * f.columns + f.gap_h_mm * (f.columns - 1);
  const print = () => act.run(async () => {
    const full = Math.floor(count / f.columns), rest = count % f.columns;
    const jobs: [HTMLCanvasElement, number][] = [...(full ? [[strip(f.columns), full] as [HTMLCanvasElement, number]] : []), ...(rest ? [[strip(rest), 1] as [HTMLCanvasElement, number]] : [])];
    if (printer && inTauri()) for (const [c, k] of jobs) await call("print_raster", { printer: printer.printer_name, language: "TSPL", width: c.width, height: c.height, bits: bits(c), copies: Math.min(k, 200), label_mm: [mm, f.height_mm, f.gap_v_mm] });
    else await printDialog(jobs.flatMap(([c, k]) => Array<HTMLCanvasElement>(k).fill(c)), mm, f.height_mm);
  });
  const num = (k: "width_mm" | "height_mm" | "gap_h_mm" | "gap_v_mm" | "shift", l: string) => <Field label={l}><Input type="number" value={f[k]} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })} /></Field>;
  const makeCode = () => act.run(async () => { const full = await call("product_get", { id: p!.id }); const next = ean13(`29${String(p!.id).padStart(10, "0")}`); const again = { ...full, cost_cents: full.cost_per_base_cents, retail_cents: full.retail_price_cents, wholesale_cents: full.wholesale_price_cents, tax_bps: full.tax_rate_bps, reorder_micro: full.reorder_level_micro, allow_fraction: !!full.allow_fractional_qty, track_batches: !!full.track_batches, track_serials: !!full.track_serials, restricted: !!full.is_restricted_sale, active: !!full.is_active, supplier_id: full.default_supplier_id, opening_stock_micro: 0, barcodes: [...full.barcodes.map((b: Row) => b.barcode), next], units: full.units.filter((u: Row) => u.conversion_to_base_micro).map((u: Row) => ({ unit_id: u.unit_id, conversion_micro: u.conversion_to_base_micro, price_cents: u.selling_price_cents, wholesale_cents: u.wholesale_price_cents, allow_fraction: !!u.allow_fraction })), variants: full.variants.map((v: Row) => ({ id: v.id, name: v.variant_name, price_delta_cents: v.price_delta_cents })) }; const r = await call("product_save", again); setP({ ...p!, barcode: r.barcode }); }, "Barcode added to the product.");
  return <div className="flex flex-col md:flex-row gap-4">
    <div className="panel p-4 w-full md:w-80 space-y-3 shrink-0 self-start">
      <Field label="Item"><Input value={q} placeholder={t("Search")} onChange={(e) => setQ(e.target.value)} /></Field>
      <div className="panel max-h-40 overflow-auto">{found.data?.items.map((x: Row) => <button key={x.id} type="button" className={`row ${p?.id === x.id ? "bg-blue-50 dark:bg-slate-800" : ""}`} onClick={() => setP(x)}><span>{x.name}</span><span className="text-slate-500">{x.barcode ?? x.product_code}</span></button>)}</div>
      {p && !p.barcode && can("inventory.manage") && <Btn className="w-full" busy={act.busy} onClick={makeCode}>Give this product an EAN-13 barcode</Btn>}
      <div className="grid grid-cols-2 gap-3"><Field label="Labels across"><Select value={f.columns} onChange={(e) => setF({ ...f, columns: Number(e.target.value) })}><option>1</option><option>2</option><option>3</option></Select></Field><Field label="Labels to print"><Input type="number" min={1} max={500} value={n} onChange={(e) => setN(e.target.value)} /></Field>{num("width_mm", "Width (mm)")}{num("height_mm", "Height (mm)")}{num("gap_h_mm", "Side gap (mm)")}{num("gap_v_mm", "Row gap (mm)")}{num("shift", "Move right (dots)")}</div>
      <Check label="Store name" checked={f.store} onChange={(v) => setF({ ...f, store: v })} /><Check label="Price" checked={f.price} onChange={(v) => setF({ ...f, price: v })} />
      <div className="flex gap-2">{can("settings.manage") && <Btn busy={act.busy} onClick={() => act.run(async () => setConfig(await call("template_save", { kind: "barcode", template: { name: "Default", columns: f.columns, width_mm: f.width_mm, height_mm: f.height_mm, gap_h_mm: f.gap_h_mm, gap_v_mm: f.gap_v_mm, config: { store: f.store, price: f.price, shift: f.shift } } })), "Saved.")}>{t("Save")}</Btn>}<Btn kind="primary" busy={act.busy} disabled={!pages} onClick={print}>{t("Print")}</Btn></div>
      <p className="text-xs text-slate-500">{printer ? `Printer: ${printer.printer_name}` : "No label printer is set, so the Windows print dialog opens."}</p>
    </div>
    <div className="flex-1 bg-slate-200 dark:bg-slate-950 rounded p-6">{err && <Note kind="bad">{err}</Note>}{!p && <p className="text-xs text-center">Choose an item to see its label.</p>}<Preview pages={pages} width={Math.min(620, mm * 5)} /></div>
  </div>;
};
