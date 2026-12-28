# Security review

A review by the developer, not an outside penetration test or a certification.

| Threat | Protection | Checked by |
|---|---|---|
| Fake or altered payment message | HMAC over the raw bytes, 5-minute limit, constant-time check | web tests: 10 forged or damaged forms |
| Changed price, currency, order or test/live | Compared with the saved attempt; mismatch is kept for a person, never fulfilled | web tests |
| Repeated or simultaneous messages | Unique constraints, one atomic batch | web test: 6 at once give 1 payment, 1 receipt |
| Typing a "success" address | The page asks the server, the server asks the provider | web test |
| Opening someone else's order, file or receipt | Ownership checked on every request; answers 404 | web tests |
| Copied or edited licence | Ed25519, bound to one computer | Rust and web tests |
| Two computers racing for the last slot | One SQL statement reserves it | web test: 5 at once give 1 |
| Stolen admin session | Email link and authenticator, 8 hours, a fresh code for important actions, codes work once | web tests |
| Requests from another site | Origin check, `SameSite`, `__Host-` cookies | web tests |
| Script or SQL in text | Prepared statements, escaping, content security policy | web tests |
| A cashier calling management actions | Permission table inside the engine | `engine.rs` |
| A harmful backup file | Size, path, count and checksum limits before anything changes | `hostile_archives_change_nothing` |

**Not stored:** card numbers, card expiry, CVV, message bodies from the payment provider, or anything from a shop.

## Dependencies
- npm, both projects: 0 known vulnerabilities on 28 December 2026, development tools included.
- Rust: `cargo audit` found 9 advisories. The packages used on Windows were upgraded (SQLite, zip, Ed25519), which closed 8. One remains, in `zbus`, a Linux-only package that is not in the Windows program. `chrono`, `chrono-tz` and three Linux-only packages are listed as unmaintained; plan to replace the first two.
- Lists: `sbom/`.

## Accepted risks
- An activated computer cannot be switched off from a distance. This is by design.
- Someone with administrator rights on the shop computer can read the live database. Use BitLocker.
- A determined person can change the program on their own computer to skip the licence. Signing makes changes visible but does not prevent them.
- Sign-in links are as safe as the customer's email.

## If a key leaks
Payment key: replace it in the Payments.lk dashboard, then `wrangler secret put`. Licence key: stop sales, ship a desktop version with a new public key, switch the website, reissue. Session secret: replacing it makes every admin's authenticator setup invalid, so add them again.
