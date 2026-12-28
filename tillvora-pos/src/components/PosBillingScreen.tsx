import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Printer,
  Trash2,
  PauseCircle,
  PlayCircle,
  Search,
  UserCheck,
  Percent,
  FileText,
  Layers,
  CreditCard,
} from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { t } from "@/i18n/translations";
import {
  calcLineGrossCents,
  formatCents,
  formatMicro,
  MICRO_SCALE,
  parseToCents,
  parseToMicro,
} from "@/lib/units";
import { ipcFinalizeSale, isTauriRuntime } from "@/lib/ipc";
import type { CartLine, ProductRecord } from "@/types";

const INITIAL_CATALOGUE: ProductRecord[] = [
  {
    id: 1,
    product_code: "GRC-1001",
    barcode: "8901001000018",
    name: "White Samba Rice (Bulk)",
    category: "Grocery",
    base_unit_code: "KG",
    base_unit_id: 3,
    available_units: [
      { code: "KG", unit_id: 3, factor_micro: 1_000_000, price_cents: 24000 },
      { code: "G", unit_id: 4, factor_micro: 1_000, price_cents: 24 },
    ],
    cost_per_base_cents: 21000,
    retail_price_cents: 24000,
    wholesale_price_cents: 22500,
    mrp_cents: 24000,
    current_stock_micro: 150_000_000,
    reorder_level_micro: 25_000_000,
    allow_fractional_qty: true,
    track_batches: false,
    track_serials: false,
    warranty_months: 0,
  },
  {
    id: 2,
    product_code: "1905",
    barcode: "1905",
    name: "ORANGE 13A PLUG TOP",
    category: "Hardware",
    base_unit_code: "PCS",
    base_unit_id: 1,
    available_units: [{ code: "PCS", unit_id: 1, factor_micro: 1_000_000, price_cents: 50000 }],
    cost_per_base_cents: 38000,
    retail_price_cents: 50000,
    wholesale_price_cents: 45000,
    mrp_cents: 50000,
    current_stock_micro: 80_000_000,
    reorder_level_micro: 10_000_000,
    allow_fractional_qty: false,
    track_batches: false,
    track_serials: false,
    warranty_months: 0,
  },
  {
    id: 3,
    product_code: "HW-CBL-25",
    barcode: "2500100002501",
    name: "2.5mm Twin Core Cable (100m Roll)",
    category: "Hardware",
    base_unit_code: "M",
    base_unit_id: 7,
    available_units: [
      { code: "M", unit_id: 7, factor_micro: 1_000_000, price_cents: 36000 },
      { code: "FT", unit_id: 10, factor_micro: 304_800, price_cents: 11000 },
    ],
    cost_per_base_cents: 28000,
    retail_price_cents: 36000,
    wholesale_price_cents: 32000,
    mrp_cents: 36000,
    current_stock_micro: 100_000_000,
    reorder_level_micro: 20_000_000,
    allow_fractional_qty: true,
    track_batches: false,
    track_serials: false,
    warranty_months: 0,
  },
  {
    id: 5,
    product_code: "PNT-WS-20L",
    barcode: "4791000500201",
    name: "Exterior Emulsion Brilliant White (BW-001)",
    category: "Paint",
    base_unit_code: "L",
    base_unit_id: 5,
    available_units: [
      { code: "L", unit_id: 5, factor_micro: 1_000_000, price_cents: 320000 },
      { code: "ML", unit_id: 6, factor_micro: 1_000, price_cents: 320 },
    ],
    cost_per_base_cents: 260000,
    retail_price_cents: 320000,
    wholesale_price_cents: 295000,
    mrp_cents: 320000,
    current_stock_micro: 20_000_000,
    reorder_level_micro: 5_000_000,
    allow_fractional_qty: true,
    track_batches: false,
    track_serials: false,
    warranty_months: 0,
    paint_color_code: "BW-001",
    paint_finish: "Matt",
  },
  {
    id: 7,
    product_code: "PHM-PARA500",
    barcode: "4793000500500",
    name: "Panadol 500mg Tablet (Paracetamol)",
    generic_name: "Paracetamol",
    category: "Pharmacy",
    base_unit_code: "TAB",
    base_unit_id: 22,
    available_units: [{ code: "TAB", unit_id: 22, factor_micro: 1_000_000, price_cents: 650 }],
    cost_per_base_cents: 400,
    retail_price_cents: 650,
    wholesale_price_cents: 550,
    mrp_cents: 650,
    current_stock_micro: 200_000_000,
    reorder_level_micro: 50_000_000,
    allow_fractional_qty: false,
    track_batches: true,
    track_serials: false,
    warranty_months: 0,
    batches: [
      { id: 2, batch_number: "BCH-FEFO-2027", expiry_date: "2027-03-31", qty_remaining_micro: 100_000_000, status: "ACTIVE" },
    ],
  },
];

export const PosBillingScreen: React.FC = () => {
  const { business, session, language, enabledFeatures } = useAppStore();
  const scanInputRef = useRef<HTMLInputElement>(null);

  const [now, setNow] = useState(new Date());
  const [invoiceSeq, setInvoiceSeq] = useState(business?.invoice_start_number ?? 1);
  const [scanQuery, setScanQuery] = useState("");
  const [entryQty, setEntryQty] = useState("1");
  const [pricingMode, setPricingMode] = useState<"RETAIL" | "WHOLESALE">("RETAIL");
  const [customerName, setCustomerName] = useState("Walk-In Customer");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [invoiceDiscountInput, setInvoiceDiscountInput] = useState("0");
  const [extraChargesInput, setExtraChargesInput] = useState("0");
  const [cashPaidInput, setCashPaidInput] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "CARD_RECORDED" | "QR_RECORDED" | "BANK_TRANSFER" | "CREDIT">("CASH");
  const [heldBills, setHeldBills] = useState<{ label: string; lines: CartLine[] }[]>([]);
  const [showServiceModal, setShowServiceModal] = useState(false);
  const [svcPages, setSvcPages] = useState(50);
  const [svcCopies, setSvcCopies] = useState(1);
  const [svcColor, setSvcColor] = useState<"BW" | "COLOR">("BW");
  const [svcBinding, setSvcBinding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    scanInputRef.current?.focus();
  }, [cart.length]);

  const invoiceNumber = `${business?.invoice_prefix ?? "INV"}-${String(invoiceSeq).padStart(6, "0")}`;

  const totals = useMemo(() => {
    const subtotal = cart.reduce((acc, l) => acc + calcLineGrossCents(l.qty_micro, l.unit_price_cents), 0);
    const lineDiscount = cart.reduce((acc, l) => acc + l.discount_cents, 0);
    const invDiscount = parseToCents(invoiceDiscountInput);
    const extra = parseToCents(extraChargesInput);
    const netTotal = Math.max(0, subtotal - lineDiscount - invDiscount + extra);
    const cashPaid = parseToCents(cashPaidInput);
    const change = cashPaid > netTotal ? cashPaid - netTotal : 0;
    const credit = paymentMethod === "CREDIT" ? netTotal : Math.max(0, netTotal - cashPaid);
    return { subtotal, lineDiscount, invDiscount, extra, netTotal, cashPaid, change, credit };
  }, [cart, invoiceDiscountInput, extraChargesInput, cashPaidInput, paymentMethod]);

  const addProductToCart = (product: ProductRecord, unitCode?: string, qtyStr = entryQty) => {
    const unit =
      product.available_units.find((u) => u.code === unitCode) ?? product.available_units[0];
    const qtyMicro = parseToMicro(qtyStr) || MICRO_SCALE;
    const priceCents =
      pricingMode === "WHOLESALE" && unit.code === product.base_unit_code
        ? product.wholesale_price_cents
        : unit.price_cents;

    // Auto-increment on repeated scan for identical product + unit
    const existingIdx = cart.findIndex(
      (c) => c.item_kind === "PRODUCT" && c.product_id === product.id && c.unit_code === unit.code,
    );
    if (existingIdx >= 0 && !product.track_serials) {
      setCart((prev) =>
        prev.map((item, idx) => {
          if (idx !== existingIdx) return item;
          const nextQty = item.qty_micro + qtyMicro;
          return {
            ...item,
            qty_micro: nextQty,
            line_total_cents: calcLineGrossCents(nextQty, item.unit_price_cents) - item.discount_cents,
          };
        }),
      );
    } else {
      const fefoBatch = product.batches?.find((b) => b.status === "ACTIVE");
      const newLine: CartLine = {
        uid: `${Date.now()}-${Math.random()}`,
        item_kind: "PRODUCT",
        product_id: product.id,
        barcode: product.barcode,
        product_code: product.product_code,
        description: product.name,
        batch_id: fefoBatch?.id,
        batch_number: fefoBatch?.batch_number,
        unit_id: unit.unit_id,
        unit_code: unit.code,
        qty_micro: qtyMicro,
        unit_price_cents: priceCents,
        discount_cents: 0,
        tax_cents: 0,
        line_total_cents: calcLineGrossCents(qtyMicro, priceCents),
      };
      setCart((prev) => [...prev, newLine]);
      setSelectedUid(newLine.uid);
    }
    setScanQuery("");
    setEntryQty("1");
  };

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = scanQuery.trim().toLowerCase();
    if (!q) return;
    const found = INITIAL_CATALOGUE.find(
      (p) =>
        p.barcode.toLowerCase() === q ||
        p.product_code.toLowerCase() === q ||
        p.name.toLowerCase().includes(q),
    );
    if (found) {
      addProductToCart(found);
    } else {
      setToast(`No item found for "${scanQuery}".`);
    }
  };

  const handleAddPrintService = () => {
    const totalPages = svcPages * svcCopies;
    const rateCents = svcColor === "BW" ? 1000 : 5000;
    const lines: CartLine[] = [
      {
        uid: `${Date.now()}-prt`,
        item_kind: "SERVICE",
        service_id: svcColor === "BW" ? 1 : 2,
        barcode: "SERVICE",
        product_code: svcColor === "BW" ? "SRV-PRT-BW" : "SRV-PRT-CLR",
        description: `A4 ${svcColor === "BW" ? "B&W" : "Colour"} Printing (${svcPages}p × ${svcCopies})`,
        unit_id: 23,
        unit_code: "PAGE",
        qty_micro: totalPages * MICRO_SCALE,
        unit_price_cents: rateCents,
        discount_cents: 0,
        tax_cents: 0,
        line_total_cents: calcLineGrossCents(totalPages * MICRO_SCALE, rateCents),
      },
    ];
    if (svcBinding) {
      lines.push({
        uid: `${Date.now()}-bind`,
        item_kind: "SERVICE",
        service_id: 4,
        barcode: "SERVICE",
        product_code: "SRV-BIND",
        description: "Spiral Binding Charge",
        unit_id: 24,
        unit_code: "JOB",
        qty_micro: MICRO_SCALE,
        unit_price_cents: 15000,
        discount_cents: 0,
        tax_cents: 0,
        line_total_cents: 15000,
      });
    }
    setCart((prev) => [...prev, ...lines]);
    setShowServiceModal(false);
  };

  const handleFinalize = async () => {
    if (cart.length === 0) return;
    try {
      if (isTauriRuntime()) {
        await ipcFinalizeSale({
          business_id: business?.id ?? 1,
          shift_id: null,
          cashier_id: session?.user_id ?? 1,
          customer_id: null,
          pricing_mode: pricingMode,
          invoice_discount_cents: totals.invDiscount,
          extra_charges_cents: totals.extra,
          items: cart.map((l) => ({
            item_kind: l.item_kind,
            product_id: l.product_id ?? null,
            service_id: l.service_id ?? null,
            batch_id: l.batch_id ?? null,
            serial_id: l.serial_id ?? null,
            unit_id: l.unit_id,
            description: l.description,
            qty_micro: l.qty_micro,
            unit_price_cents: l.unit_price_cents,
            discount_cents: l.discount_cents,
            tax_cents: l.tax_cents,
            metadata_json: null,
          })),
          payments: [
            {
              payment_method: paymentMethod,
              amount_cents: paymentMethod === "CASH" ? totals.cashPaid || totals.netTotal : totals.netTotal,
              reference_no: null,
              is_externally_recorded: paymentMethod === "CARD_RECORDED" || paymentMethod === "QR_RECORDED",
            },
          ],
          notes: null,
          allow_credit_override: false,
        });
      }
      setToast(`Invoice ${invoiceNumber} finalized (${formatCents(totals.netTotal)}).`);
      setCart([]);
      setCashPaidInput("");
      setInvoiceDiscountInput("0");
      setExtraChargesInput("0");
      setInvoiceSeq((n) => n + 1);
    } catch (err) {
      setToast(`Error: ${String(err)}`);
    }
  };

  // Keyboard shortcuts (F2, F3, F4, F5, F9, Delete, Escape)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        scanInputRef.current?.focus();
      } else if (e.key === "F3") {
        e.preventDefault();
        setCart([]);
      } else if (e.key === "F4" && cart.length > 0) {
        e.preventDefault();
        setHeldBills((h) => [...h, { label: `Hold #${h.length + 1} (${invoiceNumber})`, lines: cart }]);
        setCart([]);
        setToast("Current bill placed on hold (F4).");
      } else if (e.key === "F5" && heldBills.length > 0) {
        e.preventDefault();
        const [first, ...rest] = heldBills;
        setCart(first.lines);
        setHeldBills(rest);
        setToast(`Recalled ${first.label}.`);
      } else if (e.key === "F9") {
        e.preventDefault();
        void handleFinalize();
      } else if (e.key === "Delete" && selectedUid) {
        setCart((prev) => prev.filter((l) => l.uid !== selectedUid));
      } else if (e.key === "Escape") {
        setShowServiceModal(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="h-full flex flex-col bg-slate-100 dark:bg-navy-950 select-none">
      {/* High-Density Cashier Top Status Bar */}
      <div className="h-14 px-3 bg-navy-900 text-white border-b border-slate-700 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCart([])}
            className="px-3 py-2 rounded bg-blue-600 hover:bg-blue-500 text-xs font-bold tracking-wide"
          >
            {t(language, "clearBill")}
          </button>
          <div className="text-xs leading-tight pl-1">
            <div className="font-bold text-sky-300">{session?.full_name ?? "ADMIN"}</div>
            <div className="text-[11px] text-slate-300">{customerName}</div>
          </div>
        </div>

        {/* Live Clock Centerpiece */}
        <div className="flex items-center gap-3 bg-navy-950/70 px-4 py-1 rounded border border-slate-700">
          <div className="text-right">
            <div className="text-[10px] text-slate-400">
              {now.toLocaleDateString("en-GB", { weekday: "long", month: "long", year: "numeric" })}
            </div>
            <div className="font-mono text-base font-bold text-white tabular-nums-strict">
              {now.toLocaleTimeString("en-US")}
            </div>
          </div>
          <div className="text-2xl font-black text-sky-400 font-mono">{now.getDate()}</div>
        </div>

        {/* Invoice Number & Delete Selected */}
        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="font-mono font-bold text-sm text-amber-300">{invoiceNumber}</div>
            <div className="text-[10px] uppercase tracking-wider text-slate-300">
              {pricingMode} · {business?.business_type ?? "GENERAL_RETAIL"}
            </div>
          </div>
          <button
            type="button"
            disabled={!selectedUid}
            onClick={() => setCart((p) => p.filter((l) => l.uid !== selectedUid))}
            className="px-3 py-2 rounded bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-bold flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" /> DELETE (DEL)
          </button>
        </div>
      </div>

      {toast && (
        <div className="px-3 py-1 bg-sky-900 text-sky-100 text-xs flex justify-between items-center">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="text-sky-300 font-bold">×</button>
        </div>
      )}

      {/* Main Split Area: Left 72% Billing Grid | Right 28% Invoice Summary */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Billing Workspace */}
        <div className="flex-1 flex flex-col border-r border-slate-300 dark:border-slate-800 overflow-hidden">
          {/* Barcode & Quick Entry Bar */}
          <form
            onSubmit={handleScanSubmit}
            className="p-2 bg-white dark:bg-slate-900 border-b border-slate-300 dark:border-slate-800 flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                ref={scanInputRef}
                value={scanQuery}
                onChange={(e) => setScanQuery(e.target.value)}
                placeholder={t(language, "scanPlaceholder")}
                className="w-full pl-8 pr-3 py-1.5 rounded border-2 border-blue-500 bg-slate-50 dark:bg-slate-950 text-sm font-medium focus:outline-none"
              />
            </div>
            <label className="flex items-center gap-1 text-xs font-semibold">
              <span>QTY</span>
              <input
                value={entryQty}
                onChange={(e) => setEntryQty(e.target.value)}
                className="w-20 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-right"
              />
            </label>
            <button type="submit" className="px-3 py-1.5 rounded bg-navy-900 text-white text-xs font-semibold">
              Add
            </button>
            {enabledFeatures.includes("service_billing") && (
              <button
                type="button"
                onClick={() => setShowServiceModal(true)}
                className="px-3 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1"
              >
                <FileText className="w-3.5 h-3.5" /> Print/Service
              </button>
            )}
          </form>

          {/* Quick-Pick Catalogue Strip for fast counter/touch entry */}
          <div className="px-2 py-1.5 bg-slate-200/70 dark:bg-slate-900/60 border-b border-slate-300 dark:border-slate-800 flex gap-1.5 overflow-x-auto">
            {INITIAL_CATALOGUE.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => addProductToCart(p)}
                className="shrink-0 px-2.5 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:border-blue-500 text-[11px] flex items-center gap-1.5"
              >
                <span className="font-mono font-bold text-blue-700 dark:text-sky-400">{p.product_code}</span>
                <span className="truncate max-w-[140px]">{p.name}</span>
                <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatCents(p.retail_price_cents, "")}/{p.base_unit_code}
                </span>
              </button>
            ))}
          </div>

          {/* High-Density Billing Table */}
          <div className="flex-1 overflow-y-auto bg-white dark:bg-slate-950">
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 bg-slate-200 dark:bg-navy-900 text-slate-700 dark:text-slate-200 border-b border-slate-300 dark:border-slate-700">
                <tr>
                  <th className="py-1.5 px-2 text-left w-8">#</th>
                  <th className="py-1.5 px-2 text-left w-24">Code</th>
                  <th className="py-1.5 px-2 text-left">Description</th>
                  <th className="py-1.5 px-2 text-left w-24">Batch/Serial</th>
                  <th className="py-1.5 px-2 text-center w-16">Unit</th>
                  <th className="py-1.5 px-2 text-right w-24">Qty</th>
                  <th className="py-1.5 px-2 text-right w-24">Unit Price</th>
                  <th className="py-1.5 px-2 text-right w-20">Disc.</th>
                  <th className="py-1.5 px-2 text-right w-28">Line Total</th>
                </tr>
              </thead>
              <tbody>
                {cart.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-16 text-center text-slate-400">
                      Scan a barcode or press F2 to begin billing.
                    </td>
                  </tr>
                ) : (
                  cart.map((line, idx) => (
                    <tr
                      key={line.uid}
                      onClick={() => setSelectedUid(line.uid)}
                      className={`border-b border-slate-200 dark:border-slate-800 cursor-pointer tabular-nums-strict ${
                        selectedUid === line.uid
                          ? "bg-blue-50 dark:bg-blue-950/60"
                          : "hover:bg-slate-50 dark:hover:bg-slate-900"
                      }`}
                    >
                      <td className="py-1.5 px-2 font-mono text-slate-500">{idx + 1}</td>
                      <td className="py-1.5 px-2 font-mono font-semibold">{line.product_code}</td>
                      <td className="py-1.5 px-2 font-medium">{line.description}</td>
                      <td className="py-1.5 px-2 font-mono text-[11px] text-slate-500">
                        {line.batch_number ?? line.serial_no ?? "—"}
                      </td>
                      <td className="py-1.5 px-2 text-center font-semibold">{line.unit_code}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{formatMicro(line.qty_micro, 3)}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{formatCents(line.unit_price_cents, "")}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-amber-600">
                        {formatCents(line.discount_cents, "")}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-bold">
                        {formatCents(line.line_total_cents, "")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Side: Invoice Summary & Payment Control Panel */}
        <aside className="w-[340px] bg-slate-50 dark:bg-slate-900 p-3 flex flex-col justify-between overflow-y-auto">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-300 dark:border-slate-700 pb-1">
              <span>Invoice Summary</span>
              <span>{cart.length} Line(s)</span>
            </div>

            <div className="space-y-1 text-xs tabular-nums-strict">
              <div className="flex justify-between">
                <span>{t(language, "subtotal")}</span>
                <span className="font-mono font-semibold">{formatCents(totals.subtotal, "")}</span>
              </div>
              <div className="flex justify-between text-amber-700 dark:text-amber-400">
                <span>{t(language, "lineDiscount")}</span>
                <span className="font-mono">-{formatCents(totals.lineDiscount, "")}</span>
              </div>
              <div className="flex justify-between items-center">
                <span>{t(language, "invoiceDiscount")}</span>
                <input
                  value={invoiceDiscountInput}
                  onChange={(e) => setInvoiceDiscountInput(e.target.value)}
                  className="w-24 px-1.5 py-0.5 text-right font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="flex justify-between items-center">
                <span>Extra / Delivery</span>
                <input
                  value={extraChargesInput}
                  onChange={(e) => setExtraChargesInput(e.target.value)}
                  className="w-24 px-1.5 py-0.5 text-right font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            {/* Prominent NET TOTAL Display (matching counter ergonomics) */}
            <div className="p-3 rounded-lg bg-navy-900 text-white border border-slate-700">
              <div className="text-[10px] uppercase tracking-wider text-sky-300 font-semibold">
                {t(language, "netTotal")} ({business?.currency_code ?? "LKR"})
              </div>
              <div className="text-3xl font-black font-mono text-right text-rose-400 tabular-nums-strict">
                {formatCents(totals.netTotal, "")}
              </div>
            </div>

            {/* Payment Method & Cash Tendered */}
            <div className="space-y-2 text-xs">
              <div className="grid grid-cols-5 gap-1">
                {(["CASH", "CARD_RECORDED", "QR_RECORDED", "BANK_TRANSFER", "CREDIT"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaymentMethod(m)}
                    className={`py-1.5 rounded text-[10px] font-bold border ${
                      paymentMethod === m
                        ? "bg-blue-600 border-blue-400 text-white"
                        : "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700"
                    }`}
                  >
                    {m === "CARD_RECORDED" ? "CARD" : m === "QR_RECORDED" ? "QR" : m === "BANK_TRANSFER" ? "BANK" : m}
                  </button>
                ))}
              </div>
              {(paymentMethod === "CARD_RECORDED" || paymentMethod === "QR_RECORDED") && (
                <div className="text-[10px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 p-1.5 rounded border border-amber-300 dark:border-amber-800">
                  Records externally completed {paymentMethod === "CARD_RECORDED" ? "card terminal" : "QR"} payment.
                </div>
              )}

              <label className="block space-y-1">
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  {t(language, "cashReceived")}
                </span>
                <input
                  value={cashPaidInput}
                  onChange={(e) => setCashPaidInput(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-right font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400 rounded border-2 border-emerald-500 bg-white dark:bg-slate-950"
                />
              </label>

              <div className="grid grid-cols-2 gap-2 pt-1 tabular-nums-strict">
                <div className="p-2 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700">
                  <div className="text-[10px] text-slate-500">{t(language, "changeDue")}</div>
                  <div className="font-mono font-bold text-base text-blue-700 dark:text-sky-400">
                    {formatCents(totals.change, "")}
                  </div>
                </div>
                <div className="p-2 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700">
                  <div className="text-[10px] text-slate-500">{t(language, "creditBalance")}</div>
                  <div className="font-mono font-bold text-base text-rose-600 dark:text-rose-400">
                    {formatCents(totals.credit, "")}
                  </div>
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPricingMode("RETAIL")}
                  className={`flex-1 py-1.5 rounded text-xs font-bold border ${
                    pricingMode === "RETAIL" ? "bg-navy-900 text-white border-navy-700" : "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700"
                  }`}
                >
                  {t(language, "retailMode")}
                </button>
                <button
                  type="button"
                  onClick={() => setPricingMode("WHOLESALE")}
                  className={`flex-1 py-1.5 rounded text-xs font-bold border ${
                    pricingMode === "WHOLESALE" ? "bg-navy-900 text-white border-navy-700" : "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700"
                  }`}
                >
                  {t(language, "wholesaleMode")}
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={cart.length === 0}
            onClick={handleFinalize}
            className="mt-3 w-full py-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md"
          >
            <Printer className="w-5 h-5" /> {t(language, "finalizePrint")}
          </button>
        </aside>
      </div>

      {/* Bottom Keyboard Shortcut Function Toolbar */}
      <div className="p-2 bg-navy-900 border-t border-slate-700 grid grid-cols-6 gap-1.5 text-[11px] font-bold text-white">
        <button
          type="button"
          onClick={() => {
            if (cart.length === 0) return;
            setHeldBills((h) => [...h, { label: `Hold #${h.length + 1}`, lines: cart }]);
            setCart([]);
          }}
          className="py-2 px-2 rounded bg-slate-800 hover:bg-slate-700 flex items-center justify-center gap-1"
        >
          <PauseCircle className="w-3.5 h-3.5 text-amber-400" /> {t(language, "holdBill")} ({heldBills.length})
        </button>
        <button
          type="button"
          onClick={() => {
            if (heldBills.length === 0) return;
            const [first, ...rest] = heldBills;
            setCart(first.lines);
            setHeldBills(rest);
          }}
          className="py-2 px-2 rounded bg-slate-800 hover:bg-slate-700 flex items-center justify-center gap-1"
        >
          <PlayCircle className="w-3.5 h-3.5 text-emerald-400" /> {t(language, "recallBill")}
        </button>
        <button
          type="button"
          onClick={() => setCustomerName(customerName === "Walk-In Customer" ? "Perera Builders (Contractor)" : "Walk-In Customer")}
          className="py-2 px-2 rounded bg-slate-800 hover:bg-slate-700 flex items-center justify-center gap-1"
        >
          <UserCheck className="w-3.5 h-3.5 text-sky-400" /> CUSTOMER (F6)
        </button>
        <button
          type="button"
          onClick={() => setInvoiceDiscountInput("50")}
          className="py-2 px-2 rounded bg-slate-800 hover:bg-slate-700 flex items-center justify-center gap-1"
        >
          <Percent className="w-3.5 h-3.5 text-amber-400" /> DISCOUNT (F7)
        </button>
        <button
          type="button"
          onClick={() => setShowServiceModal(true)}
          className="py-2 px-2 rounded bg-indigo-700 hover:bg-indigo-600 flex items-center justify-center gap-1"
        >
          <Layers className="w-3.5 h-3.5" /> SERVICE / PRINT
        </button>
        <button
          type="button"
          onClick={handleFinalize}
          className="py-2 px-2 rounded bg-blue-600 hover:bg-blue-500 flex items-center justify-center gap-1"
        >
          <CreditCard className="w-3.5 h-3.5" /> PAY & PRINT (F9)
        </button>
      </div>

      {/* Book Shop & Communication Centre Printing Service Modal */}
      {showServiceModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-lg border border-slate-300 dark:border-slate-700 p-5 space-y-4">
            <h3 className="font-bold text-sm">Printing & Communication Service Calculator</h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span>Pages</span>
                <input type="number" min={1} value={svcPages} onChange={(e) => setSvcPages(Number(e.target.value))} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent" />
              </label>
              <label className="space-y-1">
                <span>Copies</span>
                <input type="number" min={1} value={svcCopies} onChange={(e) => setSvcCopies(Number(e.target.value))} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent" />
              </label>
              <label className="space-y-1 col-span-2">
                <span>Colour Mode</span>
                <select value={svcColor} onChange={(e) => setSvcColor(e.target.value as "BW" | "COLOR")} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  <option value="BW">Black & White (Rs. 10.00 / page)</option>
                  <option value="COLOR">Colour (Rs. 50.00 / page)</option>
                </select>
              </label>
              <label className="flex items-center gap-2 col-span-2">
                <input type="checkbox" checked={svcBinding} onChange={(e) => setSvcBinding(e.target.checked)} />
                Add Spiral Binding (+ Rs. 150.00)
              </label>
            </div>
            <div className="p-2.5 rounded bg-slate-100 dark:bg-slate-800 text-xs flex justify-between font-bold">
              <span>Calculated Service Total</span>
              <span className="font-mono">
                {formatCents(svcPages * svcCopies * (svcColor === "BW" ? 1000 : 5000) + (svcBinding ? 15000 : 0))}
              </span>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowServiceModal(false)} className="px-3 py-1.5 rounded bg-slate-200 dark:bg-slate-800 text-xs">Cancel</button>
              <button type="button" onClick={handleAddPrintService} className="px-4 py-1.5 rounded bg-blue-600 text-white text-xs font-semibold">Add to Invoice</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
