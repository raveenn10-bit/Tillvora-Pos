# Speed
Lighthouse 12, phone settings, on a **local copy**, before → after. This is a laboratory result, not real visitors.

| Page | Performance | Accessibility | LCP | CLS | Blocking |
|---|---|---|---|---|---|
| / | 86 → 93 | 100 → 100 | 3.5 s → 2.6 s | 0 → 0 | 180 ms → 160 ms |
| /demo | 98 → 99 | 100 → 100 | 1.9 s → 0.8 s | 0 → 0 | 110 ms → 130 ms |
| /pricing | 91 → 98 | 98 → 100 | 2.1 s → 2.1 s | 0.158 → 0.011 | 10 ms → 20 ms |
| /si | 86 → 95 | 100 → 100 | 3.7 s → 2.5 s | 0.023 → 0.022 | 140 ms → 100 ms |
| /business/grocery | 96 → 95 | 100 → 100 | 2.6 s → 2.6 s | 0 → 0 | 40 ms → 40 ms |

The new price guide: 98, LCP 2.1 s. Best practices and SEO were 100 everywhere.

Home is still a little over the 2.5 s goal in this test. The largest part is the main script (415 KB before compression), which holds the text of every page. Splitting it by page is the next step if real data shows a problem.

Real-visitor numbers (LCP, INP, CLS at the 75th percentile) appear in Search Console only after enough visits. After each release GitHub now measures the live pages too. Motion stays, and is off for people who ask for less.
