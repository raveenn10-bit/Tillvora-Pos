/** Licence envelopes. The contract is shared/license-spec/README.md; the desktop verifies the same bytes in Rust. */
import { ActivationRequest, Envelope } from "../contracts";
export const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const enc = new TextEncoder();

/** RFC 8785 for objects with ASCII keys, strings, safe integers, booleans, null and arrays. */
export function canonical(v: unknown): string {
  if (typeof v === "number" && !Number.isSafeInteger(v)) throw new Error("only safe integers are allowed");
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => { if (!/^[\x20-\x7e]*$/.test(k)) throw new Error("only ASCII keys are allowed"); return `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`; }).join(",")}}`;
  if (v === undefined || typeof v === "function") throw new Error("unsupported value");
  return JSON.stringify(v);
}
const PKCS8 = Uint8Array.from([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20]);
export async function signLicense(payload: object, seedB64u: string, keyId: string): Promise<Envelope> {
  const seed = unb64u(seedB64u);
  if (seed.length !== 32) throw new Error("the signing key is not configured correctly");
  const der = new Uint8Array(48); der.set(PKCS8); der.set(seed, 16);
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "Ed25519" }, false, ["sign"]);
  const body = enc.encode(canonical(payload));
  return { format: "tillvora-license-v1", key_id: keyId, payload: b64u(body), signature: b64u(await crypto.subtle.sign({ name: "Ed25519" }, key, body)) };
}
async function verifyWith(e: Envelope, publicKey: string): Promise<Record<string, unknown> | null> {
  try {
    const key = await crypto.subtle.importKey("raw", unb64u(publicKey), { name: "Ed25519" }, false, ["verify"]);
    const body = unb64u(e.payload);
    if (!(await crypto.subtle.verify({ name: "Ed25519" }, key, unb64u(e.signature), body))) return null;
    const text = new TextDecoder("utf-8", { fatal: true }).decode(body), v = JSON.parse(text);
    return canonical(v) === text ? v : null;
  } catch { return null; }
}
export const openLicense = (e: Envelope, keyId: string, publicKey: string) => (e.format === "tillvora-license-v1" && e.key_id === keyId ? verifyWith(e, publicKey) : Promise.resolve(null));
/** A request is signed by the device's own key, which proves the sender holds it. */
export async function openRequest(input: unknown): Promise<(ReqData & { binding: string }) | null> {
  const e = Envelope.safeParse(input);
  if (!e.success || e.data.format !== "tillvora-activation-request-v1") return null;
  let claimed: unknown;
  try { claimed = JSON.parse(new TextDecoder().decode(unb64u(e.data.payload))); } catch { return null; }
  const r = ActivationRequest.safeParse(claimed);
  if (!r.success || !(await verifyWith(e.data, r.data.device_public_key))) return null;
  const h = await crypto.subtle.digest("SHA-256", enc.encode(`${r.data.installation_id}|${r.data.device_public_key}`));
  return { ...r.data, binding: [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("") };
}
export type ReqData = import("zod").infer<typeof ActivationRequest>;
