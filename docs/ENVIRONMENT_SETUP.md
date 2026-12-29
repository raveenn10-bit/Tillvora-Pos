# Environments
| | Local test | Sandbox | Live |
|---|---|---|---|
| Database and files | On the developer's computer | The live database, orders marked `test` | Cloudflare D1 and R2 |
| Payments | Built-in stand-in, works on localhost only | Payments.lk `sk_test_` | Payments.lk `sk_live_` |
| Licence key | Test key | `sandbox-2026-a` | `live-2026-a` |
| Program | Development build | sandbox build | stable build |

`PAYMENTS_MODE` in `wrangler.jsonc` decides, on the server only. Admin always shows the mode. A sandbox licence does not work in the program for sale.

Local: in `tillvora-commerce`, `npm ci`, `npm run setup:local`, `npm run db:local`, `npm run dev`. All tests in TEST_RESULTS.md used this; it cannot reach live data.

**A separate staging site in the cloud does not exist.** It needs its own Worker, D1, R2, sandbox secrets typed in by the owner, and Cloudflare Access in front.

## Secrets, by name
Set in Cloudflare, `tillvora`, Settings, Variables and secrets: `PAYMENTS_LK_SECRET_KEY`, `PAYMENTS_LK_WEBHOOK_SECRET`, `PAYMENTS_LK_LIVE_SECRET_KEY`, `PAYMENTS_LK_LIVE_WEBHOOK_SECRET`, `LICENSE_SIGNING_PRIVATE_KEY`, `LICENSE_LIVE_SIGNING_PRIVATE_KEY`, `RESEND_API_KEY`, `SESSION_SECRET`. If one is missing, the part that needs it stays closed. GitHub holds none: the release build proves itself with a signed statement.
