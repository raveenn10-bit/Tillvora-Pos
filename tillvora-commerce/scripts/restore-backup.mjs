// Turns a backup file into SQL for an EMPTY database that already has the migrations. It never touches a database itself.
// node scripts/restore-backup.mjs 2026-12-29.json.gz > restore.sql
import { readFileSync } from "node:fs"; import { gunzipSync } from "node:zlib";
const b = JSON.parse(gunzipSync(readFileSync(process.argv[2])).toString("utf8"));
if (b.format !== "tillvora-shop-backup-v1") throw new Error("Not a TILLVORA shop backup");
for (const [t, n] of Object.entries(b.counts)) if (b.tables[t].length !== n) throw new Error(`${t}: expected ${n} rows, found ${b.tables[t].length}`);
const v = (x) => (x === null || x === undefined ? "NULL" : typeof x === "number" ? String(x) : `'${String(x).replace(/'/g, "''")}'`);
const id = (x) => { if (!/^\w+$/.test(x)) throw new Error("Bad name"); return `"${x}"`; };
console.log("PRAGMA defer_foreign_keys = ON;\nDROP TRIGGER IF EXISTS audit_no_delete;");
for (const t of Object.keys(b.tables)) console.log(`DELETE FROM ${id(t)};`); // rows that the migrations put there
for (const [t, rows] of Object.entries(b.tables)) for (const r of rows) console.log(`INSERT INTO ${id(t)} (${Object.keys(r).map(id).join(",")}) VALUES (${Object.values(r).map(v).join(",")});`);
console.log("CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_logs BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;");
