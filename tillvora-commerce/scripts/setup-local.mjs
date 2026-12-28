// Creates .dev.vars for local work: random secrets, the public test signing key, and the built-in payment stand-in.
import { existsSync, readFileSync, writeFileSync } from "node:fs"; import { randomBytes } from "node:crypto";
if (existsSync(".dev.vars")) { console.log(".dev.vars exists, left as it is"); process.exit(0); }
const v = JSON.parse(readFileSync("../shared/license-spec/test-vectors.json", "utf8"));
writeFileSync(".dev.vars", `APP_URL=http://localhost:8787\nPAYMENTS_MODE=fixture\nLICENSE_KEY_ID=${v.key_id}\nLICENSE_PUBLIC_KEY=${v.public_key}\nLICENSE_SIGNING_PRIVATE_KEY=${v.private_seed}\nSESSION_SECRET=${randomBytes(32).toString("hex")}\n`, { mode: 0o600 });
console.log(".dev.vars written for local use only");
