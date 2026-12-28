// Adds a large file to a DRAFT release: npm run release:upload -- <version> <kind> <file>
// Needs `npx wrangler login`. Create the draft in admin first. Add --local to try it on the local copy.
import { createHash, randomBytes } from "node:crypto"; import { execFileSync } from "node:child_process"; import { createReadStream, statSync } from "node:fs"; import { basename } from "node:path";
const local = process.argv.includes("--local"), [version, kind, file] = process.argv.slice(2).filter((x) => x !== "--local");
const die = (m) => { console.error(m); process.exit(1); };
const rule = { installer: [/^TillvoraPOS-Setup-v[\d.]+\.exe$/, "application/vnd.microsoft.portable-executable"], package: [/^[\w.-]+\.zip$/, "application/zip"] }[kind];
if (!/^\d+\.\d+\.\d+$/.test(version ?? "") || !rule || !file) die("Usage: npm run release:upload -- 1.1.0 installer|package path/to/file");
const name = basename(file), size = statSync(file).size;
if (!rule[0].test(name)) die(`The file name ${name} is not right for ${kind}.`);
if (size > 300_000_000) die("The file is over 300 MB.");
const cfg = local ? ["-c", "wrangler.local.jsonc"] : [], where = local ? "--local" : "--remote";
const wr = (...a) => execFileSync("npx", ["wrangler", ...cfg, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], shell: false });
const sql = (q) => JSON.parse(wr("d1", "execute", "DB", where, "--json", "--command", q))[0].results;
const rel = sql(`SELECT id FROM releases WHERE version = '${version}' AND state = 'draft'`)[0];
if (!rel) die(`There is no draft release ${version}.`);
if (sql(`SELECT 1 FROM release_artifacts WHERE release_id = '${rel.id}' AND kind = '${kind}'`)[0]) die(`This draft already has a file for ${kind}.`);
const h = createHash("sha256"); for await (const c of createReadStream(file)) h.update(c);
const sha = h.digest("hex"), key = `releases/${version}/${randomBytes(12).toString("hex")}/${name}`;
wr("r2", "object", "put", `tillvora-releases/${key}`, "--file", file, "--content-type", rule[1], where);
sql(`INSERT INTO release_artifacts (id, release_id, kind, filename, r2_key, content_type, size, sha256) VALUES ('art_${randomBytes(9).toString("hex")}', '${rel.id}', '${kind}', '${name}', '${key}', '${rule[1]}', ${size}, '${sha}')`);
sql(`INSERT INTO audit_logs (actor, action, target, created_at) VALUES ('release-script', 'artifact_uploaded', '${rel.id}', unixepoch())`);
console.log(`Uploaded ${name}, ${size} bytes\nSHA-256 ${sha}\nNow mark the release as checked in admin.`);
