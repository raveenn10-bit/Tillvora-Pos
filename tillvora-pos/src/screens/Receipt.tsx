import React, { useEffect, useRef, useState } from "react";
import { useApp } from "@/store";
import { call, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { Btn, Modal, Select, useAction } from "@/ui";
import { activeTemplate, invoice, output, savePdf } from "@/lib/print";
import { money } from "@/lib/units";

export const Preview: React.FC<{ pages: HTMLCanvasElement[] | null; width?: number }> = ({ pages, width = 340 }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current && pages) ref.current.replaceChildren(...pages.map((c) => { c.style.width = `${width}px`; c.className = "mx-auto mb-3 shadow border border-slate-300 bg-white"; return c; })); }, [pages, width]);
  return <div ref={ref} className="min-h-40" />;
};

/** Shown after a sale and from the invoice list. Prints the saved record. */
export const ReceiptModal: React.FC<{ sale: Row; fresh?: boolean; onClose: () => void }> = ({ sale, fresh, onClose }) => {
  const cfg = useApp((s) => s.config)!;
  const toast = useApp((s) => s.toast);
  const act = useAction();
  const base = activeTemplate(cfg);
  const [paper, setPaper] = useState(base.paper_format);
  const [doc, setDoc] = useState(sale);
  const [pages, setPages] = useState<HTMLCanvasElement[] | null>(null);
  const auto = useRef(false);
  const copy = doc.print_count > 0;
  useEffect(() => { let on = true; void invoice(doc, cfg, { ...base, paper_format: paper }, copy).then((p) => { if (on) setPages(p); }); return () => { on = false; }; /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [paper, doc]);
  const print = () => act.run(async () => {
    const how = await output(await invoice(doc, cfg, { ...base, paper_format: paper }, copy), paper, cfg, { drawer: !!fresh && (doc.payments as Row[]).some((p) => p.payment_method === "CASH") });
    setDoc(await call("sale_printed", { id: doc.id }));
    if (how === "direct") toast("Sent to the printer.");
  });
  useEffect(() => { if (fresh && !auto.current && (cfg.printers as Row[]).some((p) => p.role === "RECEIPT" && p.auto_print)) { auto.current = true; void print(); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  return (
    <Modal wide title={`${doc.invoice_number}`} onClose={onClose} footer={<><Btn busy={act.busy} onClick={() => act.run(async () => { const p = await savePdf(await invoice(doc, cfg, { ...base, paper_format: paper }, copy), paper, doc.invoice_number); if (p) toast(`Saved to ${p}`); })}>{t("Save PDF")}</Btn><Btn kind="primary" busy={act.busy} data-autofocus onClick={print}>{t(copy ? "Reprint" : "Print")}</Btn></>}>
      <div className="flex flex-col md:flex-row gap-5">
        <div className="md:w-56 space-y-3 shrink-0">
          {fresh && <div className="rounded bg-emerald-700 text-white p-3"><div className="text-xs">{t("Change")}</div><div data-testid="change" className="text-2xl font-bold tabular-nums">{money(doc.change_cents)}</div></div>}
          <div className="text-xs">{t("Total")}<div data-testid="receipt-total" className="text-lg font-semibold tabular-nums">{money(doc.net_total_cents)}</div></div>
          <Select aria-label="Paper" value={paper} onChange={(e) => setPaper(e.target.value)}><option value="THERMAL_80MM">80 mm</option><option value="THERMAL_58MM">58 mm</option><option value="A5">A5</option><option value="A4">A4</option></Select>
        </div>
        <div className="flex-1 bg-slate-100 dark:bg-slate-950 rounded p-4 overflow-auto"><Preview pages={pages} width={paper.startsWith("THERMAL") ? 320 : 520} /></div>
      </div>
    </Modal>
  );
};
