import React, { useEffect } from "react";
import {
  ShoppingCart,
  Package,
  Users,
  Wallet,
  BarChart3,
  ReceiptText,
  Barcode,
  HardDrive,
  Sliders,
  Moon,
  Sun,
  Maximize2,
  Lock,
  Languages,
} from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { ipcCheckInitialized, isTauriRuntime } from "@/lib/ipc";
import { t } from "@/i18n/translations";
import { SetupWizard } from "@/components/SetupWizard";
import { LoginScreen } from "@/components/LoginScreen";
import { PosBillingScreen } from "@/components/PosBillingScreen";
import { InventoryScreen, CustomersSuppliersScreen, CashierShiftScreen } from "@/components/ErpModulesScreens";
import { ReportsDashboardScreen } from "@/components/ReportsDashboardScreen";
import { InvoiceDesignerScreen } from "@/components/InvoiceDesignerScreen";
import { BarcodeDesignerScreen } from "@/components/BarcodeDesignerScreen";
import { BackupRestoreScreen } from "@/components/BackupRestoreScreen";
import { SettingsProfileScreen } from "@/components/SettingsProfileScreen";
import type { AppScreen } from "@/types";

export const App: React.FC = () => {
  const {
    isInitialized,
    setInitialized,
    session,
    isLocked,
    setLocked,
    activeScreen,
    setActiveScreen,
    theme,
    setTheme,
    language,
    setLanguage,
    fullScreenCashier,
    toggleFullScreenCashier,
    business,
  } = useAppStore();

  useEffect(() => {
    if (isTauriRuntime()) {
      void ipcCheckInitialized().then((ready) => setInitialized(ready));
    }
  }, [setInitialized]);

  if (!isInitialized) {
    return <SetupWizard />;
  }

  if (!session || isLocked) {
    return <LoginScreen />;
  }

  const navItems: { id: AppScreen; labelKey: string; icon: React.ReactNode }[] = [
    { id: "pos", labelKey: "posBilling", icon: <ShoppingCart className="w-4 h-4" /> },
    { id: "inventory", labelKey: "inventory", icon: <Package className="w-4 h-4" /> },
    { id: "customers", labelKey: "customersSuppliers", icon: <Users className="w-4 h-4" /> },
    { id: "shifts", labelKey: "shiftsExpenses", icon: <Wallet className="w-4 h-4" /> },
    { id: "reports", labelKey: "reports", icon: <BarChart3 className="w-4 h-4" /> },
    { id: "invoice_designer", labelKey: "invoiceDesigner", icon: <ReceiptText className="w-4 h-4" /> },
    { id: "barcode_designer", labelKey: "barcodeDesigner", icon: <Barcode className="w-4 h-4" /> },
    { id: "backup", labelKey: "backupRestore", icon: <HardDrive className="w-4 h-4" /> },
    { id: "settings", labelKey: "settings", icon: <Sliders className="w-4 h-4" /> },
  ];

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-100 dark:bg-navy-950 text-slate-900 dark:text-slate-100">
      {/* Compact Desktop Application Menu Bar */}
      {!fullScreenCashier && (
        <header className="h-10 px-3 bg-navy-950 text-slate-200 border-b border-slate-800 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <img src="/branding/tillvora-logo.svg" alt="TILLVORA" className="w-5 h-5" />
            <span className="font-bold tracking-wide text-white">TILLVORA POS</span>
            <span className="text-slate-500">|</span>
            <span className="text-sky-300 font-medium">{business?.store_name ?? "Offline Mode"}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLanguage(language === "en" ? "si" : "en")}
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 flex items-center gap-1"
            >
              <Languages className="w-3.5 h-3.5 text-sky-400" /> {language === "en" ? "සිංහල" : "EN"}
            </button>
            <button
              type="button"
              onClick={() => setTheme(theme === "light" ? "dark" : "light")}
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700"
              title="Toggle Light / Dark Theme"
            >
              {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5 text-amber-400" />}
            </button>
            <button
              type="button"
              onClick={toggleFullScreenCashier}
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700"
              title="Full-Screen Cashier Mode"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setLocked(true)}
              className="px-2 py-1 rounded bg-rose-900/70 hover:bg-rose-800 text-rose-100 flex items-center gap-1"
            >
              <Lock className="w-3.5 h-3.5" /> {t(language, "lockScreen")}
            </button>
          </div>
        </header>
      )}

      <div className="flex-1 flex overflow-hidden">
        {/* Compact Left Navigation Rail */}
        {!fullScreenCashier && (
          <nav className="w-48 bg-navy-900 text-slate-300 border-r border-slate-800 p-2 flex flex-col gap-1 overflow-y-auto">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveScreen(item.id)}
                className={`w-full px-2.5 py-2 rounded text-left text-xs font-medium flex items-center gap-2 transition ${
                  activeScreen === item.id
                    ? "bg-blue-600 text-white shadow"
                    : "hover:bg-slate-800 text-slate-300"
                }`}
              >
                {item.icon}
                <span className="truncate">{t(language, item.labelKey)}</span>
              </button>
            ))}
          </nav>
        )}

        {/* Active Workspace */}
        <main className="flex-1 overflow-hidden relative">
          {fullScreenCashier && (
            <button
              type="button"
              onClick={toggleFullScreenCashier}
              className="fixed bottom-16 right-3 z-50 px-2.5 py-1 rounded bg-slate-900/80 text-white text-[10px] border border-slate-600"
            >
              Exit Full-Screen
            </button>
          )}
          {activeScreen === "pos" && <PosBillingScreen />}
          {activeScreen === "inventory" && <InventoryScreen />}
          {activeScreen === "customers" && <CustomersSuppliersScreen />}
          {activeScreen === "shifts" && <CashierShiftScreen />}
          {activeScreen === "reports" && <ReportsDashboardScreen />}
          {activeScreen === "invoice_designer" && <InvoiceDesignerScreen />}
          {activeScreen === "barcode_designer" && <BarcodeDesignerScreen />}
          {activeScreen === "backup" && <BackupRestoreScreen />}
          {activeScreen === "settings" && <SettingsProfileScreen />}
        </main>
      </div>
    </div>
  );
};

export default App;
