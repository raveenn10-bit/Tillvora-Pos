// Runs only inside the release workflow. GitHub proves which workflow is calling, so no password is stored anywhere.
import { createHash } from "node:crypto"; import { createReadStream, readFileSync, statSync, writeFileSync } from "node:fs"; import { open } from "node:fs/promises"; import { basename, join } from "node:path";
const [channel, dir, scan, signed] = process.argv.slice(2), api = "https://tillvora.harsh-apex.workers.dev/api/ci", aud = "https://pos.harshapex.com.lk", rel = JSON.parse(readFileSync("release/RELEASE.json", "utf8"));
const token = async () => (await (await fetch(`${process.env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=${encodeURIComponent(aud)}`, { headers: { Authorization: `Bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` } })).json()).value;
async function call(method, path, body, raw = false) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(`${api}/${path}`, { method, headers: { Authorization: `Bearer ${await token()}`, ...(raw || !body ? {} : { "Content-Type": "application/json" }) }, body: body && !raw ? JSON.stringify(body) : body });
      if (r.ok) return r;
      const t = `${method} ${path.split("?")[0]}: ${r.status} ${(await r.text()).slice(0, 200)}`;
      if (r.status < 500 || i > 3) throw Object.assign(new Error(t), { final: true });
    } catch (e) { if (e.final || i > 3) throw e; }
    await new Promise((x) => setTimeout(x, 3000 * i));
  }
}
const sha = async (s) => { const h = createHash("sha256"); for await (const c of s) h.update(c); return h.digest("hex"); };
const FILES = { installer: "TILLVORA-POS-Setup.exe", package: "TILLVORA-POS-Complete.zip", guide_en: "TILLVORA-User-Guide-English.pdf", guide_si: "TILLVORA-User-Guide-Sinhala.pdf", guide_install: "TILLVORA-Installation-Guide.pdf", guide_license: "TILLVORA-License-Activation-Guide.pdf", guide_printer: "TILLVORA-Printer-Guide.pdf", guide_backup: "TILLVORA-Backup-Guide.pdf" };
const { id } = await (await call("POST", "release", { version: rel.version, channel, notes: rel.notes, requirements: rel.requirements })).json(), out = [];
for (const [kind, name] of Object.entries(FILES)) {
  const path = join(dir, name), size = statSync(path).size, sha256 = await sha(createReadStream(path)), f = { release: id, kind, filename: basename(name) }, u = await (await call("POST", "upload", f)).json(), parts = [], fh = await open(path), step = 50 * 1024 * 1024, q = (n) => `part?key=${encodeURIComponent(u.key)}&upload=${encodeURIComponent(u.upload)}&n=${n}`;
  for (let at = 0, n = 1; at < size; at += step, n++) { const b = Buffer.alloc(Math.min(step, size - at)); await fh.read(b, 0, b.length, at); parts.push(await (await call("PUT", q(n), b, true)).json()); }
  await fh.close();
  await call("POST", "complete", { ...f, ...u, parts, size, sha256, signed: signed === "true", scan });
  const back = await sha((await call("GET", `file?key=${encodeURIComponent(u.key)}`)).body);
  if (back !== sha256) throw new Error(`${name}: the stored file is different`);
  out.push({ name, size, sha256 }); console.log(`${name}  ${size}  ${sha256}  stored and read back`);
}
console.log((await (await call("POST", "done", { release: id })).json()).state);
writeFileSync(join(dir, `uploaded-${channel}.json`), JSON.stringify({ version: rel.version, channel, scan, signed: signed === "true", files: out }, null, 1));
console.log(`::notice title=Release ${channel}::${out.map((x) => `${x.name} ${x.size} ${x.sha256}`).join(" | ")} | scan: ${scan} | signed: ${signed}`);
