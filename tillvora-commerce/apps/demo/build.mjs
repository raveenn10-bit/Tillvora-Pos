// The demo is the program's own screens, compiled with an in-memory stand-in for its engine. Only this folder differs.
import { build } from "vite"; import react from "@vitejs/plugin-react"; import tailwind from "tailwindcss"; import autoprefixer from "autoprefixer";
import { resolve } from "node:path"; import { readFileSync } from "node:fs";
const here = resolve("apps/demo"), app = resolve("../tillvora-pos/src"), mods = resolve("node_modules");
const swap = { [`${app}/lib/ipc.ts`]: `${here}/ipc.ts`, [`${app}/lib/edition.ts`]: `${here}/edition.ts` };
/** @returns {Promise<{ js: string, css: string[] }>} */
export async function buildDemo(outDir) {
  const theme = (await import("../../../tillvora-pos/tailwind.config.js")).default;
  await build({ configFile: false, root: here, publicDir: false, logLevel: "warn", base: "/",
    plugins: [{ name: "demo-edition", enforce: "pre", async resolveId(id, from, o) { if (!from || id.startsWith("\0")) return; const r = await this.resolve(id, from, { ...o, skipSelf: true }); return r && swap[r.id] ? swap[r.id] : undefined; } }, react()],
    resolve: { dedupe: ["react", "react-dom", "zustand", "lucide-react", "jsbarcode"], alias: [{ find: /^@\/(.*)$/, replacement: `${app}/$1` }, { find: /^(@tauri-apps\/.*|jspdf)$/, replacement: `${here}/none.ts` }, { find: /^(@fontsource-variable\/inter|@fontsource\/noto-sans-sinhala)(\/.*)?$/, replacement: `${mods}/$1$2` }] },
    css: { postcss: { plugins: [tailwind({ ...theme, content: [`${here}/*.tsx`, `${app}/**/*.{ts,tsx}`] }), autoprefixer()] } },
    build: { outDir, emptyOutDir: false, manifest: "demo.json", target: "es2022", assetsInlineLimit: 0, assetsDir: "assets/demo", rollupOptions: { input: `${here}/main.tsx` } } });
  const e = Object.values(JSON.parse(readFileSync(`${outDir}/demo.json`, "utf8"))).find((x) => x.isEntry);
  return { js: e.file, css: e.css ?? [] };
}
