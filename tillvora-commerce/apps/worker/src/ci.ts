/**
 * Lets the project's own release build put its files into private storage. There is no stored password: GitHub signs a
 * short statement about the running job, and only the release workflow on the main branch of this repository is accepted.
 * A build can only prepare a release. Selling it is the owner's decision in admin.
 */
import { Hono } from "hono";
import { z } from "zod";
import type { App } from "./auth";
import { audit, type Env, Fail, now, rid, store } from "./env";
import { unb64u } from "../../../packages/licensing";
type Row = Record<string, any>;
const REPO = "raveenn10-bit/Tillvora-Pos", WORKFLOW = `${REPO}/.github/workflows/release.yml@refs/heads/main`, ISS = "https://token.actions.githubusercontent.com";
export async function githubJob(e: Env, header: string | undefined, t = now()) {
  const no = () => new Fail(401, "CI", "Not the release build.");
  const m = header?.match(/^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/);
  if (!m) throw no();
  try {
    const h = JSON.parse(new TextDecoder().decode(unb64u(m[1]))), c = JSON.parse(new TextDecoder().decode(unb64u(m[2])));
    if (h.alg !== "RS256" || c.iss !== ISS || c.aud !== e.APP_URL || !(c.exp > t) || !(c.nbf <= t + 60) || c.repository !== REPO || c.ref !== "refs/heads/main" || c.workflow_ref !== WORKFLOW) throw no();
    const jwk = ((await (await fetch(`${ISS}/.well-known/jwks`)).json()) as { keys: (JsonWebKey & { kid: string })[] }).keys.find((k) => k.kid === h.kid);
    if (!jwk) throw no();
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    if (!(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, unb64u(m[3]), new TextEncoder().encode(`${m[1]}.${m[2]}`)))) throw no();
    return { sha: String(c.sha ?? ""), run: String(c.run_id ?? "") };
  } catch { throw no(); }
}
export const FILES: Record<string, [RegExp, string, string]> = {
  installer: [/^TILLVORA-POS-Setup[\w.-]*\.exe$/, "application/vnd.microsoft.portable-executable", "4d5a"], package: [/^[\w.-]+\.zip$/, "application/zip", "504b0304"],
  ...Object.fromEntries(["guide_en", "guide_si", "guide_install", "guide_license", "guide_printer", "guide_backup"].map((k) => [k, [/^[\w.-]+\.pdf$/, "application/pdf", "25504446"]])),
};
const KEY = /^releases\/(sandbox|stable)\/\d+\.\d+\.\d+\/[\w]+\/[\w.-]+$/;
export const ci = new Hono<App>();
ci.use("*", async (c, next) => { await githubJob(c.env, c.req.header("Authorization")); await next(); });
const body = async <T extends z.ZodType>(c: any, s: T): Promise<z.infer<T>> => { const r = s.safeParse(await c.req.json().catch(() => null)); if (!r.success) throw new Fail(400, "INVALID", "Check the request."); return r.data; };
ci.post("/release", async (c) => {
  const b = await body(c, z.object({ version: z.string().regex(/^\d+\.\d+\.\d+$/), channel: z.enum(["sandbox", "stable"]), notes: z.string().max(5000), requirements: z.string().max(1000) })), db = c.env.DB;
  const old = await db.prepare("SELECT id, state FROM releases WHERE version = ? AND channel = ? AND platform = 'windows-x64'").bind(b.version, b.channel).first<Row>();
  if (old && ["published", "withdrawn"].includes(old.state) && b.channel === "stable") throw new Fail(409, "PUBLISHED", "This version was already published. Raise the version number.");
  if (old) {
    const used = await db.prepare("SELECT 1 FROM download_grants g JOIN release_artifacts a ON a.id = g.artifact_id WHERE a.release_id = ?").bind(old.id).first();
    await db.batch([...(used ? [db.prepare("DELETE FROM download_grants WHERE artifact_id IN (SELECT id FROM release_artifacts WHERE release_id = ?)").bind(old.id)] : []), db.prepare("DELETE FROM release_artifacts WHERE release_id = ?").bind(old.id), db.prepare("UPDATE releases SET state = 'draft', notes = ?, requirements = ? WHERE id = ?").bind(b.notes, b.requirements, old.id)]);
    return c.json({ id: old.id });
  }
  const id = rid("rel");
  await db.batch([db.prepare("INSERT INTO releases (id, version, channel, major, notes, requirements, created_at) VALUES (?,?,?,?,?,?,?)").bind(id, b.version, b.channel, Number(b.version.split(".")[0]), b.notes, b.requirements, now()), db.prepare("INSERT INTO release_entitlements SELECT ?, id FROM editions").bind(id), audit(c.env, "release-build", "release_created", `${b.version} ${b.channel}`)]);
  return c.json({ id });
});
ci.post("/upload", async (c) => {
  const b = await body(c, z.object({ release: z.string(), kind: z.string(), filename: z.string().max(120) })), rule = FILES[b.kind];
  const r = await c.env.DB.prepare("SELECT version, channel FROM releases WHERE id = ? AND state = 'draft'").bind(b.release).first<Row>();
  if (!r || !rule?.[0].test(b.filename)) throw new Fail(400, "INVALID", "Check the release and file name.");
  const key = `releases/${r.channel}/${r.version}/${rid("f")}/${b.filename}`, u = await store(c.env).createMultipartUpload(key, { httpMetadata: { contentType: rule[1] } });
  return c.json({ key, upload: u.uploadId });
});
ci.put("/part", async (c) => {
  const key = c.req.query("key") ?? "", n = Number(c.req.query("n"));
  if (!KEY.test(key) || !(n >= 1 && n <= 100) || !c.req.raw.body) throw new Fail(400, "INVALID", "Check the request.");
  return c.json(await store(c.env).resumeMultipartUpload(key, c.req.query("upload") ?? "").uploadPart(n, c.req.raw.body));
});
ci.post("/complete", async (c) => {
  const b = await body(c, z.object({ release: z.string(), kind: z.string(), filename: z.string(), key: z.string().regex(KEY), upload: z.string(), parts: z.array(z.object({ partNumber: z.number().int(), etag: z.string() })).min(1), size: z.number().int().positive(), sha256: z.string().regex(/^[0-9a-f]{64}$/), signed: z.boolean(), scan: z.string().max(200) })), rule = FILES[b.kind], r2 = store(c.env);
  if (!rule?.[0].test(b.filename) || !b.key.endsWith(`/${b.filename}`)) throw new Fail(400, "INVALID", "Check the file name.");
  const o = await r2.resumeMultipartUpload(b.key, b.upload).complete(b.parts), g = await r2.get(b.key, { range: { offset: 0, length: 4 } });
  const head = g ? [...new Uint8Array(await g.arrayBuffer())].map((x) => x.toString(16).padStart(2, "0")).join("") : "";
  if (o.size !== b.size || !head.startsWith(rule[2])) { await r2.delete(b.key); throw new Fail(400, "FILE", "The stored file is not the one that was sent."); }
  await c.env.DB.batch([c.env.DB.prepare("DELETE FROM release_artifacts WHERE release_id = ? AND kind = ?").bind(b.release, b.kind), c.env.DB.prepare("INSERT INTO release_artifacts VALUES (?,?,?,?,?,?,?,?,?,?)").bind(rid("art"), b.release, b.kind, b.filename, b.key, rule[1], b.size, b.sha256, b.kind === "installer" ? (b.signed ? "signed" : "unsigned") : "not_applicable", b.scan)]);
  return c.json({ ok: true });
});
/** The build reads the stored file back and compares it before the release is marked as checked. */
ci.get("/file", async (c) => { const key = c.req.query("key") ?? "", o = KEY.test(key) ? await store(c.env).get(key) : null; if (!o) throw new Fail(404, "NOT_FOUND", "Not found."); return c.body(o.body, 200, { "Content-Type": "application/octet-stream", "Content-Length": String(o.size) }); });
ci.post("/done", async (c) => {
  const b = await body(c, z.object({ release: z.string() })), db = c.env.DB, r = await db.prepare("SELECT channel, version FROM releases WHERE id = ? AND state = 'draft' AND EXISTS (SELECT 1 FROM release_artifacts WHERE release_id = releases.id AND kind = 'installer')").bind(b.release).first<Row>();
  if (!r) throw new Fail(409, "STATE", "The release has no installer.");
  const state = r.channel === "sandbox" ? "published" : "verified"; // the build for sale waits for the owner
  await db.batch([db.prepare("UPDATE releases SET state = ?1, released_at = CASE WHEN ?1 = 'published' THEN ?2 ELSE released_at END WHERE id = ?3").bind(state, now(), b.release), audit(c.env, "release-build", `release_${state}`, `${r.version} ${r.channel}`)]);
  return c.json({ state });
});
