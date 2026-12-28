import React, { useEffect, useRef, useState } from "react";
import { api, money, saveFile, useApi } from "./api";
import type { Cat } from "./site";

const q = (k: string) => (typeof location === "undefined" ? null : new URLSearchParams(location.search).get(k));
export const Now: React.FC<{ at: number }> = ({ at }) => <ol className="now" aria-label="Steps">{["Your details", "Pay on Payments.lk", "Download and activate"].map((t, i) => <li key={t} className={i < at ? "ok" : ""} aria-current={i === at ? "step" : undefined}>{t}</li>)}</ol>;
export const Checkout: React.FC = () => {
  const { data, error } = useApi<Cat>("/api/catalog");
  const [f, setF] = useState({ edition: "standard", quantity: 1, coupon: "", name: "", email: "", phone: "", company: "", accept: false });
  const [quote, setQuote] = useState<{ subtotal: number; discount: number; tax: number; total: number } | null>(null);
  const [code, setCode] = useState(""), [codeErr, setCodeErr] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const id = useRef<string>("");
  useEffect(() => { id.current = crypto.randomUUID(); const e = q("edition"); if (e) setF((x) => ({ ...x, edition: e })); }, []);
  useEffect(() => { if (!data) return; let on = true; api("POST", "/api/quote", { edition: f.edition, quantity: f.quantity, ...(f.coupon ? { coupon: f.coupon } : {}) }).then((r) => { if (on) { setQuote(r); } }, (e) => { if (!on) return; if (e.code === "COUPON") { setCodeErr(e.message); setF((x) => ({ ...x, coupon: "" })); } else setErr(e.message); }); return () => { on = false; }; }, [data, f.edition, f.quantity, f.coupon]);
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try { const r = await api("POST", "/api/checkout", { edition: f.edition, quantity: f.quantity, ...(f.coupon ? { coupon: f.coupon } : {}), name: f.name, email: f.email, ...(f.phone ? { phone: f.phone } : {}), ...(f.company ? { company: f.company } : {}), locale: document.referrer.includes("/si") ? "si" : "en", clientRequestId: id.current, acceptTerms: true }); location.assign(r.url); } catch (x) { setErr((x as Error).message); id.current = crypto.randomUUID(); setBusy(false); }
  };
  const T = (k: "name" | "email" | "phone" | "company", label: string, p: React.InputHTMLAttributes<HTMLInputElement> = {}) => <label className="field"><span>{label}</span><input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...p} /></label>;
  return <section className="wrap sec top"><h1>Checkout</h1><Now at={0} />{!data && !error && <p role="status">Loading the packages</p>}
    {data && !data.purchasable && <p className="note">Sales are not open yet.</p>}{error && <p className="note bad" role="alert">{error}</p>}
    {data?.purchasable && <form className="pay" onSubmit={go}><div>
      {err && <p className="note bad" role="alert">{err}</p>}
      <fieldset><legend>Edition</legend>{data.editions.map((e) => <label className="pick" key={e.id}><input type="radio" name="edition" checked={f.edition === e.id} onChange={() => setF({ ...f, edition: e.id })} /><span><b>{e.name}</b><small>{e.summary}</small></span><span>{money(e.amount_cents)}</span></label>)}</fieldset>
      <label className="field"><span>Licences (one for each computer)</span><input type="number" min={1} max={10} required value={f.quantity} onChange={(e) => setF({ ...f, quantity: Math.min(10, Math.max(1, Number(e.target.value) || 1)) })} /></label>
      {T("name", "Your name", { required: true, minLength: 2, autoComplete: "name" })}{T("email", "Email", { required: true, type: "email", autoComplete: "email" })}<p className="small">Your receipt and sign-in link go to this address. Check the spelling.</p>{T("phone", "Phone (optional)", { type: "tel", autoComplete: "tel" })}{T("company", "Shop name (optional)", { autoComplete: "organization" })}
    </div><aside className="receipt sum"><h2>Your order</h2><hr />{quote && <><p className="r"><span>{data.editions.find((e) => e.id === f.edition)?.name} x {f.quantity}</span><span>{money(quote.subtotal)}</span></p>{quote.discount > 0 && <p className="r"><span>Discount {f.coupon}</span><span>−{money(quote.discount)}</span></p>}{quote.tax > 0 && <p className="r"><span>Tax</span><span>{money(quote.tax)}</span></p>}<hr /><p className="r big"><b>LKR</b><b data-testid="total">{money(quote.total)}</b></p></>}
      <label className="field"><span>Discount code</span><span className="join"><input value={code} onChange={(e) => setCode(e.target.value)} /><button type="button" className="btn alt" onClick={() => { setCodeErr(null); setF({ ...f, coupon: code.trim().toUpperCase() }); }}>Apply</button></span></label>{codeErr && <p role="alert" className="small bad-t">{codeErr}</p>}
      <label className="tick"><input type="checkbox" required checked={f.accept} onChange={(e) => setF({ ...f, accept: e.target.checked })} /><span>I have read and accept the <a href="/terms" target="_blank">terms</a>, <a href="/license-agreement" target="_blank">licence agreement</a>, <a href="/refund-policy" target="_blank">refund policy</a>, <a href="/privacy" target="_blank">privacy policy</a> and the <a href="/delivery-policy" target="_blank">delivery</a>, <a href="/support-policy" target="_blank">support</a>, <a href="/update-policy" target="_blank">update</a>, <a href="/activation-policy" target="_blank">activation</a> and <a href="/backup-policy" target="_blank">backup</a> policies.</span></label>
      <button className="btn" disabled={busy || !quote}>{busy ? "Opening the payment page" : "Pay by card"}</button><p className="small">{data.test ? "Test shop: no real payment is taken." : "You enter your card on the Payments.lk page. We never see the number."}</p></aside></form>}</section>;
};

export interface Lic { license_id: string; entitlement_id: string; edition: string; state: string; license_state: string; max_devices: number; environment: string; updates_until: number | null; support_until: number | null }
export interface FileRow { id: string; kind: string; filename: string; size: number; version: string; is_sample: number }
const KIND: Record<string, string> = { installer: "Windows installer", package: "Installer and guides (ZIP)", guide_en: "User guide, English", guide_si: "User guide, Sinhala", guide_install: "Installation guide", guide_license: "Licence activation guide", guide_printer: "Printer setup guide", guide_backup: "Backup and restore guide" };
export const Files: React.FC<{ files: FileRow[]; entitlement: string }> = ({ files, entitlement }) => {
  const [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState<string | null>(null);
  return <>{err && <p className="note bad" role="alert">{err}</p>}{!files.length && <p>No files are published yet.</p>}<ul className="files">{files.map((f) => <li key={f.id}><span><b>{KIND[f.kind]}</b><small>{f.filename}, {f.size > 1e6 ? `${(f.size / 1048576).toFixed(1)} MB` : `${Math.ceil(f.size / 1024)} KB`}{f.is_sample ? " (sample file for testing)" : ""}</small></span><button className="btn alt" disabled={busy === f.id} onClick={() => { setBusy(f.id); setErr(null); api("POST", "/api/download-grants", { entitlement_id: entitlement, artifact_id: f.id }).then((r) => location.assign(r.url), (e) => setErr(e.message)).finally(() => setBusy(null)); }}>Download</button></li>)}</ul><p className="small">If a download stops, press Download again. Paid on your phone? Open your account on the shop computer and download there.</p></>;
};
export const Activate: React.FC<{ l: Lic; onDone?: () => void }> = ({ l, onDone }) => {
  const [code, setCode] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [ok, setOk] = useState(false);
  if (l.state !== "active" || l.license_state !== "active") return <p className="note">New activations are closed for this licence.</p>;
  return <div className="act">{err && <p className="note bad" role="alert">{err}</p>}
    <h3>With internet on the shop computer</h3><p>In TILLVORA POS open Settings, then Licence, and enter this code.</p>{code ? <p className="code" data-testid="code">{code}</p> : <button className="btn" onClick={() => api("POST", `/api/licenses/${l.license_id}/activation-code`, {}).then((r) => { setCode(r.code); setErr(null); }, (e) => setErr(e.message))}>Show activation code</button>}
    <h3>Without internet</h3><p>Save the request file in Settings, then Licence. Choose it here and take the licence file back.</p><label className="btn alt">Choose request file<input className="sr" type="file" accept=".tillvora-request,application/json" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; setErr(null); setOk(false); try { const request = JSON.parse(await f.text()); const lic = await api("POST", "/api/activation/request", { license_id: l.license_id, request }); saveFile("license.tillvora", JSON.stringify(lic, null, 2)); setOk(true); onDone?.(); } catch (x) { setErr(x instanceof SyntaxError ? "This is not an activation request file." : (x as Error).message); } }} /></label>{ok && <p className="note ok" role="status">Licence file saved. Open it on the shop computer.</p>}</div>;
};

/** The provider's address-bar values are ignored. This page asks our server, and our server asks the provider. */
export const OrderPage: React.FC = () => {
  const [id, setId] = useState<string | null>(null), [n, setN] = useState(0), [err, setErr] = useState<string | null>(null);
  const { data: o, error, reload } = useApi<any>(id ? `/api/orders/${id}/status` : null);
  useEffect(() => setId(q("order")), []);
  useEffect(() => { if (!o || o.payment_state === "paid" || n > 20) return; const h = setTimeout(async () => { await api("POST", `/api/orders/${id}/reconcile`, {}).catch(() => {}); await reload(); setN(n + 1); }, n === 0 ? 50 : 3000); return () => clearTimeout(h); }, [o, n, id, reload]);
  if (error) return <section className="wrap sec top narrow"><h1>Your order</h1><p className="note bad" role="alert">{error}</p><a className="btn" href="/account">Sign in</a></section>;
  if (!o) return <section className="wrap sec top narrow"><h1>Your order</h1><p>Checking</p></section>;
  const again = () => api("POST", `/api/orders/${id}/pay`, {}).then((r) => location.assign(r.url), (e) => setErr(e.message));
  if (o.payment_state !== "paid") return <section className="wrap sec top narrow"><Now at={1} /><h1>{{ pending: "Waiting for the payment to be confirmed", failed: "The payment did not go through", expired: "The payment page expired", cancelled: "The payment was cancelled" }[o.payment_state as string]}</h1>{err && <p className="note bad" role="alert">{err}</p>}<p role="status">{o.payment_state === "pending" ? (n > 20 ? "This is taking longer than usual. We keep checking and will email you when it is confirmed. Do not pay again if your bank shows the payment." : "This usually takes a few seconds.") : "You have not been charged for this attempt, as far as the payment provider has told us."}</p><button className="btn" onClick={again}>{o.payment_state === "pending" ? "Open the payment page again" : "Try again"}</button><p className="small">Order {o.id}</p></section>;
  return <section className="wrap sec top narrow"><Now at={2} /><h1>Payment received</h1>{o.test && <p className="note">Test order. No money was paid.</p>}<p className="lead">TILLVORA POS {o.item}, LKR {money(o.total_cents)}. A sign-in link for later goes to {o.email}.</p>{o.refund_state !== "none" && <p className="note">Refunded: {o.refund_state}.</p>}
    <h2>1. Download</h2><Files files={o.files} entitlement={o.licenses[0]?.entitlement_id} /><h2>2. Activate</h2>{o.licenses.map((l: Lic, i: number) => <div key={l.license_id}>{o.licenses.length > 1 && <h3>Licence {i + 1}</h3>}<Activate l={l} /></div>)}<p><a href={`/api/receipts/${o.receipt}`} target="_blank" rel="noopener">Open the receipt</a> to print it or save it as PDF.</p></section>;
};
