import { expect, test } from "@playwright/test";
test("search and answer engines can read the site", async ({ request, page }) => {
  const map = await (await request.get("/sitemap.xml")).text(), paths = [...map.matchAll(/<loc>https:\/\/[^/<]+([^<]*)<\/loc>/g)].map((m) => m[1] || "/");
  expect(paths.length).toBeGreaterThan(30);
  const titles = new Set<string>();
  for (const p of paths) {
    const r = await request.get(p), h = await r.text(); expect(r.status(), p).toBe(200); expect(h, p).not.toContain('content="noindex"');
    const t = h.match(/<title>(.*?)<\/title>/)![1]; expect(titles.has(t), `${p} repeats a title`).toBe(false); titles.add(t);
    expect(h.match(/<h1/g)?.length, p).toBe(1);
    for (const [, j] of h.matchAll(/ld\+json">(.*?)<\/script>/g)) { const d = JSON.parse(j); expect(d["@context"]).toBe("https://schema.org"); expect(j, p).not.toMatch(/aggregateRating|"review"/); }
  }
  // Every answer given to machines is also on the page for people
  const faq = await (await request.get("/business/hardware")).text(), g = JSON.parse(faq.match(/ld\+json">(.*?)<\/script>/)![1])["@graph"].find((x: any) => x["@type"] === "FAQPage");
  await page.goto("/business/hardware"); for (const q of g.mainEntity) await expect(page.getByText(q.acceptedAnswer.text)).toBeVisible();
  for (const [f, type] of [["favicon.ico", "icon"], ["favicon.svg", "svg"], ["favicon-192.png", "png"]]) { const r = await request.get(`/${f}`); expect(r.status(), f).toBe(200); expect(r.headers()["content-type"]).toContain(type); expect(faq).toContain(`href="/${f}"`); }
  const llms = await (await request.get("/llms.txt")).text(); expect(llms).toContain("one payment"); expect(llms).not.toContain("undefined");
  expect(await (await request.get("/pricing")).text()).toContain("LKR 10,000");
});
