/** A real browser against the local Worker, local D1 and local R2, and the real Rust desktop engine for activation.
 *  Only the payment provider is a stand-in. Needs: npm run build, setup:local, db:local, and the desktop dev bridge. */
import { test, expect, type Page } from "@playwright/test";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os"; import { join } from "node:path"; import { createHmac } from "node:crypto";

const BRIDGE = "../tillvora-pos/src-tauri/target/debug/tillvora-dev-bridge", tag = Date.now().toString(36), buyer = `buyer-${tag}@example.com`, boss = `boss-${tag}@example.com`, TOTP = "JBSWY3DPEHPK3PXP", SHOTS = "test-results/screens";
mkdirSync(SHOTS, { recursive: true });
const vars = Object.fromEntries(readFileSync(".dev.vars", "utf8").split("\n").filter(Boolean).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1)]; }));
const d1 = (sql: string) => { const f = join(tmpdir(), `q-${tag}.sql`); writeFileSync(f, sql); return JSON.parse(execFileSync("npx", ["wrangler", "-c", "wrangler.local.jsonc", "d1", "execute", "DB", "--local", "--json", "--command", sql], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))[0].results as any[]; };
const mailTo = async (to: string) => { for (let i = 0; i < 10; i++) { const r = d1(`SELECT data_json FROM email_outbox WHERE to_email = '${to}' AND template = 'magic_link' ORDER BY created_at DESC LIMIT 1`); if (r[0]) return JSON.parse(r[0].data_json).url as string; await new Promise((x) => setTimeout(x, 500)); } throw new Error("no mail"); };
const totp = () => { const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567", bits = [...TOTP].map((c) => A.indexOf(c).toString(2).padStart(5, "0")).join(""), m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000))); const h = createHmac("sha1", Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)))).update(m).digest(), o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0"); };
const problems: string[] = [];
const watch = (p: Page) => { p.on("pageerror", (e) => { if (!/^Transition was (aborted|skipped)/.test(e.message)) problems.push(e.message); }); /* the browser gives up a page fade when the next page is asked for at once */ p.on("console", (m) => { if (m.type() === "error" && !/status of 4\d\d/.test(m.text())) problems.push(m.text()); }); };
let dir: string, bridge: ChildProcess | null = null;
const pos = async (cmd: string, a: object = {}) => { const r = (await (await fetch(`http://127.0.0.1:1431/ipc/${cmd}`, { method: "POST", body: JSON.stringify(a) })).json()) as any; if (r.err) throw new Error(JSON.stringify(r.err)); return r.ok; };

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  d1("DELETE FROM rate_limits");
  const sql = execFileSync("node", ["scripts/make-admin.mjs", boss, "Test Owner", "owner"], { encoding: "utf8", env: { ...process.env, SESSION_SECRET: vars.SESSION_SECRET, TOTP_SECRET: TOTP }, stdio: ["ignore", "pipe", "ignore"] }); d1(sql);
  if (existsSync(BRIDGE)) { dir = mkdtempSync(join(tmpdir(), "tv-act-")); bridge = spawn(BRIDGE, { env: { ...process.env, TILLVORA_DATA_DIR: dir, BRIDGE_PORT: "1431", TILLVORA_TEST_LICENSE_KEYS: `${vars.LICENSE_KEY_ID}:${vars.LICENSE_PUBLIC_KEY}`, TILLVORA_ACTIVATION_URL: "http://127.0.0.1:8787" }, stdio: "ignore" }); for (let i = 0; i < 40; i++) { try { await pos("boot"); break; } catch { await new Promise((r) => setTimeout(r, 250)); } } }
});
test.afterAll(() => { bridge?.kill(); if (dir) rmSync(dir, { recursive: true, force: true }); });

test("every public page renders without scripts, errors or sideways scrolling", async ({ browser, page }) => {
  test.setTimeout(240_000);
  watch(page);
  const paths = ["/", "/features", "/pricing", "/demo", "/industries", "/custom-pos", "/si/custom-pos", "/guide", "/si/guide", "/guides", "/guides/pos-system-price-sri-lanka", "/si/guides/pos-system-price-sri-lanka", "/guides/how-to-choose-pos", "/si/guides/receipt-printer-and-barcode-scanner", "/security", "/si/security", "/how-to-buy", "/si/how-to-buy", "/faq", "/business/grocery", "/business/pharmacy", "/download", "/requirements", "/changelog", "/support", "/contact", "/privacy", "/terms", "/refund-policy", "/license-agreement", "/activation-policy", "/si/terms", "/si/backup-policy", "/si", "/si/pricing", "/si/business/hardware"];
  const plain = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  for (const p of paths) {
    await plain.goto(p); await expect(plain.locator("h1"), p).toHaveCount(1); expect(await plain.title()).toBeTruthy();
    for (const w of p === "/" || p === "/si" || p === "/pricing" || p === "/demo" ? [320, 375, 390, 430, 768, 1024, 1440, 1920] : [360, 1366]) { await page.setViewportSize({ width: w, height: 800 }); await page.goto(p); await page.waitForLoadState("networkidle"); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${p} at ${w}`).toBeLessThanOrEqual(0); }
  }
  expect(await page.locator("html").getAttribute("lang")).toBe("si");
  const r = await page.goto("/nothing-here"); expect(r!.status()).toBe(404);
  expect((await page.request.get("/")).headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  await page.setViewportSize({ width: 1366, height: 800 }); await page.goto("/"); await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/home.png` });
  await page.goto("/pricing"); await expect(page.getByText("25,000.00").first()).toBeVisible(); await page.screenshot({ path: `${SHOTS}/pricing.png` });
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/si"); await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/home-si-mobile.png` });
  expect(problems).toEqual([]);
});

test("the custom POS page shows the demo sign-in and writes the answers into WhatsApp", async ({ page }) => {
  await page.goto("/custom-pos");
  await expect(page.locator(".demo-key")).toContainText("admin2026");
  await expect(page.getByRole("link", { name: "Open the demo" })).toHaveAttribute("href", "https://amarasooriya-stores-pos-demo.vercel.app/");
  await page.evaluate(() => { window.open = (u) => { document.title = String(u); return null; }; });
  await page.getByRole("button", { name: "Send on WhatsApp" }).click();
  expect(await page.title()).not.toContain("wa.me"); // nothing opens while required answers are missing
  await page.getByLabel("Your name").fill("Test Person"); await page.getByLabel("Phone or WhatsApp number").fill("077 000 0000"); await page.getByLabel("Business name").fill("Test & Shop"); await page.getByLabel("Kind of business").selectOption("Grocery"); await page.getByRole("checkbox", { name: "Credit book" }).check();
  await page.getByRole("button", { name: "Send on WhatsApp" }).click();
  const u = new URL(await page.title()); expect(u.origin + u.pathname).toBe("https://wa.me/94770663154"); expect(u.searchParams.get("text")).toMatch(/Test Person[\s\S]*Test & Shop[\s\S]*Grocery[\s\S]*Credit book/);
  await expect(page.getByRole("status")).toBeVisible();
});

test("the demonstration counter adds up", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("More White Samba rice").click(); await page.getByRole("button", { name: "Add Soap" }).click();
  await expect(page.locator(".till .receipt .big")).toContainText("240.50");
  await page.getByLabel("Discount").selectOption("10"); await expect(page.getByTestId("demo-total")).toHaveText("216.45");
  const save = page.getByRole("button", { name: "Save and print" }); await page.getByLabel("Cash given").fill("200"); await expect(save).toBeDisabled(); await page.getByLabel("Cash given").fill("500"); await save.click();
  await expect(page.getByTestId("demo-change")).toHaveText("283.55"); await expect(page.getByText("Come again!").first()).toBeVisible();
  await page.getByRole("button", { name: "New bill" }).click(); await page.getByLabel("Find a product").fill("soap"); await page.getByLabel("Find a product").press("Enter"); await expect(page.getByTestId("demo-total")).toHaveText("180.50");
  await page.getByRole("button", { name: "Paint", exact: true }).click(); await expect(page.locator(".till .receipt .big")).toContainText("800.00");
});

test("industries menu, gallery and picture zoom work from the keyboard", async ({ page }) => {
  await page.goto("/"); const b = page.getByRole("button", { name: "Industries" }); await page.waitForLoadState("networkidle"); await b.focus(); await page.keyboard.press("Enter"); await expect(page.locator("#mega")).toBeVisible(); await expect(page.locator("#mega a")).toHaveCount(10); await page.keyboard.press("Escape"); await expect(page.locator("#mega")).toBeHidden(); await expect(b).toBeFocused();
  await page.getByRole("button", { name: "Money", exact: true }).click(); await page.getByRole("button", { name: /^Profit report/ }).click(); await page.locator(".gal-main .win-b").click(); await expect(page.getByRole("dialog")).toBeVisible(); await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 }); await page.getByRole("button", { name: "Menu" }).click(); await page.getByRole("button", { name: "Industries" }).click(); await page.locator("#mega a").first().click(); await expect(page).toHaveURL(/business\/grocery/);
  // every link and picture on the main pages exists; projects without the client's consent are not public
  const seen = new Set<string>(); for (const p of ["/", "/si", "/features", "/pricing", "/business/paint"]) { await page.goto(p); for (const u of await page.evaluate(() => [...[...document.querySelectorAll<HTMLAnchorElement>("a[href^='/']")].map((a) => a.pathname), ...[...document.querySelectorAll("img, source")].flatMap((i) => (i.getAttribute("srcset") ?? i.getAttribute("src") ?? "").split(",").map((x) => x.trim().split(" ")[0]))])) seen.add(u); }
  for (const u of seen) if (u) expect((await page.request.get(u)).status(), u).toBe(200);
  expect(await (await page.request.get("/api/portfolio")).json()).toEqual([]);
});

test("guide video plays in pieces and the admin can be installed", async ({ page }) => {
  const g = (r: string) => page.request.get("/api/media/guide-si.mp4", { headers: { Range: r } }), a = await g("bytes=0-99"); expect([a.status(), (await a.body()).length]).toEqual([206, 100]); expect((await g("bytes=999999999-")).status()).toBe(416); expect((await page.request.get("/api/media/other.mp4")).status()).toBe(404);
  const m = await (await page.request.get("/admin.webmanifest")).json(); expect(m.scope).toBe("/admin"); for (const i of m.icons) expect((await page.request.get(i.src)).status()).toBe(200);
  await page.goto("/admin"); await expect(page.locator('link[rel="manifest"]')).toHaveCount(1); await expect(page.locator(".panel.app")).toBeVisible(); await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((r) => new URL(r.scope).pathname))).toEqual(["/admin"]);
});

test("buy, download, activate the real desktop engine online and offline, transfer", async ({ page }) => {
  watch(page);
  await page.goto("/pricing"); await page.getByRole("link", { name: "Test checkout for Professional" }).click();
  await expect(page.getByTestId("total")).toHaveText("25,000.00");
  await page.getByLabel("Discount code").fill("nope"); await page.getByRole("button", { name: "Apply" }).click(); await expect(page.getByRole("alert")).toBeVisible();
  await page.getByLabel("Discount code").fill("welcome10"); await page.getByRole("button", { name: "Apply" }).click(); await expect(page.getByTestId("total")).toHaveText("22,500.00");
  await page.getByLabel("Your name").fill("Kamala Silva"); await page.getByLabel("Email").fill(buyer); await page.getByRole("checkbox").check();
  await page.screenshot({ path: `${SHOTS}/checkout.png` });
  await page.getByRole("button", { name: "Pay by card" }).click();
  await page.getByRole("button", { name: "Payment fails" }).click(); await expect(page.getByRole("heading", { name: "The payment did not go through" })).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click(); await page.getByRole("button", { name: "Payment succeeds" }).click();
  await expect(page.getByRole("heading", { name: "Payment received" })).toBeVisible(); await page.screenshot({ path: `${SHOTS}/paid.png`, fullPage: true });
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download" }).first().click()]);
  expect(dl.suggestedFilename()).toBe("TillvoraPOS-SAMPLE-not-an-installer.exe"); expect(readFileSync(await dl.path()).toString()).toContain("not an installer");
  test.skip(!bridge, "desktop dev bridge not built");
  await pos("setup", { business: { store_name: "Kamala Stores", business_type: "GROCERY", currency_code: "LKR", timezone: "Asia/Colombo", invoice_prefix: "INV", invoice_start_number: 1, language: "en" }, admin_full_name: "Kamala", admin_username: "kamala", admin_password: "correct-horse", admin_pin: "1357", enabled_features: [], load_demo_data: false });
  expect((await pos("license_status")).state).not.toBe("ACTIVE");
  await page.getByRole("button", { name: "Show activation code" }).click(); const code = (await page.getByTestId("code").textContent())!;
  await pos("license_activate", { token: code, label: "Kamala Stores" });
  expect(await pos("license_status")).toMatchObject({ state: "ACTIVE", license: { edition: "professional", environment: "test" } });

  // Later, from an emailed sign-in link, using a file for the same computer
  await page.context().clearCookies(); await page.goto("/account"); await page.getByLabel("Email").fill(buyer); await page.getByRole("button", { name: "Email me a link" }).click(); await expect(page.getByRole("status")).toBeVisible();
  await page.goto("about:blank"); await page.goto((await mailTo(buyer)).replace(/^.*\/account/, "/account")); await expect(page.getByRole("heading", { name: "Kamala Silva" })).toBeVisible(); expect(page.url()).not.toContain("token");
  await expect(page.getByText("1 of 3 computers in use")).toBeVisible(); await page.screenshot({ path: `${SHOTS}/account.png`, fullPage: true });
  await page.getByRole("button", { name: "Change computer" }).click(); await page.getByLabel("What happened to the old computer?").fill("Hard disk failed"); await page.getByRole("checkbox").check(); await page.getByRole("button", { name: "Send request" }).click(); await expect(page.getByText("Change requested")).toBeVisible();
});

test("admin signs in with two factors, approves the change, and the offline file then works", async ({ page, browser }) => {
  test.skip(!bridge, "desktop dev bridge not built");
  watch(page);
  const fresh = () => d1(`UPDATE admin_users SET totp_last_step = 0 WHERE email = '${boss}'`); // stands in for waiting 30 seconds
  await page.goto("/admin"); await page.screenshot({ path: `${SHOTS}/admin-login.png` }); await page.getByRole("button", { name: /First time/ }).click(); await page.getByLabel("Email").fill(boss); await page.getByRole("button", { name: "Email me a link" }).click(); await expect(page.getByRole("status")).toBeVisible();
  await page.goto("about:blank"); await page.goto((await mailTo(boss)).replace(/^.*\/admin/, "/admin")); await page.getByLabel(/authenticator app/).fill(totp()); await page.getByLabel("New password").fill("blue kettle 47 mango"); await page.screenshot({ path: `${SHOTS}/admin-password.png` }); await page.getByRole("button", { name: "Save and sign in" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible(); await page.locator(".news").getByRole("button", { name: "Not now" }).click(); await page.getByRole("button", { name: "Sign out" }).first().click();
  // From now on: email and password only
  await page.getByLabel("Email").fill(boss); await page.getByLabel("Password", { exact: true }).fill("blue kettle 47 mango"); await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible(); await expect(page.getByText("Test environment.")).toBeVisible(); await expect(page.getByTestId("mode").last()).toHaveText("LOCAL TEST"); await expect(page.getByText("Steps to start selling")).toBeVisible(); await page.screenshot({ path: `${SHOTS}/admin.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 }); await page.locator(".bar button").last().click(); await page.getByRole("button", { name: "සිංහල" }).click(); await page.screenshot({ path: `${SHOTS}/admin-m-menu.png` });
  for (const [n, k] of [["මුල් පිටුව", "home"], ["ඇණවුම්", "orders"], ["බලපත්‍ර", "licences"]]) { await page.locator(".bar button", { hasText: n }).click(); await page.waitForTimeout(400); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); await page.screenshot({ path: `${SHOTS}/admin-m-${k}.png`, fullPage: true }); }
  for (const [n, k] of [["පැකේජ සහ මිල", "prices"], ["ප්‍රතිපත්ති", "policies"], ["මෘදුකාංග සංස්කරණ", "releases"], ["සැකසුම්", "settings"]]) { await page.locator(".bar button").last().click(); await page.locator(".adm > nav button", { hasText: n }).click(); await page.waitForTimeout(400); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); await page.screenshot({ path: `${SHOTS}/admin-m-${k}.png`, fullPage: true }); }
  await page.locator(".bar button").last().click(); await page.getByRole("button", { name: "English" }).click(); await page.setViewportSize({ width: 1280, height: 800 });
  for (const t of ["Orders", "Customers", "Packages and prices", "Policies", "Releases", "Questions", "Visitors", "Email", "Activity", "Settings"]) { await page.getByRole("navigation").getByRole("button", { name: t }).click(); await expect(page.getByRole("heading", { level: 1 })).toBeVisible(); }
  await page.getByRole("navigation").getByRole("button", { name: "Licences" }).click();
  // A function made for this one customer: refused, switched on by the owner, then the real engine picks it up without a new code
  await expect(pos("custom_sample")).rejects.toThrow("not part of your licence");
  await page.getByRole("button", { name: "Change", exact: true }).first().click(); fresh(); await page.getByRole("checkbox", { name: /Sample function/ }).check(); await page.getByLabel("Current authenticator code").fill(totp()); await page.screenshot({ path: `${SHOTS}/admin-functions.png` }); await page.getByRole("button", { name: "Confirm" }).click(); await expect(page.getByText(/^Saved\. The customer/)).toBeVisible();
  expect((await pos("license_refresh", { label: "Kamala Stores" })).license.features).toContain("x_sample"); expect(await pos("custom_sample")).toEqual({ ok: true }); expect((await pos("config")).custom).toEqual(["x_sample"]);
  await page.getByRole("button", { name: "Approve" }).first().click(); fresh();
  await page.getByLabel("Note to the customer").fill("Disk failure"); await page.getByLabel("Current authenticator code").fill(totp()); await page.getByRole("button", { name: "Confirm" }).click(); await expect(page.getByText("Done.")).toBeVisible();

  // The owner changes a price and starts a promotion; the website follows without a new build
  await page.getByRole("navigation").getByRole("button", { name: "Packages and prices" }).click(); await page.screenshot({ path: `${SHOTS}/admin-prices.png` });
  await page.getByRole("button", { name: "Add promotion" }).click(); fresh(); const d = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  await page.getByLabel(/Package code/).fill("standard"); await page.getByLabel("Promotion price (LKR)").fill("8000"); await page.getByLabel("First day").fill(d(-1)); await page.getByLabel("Last day").fill(d(2)); await page.getByLabel("Current authenticator code").fill(totp()); await page.getByRole("button", { name: "Confirm" }).click(); await expect(page.getByText("Done.")).toBeVisible();
  const shop = await (await browser.newContext()).newPage(); await shop.goto("/pricing"); await expect(shop.getByText("8,000.00")).toBeVisible(); await expect(shop.getByText("10,000.00")).toBeVisible(); await shop.screenshot({ path: `${SHOTS}/pricing-promo.png` });
  await page.getByRole("button", { name: "End", exact: true }).click(); await page.getByRole("button", { name: "Confirm" }).click(); await expect(page.getByText("No promotions.")).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Policies" }).click(); await expect(page.getByText("Nothing in force yet.").first()).toBeVisible(); await page.screenshot({ path: `${SHOTS}/admin-policies.png` });

  // A second computer, with no internet of its own
  bridge!.kill(); await new Promise((r) => setTimeout(r, 300)); rmSync(dir, { recursive: true, force: true }); dir = mkdtempSync(join(tmpdir(), "tv-act-"));
  bridge = spawn(BRIDGE, { env: { ...process.env, TILLVORA_DATA_DIR: dir, BRIDGE_PORT: "1431", TILLVORA_TEST_LICENSE_KEYS: `${vars.LICENSE_KEY_ID}:${vars.LICENSE_PUBLIC_KEY}` }, stdio: "ignore" }); for (let i = 0; i < 40; i++) { try { await pos("boot"); break; } catch { await new Promise((r) => setTimeout(r, 250)); } }
  await pos("setup", { business: { store_name: "Kamala New", business_type: "GROCERY", currency_code: "LKR", timezone: "Asia/Colombo", invoice_prefix: "INV", invoice_start_number: 1, language: "en" }, admin_full_name: "Kamala", admin_username: "kamala", admin_password: "correct-horse", admin_pin: "1357", enabled_features: [], load_demo_data: false });
  const req = join(dir, "a.tillvora-request"); writeFileSync(req, JSON.stringify(await pos("license_request", { label: "Kamala New" })));
  const c = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage(); await c.goto("/account"); await c.getByLabel("Email").fill(buyer); await c.getByRole("button", { name: "Email me a link" }).click(); await expect(c.getByRole("status")).toBeVisible();
  const url = (await mailTo(buyer)).replace(/^.*\/account/, "/account"); await c.goto("about:blank"); await c.goto(url);
  await expect(c.getByText("0 of 3 computers in use")).toBeVisible();
  const [lic] = await Promise.all([c.waitForEvent("download"), c.getByLabel("Choose request file").setInputFiles(req)]); expect(lic.suggestedFilename()).toBe("license.tillvora");
  await pos("license_install", { body: readFileSync(await lic.path(), "utf8") }); expect((await pos("license_status")).state).toBe("ACTIVE");
  expect(problems).toEqual([]);
});
