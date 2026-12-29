# Backup and recovery
## Website
1. **Cloudflare time travel**, always on: any minute of the last 7 days (free plan) or 30 days (paid plan).
2. **Daily copy**, new: `backups/YYYY-MM-DD.json.gz` in the private bucket `tillvora-releases`, after 02:00 Sri Lanka time, kept 30 days. It holds buyers' names and emails: treat it as private.

Aim: lose at most a few minutes (time travel) or one day (copy); be back within an hour.

**Tested:** a copy made by the real daily job from the local test shop was restored into an empty database: 40 tables, 1,340 rows, no difference, no broken links between tables, audit log still locked. The live database itself was not restored, and its first daily copy is made after this branch is released.

### Put the database back
- Recent mistake: `npx wrangler d1 time-travel restore tillvora-commerce --timestamp=...`. Orders made after that minute are lost, so save a copy first and compare with the Payments.lk dashboard.
- Whole loss: make a new D1, apply the migrations, `node scripts/restore-backup.mjs FILE > restore.sql`, `npx wrangler d1 execute NEW --remote --file restore.sql`, then change `database_id`. Buyers sign in again and take new activation codes. Computers already activated are not affected.

### Go back to the previous website
Cloudflare, `tillvora`, Deployments, choose the one before, Rollback. This branch has no database change, so going back loses no orders.

Point before this work: D1 bookmark `00000109-00000002-00005150-f6ce5ad773a809964042c3ced89ff7be`.

**Keep outside Cloudflare:** the live licence signing key. If it is lost, new licences cannot be made for programs already sold.

## POS program
Daily backup by itself, before every update and by hand; a copy to USB; an optional password. Restore, damaged files and moving to a new computer are covered by tests.
