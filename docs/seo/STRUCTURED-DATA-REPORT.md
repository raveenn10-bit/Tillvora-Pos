# Structured data
| Type | Where | Note |
|---|---|---|
| Organization `#org`, Brand | Home, and as publisher | Galle, phone, languages. No street address, so no LocalBusiness |
| WebSite `#site` | Home | |
| SoftwareApplication `#app` | Home, features, pricing, offline | Windows 10 and 11, real functions |
| Product with Offers | Pricing | Written from live prices, only while sales are open |
| FAQPage | FAQ, trades, offline, guides, security | Each answer is tested to be on the page |
| Article | Three guides | Company as author, true dates |
| VideoObject with clips | Guide, how to buy | |
| BreadcrumbList, ItemList, ContactPage | Where they fit | |

No ratings or reviews, because there are none. Rich results are never guaranteed, and Google rarely shows FAQ results now.

Checked by our own test on every page: it parses, has a context, claims no ratings, and matches the visible text. **Not done**: Google's Rich Results Test and validator.schema.org, which need the new version to be live. Do them for `/`, `/pricing` and one guide after release.
