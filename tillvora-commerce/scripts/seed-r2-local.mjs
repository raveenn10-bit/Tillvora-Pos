// Puts clearly labelled sample files into LOCAL storage and writes the matching rows. Never touches Cloudflare.
import { createHash } from "node:crypto"; import { execFileSync } from "node:child_process"; import { mkdirSync, writeFileSync } from "node:fs";
mkdirSync(".wrangler/seed", { recursive: true });
const files = [["installer", "TillvoraPOS-SAMPLE-not-an-installer.exe", "application/octet-stream", "MZ SAMPLE FILE FOR LOCAL TESTING. This is not an installer and does nothing.\n".repeat(400), "unsigned"], ["guide_en", "User-guide-SAMPLE.txt", "text/plain", "Sample guide for local testing.\n", "not_applicable"]];
let sql = "";
const wr = (...a) => execFileSync("npx", ["wrangler", "-c", "wrangler.local.jsonc", ...a], { stdio: ["ignore", "ignore", "inherit"] });
for (const [kind, name, type, body, sig] of files) {
  const path = `.wrangler/seed/${kind}`, key = `sample/1.1.0/${name}`; writeFileSync(path, body);
  wr("r2", "object", "put", `tillvora-releases/${key}`, "--file", path, "--local");
  sql += `INSERT OR IGNORE INTO release_artifacts VALUES ('art_sample_${kind}','rel_sample','${kind}','${name}','${key}','${type}',${Buffer.byteLength(body)},'${createHash("sha256").update(body).digest("hex")}','${sig}','sample');\n`;
}
writeFileSync(".wrangler/seed/a.sql", sql); wr("d1", "execute", "DB", "--local", "--file", ".wrangler/seed/a.sql", "-y");
console.log("Local sample files ready");
