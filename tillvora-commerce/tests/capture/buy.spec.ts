/** Films buying, the licence email and activation: npx playwright test -c tests/capture/config.ts. Then, from the root: python3 tools/make-guide-video.py buy
 *  Everything is this computer's own site, database and engine. Shown as a live shop would look: test marks are taken off, and the sample file carries the real installer's name. The provider's own page is not filmed. */
import { test, expect, type Page, type Locator } from "@playwright/test";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os"; import { join } from "node:path";
import { render } from "../../packages/email";
const OUT = "test-film", POS = "../tillvora-pos", PICS = "test-film/pics"; rmSync(OUT, { recursive: true, force: true }); mkdirSync(PICS, { recursive: true });
const vars = Object.fromEntries(readFileSync(".dev.vars", "utf8").split("\n").filter(Boolean).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1)]; }));
const d1 = (sql: string) => JSON.parse(execFileSync("npx", ["wrangler", "-c", "wrangler.local.jsonc", "d1", "execute", "DB", "--local", "--json", "--command", sql], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))[0].results as any[];
const dir = mkdtempSync(join(tmpdir(), "tillvora-buy-")); let bridge: ChildProcess, vite: ChildProcess, page: Page, n = 0, chapter = 0;
const up = async (url: string) => { for (let i = 0; i < 120; i++) { try { await fetch(url); return; } catch { await new Promise((r) => setTimeout(r, 500)); } } throw new Error(`${url} did not start`); };
const ipc = async (cmd: string, a: object = {}) => { const r = (await (await fetch(`http://127.0.0.1:1430/ipc/${cmd}`, { method: "POST", body: JSON.stringify(a) })).json()) as any; if (r.err) throw new Error(JSON.stringify(r.err)); return r.ok; };
test.beforeAll(async ({ browser }) => {
  d1("DELETE FROM rate_limits");
  bridge = spawn(`${POS}/src-tauri/target/debug/tillvora-dev-bridge`, { env: { ...process.env, TILLVORA_DATA_DIR: dir, TILLVORA_TEST_LICENSE_KEYS: `${vars.LICENSE_KEY_ID}:${vars.LICENSE_PUBLIC_KEY}`, TILLVORA_ACTIVATION_URL: "http://127.0.0.1:8787" }, stdio: "ignore" }); await up("http://127.0.0.1:1430/ipc/boot");
  vite = spawn("npx", ["vite"], { cwd: POS, env: { ...process.env, VITE_DEV_BRIDGE: "/ipc" }, stdio: "ignore", detached: true }); await up("http://localhost:1420");
  await ipc("setup", { business: { store_name: "Nimal Stores", business_type: "GROCERY", currency_code: "LKR", timezone: "Asia/Colombo", invoice_prefix: "INV", invoice_start_number: 1, language: "en" }, admin_full_name: "Nimal Perera", admin_username: "nimal", admin_password: "nimal-pass-1", admin_pin: "2580", enabled_features: [], load_demo_data: false });
  page = await browser.newPage({ viewport: { width: 1280, height: 620 }, deviceScaleFactor: 2 });
});
test.afterAll(() => { bridge?.kill(); if (vite?.pid) process.kill(-vite.pid); rmSync(dir, { recursive: true, force: true }); });
type Beat = { ch: number; card?: string; cap?: string; from?: string; x?: number; y?: number; click?: boolean; to?: string[]; zoom?: number; cx?: number; cy?: number; hold?: number };
const beats: Beat[] = [];
const tidy = () => page.evaluate(() => { document.querySelectorAll<HTMLElement>("[data-toasts], [aria-live]").forEach((e) => { if (getComputedStyle(e).position === "fixed") e.style.visibility = "hidden"; }); const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) if (w.currentNode.nodeValue === " This is a test licence.") w.currentNode.nodeValue = ""; });
const snap = async () => { const f = `${String(n++).padStart(4, "0")}.png`; await tidy(); await page.screenshot({ path: `${OUT}/${f}`, caret: "initial" }); return f; };
const pic = async (name: string, at?: Locator) => { await page.setViewportSize({ width: 1366, height: 768 }); await page.waitForTimeout(400); if (at) await center(at); else await page.evaluate(() => scrollTo(0, 0)); await tidy(); await page.screenshot({ path: `${PICS}/${name}.png` }); await page.setViewportSize({ width: 1280, height: 620 }); await page.waitForTimeout(300); };
const center = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior })); await page.waitForTimeout(250); };
const beat = async (cap: string, at: Locator | null, act: (() => Promise<unknown>) | null, o: { type?: [Locator, string]; click?: boolean; zoom?: number; on?: Locator; hold?: number; wait?: number } = {}) => {
  if (at) await center(at); const box = at ? await at.boundingBox() : null, z = o.on ? await o.on.boundingBox() : box, from = await snap(), to: string[] = [];
  const b = { ch: chapter, cap, from, x: box ? box.x + Math.min(box.width / 2, 160) : -1, y: box ? box.y + box.height / 2 : -1, click: o.click ?? !!(act || o.type), to, zoom: o.zoom ?? 1, cx: z ? z.x + z.width / 2 : 640, cy: z ? z.y + z.height / 2 : 310, hold: o.hold ?? 0 };
  if (o.type) { const [l, s] = o.type; await l.click(); const step = Math.max(1, Math.ceil(s.length / 7)); for (let i = step; ; i += step) { await l.fill(s.slice(0, i)); to.push(await snap()); if (i >= s.length) break; } }
  if (act) { await act(); await page.waitForTimeout(o.wait ?? 500); to.push(await snap()); }
  beats.push(b);
};
const press = (cap: string, l: Locator, o = {}) => beat(cap, l, () => l.click(), o), look = (cap: string, l: Locator | null, o = {}) => beat(cap, l, null, { click: false, ...o }), type = (cap: string, l: Locator, s: string, o = {}) => beat(cap, l, null, { ...o, type: [l, s] });
const btn = (s: string | RegExp) => page.getByRole("button", { name: s });

test("buy", async () => {
  test.setTimeout(300_000); const buyer = `nimal.${Date.now().toString(36)}@example.com`, shown = "nimal@example.com";
  const REAL = [{ kind: "installer", filename: "TILLVORA-POS-Setup.exe", size: 303126877 }, { kind: "guide_si", filename: "TILLVORA-User-Guide-Sinhala.pdf", size: 1441422 }];
  const live = (o: any) => JSON.parse(JSON.stringify(o).replaceAll(buyer, shown).replaceAll('"environment":"test"', '"environment":"live"').replace('"test":true', '"test":false'));
  for (const u of ["**/api/catalog", "**/api/orders/*/status", "**/api/account"]) await page.route(u, async (r) => { const x = await r.fetch(); if (!x.ok()) return r.fulfill({ response: x }); const j = live(await x.json()) as any; if (j.files) j.files = j.files.slice(0, 2).map((f: any, i: number) => ({ ...f, ...REAL[i], version: "1.1.0", is_sample: 0 })); await r.fulfill({ response: x, json: j }); });
  await page.route("**/api/checkout", (r) => r.continue({ postData: r.request().postData()!.replaceAll(shown, buyer) }));
  chapter = 1;
  await page.goto("/si/pricing"); await page.waitForLoadState("networkidle"); await page.waitForTimeout(800);
  const buy = page.getByRole("link", { name: "Professional මිලදී ගන්න" }); await expect(buy).toBeVisible();
  await look("pos.harshapex.com.lk වෙත ගිහින් මිල පිටුව බලන්න.", null, { hold: .5 });
  await pic("buy-price", page.locator(".plans"));
  await press("ඔබට ගැළපෙන පැකේජයේ මිලදී ගන්න ඔබන්න.", buy, { wait: 1800 });
  chapter = 2; await expect(page.getByTestId("total")).toBeVisible();
  await type("ඔබේ නම ලියන්න.", page.getByLabel("Your name"), "Nimal Perera", { zoom: 1.3 });
  await type("Email එක හරියටම ලියන්න. බලපත්‍රය එන්නේ මේකට.", page.getByLabel("Email"), shown, { zoom: 1.3, hold: .8 });
  await type("", page.getByLabel("Shop name (optional)"), "Nimal Stores", { zoom: 1.3 });
  await look("ගෙවිය යුතු මුදල බලන්න.", page.getByTestId("total"), { zoom: 1.3 });
  await press("කොන්දේසි කියවා කොටුව සලකුණු කරන්න.", page.getByRole("checkbox"), { zoom: 1.3 });
  await pic("buy-form", page.getByLabel("Your name"));
  const pay = btn("Pay by card"); await look("දැන් Pay by card ඔබන්න.", pay, { click: true, zoom: 1.3 }); await pay.click();
  chapter = 3; beats.push({ ch: 3, card: "pay" });
  await page.getByRole("button", { name: "Payment succeeds" }).click(); await expect(page.getByRole("heading", { name: "Payment received" })).toBeVisible(); await page.waitForTimeout(900); await page.evaluate(() => scrollTo(0, 0));
  chapter = 4;
  await look("ගෙවීම ලැබුණාම මේ පිටුව එනවා.", null, { hold: .5 }); await pic("buy-paid");
  const dl = btn("Download").first(); await beat("Windows installer එක ඉදිරියේ Download ඔබන්න.", dl, async () => { await Promise.all([page.waitForEvent("download"), dl.click()]); }, { zoom: 1.3 });
  await look("Phone එකෙන් ගෙව්වා නම්, කඩේ පරිගණකයෙන් ගිණුමට ගිහින් බාගන්න.", page.getByText("Paid on your phone?"), { zoom: 1.3 });
  chapter = 5;
  const row = d1(`SELECT o.id, m.id mail, m.data_json, r.number, l.id lic, l.max_devices, l.updates_until, l.support_until FROM orders o JOIN email_outbox m ON m.job_key = 'paid:' || o.id JOIN receipts r ON r.order_id = o.id JOIN entitlements n ON n.order_id = o.id JOIN licenses l ON l.entitlement_id = n.id WHERE m.to_email = '${buyer}'`)[0];
  // A real, working code from the site; the email itself is drawn by the same function that sends it
  const code = await page.evaluate(async (id) => ((await (await fetch(`/api/licenses/${id}/activation-code`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).json()) as any).code as string, row.lic); expect(code).toMatch(/^TLV-/);
  const day = (t: number) => new Date(t * 1000).toLocaleDateString("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "long", year: "numeric" });
  const m = render("paid", "si", { ...JSON.parse(row.data_json), url: "https://pos.harshapex.com.lk/account", guide: "https://pos.harshapex.com.lk/si/how-to-buy", receipt: `R-${row.number}`, licences: row.lic, codes: code, computers: String(row.max_devices), updates: day(row.updates_until), support: day(row.support_until) }, "k", shown);
  const css = readFileSync("node_modules/@fontsource/noto-sans-sinhala/files/noto-sans-sinhala-sinhala-400-normal.woff2").toString("base64"), bold = readFileSync("node_modules/@fontsource/noto-sans-sinhala/files/noto-sans-sinhala-sinhala-700-normal.woff2").toString("base64");
  await page.setContent(m.html.replace("<body style=\"", `<style>@font-face{font-family:'Noto Sans Sinhala';src:url(data:font/woff2;base64,${css})}@font-face{font-family:'Noto Sans Sinhala';font-weight:700;src:url(data:font/woff2;base64,${bold})}header{position:sticky;top:0;background:#fff;border-bottom:1px solid #d5dbe6;padding:14px 32px;font-size:15px;line-height:1.6}header b{font-size:19px}</style><body style="`).replace(/(<body[^>]*>)/, `$1<header><b>${m.subject}</b><br>TILLVORA POS &nbsp;→&nbsp; ${shown}</header>`)); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(300);
  await look("ටික වෙලාවකින් මේ email එක එනවා. නැත්නම් Spam එකත් බලන්න.", null, { hold: .8 });
  await look("ඉන්වොයිසි අංකය සහ ගෙවූ මුදල මෙතන තියෙනවා.", page.getByText("ඉන්වොයිසිය", { exact: true }), { zoom: 1.35, hold: .6 });
  await look("මේ ඔබේ බලපත්‍ර අංකය.", page.getByText("බලපත්‍ර අංකය"), { zoom: 1.35, hold: .6 });
  await pic("buy-email", page.getByText("බලපත්‍ර අංකය"));
  await look("සක්‍රිය කිරීමේ කේතය මේක. Copy කරගන්න.", page.getByText(code), { click: true, zoom: 1.45, hold: 1.2 });
  await look("ආයෙත් බාගන්න හෝ අලුත් කේතයක් ගන්න ගිණුම විවෘත කරන්න.", page.getByText("මගේ ගිණුම විවෘත කරන්න"), { zoom: 1.35, hold: .5 });
  chapter = 6; beats.push({ ch: 6, card: "setup" }, { ch: 6, card: "smart" });
  chapter = 7; await page.goto("http://localhost:1420"); await page.waitForTimeout(900);
  const nav = page.getByRole("navigation").getByRole("button", { name: "Settings", exact: true }); await nav.waitFor(); await page.waitForTimeout(500);
  await press("මෘදුකාංගයේ Settings ඔබන්න.", nav);
  await press("Licence ටැබ් එක ඔබන්න.", page.getByRole("tab", { name: "Licence" }));
  const inp = page.getByLabel("Activation code"); await beat("Email එකේ කේතය මෙතන දාන්න.", inp, () => inp.fill(code), { zoom: 1.45, hold: .8 });
  await press("Activate online ඔබන්න.", btn("Activate online"), { zoom: 1.45, wait: 1500 });
  await expect(page.getByText("This computer is activated")).toBeVisible();
  await look("සක්‍රියයි. දැන් අන්තර්ජාලය නැතිවත් වැඩ කරනවා.", page.getByText("This computer is activated"), { zoom: 1.35, hold: 1.5 });
  await pic("buy-active"); writeFileSync(`${OUT}/beats.json`, JSON.stringify(beats, null, 1));
});
