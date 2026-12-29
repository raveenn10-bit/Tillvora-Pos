# Technical report
- **Rendering**: 73 public pages are ready HTML. Prices and policies come from the database and are added to the HTML by the Worker (`/pricing`, nine policies, both languages).
- **robots.txt**: `/api/` stays closed except `/api/media/`, `/api/catalog`, `/api/policies/`, `/api/portfolio` and `/api/releases/public`, which public pages need. The answers carry `X-Robots-Tag: noindex`, so the data itself is not listed. Private areas are protected by sign-in on the server; robots.txt is not a lock.
- **Sitemap**: 73 addresses with language pairs. Each is tested to answer 200, be public and be linked from another page.
- **Languages**: `en`, `si` and `x-default`, tested both ways. Pages with no Sinhala version have no pair.
- **Addresses**: nothing was renamed, so no redirects were needed. Suggested paths such as /retail-pos, /grocery-pos and /billing-software were **not** made: `/business/*`, `/features` and `/` already answer those searches, and copies would compete with each other.
- **Crumbs**: visible path on trade pages, guides and the protection page, matching the structured data.
- **Pictures**: AVIF and WebP with fixed sizes. New 320-pixel shop pictures, 1.8 KB logo.
- **Not added**: a video sitemap (both videos are already in VideoObject data on their own pages).
- **AI training crawlers** (GPTBot, Google-Extended, CCBot) are allowed today, as before. This is the owner's choice. To refuse training but stay in AI search, block those three and keep OAI-SearchBot, PerplexityBot, Claude-SearchBot, Googlebot and Bingbot.
