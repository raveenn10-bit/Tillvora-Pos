import React from "react";
import { Sliders } from "lucide-react";
import { BUSINESS_PROFILES } from "@/lib/profiles";
import { ipcSwitchBusinessProfile } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import type { BusinessTypeCode } from "@/types";

export const SettingsProfileScreen: React.FC = () => {
  const { business, switchProfile, enabledFeatures, toggleFeature } = useAppStore();

  const handleProfileChange = async (code: BusinessTypeCode) => {
    if (business) {
      await ipcSwitchBusinessProfile(business.id, code);
    }
    switchProfile(code);
  };

  return (
    <div className="h-full p-5 overflow-y-auto space-y-5">
      <div>
        <h1 className="text-lg font-bold flex items-center gap-2">
          <Sliders className="w-5 h-5 text-blue-600" /> Business Profile Engine & Modular Settings
        </h1>
        <p className="text-xs text-slate-500">
          Switch or customize your business profile at any time. Existing products, invoices, customers, and ledgers are never deleted.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        {BUSINESS_PROFILES.map((p) => {
          const active = business?.business_type === p.code;
          return (
            <button
              key={p.code}
              type="button"
              onClick={() => handleProfileChange(p.code)}
              className={`text-left p-3 rounded-lg border text-xs transition ${
                active
                  ? "bg-blue-50 dark:bg-blue-950/60 border-blue-600 ring-1 ring-blue-500"
                  : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-800 hover:border-blue-400"
              }`}
            >
              <div className="font-bold">{p.name}</div>
              <div className="text-[11px] text-blue-600 dark:text-sky-400">{p.nameSi}</div>
              <div className="text-[11px] text-slate-500 mt-1">{p.summary}</div>
            </button>
          );
        })}
      </div>

      <div className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 space-y-2">
        <div className="font-bold text-xs uppercase tracking-wider text-slate-500">Active Feature Flags</div>
        <div className="flex flex-wrap gap-2 text-xs">
          {[
            "weighted_units",
            "fractional_measurements",
            "batch_expiry",
            "fefo_auto",
            "block_expired",
            "serial_imei",
            "service_billing",
            "printing_calculator",
            "paint_mixing",
            "quotations",
            "delivery_notes",
            "loyalty",
            "customer_credit",
            "wholesale_pricing",
          ].map((flag) => {
            const on = enabledFeatures.includes(flag);
            return (
              <button
                key={flag}
                type="button"
                onClick={() => toggleFeature(flag)}
                className={`px-3 py-1 rounded-full border font-medium ${
                  on
                    ? "bg-emerald-600 border-emerald-500 text-white"
                    : "bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-500"
                }`}
              >
                {flag.replace(/_/g, " ")}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
