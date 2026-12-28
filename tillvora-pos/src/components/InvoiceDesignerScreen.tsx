import React, { useState } from "react";
import { Printer } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";

type PaperFormat = "THERMAL_58MM" | "THERMAL_80MM" | "A4" | "A5";

export const InvoiceDesignerScreen: React.FC = () => {
  const { business } = useAppStore();
  const [format, setFormat] = useState<PaperFormat>("THERMAL_80MM");
  const [showLogo, setShowLogo] = useState(true);
  const [showBarcode, setShowBarcode] = useState(true);
  const [isDuplicate, setIsDuplicate] = useState(false);
  const [sinhalaFooter, setSinhalaFooter] = useState(true);
  const [fontSizePx, setFontSizePx] = useState(11);
  const [footerText, setFooterText] = useState("THANK YOU. COME AGAIN!");

  const previewWidthClass =
    format === "THERMAL_58MM"
      ? "w-[220px]"
      : format === "THERMAL_80MM"
        ? "w-[302px]"
        : format === "A5"
          ? "w-[520px]"
          : "w-[680px]";

  return (
    <div className="h-full flex overflow-hidden">
      {/* Configuration Sidebar */}
      <aside className="w-80 bg-white dark:bg-slate-900 border-r border-slate-300 dark:border-slate-800 p-4 overflow-y-auto space-y-4 text-xs">
        <h2 className="font-bold text-sm">Invoice Template Designer</h2>

        <label className="block space-y-1">
          <span className="font-semibold">Paper Format</span>
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as PaperFormat)}
            className="w-full px-2.5 py-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="THERMAL_58MM">58 mm Thermal Roll</option>
            <option value="THERMAL_80MM">80 mm Thermal Roll</option>
            <option value="A5">A5 Half-Sheet</option>
            <option value="A4">A4 Full Tax / Business Invoice</option>
          </select>
        </label>

        <label className="block space-y-1">
          <span className="font-semibold">Font Size ({fontSizePx}px)</span>
          <input
            type="range"
            min={9}
            max={15}
            value={fontSizePx}
            onChange={(e) => setFontSizePx(Number(e.target.value))}
            className="w-full accent-blue-600"
          />
        </label>

        <div className="space-y-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={showLogo} onChange={(e) => setShowLogo(e.target.checked)} />
            Show Store Logo
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={showBarcode} onChange={(e) => setShowBarcode(e.target.checked)} />
            Print Invoice Code-128 Barcode
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={isDuplicate} onChange={(e) => setIsDuplicate(e.target.checked)} />
            Mark as DUPLICATE COPY
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={sinhalaFooter} onChange={(e) => setSinhalaFooter(e.target.checked)} />
            Include Sinhala Unicode Footer (ස්තූතියි!)
          </label>
        </div>

        <label className="block space-y-1">
          <span className="font-semibold">Custom Footer Message</span>
          <input
            value={footerText}
            onChange={(e) => setFooterText(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent"
          />
        </label>

        <button
          type="button"
          onClick={() => window.print()}
          className="w-full py-2.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center justify-center gap-2"
        >
          <Printer className="w-4 h-4" /> Test Print Preview
        </button>
      </aside>

      {/* Live WYSIWYG Print Preview */}
      <main className="flex-1 bg-slate-200 dark:bg-navy-950 p-6 overflow-auto flex justify-center items-start">
        <div
          style={{ fontSize: `${fontSizePx}px` }}
          className={`tillvora-print-area ${previewWidthClass} bg-white text-black shadow-xl p-4 border border-slate-300 font-sans leading-snug`}
        >
          {isDuplicate && (
            <div className="text-center font-bold border-y border-black py-0.5 mb-2 uppercase tracking-widest">
              *** DUPLICATE INVOICE COPY ***
            </div>
          )}

          <div className="text-center space-y-0.5 border-b border-dashed border-black pb-2">
            {showLogo && (
              <img src="/branding/tillvora-logo.svg" alt="Logo" className="w-9 h-9 mx-auto mb-1" />
            )}
            <div className="font-extrabold text-sm uppercase">
              {business?.store_name ?? "TILLVORA RETAIL STORE"}
            </div>
            <div>{business?.address || "No. 144, Main Street, Galle, Sri Lanka"}</div>
            <div>Tel: {business?.phone || "077-0000000"}</div>
          </div>

          <div className="flex justify-between py-1.5 border-b border-dashed border-black font-mono text-[0.9em]">
            <div>
              <div>Inv: INV-000004</div>
              <div>Cashier: ADMIN</div>
            </div>
            <div className="text-right">
              <div>28-Dec-2026</div>
              <div>12:15 PM</div>
            </div>
          </div>

          <table className="w-full my-2 font-mono text-[0.9em]">
            <thead>
              <tr className="border-b border-black">
                <th className="text-left py-0.5"># Item</th>
                <th className="text-right py-0.5">Rate</th>
                <th className="text-right py-0.5">Amt</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="pt-1">
                  1. ORANGE 13A PLUG TOP
                  <div className="text-[0.85em] text-slate-600">1.000 pcs</div>
                </td>
                <td className="text-right align-top pt-1">500.00</td>
                <td className="text-right align-top pt-1 font-bold">500.00</td>
              </tr>
              <tr>
                <td className="pt-1">
                  2. White Samba Rice
                  <div className="text-[0.85em] text-slate-600">0.250 kg @ 240.00</div>
                </td>
                <td className="text-right align-top pt-1">240.00</td>
                <td className="text-right align-top pt-1 font-bold">60.00</td>
              </tr>
            </tbody>
          </table>

          <div className="border-y border-dashed border-black py-1.5 font-mono space-y-0.5">
            <div className="flex justify-between">
              <span>Gross Total ({business?.currency_symbol ?? "Rs."}):</span>
              <span>560.00</span>
            </div>
            <div className="flex justify-between font-extrabold text-sm pt-1">
              <span>INVOICE TOTAL:</span>
              <span>560.00</span>
            </div>
            <div className="flex justify-between">
              <span>Cash Received:</span>
              <span>1,000.00</span>
            </div>
            <div className="flex justify-between font-bold">
              <span>CHANGE:</span>
              <span>440.00</span>
            </div>
          </div>

          {showBarcode && (
            <div className="my-2 text-center">
              <div className="h-9 bg-[repeating-linear-gradient(90deg,#000_0px,#000_2px,#fff_2px,#fff_4px,#000_4px,#000_5px,#fff_5px,#fff_8px)] mx-auto w-4/5" />
              <div className="font-mono text-[0.8em] mt-0.5">INV-000004</div>
            </div>
          )}

          <div className="text-center pt-1 space-y-0.5">
            <div className="font-bold">{footerText}</div>
            {sinhalaFooter && <div>ස්තූතියි! නැවත පැමිණෙන්න.</div>}
            <div className="text-[0.8em] text-slate-600">Powered by TILLVORA POS</div>
          </div>
        </div>
      </main>
    </div>
  );
};
