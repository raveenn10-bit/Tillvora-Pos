import { audit, type Env, log, now } from "./env";
type Row = Record<string, unknown>;
/** Short-lived or secret rows are left out: a copy must not hold a working sign-in, link or download. */
const SKIP = new Set(["sessions", "email_verification_tokens", "rate_limits", "download_grants", "activation_codes", "admin_passwords", "admin_devices", "push_subscriptions", "push_state", "d1_migrations"]);
const KEEP_DAYS = 30, PAGE = 500;

/** One file with every row, gzipped, in the private bucket. Keeps the last 30 days. */
export async function backup(e: Env, t = now()): Promise<{ key: string; rows: number } | null> {
  if (!e.RELEASES) return null;
  const names = (await e.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' AND name NOT LIKE '_cf%' ORDER BY name").all<{ name: string }>()).results.map((x) => x.name).filter((x) => !SKIP.has(x) && /^\w+$/.test(x));
  const tables: Record<string, Row[]> = {}, counts: Record<string, number> = {};
  for (const n of names) {
    const all: Row[] = [];
    for (;;) { const r = (await e.DB.prepare(`SELECT * FROM "${n}" ORDER BY rowid LIMIT ?1 OFFSET ?2`).bind(PAGE, all.length).all<Row>()).results; all.push(...r); if (r.length < PAGE) break; }
    tables[n] = n === "email_outbox" ? all.filter((x) => x.template !== "magic_link") : all; counts[n] = tables[n].length;
  }
  const rows = Object.values(counts).reduce((a, b) => a + b, 0);
  const gz = await new Response(new Blob([JSON.stringify({ format: "tillvora-shop-backup-v1", created_at: t, counts, tables })]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
  const key = `backups/${new Date(t * 1000).toISOString().slice(0, 10)}.json.gz`;
  await e.RELEASES.put(key, gz, { httpMetadata: { contentType: "application/gzip" }, customMetadata: { rows: String(rows) } });
  const old = new Date((t - KEEP_DAYS * 86400) * 1000).toISOString().slice(0, 10);
  const gone = (await e.RELEASES.list({ prefix: "backups/" })).objects.map((o) => o.key).filter((k) => /^backups\/\d{4}-\d\d-\d\d\.json\.gz$/.test(k) && k.slice(8, 18) < old);
  if (gone.length) await e.RELEASES.delete(gone);
  await audit(e, "timer", "backup_made", key, { data: { rows } }).run();
  log("backup", { key, rows });
  return { key, rows };
}
/** Once a day, on the first timer run after 02:00 in Sri Lanka. */
export async function dailyBackup(e: Env, t = now()) {
  const local = new Date((t + 19_800) * 1000); if (local.getUTCHours() < 2) return null;
  const key = `backups/${new Date(t * 1000).toISOString().slice(0, 10)}.json.gz`;
  return e.RELEASES && !(await e.RELEASES.head(key)) ? backup(e, t) : null;
}
