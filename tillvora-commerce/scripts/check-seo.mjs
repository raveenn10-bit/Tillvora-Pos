// Reads the built pages as a search engine would. Stops the build when something that hurts search is wrong.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"; import { join } from "node:path";
const SITE = "https://pos.harshapex.com.lk", D = "dist", bad = [], txt = (f) => readFileSync(join(D, f), "utf8"), un = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&amp;/g, "&");
const files = readdirSync(D, { recursive: true }).filter((f) => f.endsWith(".html")), url = (f) => `/${f.replace(/\\/g, "/").slice(0, -5)}`.replace(/^\/index$/, "/");
const pages = new Map(files.map((f) => { const h = txt(f), one = (r) => h.match(r)?.[1]; return [url(f), { h, idx: !h.includes('content="noindex"'), t: un(one(/<title>(.*?)<\/title>/) ?? ""), d: un(one(/<meta name="description" content="(.*?)"/) ?? ""), can: one(/rel="canonical" href="(.*?)"/), lang: one(/<html lang="(.*?)"/), alt: Object.fromEntries([...h.matchAll(/hreflang="(.*?)" href="(.*?)"/g)].map((m) => [m[1], m[2]])) }]; }));
const say = (p, m) => bad.push(`${p}: ${m}`), seenT = new Map(), seenD = new Map(), map = [...txt("sitemap.xml").matchAll(/<url><loc>(.*?)<\/loc>/g)].map((m) => m[1].replace(SITE, "") || "/");
for (const [p, x] of pages) {
  if (!x.idx) { if (map.includes(p)) say(p, "is hidden from search but in the sitemap"); continue; }
  const vis = x.h.replace(/<(script|style)[\s\S]*?<\/\1>/g, "");
  if (!map.includes(p)) say(p, "is missing from the sitemap");
  if (x.t.length < 15 || x.t.length > 75) say(p, `title has ${x.t.length} letters`);
  if (x.d.length < 50 || x.d.length > 200) say(p, `description has ${x.d.length} letters`);
  for (const [m, v, w] of [[seenT, x.t, "title"], [seenD, x.d, "description"]]) { if (m.has(v)) say(p, `same ${w} as ${m.get(v)}`); m.set(v, p); }
  if (x.can !== SITE + p && !(p === "/" && x.can === `${SITE}/`)) say(p, `canonical is ${x.can}`);
  if (x.lang !== (/^\/si(\/|$)/.test(p) ? "si" : "en")) say(p, `language is ${x.lang}`);
  for (const [l, u] of Object.entries(x.alt)) { const q = u.replace(SITE, "") || "/"; if (!pages.get(q)) say(p, `hreflang ${l} points to a missing page`); else if (pages.get(q).alt[x.lang] !== x.can) say(p, `hreflang ${l} is not answered`); }
  const hs = [...vis.matchAll(/<h([1-6])/g)].map((m) => Number(m[1])); if (hs.filter((n) => n === 1).length !== 1) say(p, "needs exactly one main heading"); hs.forEach((n, i) => { if (i && n > hs[i - 1] + 1) say(p, `heading ${n} follows ${hs[i - 1]}`); });
  for (const [i] of vis.matchAll(/<img[^>]*>/g)) { if (!/\balt=/.test(i)) say(p, "a picture has no alt"); if (!/\bwidth=/.test(i) || !/\bheight=/.test(i)) say(p, "a picture has no size"); }
  for (const m of ["og:title", "og:description", "og:image", "og:url"]) if (!x.h.includes(`property="${m}"`)) say(p, `no ${m}`);
  for (const [, j] of x.h.matchAll(/ld\+json">([\s\S]*?)<\/script>/g)) try { const g = JSON.parse(j); if (g["@context"] !== "https://schema.org") say(p, "structured data has no context"); if (/aggregateRating|"Review"/.test(j)) say(p, "claims ratings"); const words = un(vis.replace(/<[^>]+>/g, "")).replace(/\s+/g, " "); for (const q of (g["@graph"] ?? []).filter((n) => n["@type"] === "FAQPage").flatMap((n) => n.mainEntity)) if (!words.includes(q.acceptedAnswer.text.replace(/\s+/g, " ")) && !un(words).replace(/&#x27;/g, "'").includes(q.acceptedAnswer.text)) say(p, `answer not on the page: ${q.name}`); } catch { say(p, "structured data does not parse"); }
}
for (const [p, x] of pages) for (const [, a] of x.h.matchAll(/(?:href|src)="(\/[^"#?]*)/g)) { if (a.startsWith("/api/") || a === "/checkout") continue; if (!pages.has(a) && !existsSync(join(D, a)) && a !== "/") say(p, `broken link ${a}`); }
for (const p of map) if (!pages.get(p)?.idx) say(p, "in the sitemap but not a public page");
for (const p of ["/admin", "/account", "/checkout", "/orders/return"]) if (pages.get(p)?.idx) say(p, "must not be in search");
const bots = txt("robots.txt"); for (const a of ["Disallow: /admin", "Disallow: /api/", "Allow: /api/catalog", "Allow: /api/policies/", `Sitemap: ${SITE}/sitemap.xml`]) if (!bots.includes(a)) say("robots.txt", `lacks ${a}`);
if (readdirSync(D, { recursive: true }).some((f) => /\.(map|env|bak|sql)$/.test(f))) say("dist", "holds a source map, settings or backup file");
const og = statSync(join(D, "img/og.jpg")).size; if (og > 300_000) say("og.jpg", "too heavy for WhatsApp previews");
const orphan = map.filter((p) => ![...pages].some(([q, x]) => q !== p && x.idx && x.h.includes(`href="${p}"`))); for (const p of orphan) say(p, "no page links to it");
if (bad.length) { console.error([...new Set(bad)].join("\n")); console.error(`${new Set(bad).size} problems`); process.exit(1); }
console.log(`${map.length} public pages checked: titles, descriptions, canonicals, languages, headings, pictures, links and structured data`);
