import React, { useState } from "react";
import { Package, Users, Wallet } from "lucide-react";
import { formatCents } from "@/lib/units";

export const InventoryScreen: React.FC = () => (
  <div className="h-full p-5 overflow-y-auto space-y-4">
    <h1 className="text-lg font-bold flex items-center gap-2">
      <Package className="w-5 h-5 text-blue-600" /> Inventory, Batches, Serials & Immutable Stock Ledger
    </h1>
    <p className="text-xs text-slate-500">
      Manage products, multi-barcodes, universal unit conversions, FEFO pharmacy batches, electronics IMEI/serials, purchase GRNs, and CSV/Excel import-export.
    </p>
    <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-300 dark:border-slate-800 overflow-hidden">
      <table className="w-full text-xs">
        <thead className="bg-slate-100 dark:bg-navy-900 border-b border-slate-300 dark:border-slate-700">
          <tr>
            <th className="p-2 text-left">Code</th>
            <th className="p-2 text-left">Product Name</th>
            <th className="p-2 text-left">Base Unit</th>
            <th className="p-2 text-right">Stock</th>
            <th className="p-2 text-right">Retail Price</th>
            <th className="p-2 text-left">Tracking</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums-strict">
          <tr>
            <td className="p-2 font-mono">GRC-1001</td>
            <td className="p-2 font-medium">White Samba Rice (Bulk)</td>
            <td className="p-2">KG (g supported)</td>
            <td className="p-2 text-right font-mono">150.000</td>
            <td className="p-2 text-right font-mono">{formatCents(24000)}</td>
            <td className="p-2">Fractional Weight</td>
          </tr>
          <tr>
            <td className="p-2 font-mono">PNT-WS-20L</td>
            <td className="p-2 font-medium">Exterior Emulsion Brilliant White</td>
            <td className="p-2">L (ml supported)</td>
            <td className="p-2 text-right font-mono">20.000</td>
            <td className="p-2 text-right font-mono">{formatCents(320000)}</td>
            <td className="p-2">Colour BW-001 / Matt</td>
          </tr>
          <tr>
            <td className="p-2 font-mono">PHM-PARA500</td>
            <td className="p-2 font-medium">Panadol 500mg (Paracetamol)</td>
            <td className="p-2">TAB</td>
            <td className="p-2 text-right font-mono">200</td>
            <td className="p-2 text-right font-mono">{formatCents(650)}</td>
            <td className="p-2 text-emerald-600 font-semibold">FEFO Batch Guard</td>
          </tr>
          <tr>
            <td className="p-2 font-mono">ELC-PHN-01</td>
            <td className="p-2 font-medium">Galaxy A16 128GB</td>
            <td className="p-2">PCS</td>
            <td className="p-2 text-right font-mono">2</td>
            <td className="p-2 text-right font-mono">{formatCents(5650000)}</td>
            <td className="p-2 text-blue-600 font-semibold">Serial / IMEI + 12m Warranty</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
);

export const CustomersSuppliersScreen: React.FC = () => (
  <div className="h-full p-5 overflow-y-auto space-y-4">
    <h1 className="text-lg font-bold flex items-center gap-2">
      <Users className="w-5 h-5 text-blue-600" /> Customers, Contractors, Suppliers & Credit Ledgers
    </h1>
    <p className="text-xs text-slate-500">
      Track retail, wholesale, contractor, and painter accounts with credit limits, payment receipts, statements, loyalty points, and credit aging.
    </p>
    <div className="grid grid-cols-2 gap-4 text-xs">
      <div className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 space-y-2">
        <div className="font-bold">Customer Credit Accounts</div>
        <div className="flex justify-between border-b pb-1">
          <span>Perera Builders (Contractor · 5% custom disc)</span>
          <span className="font-mono font-bold text-rose-600">Limit {formatCents(25000000)}</span>
        </div>
        <div className="flex justify-between">
          <span>Kamal Painters (Painter · 7.5% custom disc)</span>
          <span className="font-mono font-bold text-rose-600">Limit {formatCents(10000000)}</span>
        </div>
      </div>
      <div className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 space-y-2">
        <div className="font-bold">Suppliers & Payables</div>
        <div className="flex justify-between border-b pb-1">
          <span>Lanka Wholesale Traders (30 days)</span>
          <span className="font-mono">SUP-001</span>
        </div>
        <div className="flex justify-between">
          <span>Ceylon Hardware & Cables Ltd (45 days)</span>
          <span className="font-mono">SUP-002</span>
        </div>
      </div>
    </div>
  </div>
);

const LKR_DENOMS = [5000, 2000, 1000, 500, 100, 50, 20, 10];

export const CashierShiftScreen: React.FC = () => {
  const [counts, setCounts] = useState<Record<number, number>>({
    5000: 2,
    1000: 5,
    500: 4,
    100: 10,
  });
  const totalCountedCents = LKR_DENOMS.reduce(
    (sum, d) => sum + d * (counts[d] ?? 0) * 100,
    0,
  );

  return (
    <div className="h-full p-5 overflow-y-auto space-y-4 max-w-3xl">
      <h1 className="text-lg font-bold flex items-center gap-2">
        <Wallet className="w-5 h-5 text-blue-600" /> Cashier Shift, LKR Denomination Counter & Expenses
      </h1>
      <div className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 space-y-3 text-xs">
        <div className="font-bold">LKR Cash Drawer Denomination Count</div>
        <div className="grid grid-cols-4 gap-2">
          {LKR_DENOMS.map((d) => (
            <label key={d} className="flex items-center justify-between gap-2 p-2 rounded border border-slate-200 dark:border-slate-800">
              <span className="font-mono font-bold">Rs. {d}</span>
              <input
                type="number"
                min={0}
                value={counts[d] ?? 0}
                onChange={(e) => setCounts((c) => ({ ...c, [d]: Math.max(0, Number(e.target.value)) }))}
                className="w-16 px-1.5 py-1 text-right font-mono rounded border border-slate-300 dark:border-slate-700 bg-transparent"
              />
            </label>
          ))}
        </div>
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between text-sm font-bold">
          <span>Total Counted Drawer Cash</span>
          <span className="font-mono text-emerald-600">{formatCents(totalCountedCents)}</span>
        </div>
      </div>
    </div>
  );
};
