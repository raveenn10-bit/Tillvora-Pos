/**
 * One drawing surface for every printed document. Preview, paper and PDF are the same pixels, and the browser engine
 * shapes the Sinhala text, so a printer or PDF reader needs no Sinhala font.
 */
import JsBarcode from "jsbarcode";
import { call, inTauri, pickSave, type Row } from "./ipc";
import { money, qty } from "./units";
import { lang, t } from "@/i18n";

type Align = "left" | "center" | "right";
interface Cell { text: string; w: number; align?: Align; bold?: boolean; fill?: string; color?: string; k?: number; fit?: boolean }
type Op = { h: number; flex?: boolean; draw: (c: CanvasRenderingContext2D, y: number) => void };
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
  /** One line of a table. `under` draws a line below it, `box` a frame around it, `grid` a frame around every cell. */
  cols(cells: Cell[], o: { k?: number; shade?: boolean; under?: string; box?: boolean; grid?: boolean; px?: number; py?: number; lh?: number } = {}) {
    const k = o.k ?? 1, px = o.px ?? 0, py = o.py ?? 0, gap = px ? 0 : this.size * 0.4;
    const laid = cells.map((c) => { let ck = k * (c.k ?? 1); if (c.fit) while (ck > 0.55) { probe.font = this.font(c.bold, ck); if (probe.measureText(c.text).width <= c.w * this.inner - gap - px * 2) break; ck -= 0.03; } return { ...c, ck, lh: Math.round(this.size * ck * (o.lh ?? 1.42)), lines: this.wrap(c.text, c.w * this.inner - gap - px * 2, this.font(c.bold, ck)) }; });
    const h = Math.round(Math.max(...laid.map((c) => c.lines.length * c.lh)) + py * 2), line = Math.max(1, Math.round(this.size / 12));
    this.ops.push({ h, draw: (g, y) => {
      if (o.shade) { g.fillStyle = "#e9edf3"; g.fillRect(this.pad, y, this.inner, h); }
      let x = this.pad;
      for (const c of laid) {
        const w = c.w * this.inner;
        if (c.fill) { g.fillStyle = c.fill; g.fillRect(Math.round(x), y, Math.round(w) + 1, h); }
        g.fillStyle = c.color ?? "#000"; g.font = this.font(c.bold, c.ck); g.textAlign = c.align ?? "left"; g.textBaseline = "middle";
        const at = c.align === "right" ? x + w - px : c.align === "center" ? x + w / 2 : x + px;
        c.lines.forEach((l, i) => g.fillText(l, at, y + py + c.lh * (i + 0.52)));
        if (o.grid) { g.strokeStyle = "#000"; g.lineWidth = line; g.strokeRect(Math.round(x), y, Math.round(w), h); }
        x += w;
      }
      g.fillStyle = "#000";
      if (o.box) { g.strokeStyle = "#000"; g.lineWidth = line * 1.5; g.strokeRect(this.pad + 1, y + 1, this.inner - 2, h - 2); }
      if (o.under) { g.fillStyle = o.under; g.fillRect(this.pad, y + h - line, this.inner, line); g.fillStyle = "#000"; }
    } });
    return this;
  }
  /** Centred lines inside a frame, dashed or solid with a shadow. */
  frame(lines: { s: string; k: number; bold?: boolean }[], dash: boolean) {
    const m = this.size * 0.55, hs = lines.map((l) => Math.round(this.size * l.k * 1.4)), h = Math.round(hs.reduce((a, b) => a + b, 0) + m * 1.4), sh = dash ? 0 : 5;
    this.ops.push({ h: h + sh + 4, draw: (g, y) => {
      if (sh) { g.fillStyle = "#000"; g.fillRect(this.pad + sh, y + sh, this.inner - sh, h); g.fillStyle = "#fff"; g.fillRect(this.pad, y, this.inner - sh, h); g.fillStyle = "#000"; }
      g.strokeStyle = "#000"; g.lineWidth = 2; g.setLineDash(dash ? [8, 5] : []); g.strokeRect(this.pad + 1, y + 1, this.inner - sh - 2, h - 2); g.setLineDash([]);
      let at = y + m * 0.7; lines.forEach((l, i) => { g.font = this.font(l.bold, l.k); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(l.s, (this.w - sh) / 2, at + hs[i] * 0.52); at += hs[i]; });
    } });
    return this;
  }
  /** Whatever `fill` adds is drawn inside one frame. */
  boxed(fill: () => void, o: { shadow?: boolean; tint?: string } = {}) {
    const from = this.ops.length, m = Math.round(this.size * 0.4), pad = this.pad, sh = o.shadow ? 6 : 0;
    this.pad = pad + m + sh / 2; fill();
    const inside = this.ops.splice(from), at = this.pad, h = inside.reduce((a, x) => a + x.h, 0) + m;
    this.pad = pad;
    this.ops.push({ h: h + sh + 4, draw: (g, y) => {
      if (sh) { g.fillStyle = "#000"; g.fillRect(pad + sh, y + sh, this.w - pad * 2 - sh, h); }
      g.fillStyle = o.tint ?? "#fff"; g.fillRect(pad, y, this.w - pad * 2 - sh, h); g.fillStyle = "#000"; g.strokeStyle = "#000";
      g.lineWidth = Math.max(2, this.size / 13); g.strokeRect(pad + 1, y + 1, this.w - pad * 2 - sh - 2, h - 2);
      this.pad = at; let q = y + m / 2; for (const x of inside) { x.draw(g, q); q += x.h; } this.pad = pad;
    } });
    return this;
  }
  text(s: string, o: { align?: Align; bold?: boolean; k?: number } = {}) { return this.cols([{ text: s, w: 1, align: o.align, bold: o.bold }], { k: o.k }); }
  /** The value takes the room it needs, so an amount never breaks over two lines. */
  pair(a: string, b: string, bold = false, k = 1) {
    if (!b) return this.text(a, { bold, k });
    const need = (z: number) => { probe.font = this.font(bold, z); return (probe.measureText(b).width + this.size * 0.45) / this.inner; };
    let z = k;
    while (z > 0.8 && need(z) > 0.62) z -= 0.05;
    const r = Math.min(0.8, Math.max(0.2, need(z)));
    let y = z; // A large label shrinks before it wraps
    if (k > 1.2) for (;;) { probe.font = this.font(bold, y); if (y <= 0.9 || probe.measureText(a).width + this.size * 0.45 <= (1 - r) * this.inner) break; y -= 0.05; }
    return this.cols([{ text: a, w: 1 - r, bold, k: y / k }, { text: b, w: r, align: "right", bold, k: z / k }], { k });
  }
  rule(dash = true) {
    this.ops.push({ h: Math.round(this.size * 0.7), draw: (g, y) => { g.beginPath(); g.setLineDash(dash ? [6, 4] : []); g.lineWidth = Math.max(1, this.size / 14); g.moveTo(this.pad, y + this.size * 0.35); g.lineTo(this.w - this.pad, y + this.size * 0.35); g.stroke(); g.setLineDash([]); } });
    return this;
  }
  space(k = 0.5) { this.ops.push({ h: Math.round(this.size * k), draw: () => {} }); return this; }
  /** Pushes what follows to the foot of the page. */
  fill() { this.ops.push({ h: Math.round(this.size), flex: true, draw: () => {} }); return this; }
  image(img: HTMLImageElement | HTMLCanvasElement, w: number, h: number, align: Align = "center") {
    this.ops.push({ h: h + 6, draw: (g, y) => g.drawImage(img, align === "left" ? this.pad : (this.w - w) / 2, y, w, h) });
    return this;
  }
  barcode(v: string, h: number) {
    const c = document.createElement("canvas");
    JsBarcode(c, v, { format: "CODE128", width: Math.max(1, Math.floor(Math.min(this.inner, 620) / (v.length * 11 + 60))), height: h, displayValue: false, margin: 0 });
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
      const room = pageH ? pageH - this.pad * 2 - ops.reduce((a, o) => a + o.h, 0) : 0;
      const c = document.createElement("canvas");
      c.width = this.w; c.height = pageH || Math.max(8, ops.reduce((a, o) => a + o.h, this.pad * 2));
      const g = c.getContext("2d")!;
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#000"; g.strokeStyle = "#000";
      let y = this.pad;
      for (const o of ops) { o.draw(g, y); y += o.h + (o.flex ? Math.max(0, room) : 0); }
      if (pages.length > 1) { g.font = this.font(false, 0.8); g.textAlign = "right"; g.fillText(`${i + 1} / ${pages.length}`, this.w - this.pad, c.height - this.pad * 0.5); }
      return c;
    });
  }
}

export type BillStyle = "market" | "wholesale" | "simple";
export type BillLang = "en" | "si" | "both";
export interface Design {
  style: BillStyle; lang: BillLang; accent: string; fontScale: number; nameScale: number; logoScale: number; title: string; tagline: string; footer: string; footerSi: string; terms: string;
  showLogo: boolean; showBarcode: boolean; showCredit: boolean; showCode: boolean; showOurPrice: boolean; showCounts: boolean; showSaved: boolean; showPoints: boolean; showCustomer: boolean; showCashier: boolean; showSign: boolean;
}
export interface Template { paper_format: string; config: Design }
/** What each design shows at first. Every part can then be switched on or off. */
export const PRESET: Record<BillStyle, Partial<Design>> = {
  market: { showCode: true, showOurPrice: true, showCounts: true, showSaved: true, showPoints: true, showSign: false, showBarcode: false },
  wholesale: { showCode: false, showOurPrice: false, showCounts: true, showSaved: false, showPoints: false, showSign: true, showBarcode: false },
  simple: { showCode: false, showOurPrice: false, showCounts: false, showSaved: true, showPoints: false, showSign: false, showBarcode: true },
};
export const ACCENTS: [string, string][] = [["#12305f", "Navy"], ["#0f5c43", "Green"], ["#7a1f2b", "Maroon"], ["#1f2937", "Black"], ["#5b2a86", "Purple"]];
export const defaultTemplate = (paper = "THERMAL_80MM", style: BillStyle = "market"): Template => ({ paper_format: paper, config: { style, lang, accent: ACCENTS[0][0], fontScale: 100, nameScale: 100, logoScale: 100, title: "", tagline: "", footer: "Thank you. Come again!", footerSi: "ස්තූතියි! නැවත එන්න.", terms: "", showLogo: true, showCredit: true, showCustomer: true, showCashier: true, showCode: true, showOurPrice: true, showCounts: true, showSaved: true, showPoints: true, showSign: false, showBarcode: false, ...PRESET[style] } });
/** The saved design for a paper size. A roll and a sheet each keep their own. Designs from before 1.6 become the nearest new one. */
export function templateFor(cfg: Row, paper: string): Template {
  const list = cfg.invoice_templates as Row[], row = list.find((x) => x.paper_format === paper) ?? list.find((x) => x.is_default), sheet = !paper.startsWith("THERMAL");
  try {
    const { style, bilingual, ...c } = JSON.parse(row!.config_json), own = row!.paper_format === paper;
    const now: BillStyle = !own ? "market" : style in PRESET ? style : sheet ? "wholesale" : "market", d = defaultTemplate(paper, now);
    return { paper_format: paper, config: { ...d.config, ...(bilingual ? { lang: "both" as const } : {}), ...c, ...(own ? {} : PRESET[now]), style: now } };
  } catch { return defaultTemplate(paper); }
}
export const activeTemplate = (cfg: Row): Template => templateFor(cfg, (cfg.invoice_templates as Row[]).find((x) => x.is_default)?.paper_format ?? (cfg.printers as Row[]).find((p) => p.role === "RECEIPT")?.paper_size ?? "THERMAL_80MM");
/** width px, page height px, millimetres. Rolls use 203 dpi (8 dots per mm), sheets 200 dpi. */
export const PAPER: Record<string, { w: number; h: number; mm: number; hmm: number }> = {
  THERMAL_58MM: { w: 384, h: 0, mm: 48, hmm: 0 }, THERMAL_80MM: { w: 576, h: 0, mm: 72, hmm: 0 }, A5: { w: 1165, h: 1654, mm: 148, hmm: 210 }, A4: { w: 1654, h: 2339, mm: 210, hmm: 297 },
};
export async function fontsReady() { await Promise.all([400, 700].map((w) => document.fonts.load(`${w} 24px "Inter Variable"`, "A1")).concat([400, 700].map((w) => document.fonts.load(`${w} 24px "Noto Sans Sinhala"`, "ශ්‍රී")))); }
const loadImg = (src: string) => new Promise<HTMLImageElement | null>((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });

export const when = (utc: string, tz: string) => new Date(utc.replace(" ", "T") + "Z").toLocaleString("en-GB", { timeZone: tz, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Words on a bill. They follow the bill's language, not the language of the screen. */
const WORD = {
  bill: ["BILL", "බිල්පත"], creditBill: ["CREDIT BILL", "ණය බිල්පත"], invoice: ["INVOICE", "ඉන්වොයිසිය"], no: ["No", "අංකය"], billNo: ["Bill no", "බිල් අංකය"], date: ["Date", "දිනය"], cashier: ["Cashier", "අයකැමි"], customer: ["Customer", "පාරිභෝගිකයා"], billTo: ["Bill to", "ගැනුම්කරු"], phone: ["Phone", "දුරකථනය"], tel: ["Tel", "දුරකථන"], taxNo: ["Tax no", "බදු අංකය"], wholesale: ["Wholesale", "තොග"],
  item: ["Item", "භාණ්ඩය"], qty: ["Qty", "ප්‍රමාණය"], price: ["Price", "මිල"], marked: ["Marked", "සඳහන් මිල"], our: ["Our price", "අපේ මිල"], discount: ["Discount", "වට්ටම"], amount: ["Amount", "එකතුව"], subtotal: ["Subtotal", "උප එකතුව"], itemDisc: ["Item discounts", "භාණ්ඩ වට්ටම්"], billDisc: ["Bill discount", "බිල් වට්ටම"], tax: ["Tax", "බදු"], included: ["included", "ඇතුළත්"], extra: ["Delivery / extra", "ප්‍රවාහන / අමතර"],
  total: ["TOTAL", "මුළු එකතුව"], change: ["Change", "ඉතිරි මුදල"], saved: ["You saved", "ඔබ ලැබූ ලාභය"], items: ["Items", "අයිතම ගණන"], units: ["Quantity", "මුළු ප්‍රමාණය"], owed: ["Total owed now", "දැන් මුළු ණය"], refund: ["Refund", "ආපසු ගෙවීම"], replaces: ["Replaces", "වෙනුවට"], copy: ["COPY", "පිටපත"], warranty: ["Warranty", "වගකීම"], months: ["months", "මාස"], terms: ["Terms", "කොන්දේසි"], prepared: ["Prepared by", "සකස් කළේ"], checked: ["Checked by", "පරීක්ෂා කළේ"], received: ["Goods received by", "භාණ්ඩ භාරගත්තේ"],
  value: ["Value", "වටිනාකම"], retail: ["Retail price", "සිල්ලර මිල"], rate: ["Rate", "මිල"], receipt: ["SALES RECEIPT", "විකුණුම් රිසිට්පත"], time: ["Time", "වේලාව"], sum: ["Total", "එකතුව"], balance: ["Balance", "ඉතිරිය"], due: ["Balance due", "ගෙවීමට ඉතිරි"], paid: ["Paid", "ගෙවූ මුදල"], payment: ["Payment", "ගෙවීම"], itemQty: ["Total quantity", "භාණ්ඩ ප්‍රමාණය"], itemCount: ["Number of items", "භාණ්ඩ ගණන"], profit: ["You saved (Rs)", "ඔබට ලැබුණු ලාභය රුපියල්"], free: ["FREE", "නොමිලේ"], freeIssue: ["Free issue", "නොමිලේ දුන් භාණ්ඩ"], shop: ["Customer / shop", "පාරිභෝගිකයා / කඩය"], custSign: ["Customer signature", "පාරිභෝගික අත්සන"], repSign: ["Seller signature", "විකුණුම්කරු අත්සන"], received$: ["Cash received", "ලැබුණු මුදල"],
  ptsNow: ["Points before", "තිබූ ලකුණු"], ptsEarn: ["Points earned", "ලැබූ ලකුණු"], ptsUse: ["Points used", "භාවිත කළ ලකුණු"], ptsAll: ["Total points", "මුළු ලකුණු"],
  CASH: ["Cash", "මුදල්"], CARD_RECORDED: ["Card", "කාඩ්"], QR_RECORDED: ["QR", "QR"], BANK_TRANSFER: ["Bank", "බැංකු"], CREDIT: ["Credit", "ණයට"], ADVANCE: ["Advance", "අත්තිකාරම්"], LOYALTY: ["Points", "ලකුණු"],
} as const;
type Word = keyof typeof WORD;
export const words = (l: BillLang) => (k: Word) => (l === "both" ? (WORD[k][0] === WORD[k][1] ? WORD[k][0] : `${WORD[k][1]} / ${WORD[k][0]}`) : WORD[k][l === "si" ? 1 : 0]);
const contact = (b: Row, W: (k: Word) => string) => [b.phone && `${W("tel")}: ${b.phone}`, b.email].filter(Boolean).join("   ");
async function logo(p: Paper, cfg: Row, tpl: Template, size: number) { const max = (size * tpl.config.logoScale) / 100; if (!tpl.config.showLogo || !cfg.logo) return null; const i = await loadImg(cfg.logo); if (!i) return null; const w = Math.min((i.width / i.height) * max, p.inner * 0.75); return { i, w, h: (i.height / i.width) * w }; }

async function rollHead(p: Paper, cfg: Row, tpl: Template) {
  const b = cfg.business as Row, c = tpl.config, W = words(c.lang), im = await logo(p, cfg, tpl, p.w < 500 ? 100 : 150);
  if (im) p.image(im.i, im.w, im.h).space(0.2);
  p.text(b.store_name, { align: "center", bold: true, k: ((c.style === "simple" ? 1.5 : 1.75) * c.nameScale) / 100 });
  if (c.tagline) p.text(c.tagline, { align: "center", bold: c.style === "market", k: 1.05 });
  if (b.registration_name && b.registration_name !== b.store_name) p.text(b.registration_name, { align: "center" });
  if (b.address) p.text(b.address, { align: "center", k: 1.02 });
  if (b.phone) p.text(`${W("tel")}: ${b.phone}`, { align: "center", k: 1.02 });
  if (b.email) p.text(b.email, { align: "center", k: 0.92 });
  if (b.tax_registration_no) p.text(`${W("taxNo")}: ${b.tax_registration_no}`, { align: "center" });
}
/** The top of an A4 or A5 page in the chosen design. */
async function sheetHead(p: Paper, cfg: Row, tpl: Template, title: string) {
  const b = cfg.business as Row, W = words(tpl.config.lang), c = tpl.config, im = await logo(p, cfg, tpl, p.size * 5), small = [c.tagline, b.registration_name !== b.store_name && b.registration_name, b.address, contact(b, W), b.tax_registration_no && `${W("taxNo")}: ${b.tax_registration_no}`].filter(Boolean) as string[];
  if (c.style === "wholesale") {
    if (im) p.image(im.i, im.w, im.h).space(0.2);
    p.text(b.store_name, { align: "center", bold: true, k: (2 * c.nameScale) / 100 });
    for (const x of small) p.text(x, { align: "center", k: 1.05 });
    p.space(0.4).cols([{ text: "", w: 0.3 }, { text: title, w: 0.4, align: "center", bold: true, k: 1.3, fill: "#000", color: "#fff" }, { text: "", w: 0.3 }], { py: p.size * 0.22 }).space(0.7);
    return;
  }
  const band = c.style === "market", ink = band ? "#fff" : "#000", S = p.size, left = im ? im.w + S * 1.1 : 0, lines = small.length, h = Math.round(Math.max(S * (2.5 + lines * 1.4), (im?.h ?? 0) + S * 0.4));
  p.ops.push({ h: h + Math.round(S * (band ? 1.2 : 0.4)), draw: (g, y) => {
    if (band) { g.fillStyle = c.accent; g.fillRect(0, 0, p.w, y + h + S * 1.1); }
    if (im) { if (band) { g.fillStyle = "#fff"; g.fillRect(p.pad - S * 0.3, y - S * 0.1, im.w + S * 0.6, im.h + S * 0.5); } g.drawImage(im.i, p.pad, y + S * 0.15, im.w, im.h); }
    g.fillStyle = ink; g.textAlign = "left"; g.textBaseline = "middle"; g.font = p.font(true, (1.75 * c.nameScale) / 100); g.fillText(b.store_name, p.pad + left, y + S * 1.1, p.inner * 0.62 - left);
    g.font = p.font(false, 0.98); small.forEach((x, i) => g.fillText(x, p.pad + left, y + S * (2.75 + i * 1.4), p.inner * 0.62 - left));
    g.textAlign = "right"; g.fillStyle = band ? "#fff" : c.accent; g.font = p.font(true, title.length > 14 ? 1.5 : 2); g.fillText(title, p.w - p.pad, y + S * 1.2, p.inner * 0.38); g.fillStyle = "#000";
  } });
  if (band) p.space(1); else p.rule(false).space(0.4);
}
const METHOD: Record<string, string> = { CASH: "Cash", CARD_RECORDED: "Card", QR_RECORDED: "QR", BANK_TRANSFER: "Bank", CREDIT: "Credit", ADVANCE: "Advance", LOYALTY: "Points" };
export const methodName = (m: string) => t(METHOD[m] ?? m);

/** Draws a saved invoice. `s` is always what the engine returned, never what was on screen. */
export async function invoice(s: Row, cfg: Row, tpl: Template, duplicate = false): Promise<HTMLCanvasElement[]> {
  await fontsReady();
  const f = PAPER[tpl.paper_format], roll = f.h === 0, c = tpl.config, k = c.fontScale / 100, W = words(c.lang), sym = cfg.business.currency_symbol;
  const p = new Paper(f.w, Math.round((roll ? (f.w < 500 ? 20 : 25) : tpl.paper_format === "A5" ? 27 : 31) * k), roll ? 6 : tpl.paper_format === "A5" ? 70 : 100);
  const items = s.items as Row[], pays = s.payments as Row[], credit = pays.find((x) => x.payment_method === "CREDIT"), saved = s.line_discount_cents + s.invoice_discount_cents;
  const cutPrice = items.some((i) => i.discount_cents > 0), total = (i: Row) => i.line_total_cents - (s.tax_inclusive ? 0 : i.tax_cents), our = (i: Row) => (i.qty_micro ? Math.round(i.unit_price_cents - (i.discount_cents * 1_000_000) / i.qty_micro) : i.unit_price_cents);
  // A line given free is a full discount. It is shown as free, not as money saved.
  const gross = (i: Row) => i.line_total_cents - (s.tax_inclusive ? 0 : i.tax_cents) + i.discount_cents, isFree = (i: Row) => i.discount_cents > 0 && i.line_total_cents === 0;
  const free = items.filter(isFree), sold = items.filter((i) => !isFree(i)), freeWorth = free.reduce((a, i) => a + gross(i), 0), head1 = c.title.trim();
  const twin = (i: Row) => free.filter((f) => f.product_id && f.product_id === i.product_id && f.unit_id === i.unit_id && sold.find((x) => x.product_id === f.product_id && x.unit_id === f.unit_id) === i), alone = free.filter((f) => !sold.some((x) => x.product_id && x.product_id === f.product_id && x.unit_id === f.unit_id)), lines = [...sold, ...alone];
  const name = (i: Row) => { const extra = [i.serial_no && `S/N ${i.serial_no}`, i.batches && `Batch ${i.batches}`, i.serial_no && i.warranty_months ? `${W("warranty")} ${i.warranty_months} ${W("months")}` : ""].filter(Boolean).join("  "); const n = c.lang === "si" ? i.name_si || i.description : c.lang === "both" && i.name_si ? `${i.name_si} / ${i.description}` : i.description; return extra ? `${n}\n${extra}` : n; };
  const q = (i: Row) => `${qty(i.qty_micro)} ${i.unit_symbol ?? ""}`.trim(), units = [...new Set(items.map((i) => i.unit_symbol ?? ""))], sumQty = units.length === 1 ? qty(items.reduce((a, i) => a + i.qty_micro, 0)) : null;
  const sums: [string, string][] = [];
  const lineOff = s.line_discount_cents - freeWorth;
  if (lineOff || s.invoice_discount_cents || s.tax_cents || s.extra_charges_cents) sums.push([W("subtotal"), money(s.subtotal_cents - freeWorth)]);
  if (lineOff) sums.push([W("itemDisc"), `-${money(lineOff)}`]);
  if (s.invoice_discount_cents) sums.push([W("billDisc"), `-${money(s.invoice_discount_cents)}`]);
  if (s.tax_cents) sums.push([`${W("tax")}${s.tax_inclusive ? ` (${W("included")})` : ""}`, money(s.tax_cents)]);
  if (s.extra_charges_cents) sums.push([W("extra"), money(s.extra_charges_cents)]);
  const paid: [string, string, boolean][] = pays.map((x) => [`${W(x.payment_method in WORD ? (x.payment_method as Word) : "CASH")}${x.reference_no ? ` (${x.reference_no})` : ""}`, money(x.tendered_cents ?? x.amount_cents), false]);
  if (s.change_cents) paid.push([W("change"), money(s.change_cents), true]);
  for (const r of s.returns as Row[]) paid.push([`${r.return_number} ${W("refund")}`, `-${money(r.refund_total_cents)}`, false]);
  if (credit && s.customer_balance_cents > 0) paid.push([W("owed"), money(s.customer_balance_cents), true]);
  const status = ["VOIDED", "REVISED"].includes(s.status) ? `*** ${s.status} ***` : "", at = when(s.created_at, cfg.business.timezone);
  const closing = [c.lang !== "si" && c.footer, c.lang !== "en" && c.footerSi].filter(Boolean) as string[];
  const end = () => { if (s.notes) p.text(s.notes); if (roll && c.terms) p.text(c.terms, { k: 0.9 }); if (c.showBarcode) p.space(0.4).barcode(s.invoice_number, roll ? 72 : 66).text(s.invoice_number, { align: "center", k: 0.9 }); for (const x of closing) p.text(x, { align: "center", bold: true, k: 1.1 }); if (c.showCredit) p.space(0.3).text("TILLVORA POS | Harsh Apex", { align: "center", k: 0.82 }); };

  if (roll) {
    const tiny = f.w < 500, both = c.lang === "both", local = new Date(s.created_at.replace(" ", "T") + "Z"), tz = cfg.business.timezone;
    const day = local.toLocaleDateString("en-GB", { timeZone: tz }), clock = local.toLocaleTimeString("en-GB", { timeZone: tz }), who = s.cashier_name, thin = { under: "#000" };
    const duo = (a: string, b: string) => { if (tiny || both) { if (a) p.text(a); if (b) p.text(b); } else p.pair(a, b); };
    const count = () => { if (!c.showCounts) return; if (sumQty) p.pair(W("itemQty"), sumQty); p.pair(W("itemCount"), String(items.length)); };
    const points = () => { const l = s.loyalty; if (!c.showPoints || !l) return; p.rule(false).pair(W("customer"), s.customer_name ?? "").pair(W("ptsNow"), String(l.before)).pair(W("ptsEarn"), String(l.earned)).pair(W("ptsUse"), String(l.used)).pair(W("ptsAll"), String(l.after), true).rule(false); };
    const save = () => { if (c.showSaved && saved > 0) p.space(0.3).boxed(() => { p.text(W("profit"), { align: "center", bold: true, k: both ? 1 : 1.15 }).text(money(saved), { align: "center", bold: true, k: 1.9 }); }, { shadow: true }).space(0.3); };
    const sign = () => { if (c.showSign) p.space(2.4).cols([{ text: `.....................\n${W("custSign")}\n${s.customer_name ?? ""}`, w: 0.5, align: "center", k: 0.86 }, { text: `.....................\n${W("repSign")}\n${who}`, w: 0.5, align: "center", k: 0.86 }]).space(0.5); };
    if (duplicate) p.text(`*** ${W("copy")} ***`, { align: "center", bold: true });
    if (status) p.text(status, { align: "center", bold: true, k: 1.3 });
    await rollHead(p, cfg, tpl);
    const heading = head1 || (credit ? W("creditBill") : c.style === "wholesale" ? W("receipt") : "");
    const customer = () => { if (c.showCustomer && s.customer_name) p.text(`${W("customer")}: ${s.customer_name}${s.customer_phone ? `  ${s.customer_phone}` : ""}`, { bold: true }); if (s.replaces_invoice) p.text(`${W("replaces")}: ${s.replaces_invoice}`); };

    if (c.style === "simple") {
      p.rule(); if (heading) p.text(heading, { align: "center", bold: true, k: 1.15 }).rule();
      p.pair(W("billNo"), s.invoice_number).pair(W("date"), `${day}, ${clock.slice(0, 5)}`); if (c.showCashier) p.pair(W("cashier"), who); customer();
      p.rule().cols([{ text: W("item"), w: 0.6, bold: true }, { text: W("amount"), w: 0.4, align: "right", bold: true }]);
      for (const i of items) {
        p.cols([{ text: `${c.showCode && i.product_code ? `${i.product_code}  ` : ""}${name(i)}`, w: 0.7 }, { text: isFree(i) ? W("free") : money(gross(i)), w: 0.3, align: "right", fit: true }]).text(`${q(i)} x ${money(i.unit_price_cents)}`);
        if (i.discount_cents && !isFree(i)) p.pair(W("discount"), `-${money(i.discount_cents)}`);
      }
      p.rule(); sums.forEach(([a, b]) => p.pair(a, b)); if (sums.length) p.rule();
      p.pair(`${W("total")} ${sym}`, money(s.net_total_cents), true, both ? 1.2 : 1.4).rule(); paid.forEach(([a, b, x]) => p.pair(a, b, x)); count();
      if (c.showSaved && saved > 0) p.rule().text(`${W("saved")}: ${sym} ${money(saved)}`, { align: "center", bold: true, k: 1.1 });
      points(); sign(); p.space(0.3); end(); return p.render(0);
    }

    if (c.style === "wholesale") {
      p.space(0.3).rule().text(heading, { align: "center", bold: true, k: 1.15 }).space(0.2);
      p.pair(W("billNo"), s.invoice_number).pair(W("date"), `${day} ${clock.slice(0, 5)}`); if (c.showCashier) p.pair(W("cashier"), who); if (s.replaces_invoice) p.pair(W("replaces"), s.replaces_invoice);
      if (c.showCustomer && s.customer_name) p.space(0.3).boxed(() => { p.text(W("shop"), { align: "center", k: 0.85 }).text(s.customer_name, { align: "center", bold: true, k: 1.4 }); const more = [s.customer_address, s.customer_phone].filter(Boolean).join("\n"); if (more) p.text(more, { align: "center" }); }).space(0.3);
      p.pair(W("payment"), pays.map((x) => W(x.payment_method in WORD ? (x.payment_method as Word) : "CASH")).join(" + ")).rule(false);
      const w = tiny ? [0.3, 0.32, 0.38] : [0.3, 0.33, 0.37];
      p.cols([W("qty"), W("rate"), W("value")].map((x, n) => ({ text: x, w: w[n], bold: true, align: (n ? "right" : "left") as Align, fit: true }))).rule(false);
      lines.forEach((i, n) => {
        const f0 = isFree(i); p.text(`${n + 1}. ${c.showCode && i.product_code ? `${i.product_code}  ` : ""}${name(i)}`, { bold: true });
        p.cols([{ text: q(i), w: w[0], fit: true }, { text: f0 ? "" : money(i.unit_price_cents), w: w[1], align: "right", fit: true }, { text: f0 ? W("free") : money(gross(i)), w: w[2], align: "right", bold: true, fit: true }]);
        if (i.discount_cents && !f0) p.pair(W("discount"), `-${money(i.discount_cents)}`);
        for (const x of twin(i)) p.pair(`+ ${q(x)} ${W("freeIssue")}`, W("free")); p.space(0.2);
      });
      p.rule(); if (c.showCounts) p.pair(`${W("items")}: ${lines.length}`, sumQty ? `${W("units")}: ${sumQty}` : "");
      if (free.length) { p.space(0.2).text(W("freeIssue"), { bold: true }); for (const x of free) p.pair(name(x), q(x)); }
      const got = pays.filter((x) => x.payment_method !== "CREDIT").reduce((a, x) => a + x.amount_cents, 0);
      p.space(0.3).boxed(() => {
        sums.forEach(([a, b]) => p.pair(a, b)); p.pair(W("total"), `${sym} ${money(s.net_total_cents)}`, true, both ? 1.15 : 1.35).pair(W("paid"), money(got)).pair(W("due"), money(credit?.amount_cents ?? 0), true);
        for (const r of s.returns as Row[]) p.pair(`${r.return_number} ${W("refund")}`, `-${money(r.refund_total_cents)}`);
        if (credit && s.customer_balance_cents > 0) p.pair(W("owed"), money(s.customer_balance_cents), true);
      });
      if (s.change_cents) { const cash = pays.find((x) => x.payment_method === "CASH"); if (cash) p.space(0.2).pair(W("received$"), money(cash.tendered_cents ?? cash.amount_cents)).pair(W("change"), money(s.change_cents)); }
      save(); points(); sign(); end(); return p.render(0);
    }

    // Supermarket: a boxed heading, a ruled line for each item, large totals
    if (heading) p.space(0.2).text(heading, { align: "center", bold: true, k: 1.15 });
    p.space(0.3); duo(c.showCashier ? `${W("cashier")}: ${who}` : `${W("date")}: ${day}`, `${W("time")}: ${clock}`); p.text(`${W("billNo")}: ${s.invoice_number}`, { bold: true }); customer(); p.space(0.3);
    const four = c.showOurPrice, w = four ? (tiny ? [0.2, 0.26, 0.26, 0.28] : [0.27, 0.23, 0.23, 0.27]) : [0.32, 0.32, 0.36], hw = four ? [0.2, 0.19, 0.2, 0.18, 0.23] : [0.27, 0.24, 0.23, 0.26];
    p.cols([W("item"), W("qty"), four ? W("retail") : W("price"), ...(four ? [W("our")] : []), W("value")].map((x, n) => ({ text: x, w: hw[n], bold: true, align: (n === 0 ? "left" : n === hw.length - 1 ? "right" : "center") as Align })), { k: both ? 0.6 : c.lang === "si" ? 0.72 : 0.78, box: true, px: 5, py: 6, lh: 1.3 }).space(0.15);
    for (const i of items) {
      p.text(`${c.showCode && i.product_code ? `${i.product_code}   ` : ""}${name(i)}`, { k: 1.04 });
      const v = [["g", "ml"].includes(String(i.unit_symbol).toLowerCase()) ? q(i) : `${(i.qty_micro / 1e6).toFixed(3)}${["kg", "l", "m"].includes(String(i.unit_symbol).toLowerCase()) ? ` ${i.unit_symbol}` : ""}`, money(i.unit_price_cents), ...(four ? [money(our(i))] : []), isFree(i) ? W("free") : money(total(i))];
      p.cols(v.map((x, n) => ({ text: x, w: w[n], align: "right" as Align, bold: n === v.length - 1, fit: true })), thin);
    }
    const line = (a: string, b: string, k = 1, bold = false) => { p.pair(a, b, bold, k); p.ops[p.ops.length - 1] = ((o) => ({ h: o.h + 4, draw: (g: CanvasRenderingContext2D, y: number) => { o.draw(g, y); g.fillStyle = "#000"; g.fillRect(p.pad, y + o.h + 1, p.inner, 2); } }))(p.ops[p.ops.length - 1]); };
    p.space(0.2); if (!four || s.invoice_discount_cents || s.tax_cents || s.extra_charges_cents) sums.forEach(([a, b]) => line(a, b));
    const bigK = both ? 1.15 : 1.4;
    line(W("sum"), money(s.net_total_cents), bigK, true); paid.forEach(([a, b]) => line(a, b, bigK, true));
    if (!credit && !s.change_cents) line(W("change"), money(0), bigK, true);
    p.space(0.15); count(); if (c.showCashier) p.pair(W("date"), day);
    save(); points(); sign(); end(); return p.render(0);
  }

  // A4 and A5
  if (duplicate || status) p.text([duplicate && `*** ${W("copy")} ***`, status].filter(Boolean).join("  "), { align: "right", bold: true });
  await sheetHead(p, cfg, tpl, head1 || W("invoice"));
  const grid = c.style === "wholesale", band = c.style === "market", soft = "#cfd6e1", px = p.size * 0.45, py = p.size * 0.3;
  const who = [s.customer_name ?? "-", s.customer_address, s.customer_phone && `${W("phone")}: ${s.customer_phone}`, s.customer_tax_no && `${W("taxNo")}: ${s.customer_tax_no}`].filter(Boolean) as string[], facts: [string, string][] = [[W("no"), s.invoice_number], [W("date"), at], [W("cashier"), s.cashier_name]];
  if (s.replaces_invoice) facts.push([W("replaces"), s.replaces_invoice]);
  const due = (credit?.amount_cents ?? 0) > 0;
  facts.push([W("payment"), pays.map((x) => W(x.payment_method in WORD ? (x.payment_method as Word) : "CASH")).join(" + ")], [W("due"), `${sym} ${money(credit?.amount_cents ?? 0)}`]);
  const tint = band ? "#f1f4f9" : undefined, left: Cell[] = [{ text: W("billTo"), w: 0.48, bold: true, color: grid ? "#000" : c.accent, k: 0.92 }, ...who.map((x, n) => ({ text: x, w: 0.48, bold: n === 0, k: n === 0 ? 1.2 : 1 }))];
  const facing = () => { for (let n = 0; n < Math.max(left.length, facts.length); n++) { const l = left[n] ?? { text: "", w: 0.48 }, f1 = facts[n], strong = n === 0 || (due && f1?.[0] === W("due")); p.cols([{ ...l, fill: tint }, { text: "", w: 0.04 }, { text: f1?.[0] ?? "", w: 0.2, color: "#445", fill: tint }, { text: f1?.[1] ?? "", w: 0.28, align: "right", bold: strong, fill: tint }], { px: band ? px : grid ? px * 0.6 : 0, py: p.size * 0.08 }); } };
  if (grid) p.boxed(facing); else facing();
  p.space(0.9);
  const ws = cutPrice ? [0.07, 0.38, 0.14, 0.14, 0.12, 0.15] : [0.07, 0.45, 0.15, 0.16, 0.17], heads = ["#", W("item"), W("qty"), W("price"), ...(cutPrice ? [W("discount")] : []), W("amount")], al = (n: number): Align => (n === 0 ? "center" : n === 1 ? "left" : "right");
  p.cols(heads.map((x, n) => ({ text: x, w: ws[n], align: al(n), bold: true, ...(grid ? { fill: "#e4e8ee" } : band ? { fill: c.accent, color: "#fff" } : { color: c.accent }) })), { px, py, grid, k: c.lang === "both" ? 0.86 : 1, under: !grid && !band ? c.accent : undefined });
  const line = (v: string[], odd = false) => p.cols(v.map((x, n) => ({ text: x, w: ws[n], align: al(n), fit: n > 1, bold: n === v.length - 1, ...(band && odd ? { fill: "#f6f8fb" } : {}) })), { px, py: py * 1.1, grid, under: grid ? undefined : soft });
  items.forEach((i, n) => line([String(n + 1), `${c.showCode && i.product_code ? `${i.product_code}  ` : ""}${name(i)}`, q(i), money(i.unit_price_cents), ...(cutPrice ? [i.discount_cents && !isFree(i) ? money(i.discount_cents) : ""] : []), isFree(i) ? W("free") : money(total(i))], n % 2 === 1));
  if (grid) for (let n = items.length; n < (tpl.paper_format === "A5" ? 6 : 12); n++) line(ws.map(() => ""));
  p.space(grid ? 0 : 0.6);
  const sum = (a: string, b: string, o: Partial<Cell> = {}, kk = 1) => p.cols([{ text: "", w: 0.52 }, { text: a, w: 0.26, ...o }, { text: b, w: 0.22, align: "right", ...o }], { px, py: py * 0.75, k: kk });
  if (grid) p.space(0.3);
  sums.forEach(([a, b]) => sum(a, b));
  sum(W("total"), `${sym} ${money(s.net_total_cents)}`, { bold: true, fill: grid ? "#000" : c.accent, color: "#fff" }, c.lang === "both" ? 1.02 : 1.2);
  paid.forEach(([a, b, x]) => sum(a, b, { bold: x }));
  if (c.showSaved && saved > 0) p.space(0.4).text(`${W("saved")}: ${sym} ${money(saved)}`, { align: "right", bold: true });
  if (c.showPoints && s.loyalty) p.space(0.3).text(`${W("ptsEarn")}: ${s.loyalty.earned}   ${W("ptsAll")}: ${s.loyalty.after}`, { align: "right" });
  if (s.notes) p.space(0.6).text(s.notes);
  if (c.terms) p.space(0.8).text(W("terms"), { bold: true, k: 0.95 }).text(c.terms, { k: 0.92 });
  p.fill();
  if (c.showSign) p.space(2).cols([W("prepared"), W("checked"), W("custSign")].map((x, n) => ({ text: `..............................\n${x}`, w: 1 / 3, align: (["left", "center", "right"] as Align[])[n], k: c.lang === "both" ? 0.78 : 0.92 }))).space(0.8);
  if (c.showBarcode) p.barcode(s.invoice_number, 60).text(s.invoice_number, { align: "center", k: 0.85 });
  for (const x of closing) p.text(x, { align: "center", bold: true, k: 1.05 });
  if (c.showCredit) p.text("TILLVORA POS | Harsh Apex", { align: "center", k: 0.78 });
  return p.render(f.h);
}

export const LANGS: [BillLang, string][] = [["si", "සිංහල"], ["en", "English"], ["both", "සිංහල + English"]];
export const styleNames = (paper: string): [BillStyle, string][] => PAPER[paper].h ? [["market", "Colour band"], ["wholesale", "Full grid"], ["simple", "Clean"]] : [["market", "Supermarket"], ["wholesale", "Wholesale"], ["simple", "Shop"]];
/** The bill as a short message. Long bills list the first items and the total. */
export function billText(s: Row, cfg: Row, l: BillLang): string {
  const W = words(l), sym = cfg.business.currency_symbol, items = s.items as Row[], some = items.slice(0, 12);
  const line = (i: Row) => `${(l === "si" && i.name_si) || i.description} x ${qty(i.qty_micro)} = ${money(i.line_total_cents)}`;
  const make = (n: number) => [`*${cfg.business.store_name}*`, `${W("billNo")}: ${s.invoice_number}`, `${W("date")}: ${when(s.created_at, cfg.business.timezone)}`, "", ...some.slice(0, n).map(line), ...(items.length > n ? [`+ ${items.length - n}`] : []), "", `*${W("total")}: ${sym} ${money(s.net_total_cents)}*`, ...((s.payments as Row[]).some((p) => p.payment_method === "CREDIT") ? [`${W("CREDIT")}: ${money((s.payments as Row[]).find((p) => p.payment_method === "CREDIT")!.amount_cents)}`] : []), "", l === "en" ? "Thank you." : "ස්තූතියි."].join("\n");
  let n = some.length;
  while (n > 0 && encodeURIComponent(make(n)).length > 1750) n--;
  return make(n);
}

/** A narrow slip of label and value lines on the receipt printer, such as the shift report. */
export async function slip(cfg: Row, title: string, rows: [string, string, boolean?][], foot = ""): Promise<{ pages: HTMLCanvasElement[]; paper: string }> {
  await fontsReady();
  const base = activeTemplate(cfg), paper = PAPER[base.paper_format].h ? "THERMAL_80MM" : base.paper_format, f = PAPER[paper], p = new Paper(f.w, f.w < 500 ? 20 : 25, 6);
  await rollHead(p, cfg, templateFor(cfg, paper)); p.rule(false).text(title, { align: "center", bold: true, k: 1.25 }).rule(false);
  for (const [a, b, x] of rows) if (a) p.pair(a, b, x, x ? 1.15 : 1); else p.rule();
  if (foot) p.space(0.5).text(foot); p.space(2).text("..............................", { align: "center" }).space(1);
  return { pages: p.render(0), paper };
}

/** Quotations, delivery notes, purchase orders, statements and reports on A4 or A5. */
export async function sheet(cfg: Row, o: { title: string; meta: [string, string][]; cols: { label: string; w: number; right?: boolean }[]; rows: string[][]; totals?: [string, string][]; foot?: string; paper?: string; sign?: boolean }): Promise<HTMLCanvasElement[]> {
  await fontsReady();
  const paper = o.paper ?? "A4", f = PAPER[paper], tpl = templateFor(cfg, paper), c = tpl.config, W = words(c.lang), p = new Paper(f.w, paper === "A5" ? 24 : 27, paper === "A5" ? 70 : 100), grid = c.style === "wholesale", band = c.style === "market", px = p.size * 0.35, py = p.size * 0.26;
  await sheetHead(p, cfg, tpl, o.title);
  for (const [a, b] of o.meta) if (b) p.cols([{ text: a, w: 0.24, color: "#445" }, { text: b, w: 0.76, bold: true }]);
  p.space(0.8);
  p.cols(o.cols.map((x) => ({ text: x.label, w: x.w, align: (x.right ? "right" : "left") as Align, bold: true, ...(grid ? { fill: "#e4e8ee" } : band ? { fill: c.accent, color: "#fff" } : { color: c.accent }) })), { px, py, grid, under: !grid && !band ? c.accent : undefined });
  for (const r of o.rows) p.cols(o.cols.map((x, i) => ({ text: r[i] ?? "", w: x.w, align: (x.right ? "right" : "left") as Align })), { px, py, grid, under: grid ? undefined : "#cfd6e1" });
  p.space(0.5);
  o.totals?.forEach(([a, b], i) => { const last = i === o.totals!.length - 1, t = last ? { bold: true, fill: grid ? "#000" : c.accent, color: "#fff" } : {}; p.cols([{ text: "", w: 0.5 }, { text: a, w: 0.27, ...t }, { text: b, w: 0.23, align: "right", ...t }], { px, py, k: last ? 1.12 : 1 }); });
  if (o.foot) p.space().text(o.foot);
  if (o.sign) p.space(4).cols([{ text: `........................................\n${W("prepared")}`, w: 0.5 }, { text: `........................................\n${W("received")}`, w: 0.5, align: "right" }]);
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
