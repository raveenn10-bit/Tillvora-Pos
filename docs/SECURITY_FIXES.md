# Security fixes
| Fix | Files |
|---|---|
| Request limit 64 KB, 300 KB for admin and webhooks, checked with or without a stated length | `apps/worker/src/index.ts` |
| Discount codes need a fresh authenticator code | `admin.ts`, storefront `admin.tsx` |
| Preview addresses off; workers.dev answers only the release build and webhooks | `wrangler.jsonc`, `index.ts` |
| Daily copy of the database to private storage, kept 30 days, without sessions, links or codes; restore script | `backup.ts`, `jobs.ts`, `scripts/restore-backup.mjs` |
| Audit records `admin_signin`, `admin_signin_failed`, `access_refused`, `code_refused`, `signed_out_everywhere`, `backup_made` | `auth.ts`, `index.ts` |
| Email to the owner, at most once a day for each cause: 5 or more refused admin tries in an hour, held payments, orders to review, dead mail, failed backup. Counts only | `jobs.ts`, `packages/email` |
| Limits count an IPv6 /64 network as one visitor | `env.ts` |
| HSTS, frame, content and referrer headers on API answers | `index.ts` |
| Sign out on all computers and phones, customers. The same exists for admin as an API call, without a button yet | `index.ts`, `account.tsx` |
| Sign-in checked before the request is read, on release changes | `admin.ts` |
| Actions fixed to exact commits; secret, npm and Rust checks on every push and every week | `.github/workflows`, `tools/scan-secrets.py` |

| **Version 1.3.0 of the program:** the store database is encrypted with SQLCipher (AES-256). Its random key is sealed by Windows for that computer, in two copies. An existing store is converted once, after a verified backup and a comparison of every table; a power cut in the middle loses nothing | `tillvora-pos/src-tauri/core/src/db/crypt.rs` |
| One password for all automatic backups, also applied to those already on the computer | `db/backup.rs`, `src/screens/Backup.tsx` |

Other paths are under `tillvora-commerce/` unless they start with `.github` or `tools`. No database change is needed.
