import { invoke } from "@tauri-apps/api/core";
import type { AuthSession, ProfitSummaryReport } from "@/types";

export const isTauriRuntime = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function ipcCheckInitialized(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>("check_initialized");
}

export async function ipcInitializeBusiness(payload: Record<string, unknown>): Promise<{
  business_id: number;
  admin_user_id: number;
  offline_recovery_key: string;
}> {
  if (!isTauriRuntime()) {
    return {
      business_id: 1,
      admin_user_id: 1,
      offline_recovery_key: "TVR4-8K2P-9M7X-3Q6N-5W1Z-2B4C",
    };
  }
  return invoke("initialize_business", { payload });
}

export async function ipcLoginPassword(username: string, password: string): Promise<AuthSession> {
  return invoke<AuthSession>("login_password", { username, password });
}

export async function ipcLoginPin(username: string, pin: string): Promise<AuthSession> {
  return invoke<AuthSession>("login_pin", { username, pin });
}

export async function ipcRecoverPassword(
  username: string,
  recoveryKey: string,
  newPassword: string,
): Promise<void> {
  return invoke("recover_password_offline", { username, recoveryKey, newPassword });
}

export async function ipcFinalizeSale(payload: Record<string, unknown>): Promise<{
  sale_id: number;
  invoice_number: string;
  net_total_cents: number;
  change_cents: number;
  credit_cents: number;
  created_at: string;
}> {
  return invoke("finalize_sale", { payload });
}

export async function ipcSwitchBusinessProfile(
  businessId: number,
  profileCode: string,
): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke("switch_business_profile", { businessId, profileCode });
}

export async function ipcGetProfitReport(
  businessId: number,
  fromDate: string,
  toDate: string,
): Promise<ProfitSummaryReport> {
  return invoke<ProfitSummaryReport>("get_profit_report", { businessId, fromDate, toDate });
}

export async function ipcCreateBackup(
  businessId: number,
  userId: number | null,
  backupType: string,
  customDir?: string,
): Promise<{
  backup_path: string;
  file_size_bytes: number;
  sha256_checksum: string;
  schema_version: string;
  created_at: string;
}> {
  return invoke("create_backup", { businessId, userId, backupType, customDir });
}

export async function ipcGetPrinters(): Promise<
  { name: string; is_default: boolean; driver_source: string }[]
> {
  if (!isTauriRuntime()) {
    return [{ name: "Windows Default Thermal / A4 Printer", is_default: true, driver_source: "Preview" }];
  }
  return invoke("get_printers");
}
