/**
 * One drawing surface for every printed document. Preview, paper and PDF are the same pixels, and the browser engine
 * shapes the Sinhala text, so a printer or PDF reader needs no Sinhala font.
 */
import JsBarcode from "jsbarcode";
import { call, inTauri, pickSave, type Row } from "./ipc";
import { money, qty } from "./units";
import { t } from "@/i18n";

type Align = "left" | "center" | "right";
interface Cell { text: string; w: number; align?: Align; bold?: boolean }
type Op = { h: number; draw: (c: CanvasRenderingContext2D, y: number) => void };
const FONT = '"Inter Variable", "Noto Sans Sinhala", sans-serif';
const probe = document.createElement("canvas").getContext("2d")!;

export class Paper {
  ops: Op[] = [];
  constructor(public w: number, public size: number, public pad: number) {}
  get inner() { return this.w - this.pad * 2; }
  font(bold = false, k = 1) { return `${bold ? 700 : 400} ${Math.round(this.size * k)}px ${FONT}`; }
  private wrap(s: string, max: number, font: string) {
    probe.font = font;
    const out: string[] = [];
    for (const para of s.split("\n")) {
      let cur = "";
      for (const word of para.split(" ")) {
        const next = cur ? `${cur} ${word}` : word;
        if (probe.measureText(next).width <= max) { cur = next; continue; }
        if (cur) out.push(cur);
        cur = word;
        while (probe.measureText(cur).width > max && cur.length > 1) {
          let n = cur.length;
          while (n > 1 && probe.measureText(cur.slice(0, n)).width > max) n--;
          out.push(cur.slice(0, n)); cur = cur.slice(n);
        }
      }
      out.push(cur);
    }
    return out;
  }
  cols(cells: Cell[], o: { k?: number; shade?: boolean } = {}) {
    const k = o.k ?? 1, lh = Math.round(this.size * k * 1.42), gap = this.size * 0.4;
    const laid = cells.map((c) => ({ ...c, lines: this.wrap(c.text, c.w * this.inner - gap, this.font(c.bold, k)) }));
    const h = Math.max(...laid.map((c) => c.lines.length)) * lh;
    this.ops.push({ h, draw: (g, y) => {
      if (o.shade) { g.fillStyle = "#e9edf3"; g.fillRect(this.pad, y, this.inner, h); g.fillStyle = "#000"; }
      let x = this.pad;
      for (const c of laid) {
        const w = c.w * this.inner;
        g.font = this.font(c.bold, k); g.textAlign = c.align ?? "left"; g.textBaseline = "middle";
        const at = c.align === "right" ? x + w : c.align === "center" ? x + w / 2 : x;
        c.lines.forEach((l, i) => g.fillText(l, at, y + lh * (i + 0.52)));
        x += w;
      }
    } });
    return this;
  }
  text(s: string, o: { align?: Align; bold?: boolean; k?: number } = {}) { return this.cols([{ text: s, w: 1, align: o.align, bold: o.bold }], { k: o.k }); }
  pair(a: string, b: string, bold = false, k = 1) { return this.cols([{ text: a, w: 0.56, bold }, { text: b, w: 0.44, align: "right", bold }], { k }); }
  rule(dash = true) {
    this.ops.push({ h: Math.round(this.size * 0.7), draw: (g, y) => { g.beginPath(); g.setLineDash(dash ? [6, 4] : []); g.lineWidth = Math.max(1, this.size / 14); g.moveTo(this.pad, y + this.size * 0.35); g.lineTo(this.w - this.pad, y + this.size * 0.35); g.stroke(); g.setLineDash([]); } });
    return this;
  }
  space(k = 0.5) { this.ops.push({ h: Math.round(this.size * k), draw: () => {} }); return this; }
  image(img: HTMLImageElement | HTMLCanvasElement, w: number, h: number, align: Align = "center") {
    this.ops.push({ h: h + 6, draw: (g, y) => g.drawImage(img, align === "left" ? this.pad : (this.w - w) / 2, y, w, h) });
    return this;
  }
  barcode(v: string, h: number) {
    const c = document.createElement("canvas");
    JsBarcode(c, v, { format: "CODE128", width: Math.max(1, Math.floor(this.inner / (v.length * 11 + 60))), height: h, displayValue: false, margin: 0 });
    return this.image(c, c.width, c.height);
  }
  /** Splits into pages of `pageH`; 0 means one continuous roll. */
  render(pageH = 0): HTMLCanvasElement[] {
    const pages: Op[][] = [[]];
    let used = this.pad * 2;
    for (const op of this.ops) {
      if (pageH && used + op.h > pageH && pages[pages.length - 1].length) { pages.push([]); used = this.pad * 2; }
      pages[pages.length - 1].push(op); used += op.h;
    }
    return pages.map((ops, i) => {
      const c = document.createElement("canvas");
      c.width = this.w; c.height = pageH || Math.max(8, ops.reduce((a, o) => a + o.h, this.pad * 2));
      const g = c.getContext("2d")!;
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#000"; g.strokeStyle = "#000";
      let y = this.pad;
      for (const o of ops) { o.draw(g, y); y += o.h; }
      if (pages.length > 1) { g.font = this.font(false, 0.8); g.textAlign = "right"; g.fillText(`${i + 1} / ${pages.length}`, this.w - this.pad, c.height - this.pad * 0.5); }
      return c;
    });
  }
}

export interface Template { paper_format: string; config: { showLogo: boolean; showBarcode: boolean; fontScale: number; footer: string; footerSi: string; bilingual: boolean } }
export const defaultTemplate = (paper = "THERMAL_80MM"): Template => ({ paper_format: paper, config: { showLogo: true, showBarcode: true, fontScale: 100, footer: "Thank you. Come again!", footerSi: "ස්තූතියි! නැවත පැමිණෙන්න.", bilingual: false } });
export function activeTemplate(cfg: Row): Template {
  const row = (cfg.invoice_templates as Row[]).find((x) => x.is_default);
  const d = defaultTemplate((cfg.printers as Row[]).find((p) => p.role === "RECEIPT")?.paper_size);
  if (!row) return d;
  try { return { paper_format: row.paper_format, config: { ...d.config, ...JSON.parse(row.config_json) } }; } catch { return d; }
}
/** width px, page height px, millimetres. Rolls use 203 dpi (8 dots per mm), sheets 200 dpi. */
export const PAPER: Record<string, { w: number; h: number; mm: number; hmm: number }> = {
  THERMAL_58MM: { w: 384, h: 0, mm: 48, hmm: 0 }, THERMAL_80MM: { w: 576, h: 0, mm: 72, hmm: 0 }, A5: { w: 1165, h: 1654, mm: 148, hmm: 210 }, A4: { w: 1654, h: 2339, mm: 210, hmm: 297 },
};
export async function fontsReady() { await Promise.all([400, 700].map((w) => document.fonts.load(`${w} 24px "Inter Variable"`, "A1")).concat([400, 700].map((w) => document.fonts.load(`${w} 24px "Noto Sans Sinhala"`, "ශ්‍රී")))); }
const loadImg = (src: string) => new Promise<HTMLImageElement | null>((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });

export const when = (utc: string, tz: string) => new Date(utc.replace(" ", "T") + "Z").toLocaleString("en-GB", { timeZone: tz, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

async function head(p: Paper, cfg: Row, tpl: Template, roll: boolean) {
  const b = cfg.business as Row;
  if (tpl.config.showLogo && cfg.logo) {
    const i = await loadImg(cfg.logo);
    if (i) { const h = roll ? 90 : 130; const w = Math.min((i.width / i.height) * h, p.inner * 0.6); p.image(i, w, (i.height / i.width) * w, roll ? "center" : "left"); }
  }
  const align: Align = roll ? "center" : "left";
  p.text(b.store_name, { align, bold: true, k: 1.45 });
  if (b.registration_name) p.text(b.registration_name, { align });
  if (b.address) p.text(b.address, { align });
  const c = [b.phone && `Tel: ${b.phone}`, b.email].filter(Boolean).join("   ");
  if (c) p.text(c, { align });
  if (b.tax_registration_no) p.text(`Tax No: ${b.tax_registration_no}`, { align });
}
const METHOD: Record<string, string> = { CASH: "Cash", CARD_RECORDED: "Card", QR_RECORDED: "QR", BANK_TRANSFER: "Bank", CREDIT: "Credit", ADVANCE: "Advance", LOYALTY: "Points" };
export const methodName = (m: string) => t(METHOD[m] ?? m);

/** Draws a saved invoice. `s` is always what the engine returned, never what was on screen. */
export async function invoice(s: Row, cfg: Row, tpl: Template, duplicate = false): Promise<HTMLCanvasElement[]> {
  await fontsReady();
  const f = PAPER[tpl.paper_format], roll = f.h === 0, k = tpl.config.fontScale / 100;
  const p = new Paper(f.w, Math.round((roll ? (f.w < 500 ? 19 : 22) : 24) * k), roll ? 8 : 90);
  const sym = cfg.business.currency_symbol, L = (x: string) => (tpl.config.bilingual && t(x) !== x ? `${x} / ${t(x)}` : t(x));
  if (duplicate) p.text(`*** ${L("DUPLICATE")} ***`, { align: "center", bold: true });
  if (["VOIDED", "REVISED"].includes(s.status)) p.text(`*** ${s.status} ***`, { align: "center", bold: true, k: 1.3 });
  await head(p, cfg, tpl, roll);
  p.rule();
  p.pair(`${s.invoice_number}`, when(s.created_at, cfg.business.timezone), true);
  p.pair(`${t("Cashier:")} ${s.cashier_name}`, s.pricing_mode === "WHOLESALE" ? t("Wholesale") : "");
  if (s.customer_name) p.text(`${t("Customer")}: ${s.customer_name}${s.customer_phone ? ` (${s.customer_phone})` : ""}`);
  if (!roll && s.customer_address) p.text(s.customer_address);
  if (s.replaces_invoice) p.text(`Replaces ${s.replaces_invoice}`);
  p.rule();
  const name = (i: Row, n: number) => {
    const extra = [i.serial_no && `S/N ${i.serial_no}`, i.batches && `Batch ${i.batches}`, i.serial_no && i.warranty_months ? `Warranty ${i.warranty_months} months` : ""].filter(Boolean).join("  ");
    return `${n}. ${tpl.config.bilingual && i.name_si ? `${i.name_si} (${i.description})` : i.description}${extra ? `\n   ${extra}` : ""}`;
  };
  const amt = (i: Row) => money(i.line_total_cents - (s.tax_inclusive ? 0 : i.tax_cents) + i.discount_cents);
  if (roll) (s.items as Row[]).forEach((i, n) => {
    p.text(name(i, n + 1), { bold: true });
    p.pair(`   ${qty(i.qty_micro)} ${i.unit_symbol ?? ""} x ${money(i.unit_price_cents)}`, amt(i));
    if (i.discount_cents) p.pair(`   ${L("Discount")}`, `-${money(i.discount_cents)}`);
  });
  else {
    p.cols([{ text: t("Item"), w: 0.46, bold: true }, { text: t("Qty"), w: 0.14, align: "right", bold: true }, { text: t("Price"), w: 0.14, align: "right", bold: true }, { text: t("Discount"), w: 0.12, align: "right", bold: true }, { text: t("Amount"), w: 0.14, align: "right", bold: true }], { shade: true });
    (s.items as Row[]).forEach((i, n) => p.cols([{ text: name(i, n + 1), w: 0.46 }, { text: `${qty(i.qty_micro)} ${i.unit_symbol ?? ""}`, w: 0.14, align: "right" }, { text: money(i.unit_price_cents), w: 0.14, align: "right" }, { text: i.discount_cents ? money(i.discount_cents) : "", w: 0.12, align: "right" }, { text: money(i.line_total_cents - (s.tax_inclusive ? 0 : i.tax_cents)), w: 0.14, align: "right" }]).space(0.2));
  }
  p.rule();
  p.pair(L("Subtotal"), money(s.subtotal_cents));
  if (s.line_discount_cents) p.pair(L("Item discounts"), `-${money(s.line_discount_cents)}`);
  if (s.invoice_discount_cents) p.pair(L("Bill discount"), `-${money(s.invoice_discount_cents)}`);
  if (s.tax_cents) p.pair(`${L("Tax")}${s.tax_inclusive ? " (included)" : ""}`, money(s.tax_cents));
  if (s.extra_charges_cents) p.pair(L("Delivery / extra"), money(s.extra_charges_cents));
  p.pair(L("TOTAL"), `${sym} ${money(s.net_total_cents)}`, true, 1.35);
  for (const x of s.payments as Row[]) p.pair(`${methodName(x.payment_method)}${x.reference_no ? ` (${x.reference_no})` : ""}`, money(x.tendered_cents ?? x.amount_cents));
  if (s.change_cents) p.pair(L("Change"), money(s.change_cents), true);
  for (const r of s.returns as Row[]) p.pair(`${r.return_number} ${t("Refund")}`, `-${money(r.refund_total_cents)}`);
  const saved = s.line_discount_cents + s.invoice_discount_cents;
  if (saved > 0) p.space(0.3).text(`${L("You saved")}: ${sym} ${money(saved)}`, { align: "center", bold: true });
  p.rule();
  if (s.notes) p.text(s.notes);
  if (tpl.config.showBarcode) p.space(0.3).barcode(s.invoice_number, roll ? 50 : 60);
  if (tpl.config.footer) p.text(tpl.config.footer, { align: "center", bold: true });
  if (tpl.config.footerSi) p.text(tpl.config.footerSi, { align: "center" });
  return p.render(f.h);
}

/** Quotations, delivery notes, purchase orders, statements and reports on A4 or A5. */
export async function sheet(cfg: Row, o: { title: string; meta: [string, string][]; cols: { label: string; w: number; right?: boolean }[]; rows: string[][]; totals?: [string, string][]; foot?: string; paper?: string; sign?: boolean }): Promise<HTMLCanvasElement[]> {
  await fontsReady();
  const f = PAPER[o.paper ?? "A4"];
  const p = new Paper(f.w, 23, 90);
  await head(p, cfg, activeTemplate(cfg), false);
  p.rule(false).text(o.title, { bold: true, k: 1.5 });
  for (const [a, b] of o.meta) if (b) p.cols([{ text: a, w: 0.22 }, { text: b, w: 0.78, bold: true }]);
  p.space();
  const c = (r: string[], bold = false) => o.cols.map((x, i) => ({ text: r[i] ?? "", w: x.w, align: (x.right ? "right" : "left") as Align, bold }));
  p.cols(c(o.cols.map((x) => x.label), true), { shade: true }).space(0.2);
  for (const r of o.rows) p.cols(c(r)).space(0.2);
  p.rule(false);
  o.totals?.forEach(([a, b], i) => p.cols([{ text: a, w: 0.7, align: "right", bold: i === o.totals!.length - 1 }, { text: b, w: 0.3, align: "right", bold: i === o.totals!.length - 1 }], { k: i === o.totals!.length - 1 ? 1.15 : 1 }));
  if (o.foot) p.space().text(o.foot);
  if (o.sign) p.space(4).cols([{ text: "........................................\nPrepared by", w: 0.5 }, { text: "........................................\nReceived by", w: 0.5, align: "right" }]);
  return p.render(f.h);
}

export function bits(c: HTMLCanvasElement): string {
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data, stride = Math.ceil(c.width / 8), out = new Uint8Array(stride * c.height);
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; if (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11 < 150) out[y * stride + (x >> 3)] |= 0x80 >> (x & 7); }
  let s = "";
  for (let i = 0; i < out.length; i += 8192) s += String.fromCharCode(...out.subarray(i, i + 8192));
  return btoa(s);
}

/** Prints through the Windows print dialog. */
export async function printDialog(pages: HTMLCanvasElement[], mm: number, hmm: number) {
  let r = document.getElementById("print-root");
  if (!r) { r = document.createElement("div"); r.id = "print-root"; document.body.appendChild(r); }
  r.replaceChildren();
  const st = document.createElement("style");
  st.textContent = `@page { size: ${hmm ? `${mm}mm ${hmm}mm` : `${mm}mm ${Math.ceil((pages[0].height / pages[0].width) * mm) + 2}mm`}; margin: 0 }`;
  r.appendChild(st);
  for (const c of pages) { const i = new Image(); i.src = c.toDataURL("image/png"); i.style.width = `${mm}mm`; r.appendChild(i); await i.decode(); }
  window.print();
}

/** Sends to the printer chosen in Settings, or opens the print dialog when none is set for this paper. */
export async function output(pages: HTMLCanvasElement[], paper: string, cfg: Row, o: { drawer?: boolean } = {}): Promise<"direct" | "dialog"> {
  const f = PAPER[paper], pr = (cfg.printers as Row[]).find((p) => p.role === "RECEIPT");
  if (!f.h && pr && inTauri()) {
    for (const c of pages) await call("print_raster", { printer: pr.printer_name, language: "ESCPOS", width: c.width, height: c.height, bits: bits(c), copies: pr.copies, open_drawer: !!o.drawer });
    return "direct";
  }
  await printDialog(pages, f.mm, f.hmm);
  return "dialog";
}

export async function savePdf(pages: HTMLCanvasElement[], paper: string, name: string): Promise<string | null> {
  const path = await pickSave(`${name}.pdf`);
  if (path === undefined) return null;
  const { jsPDF } = await import("jspdf");
  const f = PAPER[paper], size = (c: HTMLCanvasElement): [number, number] => [f.mm, f.hmm || (c.height / c.width) * f.mm];
  const doc = new jsPDF({ unit: "mm", format: size(pages[0]), compress: true });
  pages.forEach((c, i) => { if (i) doc.addPage(size(c)); const [w, h] = size(c); doc.addImage(c.toDataURL("image/png"), "PNG", 0, 0, w, h, undefined, "FAST"); });
  const data = (doc.output("datauristring") as string).split(",")[1];
  return (await call("save_file", { path, name: `${name}.pdf`, data })).path;
}
