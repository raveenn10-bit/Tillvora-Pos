/** Pictures of the email and the invoice with sample data, to look at after a change. */
import { test } from "@playwright/test"; import { render } from "../../packages/email"; import { readFileSync } from "node:fs";
const b64 = (f: string) => readFileSync(`apps/storefront/public/${f}`).toString("base64");
test("email", async ({ browser }) => {
  for (const [l, w] of [["en", 620], ["si", 390]] as const) { const p = await browser.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: 2 }), m = render("paid", l, { order: "ord_e3k69gaqtyluefi81kvzcz1d", name: "Nimal Perera", item: "TILLVORA POS Professional x 1", total: "LKR 25,000.00", url: "https://pos.harshapex.com.lk/account", guide: "https://pos.harshapex.com.lk/how-to-buy", receipt: "R-1001", licences: "lic_qksrjce91w15v4icuej7hzbp", codes: "TLV-ABCDE-FGHJK-LMNPQ-RSTUV", computers: "3", updates: "28 December 2027", support: "28 December 2027" }, "k", "nimal@example.com");
    await p.setContent(m.html.replace("https://pos.harshapex.com.lk/logo.png", `data:image/png;base64,${b64("logo.png")}`).replace("https://pos.harshapex.com.lk/img/smart-mail.png", `data:image/png;base64,${b64("img/smart-mail.png")}`)); await p.waitForTimeout(300); await p.screenshot({ path: `/tmp/lg/mail-${l}.png`, fullPage: true }); }
});
test("invoice", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 1000 }); await page.goto("/checkout?edition=professional"); await page.getByTestId("total").waitFor(); await page.getByLabel("Your name").fill("Nimal Perera"); await page.getByLabel("Email").fill(`nimal${Date.now()}@example.com`); await page.getByLabel("Shop name (optional)").fill("Nimal Stores"); await page.getByRole("checkbox").check(); await page.getByRole("button", { name: "Pay by card" }).click(); await page.getByRole("button", { name: "Payment succeeds" }).click(); await page.locator(".winhelp").screenshot({ path: "/tmp/lg/winhelp.png" });
  await page.goto((await page.getByRole("link", { name: "Open the invoice" }).getAttribute("href"))!); await page.screenshot({ path: "/tmp/lg/invoice.png", fullPage: true });
});
