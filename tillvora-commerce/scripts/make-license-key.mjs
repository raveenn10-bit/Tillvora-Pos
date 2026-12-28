// Makes a licence signing key pair. Run it on an offline computer for the real one, and keep the private key out of
// chat, email, git and the desktop build.   npm run keys:make -- live-2027-a
import { generateKeyPairSync } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
const id = process.argv[2];
if (!id || !/^[a-z0-9-]{3,40}$/.test(id)) { console.error("Give the key a name, for example: live-2027-a"); process.exit(1); }
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const pub = publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("base64url"), seed = privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32).toString("base64url");
const file = `${id}.private-key.txt`;
if (existsSync(file)) { console.error(`${file} already exists. Nothing was changed.`); process.exit(1); }
writeFileSync(file, seed + "\n", { mode: 0o600 });
console.log(`Private key saved to ${file}. Back it up offline, then store it with:\n  npx wrangler secret put LICENSE_SIGNING_PRIVATE_KEY < ${file}\n\nNot secret:\n  wrangler.jsonc   LICENSE_KEY_ID = "${id}"   LICENSE_PUBLIC_KEY = "${pub}"\n  desktop build    TILLVORA_LICENSE_PUBLIC_KEYS = "${id}:${pub}"`);
