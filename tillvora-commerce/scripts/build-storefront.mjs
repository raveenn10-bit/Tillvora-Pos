// Builds the client, then writes one real HTML page per route and language so search engines need no JavaScript.
import { build } from "vite"; import react from "@vitejs/plugin-react";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"; import { dirname, join } from "node:path"; import { createHash } from "node:crypto";
const site = process.env.SITE_URL?.replace(/\/$/, "") ?? null; // without an approved address nothing is indexable
const root = "apps/storefront", out = "../../dist", tmp = "node_modules/.ssr";
await build({ root, plugins: [react()], logLevel: "warn", build: { outDir: out, emptyOutDir: true, manifest: "m.json", target: "es2022", assetsInlineLimit: 0 } });
await build({ root, plugins: [react()], logLevel: "warn", ssr: { noExternal: true }, build: { ssr: "src/server.tsx", outDir: `../../${tmp}`, emptyOutDir: true } });
const { render, ROUTES } = await import(join(process.cwd(), tmp, "server.js"));
const m = JSON.parse(readFileSync("dist/m.json", "utf8")), e = Object.values(m).find((x) => x.isEntry);
rmSync("dist/m.json"); rmSync("dist/index.html");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"), si = (p) => (p === "/" ? "/si" : `/si${p}`), urls = [];
const font = readdirSync("dist/assets").find((f) => /manrope-latin-wght.*woff2$/.test(f));
const page = (lang, r) => {
  const p = lang === "si" ? si(r.path) : r.path, title = (lang === "si" && r.titleSi) || r.title, desc = (lang === "si" && r.descSi) || r.desc, idx = site && r.index;
  if (idx) urls.push(site + p);
  const ld = r.path === "/" ? `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "SoftwareApplication", name: "TILLVORA POS", operatingSystem: "Windows 10, Windows 11", applicationCategory: "BusinessApplication", description: desc })}</script>` : "";
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}${r.path === "/" ? "" : " | TILLVORA POS"}</title>${desc ? `<meta name="description" content="${esc(desc)}">` : ""}<meta name="theme-color" content="#101c2c"><link rel="icon" type="image/png" href="/favicon.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">${idx ? `<link rel="canonical" href="${site}${p}">` : '<meta name="robots" content="noindex">'}${idx && r.si ? `<link rel="alternate" hreflang="en" href="${site}${r.path}"><link rel="alternate" hreflang="si" href="${site}${si(r.path)}"><link rel="alternate" hreflang="x-default" href="${site}${r.path}">` : ""}<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="website">${site ? `<meta property="og:url" content="${site}${p}"><meta property="og:image" content="${site}/img/og.png">` : ""}${font ? `<link rel="preload" href="/assets/${font}" as="font" type="font/woff2" crossorigin>` : ""}${(e.css ?? []).map((c) => `<link rel="stylesheet" href="/${c}">`).join("")}${ld}</head><body><div id="root" data-lang="${lang}" data-path="${r.path}">${render(lang, r.path)}</div><script type="module" src="/${e.file}"></script></body></html>`;
  const f = join("dist", p === "/" ? "index.html" : `${p.slice(1)}.html`); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, html); return ld;
};
let ld = [];
for (const r of ROUTES) { ld.push(page("en", r)); if (r.si) ld.push(page("si", r)); }
const hash = ld.filter(Boolean).map((s) => `'sha256-${createHash("sha256").update(s.replace(/<\/?script[^>]*>/g, "")).digest("base64")}'`).join(" ");
writeFileSync("dist/_headers", `/*\n  Content-Security-Policy: default-src 'self'; script-src 'self' ${hash}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: DENY\n  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()\n  Strict-Transport-Security: max-age=31536000\n/account\n  Cache-Control: no-store\n  ! Referrer-Policy\n  Referrer-Policy: no-referrer\n/admin\n  Cache-Control: no-store\n  ! Referrer-Policy\n  Referrer-Policy: no-referrer\n/orders/*\n  Cache-Control: no-store\n  ! Referrer-Policy\n  Referrer-Policy: no-referrer\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n`);
writeFileSync("dist/_redirects", "/purchase-complete /orders/return 302\n/account/* /account 302\n/admin/* /admin 302\n");
writeFileSync("dist/robots.txt", site ? `User-agent: *\nDisallow: /account\nDisallow: /admin\nDisallow: /checkout\nDisallow: /orders/\nDisallow: /api/\nSitemap: ${site}/sitemap.xml\n` : "User-agent: *\nDisallow: /\n");
if (site) writeFileSync("dist/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${u}</loc></url>`).join("")}</urlset>`);
console.log(`${ROUTES.length} routes written${site ? "" : " (noindex: SITE_URL is not set)"}`);
