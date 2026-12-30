/** Drives the real screens against the real Rust engine and a real SQLite file. No mocked data. */
import { test, expect, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SHOTS = "test-results/screens";
mkdirSync(SHOTS, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), "tillvora-e2e-"));
let bridge: ChildProcess, vite: ChildProcess;
const up = async (url: string) => { for (let i = 0; i < 120; i++) { try { await fetch(url); return; } catch { await new Promise((r) => setTimeout(r, 500)); } } throw new Error(`${url} did not start`); };
const startBridge = async () => { bridge = spawn("src-tauri/target/debug/tillvora-dev-bridge", { env: { ...process.env, TILLVORA_DATA_DIR: dir }, stdio: "inherit" }); await up("http://127.0.0.1:1430/ipc/boot"); };
const problems: string[] = [];

test.describe.configure({ mode: "serial" });
let page: Page;
test.beforeAll(async ({ browser }) => {
  await startBridge();
  vite = spawn("npx", ["vite"], { env: { ...process.env, VITE_DEV_BRIDGE: "/ipc" }, stdio: "ignore", detached: true });
  await up("http://localhost:1420");
  page = await browser.newPage();
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
});
test.afterAll(() => { bridge?.kill(); if (vite?.pid) process.kill(-vite.pid); rmSync(dir, { recursive: true, force: true }); });

const shot = (n: string) => page.screenshot({ path: `${SHOTS}/${n}.png` });
const nav = (n: string) => page.getByRole("navigation").getByRole("button", { name: n, exact: true }).click();
const dlg = () => page.getByRole("dialog").last();
const scan = async (code: string) => { await page.getByLabel("Scan", { exact: true }).fill(code); await page.keyboard.press("Enter"); };

test("first-time setup", async () => {
  await page.goto("/");
  await shot("01-welcome");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: /Grocery/ }).click();
  await page.getByLabel("Printing and service billing").check();
  await page.getByLabel("Quotations").check();
  await page.getByLabel("Delivery notes").check();
  await shot("02-business-type");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Enter the store name.")).toBeVisible();
  await page.getByLabel("Store name").fill("Nimal Stores");
  await page.getByLabel("Address").fill("No. 12, Matara Road, Galle");
  await page.getByRole("button", { name: "Next" }).click();
  for (const [l, v] of [["Name", "Nimal Perera"], ["Password", "nimal-pass-1"], ["Repeat password", "nimal-pass-1"], ["PIN", "2580"]]) await page.getByLabel(l, { exact: true }).fill(v);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Create store" }).click();
  await expect(page.getByTestId("recovery-key")).toHaveText(/^([A-Z2-9]{4}-){5}[A-Z2-9]{4}$/);
  await page.getByLabel("I have written the key down").check();
  await page.getByRole("button", { name: "Open TILLVORA POS" }).click();
  await expect(page.getByText("Scan the first item to start a bill.")).toBeVisible();
});

test("a new store shows zero everywhere", async () => {
  await nav("Dashboard");
  await expect(page.getByText("No sales yet.").first()).toBeVisible();
  await nav("Products & stock");
  await expect(page.getByText("No products yet.")).toBeVisible();
});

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

test("create products", async () => {
  await addProduct("White Samba Rice", "Kilogram (kg)", "240", "210", "50", "8901001000018");
  await addProduct("Sunlight Soap", "Piece (pcs)", "120.50", "95", "20", "4791234567898");
  await addProduct("Copy paper sheet", "Piece (pcs)", "6", "3.50", "500");
  await expect(page.getByRole("cell", { name: "50 kg" })).toBeVisible();
  await shot("03-products");
});

test("scan, sell 250 g and soap, cash and change", async () => {
  await nav("Billing");
  await scan("8901001000018");
  const line = page.getByTestId("line").first();
  await line.getByLabel("Unit").selectOption({ label: "g" });
  await line.getByLabel("Quantity").fill("250");
  await expect(page.getByTestId("net-total")).toHaveText("60.00");
  await scan("4791234567898");
  await scan("4791234567898");
  await expect(page.getByTestId("net-total")).toHaveText("301.00");
  await shot("04-billing");
  await page.keyboard.press("F9");
  await expect(page.getByRole("alert").filter({ hasText: "Still to pay" })).toBeVisible();
  await page.getByLabel("CASH amount").fill("500");
  await page.keyboard.press("F9");
  await expect(page.getByTestId("change")).toHaveText("199.00");
  await expect(page.getByTestId("receipt-total")).toHaveText("301.00");
  await page.waitForTimeout(600);
  await shot("05-receipt");
  await page.getByRole("dialog").getByLabel("Paper").selectOption("A4");
  await page.waitForTimeout(500);
  await shot("06-receipt-a4");
  await page.evaluate(() => { window.print = () => { document.title = `printed-${document.querySelectorAll("#print-root img").length}`; }; });
  await dlg().getByRole("button", { name: "Print", exact: true }).click();
  await expect.poll(() => page.title()).toBe("printed-1");
  await expect(dlg().getByRole("button", { name: "Reprint" })).toBeVisible();
  await dlg().getByRole("button", { name: "Save PDF" }).click();
  await expect(page.getByText(/Saved to .*INV-000001\.pdf/)).toBeVisible();
  await page.keyboard.press("Escape");
  expect(readdirSync(join(dir, "Reports"))).toContain("INV-000001.pdf");
});

test("quick items, cash notes, last bill, text size and WhatsApp", async () => {
  await nav("Billing");
  await page.getByTestId("tiles").getByRole("button", { name: /Sunlight Soap/ }).click();
  await page.getByTestId("tiles").getByRole("button", { name: /Sunlight Soap/ }).click();
  await expect(page.getByTestId("net-total")).toHaveText("241.00");
  await page.getByTestId("line").first().getByLabel("Less").click();
  await expect(page.getByTestId("net-total")).toHaveText("120.50");
  await page.getByRole("button", { name: "500", exact: true }).click();
  await expect(page.getByLabel("CASH amount")).toHaveValue("500.00");
  await page.keyboard.press("F3");
  await dlg().getByRole("button", { name: "Clear bill" }).click();
  await page.getByRole("button", { name: "Last bill" }).click();
  await expect(page.getByRole("dialog", { name: "INV-000001" })).toBeVisible();
  await page.evaluate(() => { window.open = (u) => { document.title = String(u); return null; }; });
  await dlg().getByRole("button", { name: "WhatsApp" }).click();
  await dlg().getByLabel("Phone").fill("077 123 4567");
  await dlg().getByRole("button", { name: "Open WhatsApp" }).click();
  await expect(page).toHaveTitle(/^https:\/\/wa\.me\/94771234567\?text=.*INV-000001.*301\.00/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const px = () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  const before = await px();
  for (const w of [[1100, 640], [1366, 768], [1920, 1080]]) {
    await page.setViewportSize({ width: w[0], height: w[1] });
    for (let i = 0; i < 4; i++) {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      await expect(page.getByRole("button", { name: /Save & print/ })).toBeInViewport({ ratio: 1 });
      if (i === 0 || i === 2) await shot(`size-${w[0]}-${i}`);
      await page.getByRole("button", { name: "Text size" }).click();
    }
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  expect(await px()).toBe(before);
});

test("too much stock is refused on screen and by the engine", async () => {
  await scan("4791234567898");
  await page.getByLabel("Quantity", { exact: true }).fill("999");
  await page.getByRole("button", { name: "Exact" }).click();
  await page.keyboard.press("F9");
  await expect(page.getByRole("alert").filter({ hasText: "Not enough stock of Sunlight Soap" })).toBeVisible();
  await page.getByLabel("Quantity", { exact: true }).fill("abc");
  await expect(page.getByText("Check the quantity of Sunlight Soap")).toBeVisible();
  await page.keyboard.press("F3");
  await dlg().getByRole("button", { name: "Clear bill" }).click();
});

test("hold, recall, and an unfinished bill survives a restart", async () => {
  await scan("4791234567898");
  await expect(page.getByTestId("line")).toHaveCount(1);
  await page.keyboard.press("F4");
  await expect(page.getByText("Bill held.")).toBeVisible();
  await page.keyboard.press("F5");
  await dlg().getByText("Sunlight Soap +0").click();
  await expect(page.getByTestId("line")).toHaveCount(1);
  await page.waitForTimeout(1300);
  bridge.kill(); await new Promise((r) => setTimeout(r, 400)); await startBridge();
  await page.reload();
  await page.getByLabel("Username").fill("admin");
  await page.getByLabel("Password", { exact: true }).fill("nimal-pass-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByTestId("line")).toHaveCount(1);
  await expect(page.getByTestId("net-total")).toHaveText("120.50");
  await page.keyboard.press("F3");
  await dlg().getByRole("button", { name: "Clear bill" }).click();
});

test("services with a rate table on a mixed bill", async () => {
  await nav("Services & rates");
  await page.getByRole("button", { name: "Add service" }).click();
  await dlg().getByLabel("Service", { exact: true }).fill("Printing");
  await dlg().getByLabel(/Standard rate/).fill("20");
  await dlg().getByLabel(/Uses stock/).selectOption({ label: "Copy paper sheet" });
  await dlg().getByRole("button", { name: "Add rate" }).click();
  await dlg().getByLabel("Rate", { exact: true }).fill("10");
  await dlg().getByRole("button", { name: "Save" }).click();
  await nav("Billing");
  await page.getByRole("button", { name: "Print / service" }).click();
  await dlg().getByLabel("Pages").fill("5");
  await dlg().getByLabel("Copies").fill("3");
  await dlg().getByLabel("Sides").selectOption({ label: "Both sides" });
  await expect(dlg().getByText("150.00")).toBeVisible();
  await dlg().getByRole("button", { name: "Add to bill" }).click();
  await scan("4791234567898");
  await expect(page.getByTestId("net-total")).toHaveText("270.50");
  await page.getByRole("button", { name: "Card", exact: true }).click();
  await page.getByLabel("Reference").fill("SLIP-77");
  await page.keyboard.press("F9");
  await expect(page.getByTestId("receipt-total")).toHaveText("270.50");
  await page.keyboard.press("Escape");
  await nav("Products & stock");
  await expect(page.getByRole("cell", { name: "491 pcs" })).toBeVisible();
});

test("customer credit, statement and payment", async () => {
  await nav("Customers");
  await page.getByRole("button", { name: "Add customer" }).click();
  await dlg().getByLabel("Name", { exact: true }).fill("Perera Builders");
  await dlg().getByLabel(/Credit limit/).fill("5000");
  await dlg().getByRole("button", { name: "Save" }).click();
  await nav("Billing");
  await page.keyboard.press("F6");
  await dlg().getByText("Perera Builders").click();
  await scan("4791234567898");
  await expect(page.getByTestId("net-total")).toHaveText("120.50");
  await page.getByRole("button", { name: "Credit", exact: true }).click();
  await page.keyboard.press("F9");
  await expect(page.getByTestId("receipt-total")).toHaveText("120.50");
  await page.keyboard.press("Escape");
  await nav("Customers");
  await page.getByRole("cell", { name: "Perera Builders" }).click();
  await dlg().getByRole("button", { name: "Receive payment" }).click();
  await dlg().getByLabel("Amount", { exact: true }).fill("100");
  await dlg().getByRole("button", { name: "Save" }).click();
  await expect(dlg().getByText("20.50").first()).toBeVisible();
  await shot("07-ledger");
  await page.keyboard.press("Escape");
});

test("return, correct and cancel saved invoices", async () => {
  await nav("Invoices");
  await page.getByRole("cell", { name: "INV-000001" }).click();
  await dlg().getByRole("button", { name: "Return items" }).click();
  await dlg().getByLabel("Return Sunlight Soap").fill("1");
  await dlg().getByLabel("Reason").fill("Wrong item");
  await dlg().getByRole("button", { name: "Refund" }).click();
  await expect(dlg().getByText("RET-000001: −120.50 (Wrong item)")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("cell", { name: "INV-000002" }).click();
  await dlg().getByRole("button", { name: "Correct" }).click();
  await expect(page.getByText("Correcting INV-000002")).toBeVisible();
  await expect(page.getByTestId("line")).toHaveCount(2);
  await page.getByTestId("line").nth(1).getByLabel("Remove").click();
  await expect(page.getByTestId("net-total")).toHaveText("150.00");
  await page.getByRole("button", { name: "Exact" }).click();
  await page.keyboard.press("F9");
  await dlg().getByLabel("Reason").fill("Soap not taken");
  await dlg().getByRole("button", { name: "Save" }).click();
  await page.keyboard.press("F9");
  await expect(page.getByTestId("receipt-total")).toHaveText("150.00");
  await page.keyboard.press("Escape");
  await nav("Invoices");
  await expect(page.getByText("Revised")).toBeVisible();
  await shot("08-invoices");
});

test("quotation becomes an invoice", async () => {
  await nav("Billing");
  await scan("8901001000018");
  await page.getByRole("button", { name: "Save as quotation" }).click();
  await expect(page.getByText("QT-000001")).toBeVisible();
  await page.getByRole("table").getByRole("button", { name: "Billing" }).click();
  await expect(page.getByTestId("net-total")).toHaveText("240.00");
  await page.getByRole("button", { name: "Exact" }).click();
  await page.keyboard.press("F9");
  await expect(page.getByTestId("receipt-total")).toHaveText("240.00");
  await page.keyboard.press("Escape");
});

test("purchases raise stock and what we owe", async () => {
  await nav("Suppliers");
  await page.getByRole("button", { name: "Add supplier" }).click();
  await dlg().getByLabel("Name", { exact: true }).fill("Lanka Traders");
  await dlg().getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await nav("Purchases");
  await page.getByRole("button", { name: "Receive goods" }).click();
  await dlg().getByRole("combobox", { name: "Supplier" }).selectOption({ label: "Lanka Traders" });
  await dlg().getByLabel("Find product").fill("samba");
  await dlg().getByRole("button", { name: /White Samba Rice/ }).click();
  await dlg().getByLabel("Qty").fill("25");
  await dlg().getByLabel("Cost price").fill("200");
  await dlg().getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("cell", { name: "5,000.00" })).toBeVisible();
});

test("reports agree with the bills made", async () => {
  await nav("Reports");
  // 301.00 + 120.50 credit + 150.00 corrected + 240.00 quotation - 120.50 returned
  await expect(page.getByTestId("net_sales_cents")).toHaveText("691.00");
  await shot("09-report");
  await page.getByRole("button", { name: "Excel" }).click();
  await expect(page.getByText(/Saved to .*xlsx/)).toBeVisible();
  await page.getByRole("tab", { name: "By item" }).click();
  await expect(page.getByRole("cell", { name: "White Samba Rice" })).toBeVisible();
  await nav("Dashboard");
  await page.waitForTimeout(500); await shot("10-dashboard");
});

test("dashboard: compare, move, resize and remove cards, and the layout stays", async () => {
  const card = (n: string) => page.getByRole("region", { name: n, exact: true });
  await expect(card("Net sales")).toContainText("691.00");
  await expect(card("Net sales")).toContainText("Nothing in the last period");
  await page.getByLabel("Period").selectOption("1"); await expect(card("Net sales")).toContainText("691.00"); await page.getByLabel("Period").selectOption("7");
  await page.getByRole("button", { name: "Customise" }).click();
  await page.getByRole("button", { name: "Remove: Bills" }).click(); await expect(card("Bills")).toHaveCount(0);
  const before = (await card("Net sales").boundingBox())!, corner = (await card("Net sales").locator("[data-resize]").boundingBox())!;
  await page.mouse.move(corner.x + 10, corner.y + 10); await page.mouse.down(); await page.mouse.move(corner.x + before.width, corner.y + 12, { steps: 6 }); await page.mouse.up();
  expect((await card("Net sales").boundingBox())!.width).toBeGreaterThan(before.width * 1.8);
  const grip = (await page.getByRole("button", { name: "Move: Average bill", exact: true }).boundingBox())!, first = (await card("Net sales").boundingBox())!;
  await page.mouse.move(grip.x + 20, grip.y + 8); await page.mouse.down(); await page.mouse.move(first.x + 60, first.y + 60, { steps: 8 }); await page.mouse.up();
  const order = () => page.locator("[data-card]").evaluateAll((l) => l.slice(0, 2).map((e) => (e as HTMLElement).dataset.card));
  expect(await order()).toEqual(["average", "net"]); await shot("15-customise");
  await page.getByRole("button", { name: "Save layout" }).click(); await expect(page.getByRole("button", { name: "Customise" })).toBeVisible();
  const kept = await order();
  await page.reload();
  await nav("Dashboard"); await expect(card("Net sales")).toBeVisible(); expect(await order()).toEqual(kept); await expect(card("Bills")).toHaveCount(0);
  await page.getByRole("button", { name: "Customise" }).click(); await page.getByRole("button", { name: "Reset" }).click(); await expect(card("Bills")).toBeVisible();
});

test("wholesale: a free issue goes on the bill as free and takes stock", async () => {
  await nav("Billing");
  await page.getByRole("button", { name: "Wholesale" }).click();
  await scan("4791234567898");
  await page.getByRole("button", { name: "Add free issue" }).click();
  await expect(page.getByTestId("line")).toHaveCount(2);
  await expect(page.getByTestId("line").nth(1)).toContainText("Free");
  await shot("12-free-issue");
  await page.getByLabel("CASH amount").fill("5000");
  await page.keyboard.press("F9");
  await expect(page.getByTestId("change")).toBeVisible();
  await dlg().getByLabel("Bill design").selectOption("wholesale");
  await page.waitForTimeout(500);
  await shot("13-free-bill");
  await page.keyboard.press("Escape");
});

test("shift, label and print design screens", async () => {
  await nav("Shift & cash");
  await page.getByLabel("Opening cash").fill("1000");
  await page.getByRole("button", { name: "Open shift" }).click();
  await page.getByRole("button", { name: "Close shift" }).click();
  await dlg().getByLabel("1000").fill("1");
  await dlg().getByRole("button", { name: "Close shift" }).click();
  await expect(dlg().getByText("Difference")).toBeVisible();
  await page.evaluate(() => { window.print = () => { document.title = `shift-${document.querySelectorAll("#print-root img").length}`; }; });
  await dlg().getByRole("button", { name: "Print shift report" }).click();
  await expect(page).toHaveTitle("shift-1");
  await page.keyboard.press("Escape");
  await nav("Print design");
  await page.waitForTimeout(600);
  await shot("11-receipt-design");
  // Every design, language and paper draws, and each paper keeps its own saved design
  const design = page.getByRole("group", { name: "Bill language" });
  for (const paper of ["THERMAL_58MM", "THERMAL_80MM", "A5", "A4"]) {
    await page.getByLabel("Paper").selectOption(paper);
    for (const style of [0, 1, 2]) for (const l of ["සිංහල", "English", "සිංහල + English"]) {
      await page.locator("button[aria-pressed]:has(canvas)").nth(style).click();
      await design.getByRole("button", { name: l, exact: true }).click();
      await page.waitForTimeout(260);
      const c = page.locator("canvas").last();
      expect(await c.evaluate((e: HTMLCanvasElement) => { const d = e.getContext("2d")!.getImageData(0, 0, e.width, e.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 128) n++; return n; })).toBeGreaterThan(5000);
      writeFileSync(`${SHOTS}/bill-${paper}-${style}-${l === "English" ? "en" : l === "සිංහල" ? "si" : "both"}.png`, Buffer.from((await c.evaluate((e: HTMLCanvasElement) => e.toDataURL("image/png"))).split(",")[1], "base64"));
    }
  }
  // The shop's own words and choices are drawn, saved and kept
  const ink = () => page.locator("canvas").last().evaluate((e: HTMLCanvasElement) => e.toDataURL().length);
  await page.getByLabel("Paper").selectOption("THERMAL_58MM"); await page.waitForTimeout(400); const plain = await ink();
  await page.getByLabel("Line under the store name").fill("අසමසම මිලක්, සැමදා ඉතිරියක්"); await page.getByLabel("Heading on the bill").fill("TAX INVOICE"); await page.getByLabel("Item codes").uncheck(); await page.getByLabel("Signature lines").check(); await page.waitForTimeout(400);
  expect(await ink()).not.toBe(plain); await shot("14-own-design");
  await page.getByRole("button", { name: "Save this design" }).click(); await expect(page.getByText("Saved.").last()).toBeVisible();
  await nav("Billing"); await nav("Print design"); await page.getByLabel("Paper").selectOption("THERMAL_58MM");
  await expect(page.getByLabel("Heading on the bill")).toHaveValue("TAX INVOICE"); await expect(page.getByLabel("Item codes")).not.toBeChecked(); await expect(page.getByLabel("Signature lines")).toBeChecked();
  await page.getByLabel("Paper").selectOption("A4"); await page.waitForTimeout(200);
  await page.locator("button[aria-pressed]:has(canvas)").nth(0).click();
  await page.getByRole("button", { name: "Save this design" }).click();
  await expect(page.getByText("Saved.").last()).toBeVisible();
  await page.getByLabel("Paper").selectOption("THERMAL_80MM");
  await page.locator("button[aria-pressed]:has(canvas)").nth(1).click();
  await page.getByRole("button", { name: "Save this design" }).click();
  await expect(page.getByText("Saved.").last()).toBeVisible();
  await page.getByLabel("Paper").selectOption("A4");
  await expect(page.locator("button[aria-pressed]:has(canvas)").nth(0)).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Paper").selectOption("THERMAL_80MM");
  await expect(page.locator("button[aria-pressed]:has(canvas)").nth(1)).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("tab", { name: "Barcode labels" }).click();
  await page.getByRole("button", { name: /Sunlight Soap/ }).click();
  await page.waitForTimeout(500);
  await shot("12-labels");
});

test("cashier sees less, and a discount needs the manager", async () => {
  await nav("Settings");
  await page.getByRole("tab", { name: "Users" }).click();
  await page.getByRole("button", { name: "Add user" }).click();
  await dlg().getByLabel("Name", { exact: true }).fill("Kamala");
  await dlg().getByLabel("Username").fill("kamala");
  await dlg().getByLabel("Password", { exact: true }).fill("kamala-pass");
  await dlg().getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("cell", { name: "Kamala", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByLabel("Username").fill("kamala");
  await page.getByLabel("Password", { exact: true }).fill("kamala-pass");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("navigation").getByRole("button", { name: "Settings" })).toHaveCount(0);
  await expect(page.getByRole("navigation").getByRole("button", { name: "Reports" })).toHaveCount(0);
  await scan("4791234567898");
  await page.getByLabel("Discount", { exact: true }).fill("10%");
  await expect(page.getByTestId("net-total")).toHaveText("108.45");
  await page.getByRole("button", { name: "Exact" }).click();
  await page.keyboard.press("F9");
  await expect(dlg().getByText("Give an item discount")).toBeVisible();
  await shot("13-approval");
  await dlg().getByLabel("Username").fill("admin");
  await dlg().getByLabel("Password").fill("2580");
  await dlg().getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("receipt-total")).toHaveText("108.45");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Sign out" }).click();
});

test("backup, then restore brings the store back", async () => {
  await page.getByLabel("Username").fill("admin");
  await page.getByLabel("Password", { exact: true }).fill("nimal-pass-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await nav("Backup");
  await expect(page.getByText(/store database is encrypted/)).toBeVisible();
  await expect(page.getByText(/opened by anyone/)).toBeVisible();
  await page.getByRole("button", { name: "Set backup password" }).click();
  await page.getByLabel("New backup password").fill("shop-backup-1");
  await page.getByLabel("Type it again").fill("shop-backup-2");
  await page.getByLabel("Your sign-in password").fill("nimal-pass-1");
  await page.getByRole("button", { name: "Protect all backups" }).click();
  await expect(page.getByText("The two passwords are not the same.").first()).toBeVisible();
  await page.getByLabel("Type it again").fill("shop-backup-1");
  await page.getByRole("button", { name: "Protect all backups" }).click();
  await expect(page.getByText("Automatic backups are protected with your password.")).toBeVisible();
  await shot("16-protection");
  await page.getByRole("button", { name: "Back up now" }).click();
  await expect(page.getByText(/Backup checked and saved/)).toBeVisible();
  await nav("Products & stock");
  await addProduct("Added after backup", "Piece (pcs)", "10", "5", "1");
  await nav("Backup");
  await page.getByRole("table").getByRole("button", { name: "Restore" }).first().click();
  await expect(page.getByText(/Nimal Stores, made/)).toBeVisible();
  await shot("14-restore");
  await page.getByLabel("Your password").fill("nimal-pass-1");
  await page.getByRole("button", { name: "Replace store with this backup" }).click();
  await page.getByLabel("Username").fill("admin");
  await page.getByLabel("Password", { exact: true }).fill("nimal-pass-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await nav("Products & stock");
  await expect(page.getByRole("cell", { name: /White Samba Rice/ })).toBeVisible();
  await expect(page.getByText("Added after backup")).toHaveCount(0);
});

test("Sinhala and dark theme", async () => {
  await page.getByRole("button", { name: "සිංහල" }).click();
  await nav("බිල්පත්");
  await scan("8901001000018");
  await expect(page.getByTestId("net-total")).toHaveText("240.00");
  await shot("15-billing-sinhala");
  await page.getByRole("button", { name: "Light or dark" }).click();
  await shot("16-billing-dark");
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  expect(wide).toBe(false);
  expect(problems).toEqual([]);
});
