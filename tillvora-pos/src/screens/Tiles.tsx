import React, { useEffect, useState } from "react";
import { call, type Row } from "@/lib/ipc";
import { t } from "@/i18n";
import { useApp } from "@/store";
import { money, qty } from "@/lib/units";

/** Tap-to-add items on the billing screen. What sold most in the last 30 days comes first. */
export const Tiles: React.FC<{ onPick: (p: Row) => void; version: unknown; wholesale: boolean }> = ({ onPick, version, wholesale }) => {
  const lang = useApp((s) => s.lang);
  const [cat, setCat] = useState("");
  const [d, setD] = useState<Row | null>(null);
  useEffect(() => { let on = true; call("product_list", { filter: "top", category: cat, limit: 60 }).then((r) => on && setD(r)).catch(() => {}); return () => { on = false; }; }, [cat, version]);
  if (!d || (!d.items.length && !cat)) return null;
  const cats = (d.categories as Row[]).map((x) => x.name as string);
  return (
    <div className="h-full flex flex-col" data-testid="tiles">
      {cats.length > 0 && <div className="flex gap-1.5 overflow-x-auto px-2.5 pt-2.5 pb-1 shrink-0">{["", ...cats].map((c) => <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)} className={`rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap ${cat === c ? "bg-navy-900 text-white dark:bg-blue-600" : "bg-white border border-slate-300 text-slate-700 dark:bg-slate-800 dark:border-slate-600 dark:text-slate-200"}`}>{c || t("Most sold")}</button>)}</div>}
      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 grid gap-2 content-start grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]">
        {(d.items as Row[]).map((p) => { const out = p.sellable_micro <= 0; return (
          <button key={p.id} type="button" onClick={() => onPick(p)} className="tile">
            <span className="font-semibold leading-snug line-clamp-2">{lang === "si" && p.name_si ? p.name_si : p.name}</span>
            <span className="mt-auto pt-1.5 w-full flex items-end justify-between gap-1"><b className="text-base leading-none tabular-nums text-blue-700 dark:text-blue-300">{money(wholesale && p.wholesale_price_cents ? p.wholesale_price_cents : p.retail_price_cents)}</b><span className={`text-tiny whitespace-nowrap ${out ? "text-rose-700 dark:text-rose-400 font-semibold" : "text-slate-500 dark:text-slate-400"}`}>{out ? t("Out of stock") : `${qty(p.sellable_micro)} ${p.base_unit_symbol}`}</span></span>
          </button>); })}
      </div>
    </div>
  );
};

/** Notes a customer is likely to hand over for this total. */
export const notesFor = (net: number): number[] => {
  const out: number[] = [];
  for (const n of [100_00, 500_00, 1000_00, 2000_00, 5000_00]) { const v = Math.ceil(net / n) * n; if (v > net && !out.includes(v)) out.push(v); }
  return out.sort((a, b) => a - b).slice(0, 4);
};
