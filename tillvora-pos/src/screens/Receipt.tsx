import React, { useEffect, useRef, useState } from "react";
import { useApp } from "@/store";
import { demo } from "@/lib/edition";
import { call, whatsapp, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { Btn, Field, Input, Modal, Select, useAction } from "@/ui";
import { activeTemplate, billText, invoice, LANGS, output, PRESET, savePdf, styleNames, templateFor, type BillLang, type BillStyle } from "@/lib/print";
import { MessageCircle } from "lucide-react";
import { money } from "@/lib/units";

export const Preview: React.FC<{ pages: HTMLCanvasElement[] | null; width?: number }> = ({ pages, width = 340 }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current && pages) ref.current.replaceChildren(...pages.map((c) => { c.style.width = `${width}px`; c.className = "mx-auto mb-3 shadow border border-slate-300 bg-white"; return c; })); }, [pages, width]);
  return <div ref={ref} className="min-h-40" />;
};

/** Shown after a sale and from the invoice list. Prints the saved record. */
export const ReceiptModal: React.FC<{ sale: Row; fresh?: boolean; onNew?: () => void; onClose: () => void }> = ({ sale, fresh, onNew, onClose }) => {
  const cfg = useApp((s) => s.config)!;
  const toast = useApp((s) => s.toast);
  const act = useAction();
  const [tpl, setTpl] = useState(() => activeTemplate(cfg));
  const paper = tpl.paper_format, c = (p: Partial<typeof tpl.config>) => setTpl({ ...tpl, config: { ...tpl.config, ...p } });
  const [wa, setWa] = useState<string | null>(null);
  const [doc, setDoc] = useState(sale);
  const [pages, setPages] = useState<HTMLCanvasElement[] | null>(null);
  const auto = useRef(false);
  const copy = doc.print_count > 0;
  useEffect(() => { let on = true; void invoice(doc, cfg, tpl, copy).then((p) => { if (on) setPages(p); }); return () => { on = false; }; /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [tpl, doc]);
  const print = () => act.run(async () => {
    const how = await output(await invoice(doc, cfg, tpl, copy), paper, cfg, { drawer: !!fresh && (doc.payments as Row[]).some((p) => p.payment_method === "CASH") });
    setDoc(await call("sale_printed", { id: doc.id }));
    if (how === "direct") toast("Sent to the printer.");
  });
  useEffect(() => { if (fresh && !auto.current && (cfg.printers as Row[]).some((p) => p.role === "RECEIPT" && p.auto_print)) { auto.current = true; void print(); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  return (
    <Modal wide title={demo ? t("Preview bill") : `${doc.invoice_number}`} onClose={onClose} footer={demo ? <><Btn onClick={onNew}>{t("Start new bill")}</Btn><Btn kind="primary" data-autofocus onClick={onClose}>{t("Back to bill")}</Btn></> : <><Btn onClick={() => setWa(doc.customer_phone ?? "")}><MessageCircle className="w-4 h-4 text-emerald-600" />WhatsApp</Btn><Btn busy={act.busy} onClick={() => act.run(async () => { const p = await savePdf(await invoice(doc, cfg, tpl, copy), paper, doc.invoice_number); if (p) toast(`Saved to ${p}`); })}>{t("Save PDF")}</Btn><Btn kind="primary" busy={act.busy} data-autofocus onClick={print}>{t(copy ? "Reprint" : "Print")}</Btn></>}>
      <div className="flex flex-col md:flex-row gap-5">
        <div className="md:w-60 space-y-3 shrink-0">
          {fresh && <div className="rounded bg-emerald-700 text-white p-3"><div className="text-xs">{t("Change")}</div><div data-testid="change" className="text-2xl font-bold tabular-nums">{money(doc.change_cents)}</div></div>}
          <div className="text-xs">{t("Total")}<div data-testid="receipt-total" className="text-lg font-semibold tabular-nums">{money(doc.net_total_cents)}</div></div>
          <Select aria-label="Paper" value={paper} onChange={(e) => setTpl(templateFor(cfg, e.target.value))}><option value="THERMAL_80MM">80 mm</option><option value="THERMAL_58MM">58 mm</option><option value="A5">A5</option><option value="A4">A4</option></Select>
          <Select aria-label="Bill design" value={tpl.config.style} onChange={(e) => { const style = e.target.value as BillStyle, own = templateFor(cfg, paper).config; c(own.style === style ? { ...own, lang: tpl.config.lang } : { ...PRESET[style], style }); }}>{styleNames(paper).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</Select>
          <Select aria-label="Bill language" value={tpl.config.lang} onChange={(e) => c({ lang: e.target.value as BillLang })}>{LANGS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        </div>
        <div className="flex-1 bg-slate-100 dark:bg-slate-950 rounded p-4 overflow-auto"><Preview pages={pages} width={paper.startsWith("THERMAL") ? 360 : 600} /></div>
      </div>
      {wa !== null && <Modal title={t("Send the bill on WhatsApp")} onClose={() => setWa(null)} footer={<Btn kind="primary" busy={act.busy} onClick={() => act.run(async () => { await whatsapp(wa, billText(doc, cfg, tpl.config.lang)); setWa(null); })}>{t("Open WhatsApp")}</Btn>}><Field label="Phone"><Input data-autofocus value={wa} onChange={(e) => setWa(e.target.value)} placeholder="077 123 4567" /></Field><p className="text-xs mt-3 text-slate-600 dark:text-slate-400">{t("WhatsApp opens with the bill written in it. Press send there. This needs internet.")}</p></Modal>}
    </Modal>
  );
};
