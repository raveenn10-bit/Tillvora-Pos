import React, { useState } from "react";
import { KeyRound, Lock, ShieldCheck } from "lucide-react";
import { ipcLoginPassword, ipcLoginPin, ipcRecoverPassword, isTauriRuntime } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";

export const LoginScreen: React.FC = () => {
  const { business, setSession } = useAppStore();
  const [mode, setMode] = useState<"password" | "pin" | "recover">("password");
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatus(null);
    try {
      if (mode === "recover") {
        await ipcRecoverPassword(username, recoveryKey, newPassword);
        setStatus("Password updated offline. You can now sign in.");
        setMode("password");
        return;
      }
      if (!isTauriRuntime()) {
        setSession({
          user_id: 1,
          business_id: business?.id ?? 1,
          full_name: "Administrator",
          username,
          roles: ["OWNER", "ADMIN"],
          permissions: ["*"],
        });
        return;
      }
      const session =
        mode === "pin"
          ? await ipcLoginPin(username, pin)
          : await ipcLoginPassword(username, password);
      setSession(session);
    } catch (err) {
      setError(String(err));
    }
  };

  return (
    <div className="h-screen w-screen bg-navy-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-2xl space-y-5">
        <div className="flex items-center gap-3">
          <img src="/branding/tillvora-logo.svg" alt="TILLVORA POS" className="w-10 h-10" />
          <div>
            <h1 className="text-base font-bold text-white">{business?.store_name ?? "TILLVORA POS"}</h1>
            <p className="text-xs text-sky-400">One System. Every Business. — Offline Sign In</p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1 bg-slate-950 p-1 rounded-lg text-xs">
          <button type="button" onClick={() => setMode("password")} className={`py-1.5 rounded font-medium ${mode === "password" ? "bg-blue-600 text-white" : "text-slate-400"}`}>
            Password
          </button>
          <button type="button" onClick={() => setMode("pin")} className={`py-1.5 rounded font-medium ${mode === "pin" ? "bg-blue-600 text-white" : "text-slate-400"}`}>
            Quick PIN
          </button>
          <button type="button" onClick={() => setMode("recover")} className={`py-1.5 rounded font-medium ${mode === "recover" ? "bg-blue-600 text-white" : "text-slate-400"}`}>
            Recovery Key
          </button>
        </div>

        {error && <div className="p-2.5 rounded bg-red-950 border border-red-700 text-red-200 text-xs">{error}</div>}
        {status && <div className="p-2.5 rounded bg-emerald-950 border border-emerald-700 text-emerald-200 text-xs">{status}</div>}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="text-slate-300">Username</span>
            <input value={username} onChange={(e) => setUsername(e.target.value)} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" required />
          </label>

          {mode === "password" && (
            <label className="block space-y-1">
              <span className="text-slate-300">Password</span>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" required />
            </label>
          )}

          {mode === "pin" && (
            <label className="block space-y-1">
              <span className="text-slate-300">4–6 Digit Security PIN</span>
              <input type="password" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white tracking-widest text-center text-base font-mono" required />
            </label>
          )}

          {mode === "recover" && (
            <>
              <label className="block space-y-1">
                <span className="text-slate-300">24-Character Offline Recovery Key</span>
                <input value={recoveryKey} onChange={(e) => setRecoveryKey(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white font-mono" required />
              </label>
              <label className="block space-y-1">
                <span className="text-slate-300">New Password (min 8 chars)</span>
                <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white" required />
              </label>
            </>
          )}

          <button type="submit" className="w-full py-2.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center justify-center gap-2">
            {mode === "recover" ? <KeyRound className="w-4 h-4" /> : mode === "pin" ? <Lock className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
            {mode === "recover" ? "Reset Password Offline" : "Sign In"}
          </button>
        </form>
      </div>
    </div>
  );
};
