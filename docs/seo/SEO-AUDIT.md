# Search audit, 29 December 2026
**Verified** means seen in the code, in a test, or on a live page that day. **Assumed** means it still needs the owner's Search Console.

| # | Finding | Evidence | Severity | Fix | Expected effect |
|---|---|---|---|---|---|
| 1 | Search engines could not load prices, policies, projects or versions | `robots.txt` blocked `/api/`, and these pages fetch their text from there. Verified | Critical | Four public addresses allowed; private ones still blocked | Google can read the price table and policies |
| 2 | 18 policy pages had no text of their own in the HTML | About 237 words each, all menu and footer. Verified | High | The policy in force is added to the page by the server | No longer near-identical empty pages |
| 3 | The website is not found by name | DuckDuckGo (Bing's index) shows TILLMAX, POSMAX and others for "TILLVORA POS Sri Lanka", not this site. Verified | High | Brand first in the home title, clearer organisation data, off-page plan | Needs time and links; the site was about 2 days old |
| 4 | The parent website does not mention TILLVORA | harshapex.com.lk read that day. Verified | High | Text prepared in BACKLINK-OUTREACH-PLAN.md; needs the owner | The strongest link available, and free |
| 5 | No page answered "what does a POS cost" | Rivals have pages for it and rank. Verified | High | New price guide with sourced figures | A page that can compete for the main buying question |
| 6 | Price page moved while loading | CLS 0.158. Verified | Medium | Space is kept for the package list | 0.011 |
| 7 | Slow first picture on phones | LCP 3.5 s in the laboratory. Verified | Medium | Phone picture is loaded first; smaller logo and shop pictures | 2.6 s |
| 8 | Share picture was 796 KB | Too heavy for some previews. Verified | Medium | 56 KB JPEG | Picture shows when a link is shared |
| 9 | Policy descriptions were a few words, versions page was hidden | Verified | Low | Own description for each | Better result lines |
| 10 | Old wording: "address will be added before sales open" | /contact. Verified | Low | Page rewritten | Trust |
| 11 | Skipped heading levels; button names differed from visible text | Lighthouse. Verified | Low | Corrected | Accessibility 100 on tested pages |
| 12 | No measure of visitors or AI referrals | Verified | Medium | Cookie-free totals in Admin, Visitors | Decisions from real numbers |

Already good before this work: every page is ready HTML without scripts, own titles, canonical addresses, English and Sinhala pairs, sitemap, IndexNow, 404 status, HTTPS, security headers.

Not available to me: Search Console figures, Bing Webmaster Tools, keyword volumes, real-visitor speed data.
