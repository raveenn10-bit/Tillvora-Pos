# Tests, 29 December 2026
| Check | Result |
|---|---|
| `scripts/check-seo.mjs`: 73 pages, titles, descriptions, canonicals, language pairs, headings, pictures, links, orphans, structured data, private pages, leaked files | Pass. Three planted faults were caught |
| Type check | Pass |
| Vitest, server | 76 of 76, one new for visit totals |
| Playwright, browser | 13 of 13, desktop and phone, with and without scripts |
| Robots rules against what pages really load | Pass |
| Lighthouse on six pages | Accessibility, best practices and SEO 100 |
| Policy text in the HTML, both languages | Seen on a local copy with an approved policy |

`check-seo` and the server tests run on GitHub for every change to main. The browser tests run on the developer's computer.

**Not tested**: the live site with these changes, Google's rich results tool, real phones, real-visitor speed, any AI search product.
