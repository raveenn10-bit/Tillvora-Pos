import { expect, test, type Page } from "@playwright/test";
import { spawn } from "node:child_process"; import { existsSync, mkdtempSync, rmSync } from "node:fs"; import { join } from "node:path"; import { tmpdir } from "node:os";
import { price, type Row } from "../../apps/demo/pricing"; import { products } from "../../apps/demo/data";
const SHOTS = "test-results/screens", BRIDGE = ["tillvora-dev-bridge"].map((n) => join("../tillvora-pos/src-tauri/target/debug", n)).find(existsSync);
const kept = (p: Page) => p.evaluate(async () => [localStorage.length, sessionStorage.length, document.cookie, (await indexedDB.databases()).length, (await navigator.serviceWorker.getRegistrations()).length]);
const stock = async (p: Page) => { await p.getByRole("button", { name: "Products & stock" }).click(); await expect(p.getByRole("row", { name: /White Samba Rice/ })).toBeVisible(); return p.locator("table").innerText(); };
const report = async (p: Page) => { await p.getByRole("button", { name: "Reports", exact: true }).click(); await expect(p.getByTestId("net_sales_cents")).not.toHaveText("0.00"); return p.locator("dl").innerText(); };

for (const [name, w, h, path] of [["desktop", 1366, 768, "/demo"], ["phone", 390, 844, "/demo"], ["small phone", 320, 640, "/demo"]] as const) test(`a visitor makes a bill and sees the receipt, ${name}`, async ({ page }) => {
  const problems: string[] = [], sent: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message)); page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  await page.setViewportSize({ width: w, height: h }); await page.goto(path); await page.waitForLoadState("networkidle"); page.on("request", (r) => { if (!r.url().startsWith("blob:") && !r.url().startsWith("data:")) sent.push(r.url()); });
  await expect(page.getByTestId("demo-label")).toHaveText("Interactive demo · Sample data · Changes aren’t saved."); await expect(page.getByText("Scan the first item to start a bill.")).toBeVisible();
  const s0 = await stock(page), r0 = await report(page); await page.screenshot({ path: `${SHOTS}/demo-${w}-reports.png` }); await page.getByRole("button", { name: "Billing" }).click();
  const scan = page.getByLabel("Scan"), line = (n: number) => page.getByTestId("line").nth(n);
  await scan.fill("samba rice"); await page.getByRole("option", { name: /White Samba Rice/ }).click(); await line(0).getByLabel("Unit").selectOption({ label: "g" }); await line(0).getByLabel("Quantity").fill("250");
  await scan.fill("soap"); await page.getByRole("option", { name: /Bath Soap/ }).click(); await line(1).getByRole("button", { name: "More" }).click();
  await expect(line(0)).toContainText("60.00"); await expect(line(1)).toContainText("241.00"); await expect(page.getByTestId("net-total")).toHaveText("301.00");
  await page.getByLabel("CASH amount").fill("500"); await expect(page.locator(".pos-pay")).toContainText("199.00"); await page.screenshot({ path: `${SHOTS}/demo-${w}-bill.png` });
  // the words drawn on the receipt itself
  await page.evaluate(() => { const o = CanvasRenderingContext2D.prototype.fillText; (window as any).drawn = []; CanvasRenderingContext2D.prototype.fillText = function (...a: any) { (window as any).drawn.push(a[0]); return (o as any).apply(this, a); }; });
  const preview = page.getByRole("button", { name: /Preview bill/ }), dialog = page.getByRole("dialog"), drawn = () => page.evaluate(() => { const d = (window as any).drawn as string[]; (window as any).drawn = []; return d; });
  await preview.click(); await expect(dialog.getByTestId("receipt-total")).toHaveText("301.00"); await expect(dialog.getByTestId("change")).toHaveText("199.00"); await expect(dialog.locator("canvas")).toBeVisible(); await page.waitForTimeout(1000);
  const paper = (await drawn()).join("|"); for (const x of ["Sample Mini Market", "White Samba Rice", "250 g", "60.00", "Bath Soap", "2.000", "120.50", "241.00", "301.00", "500.00", "199.00"]) expect(paper, x).toContain(x);
  await page.screenshot({ path: `${SHOTS}/demo-${w}-receipt.png` });
  await dialog.getByLabel("Bill language").selectOption("si"); await expect.poll(async () => (await drawn()).join("|")).toContain("සුදු සම්බා සහල්");
  for (const x of [/^Print/, /PDF/, /WhatsApp/, /Excel/, /CSV/, /Save/, /Download/, /Import/, /Add product/, /Hold/, /quotation/i]) await expect(page.getByRole("button", { name: x })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Back to bill" }).click(); await line(1).getByLabel("Quantity").fill("3"); await expect(page.getByTestId("net-total")).toHaveText("421.50"); await line(1).getByLabel("Discount").fill("10%"); await expect(page.getByTestId("net-total")).toHaveText("385.35");
  await preview.click(); await expect(dialog.getByTestId("receipt-total")).toHaveText("385.35"); await expect(dialog.getByTestId("change")).toHaveText("114.65"); await page.keyboard.press("Escape");
  expect(await stock(page)).toBe(s0); await page.screenshot({ path: `${SHOTS}/demo-${w}-stock.png` });
  await page.getByRole("row", { name: /White Samba Rice/ }).click(); await expect(dialog).toContainText("182.5 kg"); for (const x of [/Receive/, /Adjust/, /Edit/, /Special price$/]) await expect(dialog.getByRole("button", { name: x })).toHaveCount(0); await page.keyboard.press("Escape");
  await page.getByLabel("Filter").selectOption("low"); await expect(page.getByRole("row", { name: /Garlic/ })).toHaveCount(0); await expect(page.getByRole("row", { name: /Turmeric/ })).toBeVisible();
  expect(await report(page)).toBe(r0);
  // the bill is still open when you come back; taking a line away, then a new bill
  await page.getByRole("button", { name: "Billing" }).click(); await expect(page.getByTestId("line")).toHaveCount(2); await line(1).getByRole("button", { name: "Remove" }).click(); await expect(page.getByTestId("net-total")).toHaveText("60.00");
  await preview.click(); await dialog.getByRole("button", { name: "Start new bill" }).click(); await expect(page.getByTestId("line")).toHaveCount(0);
  await scan.fill("soap"); await page.getByRole("option", { name: /Bath Soap/ }).click(); await expect(page.getByTestId("line")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
  expect(await kept(page)).toEqual([0, 0, "", 0, 0]); expect(sent.filter((u) => !/\/assets\//.test(u))).toEqual([]);
  await page.reload(); await expect(page.getByText("Scan the first item to start a bill.")).toBeVisible(); await expect(page.getByTestId("line")).toHaveCount(0); expect(problems).toEqual([]);
});

test("every report has sample records and the parts agree", async ({ page }) => {
  await page.goto("/si/demo"); await expect(page.getByText("උදාහරණ දත්ත").first()).toBeVisible(); await page.getByRole("button", { name: "English" }).click(); await page.getByRole("button", { name: "Reports", exact: true }).click();
  const num = (s: string) => Math.round(Number(s.replace(/[,−-]/g, "")) * 100), total = num(await page.getByTestId("total_sales_cents").innerText()), profit = num(await page.getByTestId("gross_profit_cents").innerText()), back = num(await page.getByTestId("total_returns_cents").innerText());
  const col = async (n: number) => (await page.locator(`tbody td:nth-child(${n})`).allInnerTexts()).reduce((a, x) => a + num(x), 0);
  for (const t of ["By day", "By item", "By category", "By cashier", "Payment methods", "Returns", "Expenses", "Stock value", "Low stock", "Near expiry", "Customers owe", "We owe suppliers", "Activity log"]) { await page.getByRole("tab", { name: t }).click(); await expect(page.locator("tbody tr td").nth(1), t).toBeVisible(); if (t === "By day") expect(await col(3)).toBe(total); if (t === "By category") { expect(await col(2)).toBe(total); expect(await col(4)).toBeGreaterThan(profit); } if (t === "Payment methods") expect(await col(3)).toBe(total); if (t === "Returns") expect(await col(6)).toBe(back); }
  await page.getByRole("tab", { name: "Profit" }).click(); const day = new Date(Date.now() - 864e5 + 198e5).toISOString().slice(0, 10); await page.getByLabel("From").fill(day); await page.getByLabel("To", { exact: true }).fill(day); await expect.poll(async () => num(await page.getByTestId("total_sales_cents").innerText())).toBeLessThan(total); expect(num(await page.getByTestId("total_sales_cents").innerText())).toBeGreaterThan(0);
});

test("the demo's sums are the engine's sums", async () => {
  test.skip(!BRIDGE, "desktop dev bridge not built"); test.setTimeout(120_000);
  const dir = mkdtempSync(join(tmpdir(), "tv-demo-")), b = spawn(BRIDGE!, { env: { ...process.env, TILLVORA_DATA_DIR: dir, BRIDGE_PORT: "1432" }, stdio: "ignore" });
  const raw = async (cmd: string, a: object = {}) => (await (await fetch(`http://127.0.0.1:1432/ipc/${cmd}`, { method: "POST", body: JSON.stringify(a) })).json()) as Row, pos = async (c: string, a?: object) => { const r = await raw(c, a); if (r.err) throw new Error(JSON.stringify(r.err)); return r.ok; };
  try {
    for (let i = 0; i < 40; i++) { try { await pos("boot"); break; } catch { await new Promise((r) => setTimeout(r, 250)); } }
    await pos("setup", { business: { store_name: "Sums", business_type: "GROCERY", currency_code: "LKR", timezone: "Asia/Colombo", invoice_prefix: "INV", invoice_start_number: 1, language: "en" }, admin_full_name: "K", admin_username: "kamala", admin_password: "correct-horse", admin_pin: "1357", enabled_features: ["wholesale_pricing"], load_demo_data: false });
    for (const p of products) { const x = await pos("product_save", { name: p.name, category: p.category, base_unit_id: p.base_unit_id, cost_cents: p.cost_per_base_cents, retail_cents: p.retail_price_cents, wholesale_cents: p.wholesale_price_cents, reorder_micro: 0, opening_stock_micro: 0, allow_fraction: !!p.allow_fractional_qty, barcodes: [p.barcode], units: [], variants: [], active: true, tax_bps: 0, mrp_cents: 0, track_batches: false, track_serials: false, restricted: false, warranty_months: 0 }); expect(x.id).toBe(p.id); expect(x.units.map((u: Row) => [u.unit_id, u.symbol, u.price_cents]).sort()).toEqual(p.units.map((u: Row) => [u.unit_id, u.symbol, u.price_cents]).sort()); }
    let s = 7; const r = (n: number) => { s = (s * 48271) % 2147483647; return s % n; }; let good = 0, bad = 0;
    for (let i = 0; i < 400; i++) {
      const items = Array.from({ length: 1 + r(6) }, () => { const p = products[r(products.length)], u = p.units[r(p.units.length)], q = r(12) ? (u.decimal_places ? (1 + r(9999)) * 1000 : (1 + r(u.symbol === "g" || u.symbol === "ml" ? 2500 : 9)) * 1_000_000) : r(3) * 123_456; return { item_kind: "PRODUCT", product_id: p.id, unit_id: u.unit_id, qty_micro: q, discount_bps: r(5) ? 0 : r(10_500), discount_cents: r(9) ? 0 : r(3000), ...(r(8) ? {} : { price_override_cents: r(50_000) }) }; });
      const req = { client_request_id: `sums-${i}-aaaa`, pricing_mode: r(3) ? "RETAIL" : "WHOLESALE", items, invoice_discount_cents: r(3) ? 0 : r(20_000), extra_charges_cents: r(4) ? 0 : r(50_000), payments: [] };
      const real = await raw("sale_quote", req); let mine: Row | null = null, err = ""; try { mine = price(products, req); } catch (e) { err = (e as Error).message; }
      if (real.err) { bad++; expect(mine, JSON.stringify(req)).toBeNull(); expect(real.err.message).toContain(err); } else { good++; expect(mine, JSON.stringify(req)).toMatchObject(Object.fromEntries(Object.entries(real.ok).filter(([k]) => k !== "lines"))); real.ok.lines.forEach((l: Row, n: number) => { const { metadata: _m, ...rest } = l; expect(mine!.lines[n]).toMatchObject(rest); }); }
    }
    expect(good).toBeGreaterThan(150); expect(bad).toBeGreaterThan(20);
  } finally { b.kill(); rmSync(dir, { recursive: true, force: true }); }
});
