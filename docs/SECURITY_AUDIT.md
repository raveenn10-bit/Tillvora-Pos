# Security audit
29 December 2026. Branch `security-hardening`, compared with `main` at ef2c342.

## What the product is
Read from the repository, because several parts of the brief assume a cloud POS.

| Part | Technology | Data |
|---|---|---|
| Shop website, licences, admin | Cloudflare Worker (Hono, TypeScript), D1, private R2, React pages | Buyers, orders, licences. No shop sales |
| POS program | Windows, Tauri 2, Rust, SQLite, React | One business on one computer. It is never uploaded |

There is **no** shared POS database, no branch or device synchronisation, no subscription (one payment, lifetime licence) and no service worker that stores POS data. Those sections of the brief do not apply. What takes the place of tenant isolation is the separation between buyers on the website: see TENANT_ISOLATION_REPORT.md.

## Findings
| # | Severity | Finding | State |
|---|---|---|---|
| 1 | High (business) | The live price pages `/pricing` and `/si/pricing` told search engines not to index them (`X-Robots-Tag: noindex`), and `/llms.txt` too | Fixed |
| 2 | Medium | JSON requests had no size limit; 20 MB was read in full before it was refused | Fixed |
| 3 | Medium | Discount codes could be created or restarted with a stolen admin session alone. Every other price change already asked for an authenticator code | Fixed |
| 4 | Medium | Cloudflare preview addresses were switched on. A preview would run unfinished code on the real database and keys. Only `main` is built, so none existed | Fixed |
| 5 | Medium | The website database had no copy outside Cloudflare D1's own time travel | Fixed |
| 6 | Medium | Failed admin sign-ins and refused admin actions were not recorded, and nobody was told | Fixed |
| 7 | Medium | The installer is not code signed, so Windows shows a warning and buyers cannot check the publisher | Open, owner accepted |
| 8 | Low | Limits counted each IPv6 address alone; one connection has a very large number of them | Fixed |
| 9 | Low | The second address (workers.dev) answered every API call and passed by any rule set on the shop domain | Fixed |
| 10 | Low | API answers had no HSTS, frame or content policy headers | Fixed |
| 11 | Low | No way to end all sign-ins after losing a phone or computer | Fixed |
| 12 | Low | One admin action read the request before checking the sign-in | Fixed |
| 13 | Low | GitHub actions were named by a movable tag; no automatic secret or Rust package check | Fixed |
| 14 | Low | The shop database file on the counter computer was not encrypted | Fixed in version 1.3.0 |
| 15 | Info | 7 Rust packages are marked as no longer maintained, without a known weakness: the zbus and zvariant family (Linux build only), chrono and chrono-tz | Open, no action |
| 16 | Info | 5 style warnings from clippy in the engine | Open, no effect |

No Critical finding. No exposed secret.

## Checked and found sound
Parameterised queries throughout; server-side prices with a snapshot on every order; webhook signatures over the exact bytes, with age and replay checks; one charge, one licence; tokens stored only as hashes; `__Host-` cookies, HttpOnly, Secure, SameSite; request origin check on writes; email link plus authenticator code for admin, each code once; the same answer for known and unknown email addresses; private R2 bucket (public access is off); downloads checked on every request; strict script policy; no source maps. In the program: Argon2id passwords and PINs, lockout after 5 tries, roles checked in Rust, integer cents, transactions, database triggers that refuse changes to saved invoices, ledgers and the audit log.

## Secrets
All 32 commits on every branch and the built website were searched for ten kinds of key: none found. Test files hold made-up values only. Real keys are Cloudflare secrets. Public by design: the two licence **public** keys, the Cloudflare account and database numbers, the search verification file.

## Tools
| Tool | Result |
|---|---|
| npm audit, website and program | 0 known weaknesses |
| cargo audit | 0 known weaknesses, 7 "unmaintained" notes |
| tools/scan-secrets.py, full history | 0 found; a planted key was caught |
| cargo clippy, TypeScript | no errors |
| Gitleaks, OSV-Scanner, Semgrep rules, CodeQL, OWASP ZAP | **Not run.** Their downloads are blocked where this audit was done. The scans above and the tests stand in for part of them |
