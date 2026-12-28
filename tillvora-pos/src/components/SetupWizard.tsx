import React, { useState } from "react";
import { Check, Printer, Shield, HardDrive, Store, Sparkles, ArrowRight, ArrowLeft } from "lucide-react";
import { BUSINESS_PROFILES, getProfileMeta } from "@/lib/profiles";
import { ipcInitializeBusiness } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import type { BusinessTypeCode, LanguageCode } from "@/types";

const STEPS = [
  "Welcome",
  "Business Type",
  "Business Info",
  "Admin Security",
  "Modules",
  "Printers",
  "Backups",
  "Finish",
];

export const SetupWizard: React.FC = () => {
  const { setBusiness, setInitialized, setSession } = useAppStore();
  const [step, setStep] = useState(0);
  const [language, setLanguage] = useState<LanguageCode>("en");
  const [businessType, setBusinessType] = useState<BusinessTypeCode>("GENERAL_RETAIL");
  const [storeName, setStoreName] = useState("");
  const [registrationName, setRegistrationName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [currencyCode, setCurrencyCode] = useState("LKR");
  const [timezone, setTimezone] = useState("Asia/Colombo");
  const [taxNo, setTaxNo] = useState("");
  const [invoicePrefix, setInvoicePrefix] = useState("INV");
  const [invoiceStart, setInvoiceStart] = useState(1);

  const [adminName, setAdminName] = useState("");
  const [adminUser, setAdminUser] = useState("admin");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminConfirm, setAdminConfirm] = useState("");
  const [adminPin, setAdminPin] = useState("");
  const [enabledFeatures, setEnabledFeatures] = useState<string[]>(
    getProfileMeta("GENERAL_RETAIL").defaultFeatures,
  );
  const [receiptPrinter, setReceiptPrinter] = useState("80mm Thermal Receipt Printer");
  const [barcodePrinter, setBarcodePrinter] = useState("3-Column Thermal Label Printer");
  const [a4Printer, setA4Printer] = useState("Default A4 Laser/Inkjet Printer");
  const [backupDir, setBackupDir] = useState("C:\\ProgramData\\TillvoraPOS\\Backups");
  const [usbDir, setUsbDir] = useState("");
  const [backupRetentionDays, setBackupRetentionDays] = useState(30);
  const [loadDemoData, setLoadDemoData] = useState(false);

  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSelectProfile = (code: BusinessTypeCode) => {
    setBusinessType(code);
    setEnabledFeatures(getProfileMeta(code).defaultFeatures);
  };

  const toggleFeature = (key: string) => {
    setEnabledFeatures((prev) =>
      prev.includes(key) ? prev.filter((f) => f !== key) : [...prev, key],
    );
  };

  const handleFinish = async () => {
    setError(null);
    if (!storeName.trim()) {
      setError("Store name is required.");
      setStep(2);
      return;
    }
    if (adminPassword.length < 8 || adminPassword !== adminConfirm) {
      setError("Administrator password must be at least 8 characters and match confirmation.");
      setStep(3);
      return;
    }
    if (!/^\d{4,6}$/.test(adminPin)) {
      setError("Security PIN must be 4 to 6 numeric digits.");
      setStep(3);
      return;
    }

    setSubmitting(true);
    try {
      const res = await ipcInitializeBusiness({
        store_name: storeName.trim(),
        registration_name: registrationName.trim() || null,
        business_type: businessType,
        address: address.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        currency_code: currencyCode,
        timezone,
        tax_registration_no: taxNo.trim() || null,
        invoice_prefix: invoicePrefix.trim() || "INV",
        invoice_start_number: invoiceStart,
        language,
        admin_full_name: adminName.trim() || "Administrator",
        admin_username: adminUser.trim() || "admin",
        admin_password: adminPassword,
        admin_pin: adminPin,
        enabled_features: enabledFeatures,
        load_demo_data: loadDemoData,
      });
      setRecoveryKey(res.offline_recovery_key);
      setBusiness(
        {
          id: res.business_id,
          store_name: storeName.trim(),
          registration_name: registrationName.trim() || undefined,
          business_type: businessType,
          address: address.trim(),
          phone: phone.trim(),
          email: email.trim() || undefined,
          currency_code: currencyCode,
          currency_symbol: currencyCode === "LKR" ? "Rs." : currencyCode,
          timezone,
          tax_registration_no: taxNo.trim() || undefined,
          invoice_prefix: invoicePrefix.trim() || "INV",
          invoice_start_number: invoiceStart,
          language,
        },
        enabledFeatures,
      );
      setSession({
        user_id: res.admin_user_id,
        business_id: res.business_id,
        full_name: adminName.trim() || "Administrator",
        username: adminUser.trim() || "admin",
        roles: ["OWNER", "ADMIN"],
        permissions: ["*"],
      });
    } catch (err) {
      setError(String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="h-screen w-screen bg-navy-950 text-slate-100 flex flex-col">
      {/* Top Branding Bar */}
      <header className="h-14 px-6 border-b border-slate-800 bg-navy-900 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img src="/branding/tillvora-logo.svg" alt="TILLVORA POS" className="w-8 h-8" />
          <div>
            <div className="font-bold tracking-wide text-sm">TILLVORA POS</div>
            <div className="text-[11px] text-sky-400">One System. Every Business. — Offline Setup Wizard</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {STEPS.map((label, idx) => (
            <div
              key={label}
              className={`px-2 py-1 rounded text-[11px] font-medium ${
                idx === step
                  ? "bg-blue-600 text-white"
                  : idx < step
                    ? "bg-emerald-900/50 text-emerald-300"
                    : "bg-slate-800 text-slate-400"
              }`}
            >
              {idx + 1}. {label}
            </div>
          ))}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-6 flex justify-center">
        <div className="w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-lg p-6 shadow-xl flex flex-col justify-between">
          {error && (
            <div className="mb-4 p-3 rounded bg-red-950/80 border border-red-700 text-red-200 text-xs">
              {error}
            </div>
          )}

          {step === 0 && (
            <div className="space-y-5">
              <h1 className="text-xl font-bold text-white">Welcome to TILLVORA POS v1.0.0</h1>
              <p className="text-slate-300 text-sm">
                100% offline Windows desktop POS & ERP. No cloud account, subscription, or internet connection required.
              </p>
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 rounded border border-slate-700 bg-slate-800/60">
                  <div className="text-xs font-semibold text-slate-400 uppercase mb-2">Interface Language</div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setLanguage("en")}
                      className={`flex-1 py-2.5 rounded font-medium text-sm border ${
                        language === "en" ? "bg-blue-600 border-blue-400 text-white" : "bg-slate-900 border-slate-700 text-slate-300"
                      }`}
                    >
                      English
                    </button>
                    <button
                      type="button"
                      onClick={() => setLanguage("si")}
                      className={`flex-1 py-2.5 rounded font-medium text-sm border ${
                        language === "si" ? "bg-blue-600 border-blue-400 text-white" : "bg-slate-900 border-slate-700 text-slate-300"
                      }`}
                    >
                      සිංහල (Sinhala)
                    </button>
                  </div>
                </div>
                <div className="p-4 rounded border border-slate-700 bg-slate-800/60 space-y-2">
                  <div className="text-xs font-semibold text-slate-400 uppercase">Setup Mode</div>
                  <div className="text-xs text-slate-300">
                    Create a fresh local business database in <code className="text-sky-300">C:\ProgramData\TillvoraPOS\Database</code> or restore an existing <code className="text-sky-300">.tvbak</code> backup.
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-lg font-bold">
                <Store className="w-5 h-5 text-sky-400" />
                Select Business Profile (Changeable anytime without data loss)
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                {BUSINESS_PROFILES.map((p) => (
                  <button
                    key={p.code}
                    type="button"
                    onClick={() => handleSelectProfile(p.code)}
                    className={`text-left p-3 rounded border transition ${
                      businessType === p.code
                        ? "bg-blue-950/70 border-blue-500 ring-1 ring-blue-400"
                        : "bg-slate-800/50 border-slate-700 hover:border-slate-500"
                    }`}
                  >
                    <div className="font-semibold text-sm text-white">{p.name}</div>
                    <div className="text-[11px] text-sky-300">{p.nameSi}</div>
                    <div className="text-[11px] text-slate-400 mt-1 leading-snug">{p.summary}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold">Business Information</h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-300">Store Name *</span>
                  <input value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="e.g. Lanka Hardware & Paints" className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">Business Registration Name</span>
                  <input value={registrationName} onChange={(e) => setRegistrationName(e.target.value)} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <label className="space-y-1 col-span-2">
                  <span className="text-slate-300">Address</span>
                  <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="No. 144, Main Street, Galle" className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">Phone Number</span>
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="077-0000000" className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">Email (Optional)</span>
                  <input value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">Currency</span>
                  <input value={currencyCode} onChange={(e) => setCurrencyCode(e.target.value)} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">Timezone</span>
                  <input value={timezone} onChange={(e) => setTimezone(e.target.value)} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">Invoice Prefix</span>
                  <input value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value)} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">Starting Invoice Number</span>
                  <input type="number" min={1} value={invoiceStart} onChange={(e) => setInvoiceStart(Number(e.target.value))} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <label className="space-y-1 col-span-2">
                  <span className="text-slate-300">Tax / VAT Registration Number (Optional)</span>
                  <input value={taxNo} onChange={(e) => setTaxNo(e.target.value)} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-lg font-bold">
                <Shield className="w-5 h-5 text-emerald-400" />
                Administrator Account & Offline Security (Argon2id)
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-300">Full Name *</span>
                  <input value={adminName} onChange={(e) => setAdminName(e.target.value)} placeholder="Owner Name" className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">Username *</span>
                  <input value={adminUser} onChange={(e) => setAdminUser(e.target.value)} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">Password (min 8 chars) *</span>
                  <input type="password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">Confirm Password *</span>
                  <input type="password" value={adminConfirm} onChange={(e) => setAdminConfirm(e.target.value)} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">Quick Security PIN (4–6 digits) *</span>
                  <input type="password" maxLength={6} value={adminPin} onChange={(e) => setAdminPin(e.target.value.replace(/\D/g, ""))} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <div className="p-3 rounded bg-slate-800/70 border border-slate-700 text-[11px] text-slate-300">
                  A unique 24-character <strong>Offline Recovery Key</strong> will be generated on finish. Save it in a safe place—no hidden admin accounts or remote resets exist.
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-lg font-bold">
                <Sparkles className="w-5 h-5 text-sky-400" />
                Modular Feature Configuration ({getProfileMeta(businessType).name})
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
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
                  "promotions",
                  "customer_credit",
                  "wholesale_pricing",
                  "cashier_shifts",
                  "barcode_labels",
                  "warranties",
                ].map((feat) => (
                  <label key={feat} className="flex items-center gap-2 p-2.5 rounded bg-slate-800/60 border border-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enabledFeatures.includes(feat)}
                      onChange={() => toggleFeature(feat)}
                      className="accent-blue-500"
                    />
                    <span className="capitalize">{feat.replace(/_/g, " ")}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-lg font-bold">
                <Printer className="w-5 h-5 text-sky-400" />
                Printer Configuration (Windows Print Spooler)
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-300">Receipt Printer (58mm / 80mm)</span>
                  <input value={receiptPrinter} onChange={(e) => setReceiptPrinter(e.target.value)} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">Barcode Label Printer (1/2/3-Col)</span>
                  <input value={barcodePrinter} onChange={(e) => setBarcodePrinter(e.target.value)} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <label className="space-y-1 col-span-2">
                  <span className="text-slate-300">A4 / A5 Document Printer</span>
                  <input value={a4Printer} onChange={(e) => setA4Printer(e.target.value)} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-lg font-bold">
                <HardDrive className="w-5 h-5 text-emerald-400" />
                Automatic Local & External Backup Configuration
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1 col-span-2">
                  <span className="text-slate-300">Primary Local Backup Directory</span>
                  <input value={backupDir} onChange={(e) => setBackupDir(e.target.value)} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">External USB / Secondary Drive (Optional)</span>
                  <input value={usbDir} onChange={(e) => setUsbDir(e.target.value)} placeholder="E:\\TillvoraBackups" className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">Retention Duration (Days)</span>
                  <input type="number" min={7} max={365} value={backupRetentionDays} onChange={(e) => setBackupRetentionDays(Number(e.target.value))} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" />
                </label>
              </div>
            </div>
          )}

          {step === 7 && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold">Ready to Initialize TILLVORA POS</h2>
              {!recoveryKey ? (
                <>
                  <div className="p-4 rounded bg-slate-800/70 border border-slate-700 text-xs space-y-1.5">
                    <div><strong>Store:</strong> {storeName || "(Not entered)"}</div>
                    <div><strong>Profile:</strong> {getProfileMeta(businessType).name}</div>
                    <div><strong>Currency / Timezone:</strong> {currencyCode} / {timezone}</div>
                    <div><strong>Admin Username:</strong> {adminUser}</div>
                    <div><strong>Enabled Modules:</strong> {enabledFeatures.length} active</div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-amber-300 cursor-pointer">
                    <input type="checkbox" checked={loadDemoData} onChange={(e) => setLoadDemoData(e.target.checked)} className="accent-amber-500" />
                    Load optional demonstration catalogue (kept flagged separately from production data)
                  </label>
                </>
              ) : (
                <div className="p-5 rounded bg-emerald-950/60 border border-emerald-600 space-y-3">
                  <div className="text-emerald-300 font-bold text-sm">
                    Database Initialized Successfully! Save Your Offline Recovery Key:
                  </div>
                  <div className="font-mono text-lg tracking-wider bg-slate-950 text-sky-300 p-3 rounded border border-slate-700 text-center select-all">
                    {recoveryKey}
                  </div>
                  <p className="text-xs text-slate-300">
                    Write down or print this key. It is the only way to reset your administrator password offline.
                  </p>
                  <button
                    type="button"
                    onClick={() => setInitialized(true)}
                    className="w-full py-2.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm"
                  >
                    Open TILLVORA POS
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Footer Navigation */}
          {!recoveryKey && (
            <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between">
              <button
                type="button"
                disabled={step === 0}
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="px-4 py-2 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" /> Back
              </button>
              {step < STEPS.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
                  className="px-5 py-2 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  Next <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleFinish}
                  className="px-5 py-2 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" /> {submitting ? "Initializing..." : "Initialize Database & Finish"}
                </button>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
