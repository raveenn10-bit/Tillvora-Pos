import React, { useEffect, useState } from "react";
import JsBarcode from "jsbarcode";
import { useApp } from "@/store";
import { call, inTauri, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { ean13, money, validEan13 } from "@/lib/units";
import { Btn, Check, Field, Input, Note, Page, Select, Tabs, useAction, useLoad } from "@/ui";
import { activeTemplate, bits, fontsReady, invoice, output, printDialog } from "@/lib/print";
import { Preview } from "./Receipt";

/** Sample figures for the design preview only; marked as a sample on the page. */
const SAMPLE = { id: 0, invoice_number: "SAMPLE-000000", created_at: "2026-12-28 06:45:00", cashier_name: "Sample", customer_name: null, status: "COMPLETED", pricing_mode: "RETAIL", tax_inclusive: 0, subtotal_cents: 110_000, line_discount_cents: 5_000, invoice_discount_cents: 0, tax_cents: 0, extra_charges_cents: 0, net_total_cents: 105_000, change_cents: 95_000, notes: null, returns: [], payments: [{ payment_method: "CASH", amount_cents: 105_000, tendered_cents: 200_000 }], items: [{ description: "Sample item one", name_si: "උදාහරණ භාණ්ඩය", qty_micro: 2_000_000, unit_symbol: "pcs", unit_price_cents: 50_000, discount_cents: 5_000, tax_cents: 0, line_total_cents: 95_000 }, { description: "Sample item two", name_si: "දෙවන උදාහරණය", qty_micro: 250_000, unit_symbol: "kg", unit_price_cents: 40_000, discount_cents: 0, tax_cents: 0, line_total_cents: 10_000 }] };

export const PrintDesign: React.FC = () => {
  const { can } = useApp();
  const [tab, setTab] = useState(can("settings.manage") ? "r" : "b");
  return <Page title="Print design"><Tabs value={tab} onChange={setTab} tabs={[...(can("settings.manage") ? [["r", "Receipt"] as [string, string]] : []), ["b", "Barcode labels"]]} />{tab === "r" ? <ReceiptDesign /> : <Labels />}</Page>;
};

const ReceiptDesign: React.FC = () => {
  const { config, setConfig } = useApp();
  const [tpl, setTpl] = useState(() => activeTemplate(config!));
  const [pages, setPages] = useState<HTMLCanvasElement[] | null>(null);
  const act = useAction();
  const c = (p: Row) => setTpl({ ...tpl, config: { ...tpl.config, ...p } });
  useEffect(() => { let on = true; const h = setTimeout(() => void invoice(SAMPLE, config!, tpl).then((p) => on && setPages(p)), 120); return () => { on = false; clearTimeout(h); }; }, [tpl, config]);
  return <div className="flex flex-col md:flex-row gap-4">
    <div className="panel p-4 w-full md:w-72 space-y-3 shrink-0 self-start">
      <Field label="Paper"><Select value={tpl.paper_format} onChange={(e) => setTpl({ ...tpl, paper_format: e.target.value })}><option value="THERMAL_58MM">58 mm</option><option value="THERMAL_80MM">80 mm</option><option value="A5">A5</option><option value="A4">A4</option></Select></Field>
      <Field label={`Text size (${tpl.config.fontScale}%)`}><input type="range" className="w-full accent-blue-600" min={80} max={130} step={5} value={tpl.config.fontScale} onChange={(e) => c({ fontScale: Number(e.target.value) })} /></Field>
      <div><Check label="Store logo" checked={tpl.config.showLogo} onChange={(v) => c({ showLogo: v })} /><Check label="Invoice barcode" checked={tpl.config.showBarcode} onChange={(v) => c({ showBarcode: v })} /><Check label="English and Sinhala together" checked={tpl.config.bilingual} onChange={(v) => c({ bilingual: v })} /></div>
      <Field label="Closing line"><Input value={tpl.config.footer} onChange={(e) => c({ footer: e.target.value })} /></Field><Field label="Closing line in Sinhala"><Input value={tpl.config.footerSi} onChange={(e) => c({ footerSi: e.target.value })} /></Field>
      <div className="flex gap-2"><Btn busy={act.busy} onClick={() => act.run(async () => output(await invoice(SAMPLE, config!, tpl), tpl.paper_format, config!), "Test page sent.")}>{t("Test print")}</Btn><Btn kind="primary" busy={act.busy} onClick={() => act.run(async () => setConfig(await call("template_save", { kind: "invoice", template: { name: "Default", ...tpl } })), "Saved.")}>{t("Save")}</Btn></div>
    </div>
    <div className="flex-1 bg-slate-200 dark:bg-slate-950 rounded p-4 overflow-auto"><p className="text-center text-xs mb-2 text-slate-600 dark:text-slate-400">Sample. Real receipts use the saved invoice.</p><Preview pages={pages} width={{ THERMAL_58MM: 260, THERMAL_80MM: 340, A5: 480, A4: 620 }[tpl.paper_format]} /></div>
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
