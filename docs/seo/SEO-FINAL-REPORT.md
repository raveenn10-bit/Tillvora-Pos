# Final report, 29 December 2026
**Audited**: code, 73 built pages, robots and sitemap, structured data, speed, the parent website, 13 Sri Lankan and 5 international sellers.

**The two that mattered most**: search engines were blocked from the prices and policies the pages load, and there was no page for the question buyers ask most, the price. Both are done.

**Changed**: see SEO-CHANGELOG.md. **Tested**: see SEO-TEST-RESULTS.md.

| Page | Performance | Accessibility | LCP | CLS | Blocking |
|---|---|---|---|---|---|
| / | 86 → 93 | 100 → 100 | 3.5 s → 2.6 s | 0 → 0 | 180 ms → 160 ms |
| /demo | 98 → 99 | 100 → 100 | 1.9 s → 0.8 s | 0 → 0 | 110 ms → 130 ms |
| /pricing | 91 → 98 | 98 → 100 | 2.1 s → 2.1 s | 0.158 → 0.011 | 10 ms → 20 ms |
| /si | 86 → 95 | 100 → 100 | 3.7 s → 2.5 s | 0.023 → 0.022 | 140 ms → 100 ms |
| /business/grocery | 96 → 95 | 100 → 100 | 2.6 s → 2.6 s | 0 → 0 | 40 ms → 40 ms |

## The 40 areas
- **Done in the website**: on-page, technical, content, semantic, entity, topical, internal links, GEO, AEO, AIO, LLMO, AI Overviews, ChatGPT, Perplexity and Copilot, snippets, multilingual, product, software, e-commerce, conversion, mobile, image, video, voice (question pages), E-E-A-T, web vitals, structured data, crawl, competitor.
- **Prepared, needs the owner**: off-page, local, YouTube, TikTok, Facebook, Instagram, digital PR, link building, reputation.
- **Left out on purpose**: programmatic town or keyword pages (they would be near copies), international targeting (sold in rupees, for Sri Lanka), Pinterest, Amazon, eBay, app stores, affiliate, news.

## Could not be verified
Search Console data, keyword volumes, Google's own results, AI answers, real-visitor speed.

## Needs the owner
Approved on 29 December 2026: the release, the named prices in the guide, the link on harshapex.com.lk, and AI training crawlers staying allowed.

Still to do: 1. Request indexing. 2. Mention the visit totals in the privacy policy (draft below).

> We count how many times the website is opened and which kind of site people came from. We keep daily totals only. We do not use cookies for this or store who you are.

## Release and going back
Merge `seo` into `main`; Cloudflare deploys it and adds one new table (`visit_counts`). To go back, revert the merge commit and push. The table can stay. No customer data is touched.

## Expect
A new website usually needs weeks to be listed and months to compete. No position is promised.

## Keep up
Monthly: Search Console, Admin Visitors, the seven questions. Every three months: prices in the guide.
