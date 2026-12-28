import React, { useState } from "react";
import { Printer, CheckCircle2, AlertTriangle } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { computeEan13Checksum, validateEan13 } from "@/lib/units";

export const BarcodeDesignerScreen: React.FC = () => {
  const { business } = useAppStore();
  const [barcodeType, setBarcodeType] = useState<"CODE128" | "EAN13">("CODE128");
  const [codeValue, setCodeValue] = useState("1905");
  const [productName, setProductName] = useState("ORANGE 13A PLUG TOP");
  const [priceLabel, setPriceLabel] = useState("500.00");
  const [unitTag, setUnitTag] = useState("PCS");
  const [columns, setColumns] = useState<1 | 2 | 3>(3);
  const [widthMm, setWidthMm] = useState(33);
  const [heightMm, setHeightMm] = useState(21);
  const [gapMm, setGapMm] = useState(2);
  const [quantity, setQuantity] = useState(6);

  const eanValid = barcodeType === "EAN13" ? validateEan13(codeValue) : true;

  const autoFixEan13 = () => {
    const digits = codeValue.replace(/\D/g, "").padEnd(12, "0").slice(0, 12);
    setCodeValue(computeEan13Checksum(digits));
  };

  return (
    <div className="h-full flex overflow-hidden">
      <aside className="w-80 bg-white dark:bg-slate-900 border-r border-slate-300 dark:border-slate-800 p-4 overflow-y-auto space-y-3 text-xs">
        <h2 className="font-bold text-sm">Barcode & Shelf Label Designer</h2>

        <label className="block space-y-1">
          <span className="font-semibold">Barcode Standard</span>
          <select
            value={barcodeType}
            onChange={(e) => setBarcodeType(e.target.value as "CODE128" | "EAN13")}
            className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="CODE128">Code 128 (Internal / Product Codes)</option>
            <option value="EAN13">EAN-13 (With Checksum Validation)</option>
          </select>
        </label>

        <label className="block space-y-1">
          <span className="font-semibold">Barcode / Code Value</span>
          <input
            value={codeValue}
            onChange={(e) => setCodeValue(e.target.value)}
            className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent font-mono"
          />
        </label>

        {barcodeType === "EAN13" && (
          <div className={`p-2 rounded flex items-center justify-between ${eanValid ? "bg-emerald-950/30 text-emerald-600" : "bg-amber-950/30 text-amber-600"}`}>
            <span className="flex items-center gap-1">
              {eanValid ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
              {eanValid ? "Valid EAN-13 Checksum" : "Invalid EAN-13 Checksum"}
            </span>
            {!eanValid && (
              <button type="button" onClick={autoFixEan13} className="underline font-bold">
                Auto-Fix
              </button>
            )}
          </div>
        )}

        <label className="block space-y-1">
          <span className="font-semibold">Product Name</span>
          <input value={productName} onChange={(e) => setProductName(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent" />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="font-semibold">Selling Price</span>
            <input value={priceLabel} onChange={(e) => setPriceLabel(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent font-mono" />
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Side Tag</span>
            <input value={unitTag} onChange={(e) => setUnitTag(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent font-mono" />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <label className="space-y-1">
            <span className="font-semibold">Columns</span>
            <select value={columns} onChange={(e) => setColumns(Number(e.target.value) as 1 | 2 | 3)} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value={1}>1-Col</option>
              <option value={2}>2-Col</option>
              <option value={3}>3-Col</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="font-semibold">W (mm)</span>
            <input type="number" value={widthMm} onChange={(e) => setWidthMm(Number(e.target.value))} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent" />
          </label>
          <label className="space-y-1">
            <span className="font-semibold">H (mm)</span>
            <input type="number" value={heightMm} onChange={(e) => setHeightMm(Number(e.target.value))} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent" />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="font-semibold">Gap (mm)</span>
            <input type="number" value={gapMm} onChange={(e) => setGapMm(Number(e.target.value))} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent" />
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Label Qty</span>
            <input type="number" min={1} max={120} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent" />
          </label>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="w-full py-2.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center justify-center gap-2"
        >
          <Printer className="w-4 h-4" /> Print Labels (Windows Driver)
        </button>
      </aside>

      {/* Thermal Roll Label Sheet Preview */}
      <main className="flex-1 bg-slate-200 dark:bg-navy-950 p-6 overflow-auto flex justify-center items-start">
        <div
          className="tillvora-print-area bg-slate-100 p-4 rounded shadow-lg border border-slate-300"
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${columns}, ${widthMm * 3.78}px)`,
            gap: `${gapMm * 3.78}px`,
          }}
        >
          {Array.from({ length: quantity }).map((_, idx) => (
            <div
              key={idx}
              style={{ width: `${widthMm * 3.78}px`, height: `${heightMm * 3.78}px` }}
              className="bg-white text-black border border-slate-300 p-1.5 flex flex-col justify-between relative overflow-hidden"
            >
              <div className="text-[8px] font-extrabold uppercase text-center truncate">
                {business?.store_name ?? "TILLVORA STORE"}
              </div>
              <div className="flex items-center justify-between gap-1">
                <div className="flex-1">
                  <div className="h-6 bg-[repeating-linear-gradient(90deg,#000_0px,#000_1.5px,#fff_1.5px,#fff_3px,#000_3px,#000_4px,#fff_4px,#fff_6px)]" />
                  <div className="text-[8px] font-mono font-bold text-center">{codeValue}</div>
                </div>
                <div className="text-[8px] font-bold [writing-mode:vertical-rl] rotate-180">
                  {unitTag}
                </div>
              </div>
              <div className="text-[7px] text-center truncate">{productName}</div>
              <div className="text-[11px] font-black font-mono text-center leading-none">
                {priceLabel}
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
};
