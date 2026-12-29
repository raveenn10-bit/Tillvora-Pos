# Test results
Run on 29 December 2026 on the code of this branch.

| Suite | Passed | Failed |
|---|---|---|
| Website, inside the Workers runtime with D1 and R2 (13 new) | 74 | 0 |
| Website, in Chrome: every page, purchase to activation with the real engine, admin with two factors | 8 | 0 |
| POS engine: money, stock, credit, returns, roles, concurrency, backup, encryption (4 new) | 44 | 0 |
| POS screens in Chrome with the real engine | 17 | 0 |
| **Total** | **143** | **0** |

During the work one new test failed because the server was stricter than expected (it refuses unknown fields); the test was corrected. One browser test failed because a new header also covered the local payment page; the header was corrected.

## Not tested
- A real card payment with the live keys.
- Printing on a real printer, barcode scanners, and opening WhatsApp on Windows.
- Load with many buyers at once; OWASP ZAP.
- Version 1.3.0 on a real shop computer with a store from 1.2.0. The conversion is tested by the engine tests, which also run on Windows during the release build.
