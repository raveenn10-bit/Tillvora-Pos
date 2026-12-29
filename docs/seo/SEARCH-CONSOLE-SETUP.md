# Steps only the owner can do
Verification is in place from earlier work; I could not open the account to confirm it today.

## Google, 10 minutes, after release
1. search.google.com/search-console, choose the property for pos.harshapex.com.lk.
2. Sitemaps: `sitemap.xml` should say Success. If it is missing, add it.
3. URL inspection, one at a time, then **Request indexing**: `/`, `/pricing`, `/demo`, `/guides/pos-system-price-sri-lanka`, `/si`, `/si/guides/pos-system-price-sri-lanka`.
4. For `/pricing` press **Test live URL**, View tested page, Screenshot. The prices must be visible. Before this release they were blocked.
5. Settings, robots.txt report: no errors.
6. Each month: Performance, Pages, Core Web Vitals, Manual actions, Security, and the generative AI report if your account has it.

## Bing, 5 minutes
bing.com/webmasters, **Import from Google Search Console**. Bing also feeds DuckDuckGo and Copilot. IndexNow already tells Bing about changes after each release.

The Google Indexing API is not used: it is for job adverts and live streams.
