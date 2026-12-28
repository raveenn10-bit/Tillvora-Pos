/** Photographs the real program for the website: npx playwright test -c tests/capture/config.ts. Invented shop, real engine.
 *  Drives the real screens against the real Rust engine and a real SQLite file. No mocked data. */
import { test, expect, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SHOTS = "test-results/site";
mkdirSync(SHOTS, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), "tillvora-e2e-"));
let bridge: ChildProcess, vite: ChildProcess;
const up = async (url: string) => { for (let i = 0; i < 120; i++) { try { await fetch(url); return; } catch { await new Promise((r) => setTimeout(r, 500)); } } throw new Error(`${url} did not start`); };
const startBridge = async () => { bridge = spawn("src-tauri/target/debug/tillvora-dev-bridge", { env: { ...process.env, TILLVORA_DATA_DIR: dir, TILLVORA_TEST_LICENSE_KEYS: "live-2026-a:0yLh_FVIkghOnv1S2lMrKMkVLXENe9R0zzwxe-hIgAA", TILLVORA_ACTIVATION_URL: "https://pos.harshapex.com.lk" }, stdio: "inherit" }); await up("http://127.0.0.1:1430/ipc/boot"); };
const problems: string[] = [];

test.describe.configure({ mode: "serial" });
let page: Page;
test.beforeAll(async ({ browser }) => {
  await startBridge();
  vite = spawn("npx", ["vite"], { env: { ...process.env, VITE_DEV_BRIDGE: "/ipc" }, stdio: "ignore", detached: true });
  await up("http://localhost:1420");
  page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1.5 });
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
});
test.afterAll(() => { bridge?.kill(); if (vite?.pid) process.kill(-vite.pid); rmSync(dir, { recursive: true, force: true }); });

const shot = async (n: string) => { await page.waitForTimeout(500); await page.evaluate(() => document.querySelectorAll<HTMLElement>("[data-toasts], .toasts, [aria-live]").forEach((e) => { if (getComputedStyle(e).position === "fixed") e.style.visibility = "hidden"; })); await page.screenshot({ path: `${SHOTS}/${n}.png` }); };
const nav = (n: string) => page.getByRole("navigation").getByRole("button", { name: n, exact: true }).click();
const dlg = () => page.getByRole("dialog").last();
const scan = async (code: string) => { await page.getByLabel("Scan", { exact: true }).fill(code); await page.keyboard.press("Enter"); };

const addProduct = async (name: string, unit: string, retail: string, cost: string, stock: string, barcode = "") => {
  await page.getByRole("button", { name: "Add product" }).click();
  const d = dlg();
  await d.getByLabel("Product name").fill(name);
  await d.getByLabel("Stock unit").selectOption({ label: unit });
  await d.getByLabel("Retail price").first().fill(retail);
  await d.getByLabel("Cost price").fill(cost);
  await d.getByLabel("Opening stock").fill(stock);
  if (barcode) await d.getByLabel(/Barcodes/).fill(barcode);
  await d.getByRole("button", { name: "Save" }).click();
  await expect(dlg().getByText("Movements")).toBeVisible();
  await page.keyboard.press("Escape");
};


const closeAll = async () => { await page.waitForTimeout(600); for (let i = 0; i < 3 && (await page.getByRole("dialog").count()); i++) { await page.keyboard.press("Escape"); await page.waitForTimeout(250); } };
test("screens for the website", async () => {
  test.setTimeout(240_000);
  await page.goto("/"); await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: /Grocery/ }).click();
  for (const x of ["Printing and service billing", "Quotations", "Delivery notes"]) await page.getByLabel(x).check();
  await shot("setup"); await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Store name").fill("Nimal Stores"); await page.getByLabel("Address").fill("No. 12, Matara Road, Galle"); await shot("store");
  await page.getByRole("button", { name: "Next" }).click();
  for (const [l, v] of [["Name", "Nimal Perera"], ["Password", "nimal-pass-1"], ["Repeat password", "nimal-pass-1"], ["PIN", "2580"]]) await page.getByLabel(l, { exact: true }).fill(v);
  await shot("owner"); await page.getByRole("button", { name: "Next" }).click(); await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Create store" }).click(); await page.getByLabel("I have written the key down").check(); await page.getByRole("button", { name: "Open TILLVORA POS" }).click();
  await nav("Products & stock");
  for (const p of [["White Samba Rice", "Kilogram (kg)", "240", "210", "50", "8901001000018"], ["Mysore Dhal", "Kilogram (kg)", "320", "275", "38", "8901001000025"], ["White Sugar", "Kilogram (kg)", "265", "238", "60", "8901001000032"], ["Coconut Oil", "Litre (L)", "780", "690", "24", "8901001000049"], ["Sunlight Soap", "Piece (pcs)", "120.50", "95", "20", "4791234567898"], ["Milk Powder 400 g", "Piece (pcs)", "1180", "1085", "18", "8901001000056"], ["Ceylon Tea 200 g", "Piece (pcs)", "480", "410", "30", "8901001000063"], ["Exercise Book 120 p", "Piece (pcs)", "140", "105", "80", "8901001000070"], ["Copy paper sheet", "Piece (pcs)", "6", "3.50", "500", ""]]) await addProduct(...(p as [string, string, string, string, string, string]));
  await shot("products"); await page.getByRole("button", { name: "Add product" }).click(); await dlg().getByLabel("Product name").fill("Red Kidney Beans"); await dlg().getByLabel("Stock unit").selectOption({ label: "Kilogram (kg)" }); await dlg().getByLabel("Retail price").first().fill("620"); await dlg().getByLabel("Cost price").fill("540"); await dlg().getByLabel("Opening stock").fill("12.5"); await shot("product-new"); await page.keyboard.press("Escape"); if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
  await nav("Suppliers"); for (const n of ["Lanka Traders", "Ruhunu Rice Mills", "Southern Foods"]) { await page.getByRole("button", { name: "Add supplier" }).click(); await dlg().getByLabel("Name", { exact: true }).fill(n); await dlg().getByRole("button", { name: "Save" }).click(); await expect(page.getByRole("dialog")).toHaveCount(0); }
  await nav("Purchases"); for (const [sup, f, q, c] of [["Ruhunu Rice Mills", "samba", "25", "205"], ["Lanka Traders", "dhal", "20", "270"], ["Southern Foods", "sugar", "50", "236"]]) { await page.getByRole("button", { name: "Receive goods" }).click(); await dlg().getByRole("combobox", { name: "Supplier" }).selectOption({ label: sup }); await dlg().getByLabel("Find product").fill(f); await dlg().getByRole("button", { name: new RegExp(f, "i") }).first().click(); await dlg().getByLabel("Qty").fill(q); await dlg().getByLabel("Cost price").fill(c); await dlg().getByRole("button", { name: "Save" }).click(); await closeAll(); }
  await shot("purchases"); await nav("Suppliers"); await shot("suppliers");
  await nav("Customers"); for (const [n, l] of [["Perera Builders", "50000"], ["Kamala Tea Kiosk", "15000"], ["Galle Road Guest House", "40000"]]) { await page.getByRole("button", { name: "Add customer" }).click(); await dlg().getByLabel("Name", { exact: true }).fill(n); await dlg().getByLabel(/Credit limit/).fill(l); await dlg().getByRole("button", { name: "Save" }).click(); await expect(page.getByRole("dialog")).toHaveCount(0); }
  const sale = async (codes: string[], how?: string) => { await nav("Billing"); if (how) { await page.keyboard.press("F6"); await dlg().getByText(how).click(); } for (const c of codes) await scan(c); await page.getByRole("button", { name: how ? "Credit" : "Exact", exact: true }).click(); await page.keyboard.press("F9"); await expect(page.getByTestId("receipt-total")).toBeVisible(); await closeAll(); };
  await sale(["8901001000056", "8901001000018", "8901001000018", "4791234567898"]); await sale(["8901001000063", "8901001000032", "8901001000025"]); await sale(["8901001000070", "8901001000070", "8901001000049"]); await sale(["8901001000018", "8901001000056", "8901001000063"], "Perera Builders"); await sale(["8901001000032", "8901001000063"], "Kamala Tea Kiosk");
  await nav("Billing"); await scan("8901001000018"); const line = page.getByTestId("line").first(); await line.getByLabel("Unit").selectOption({ label: "g" }); await line.getByLabel("Quantity").fill("250"); await scan("4791234567898"); await scan("4791234567898"); await scan("8901001000025"); await scan("8901001000049"); await scan("8901001000063");
  await expect(page.getByTestId("net-total")).toHaveText("1,881.00"); await page.getByLabel("CASH amount").fill("2000"); await shot("billing"); await page.keyboard.press("F9"); await expect(page.getByTestId("change")).toHaveText("119.00"); await shot("receipt"); await page.getByRole("dialog").getByLabel("Paper").selectOption("A4"); await shot("receipt-a4"); await page.keyboard.press("Escape");
  await page.keyboard.press("F6"); await dlg().getByText("Galle Road Guest House").click(); await scan("8901001000018"); await scan("8901001000049"); await page.getByRole("button", { name: "Credit", exact: true }).click(); await shot("credit"); await page.keyboard.press("F9"); await closeAll();
  await nav("Customers"); await shot("customers"); await page.getByRole("cell", { name: "Perera Builders" }).click(); await dlg().getByRole("button", { name: "Receive payment" }).click(); await dlg().getByLabel("Amount", { exact: true }).fill("1000"); await dlg().getByRole("button", { name: "Save" }).click(); await page.waitForTimeout(400); await shot("ledger"); await closeAll();
  await page.setViewportSize({ width: 1920, height: 1080 }); await nav("Billing"); await scan("8901001000018"); await scan("4791234567898"); await shot("wide-billing"); await page.keyboard.press("F3"); await dlg().getByRole("button", { name: "Clear bill" }).click(); await nav("Dashboard"); await shot("wide-dashboard"); await page.setViewportSize({ width: 1366, height: 768 }); await nav("Invoices"); await shot("invoices"); await nav("Reports"); await shot("report"); await page.getByRole("tab", { name: "By item" }).click(); await shot("report-items"); await nav("Dashboard"); await shot("dashboard");
  await nav("Print design"); await page.waitForTimeout(700); await shot("receipt-design"); await page.getByRole("tab", { name: "Barcode labels" }).click(); await page.getByRole("button", { name: /Sunlight Soap/ }).click(); await page.waitForTimeout(500); await shot("labels");
  await nav("Backup"); await shot("backup");
  await nav("Settings"); await shot("settings"); for (const t of ["Licence", "Users"]) if (await page.getByRole("tab", { name: t }).count()) { await page.getByRole("tab", { name: t }).click(); await shot(t.toLowerCase()); }
  await nav("Billing"); await page.getByRole("button", { name: "සිංහල" }).click(); await nav("බිල්පත්"); for (const c of ["8901001000018", "8901001000049", "4791234567898"]) await scan(c); await shot("billing-si"); await page.getByRole("button", { name: "English" }).click(); await page.keyboard.press("F3"); await dlg().getByRole("button", { name: "Clear bill" }).click();
  await page.getByRole("button", { name: "Lock" }).click(); await page.getByLabel("Username").fill("admin"); await shot("login"); await page.getByRole("button", { name: "PIN", exact: true }).click(); await page.getByLabel("PIN", { exact: true }).last().fill("2580"); await shot("pin");
});
