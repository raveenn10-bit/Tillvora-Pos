# Release checklist
| Gate | State |
|---|---|
| Critical and High findings fixed | Yes, on this branch |
| No exposed secret | Yes |
| Separation and role tests | Yes |
| POS workflows | Yes, 61 tests |
| Website build | Yes |
| Database changes | None |
| Backup restored | Yes, with test data |
| Security tests on a cloud staging site | **No.** Done on the local test site |
| Alerts and going back | Ready |
| Remaining risks accepted by the owner | Yes, 29 December 2026 |
| Owner's yes for release | Yes, 29 December 2026 |

## After the yes
1. Merge to `main`. Cloudflare builds and releases by itself.
2. Check: home, `/pricing` without `noindex`, `/api/health`, checkout page, customer and admin sign-in pages.
3. Next day: a `backup_made` line in the admin audit log.
4. If something fails: Rollback, see BACKUP_AND_RECOVERY.md.

Payments have been live since 29 December 2026, before this review.
