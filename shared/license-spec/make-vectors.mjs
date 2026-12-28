// Regenerates test-vectors.json. The seed below is public test data and must never sign a real licence.
import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import { writeFileSync } from "node:fs";
const seed = Buffer.from("TILLVORA-PUBLIC-TEST-VECTOR-SEED"); // 32 bytes
const key = createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]), format: "der", type: "pkcs8" });
const pub = createPublicKey(key).export({ format: "der", type: "spki" }).subarray(-32).toString("base64url");
export const canonical = (v) => Array.isArray(v) ? `[${v.map(canonical).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}` : JSON.stringify(v);
const env = (text, key_id = "vector-1") => ({ format: "tillvora-license-v1", key_id, payload: Buffer.from(text).toString("base64url"), signature: sign(null, Buffer.from(text), key).toString("base64url") });
const lic = { type: "license", schema_version: 1, product_id: "tillvora-pos", license_id: "lic_vector", activation_id: "act_vector", edition: "professional", features: ["multi_user", "සිංහල"], max_major_version: 1, updates_until: null, issued_at: 1798416000, device_binding: "ab".repeat(32), environment: "test" };
const good = env(canonical(lic));
const flip = (s) => (s[5] === "A" ? s.slice(0, 5) + "B" + s.slice(6) : s.slice(0, 5) + "A" + s.slice(6));
writeFileSync(new URL("./test-vectors.json", import.meta.url), JSON.stringify({
  note: "Public test data. Verified by the Rust desktop engine and the TypeScript Worker.", key_id: "vector-1", public_key: pub, private_seed: seed.toString("base64url"),
  canonical: [{ value: { b: 1, a: [true, null, "x\"\n"], "10": -5 }, text: canonical({ b: 1, a: [true, null, "x\"\n"], "10": -5 }) }, { value: { si: "ශ්‍රී ලංකා", u: "\u0001é" }, text: canonical({ si: "ශ්‍රී ලංකා", u: "\u0001é" }) }],
  license: lic,
  envelopes: [
    { name: "valid", valid: true, envelope: good },
    { name: "changed payload", valid: false, envelope: { ...good, payload: flip(good.payload) } },
    { name: "changed signature", valid: false, envelope: { ...good, signature: flip(good.signature) } },
    { name: "unknown key", valid: false, envelope: { ...good, key_id: "vector-2" } },
    { name: "wrong format", valid: false, envelope: { ...good, format: "tillvora-license-v0" } },
    { name: "signed but not canonical", valid: false, envelope: env(JSON.stringify(lic)) },
  ],
}, null, 2) + "\n");
