# Security of the search work
- No key, address of a server or customer record is in these files; the secret scan covers every commit.
- Opened to crawlers: only data that public pages already show. Admin, account, orders and checkout stay closed and need sign-in.
- `/api/seen` accepts three fields from fixed lists, needs our own Origin, is limited to 40 an hour for one address, and stores daily totals only.
- Policy text is escaped before it goes into a page.
- The build fails if a source map, settings or backup file is in the public folder.
- Links to other sellers are `nofollow noopener`.
- The demo has no server connection; its test checks that nothing is stored or sent.
- **Links to disavow**: none known, and nothing was disavowed. Look at Search Console, Links, each month.
- The earlier full review is in docs/SECURITY_AUDIT.md and docs/REMAINING_RISKS.md.
