import { useCallback, useEffect, useState } from "react";
export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  let r: Response;
  try { r = await fetch(path, { method, headers: body === undefined ? {} : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body), credentials: "same-origin" }); } catch { throw new Error("No connection. Check the internet and try again."); }
  const j: any = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(j?.error?.message ?? "Something went wrong. Try again."), { status: r.status, code: j?.error?.code });
  return j as T;
}
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState<string | null>(null), [status, setStatus] = useState(0);
  const reload = useCallback(() => (path ? api<T>("GET", path).then((d) => { setData(d); setError(null); }, (e) => { setError(e.message); setStatus(e.status ?? 0); }) : Promise.resolve()), [path]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, error, status, reload };
}
export const money = (c: number) => `${Math.floor(c / 100).toLocaleString("en-US")}.${String(c % 100).padStart(2, "0")}`;
export const date = (s: number) => new Date(s * 1000).toLocaleDateString("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "short", year: "numeric" });
export function saveFile(name: string, text: string) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "application/json" })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
