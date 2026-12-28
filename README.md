# TILLVORA

| Folder | What it is |
|---|---|
| `tillvora-pos/` | The Windows shop program. Works without internet |
| `tillvora-commerce/` | The website that sells it: checkout, downloads, licences, customer account, admin |
| `shared/license-spec/` | The licence format both sides follow, with test vectors |
| `docs/` | Audit closure, tests, security, payments, admin, deployment |
| `release/` | Customer guides (PDF) and release manifest |

**Status:** the website is live with payments off. No payment has been made. Read `docs/KNOWN_LIMITATIONS.md` before selling anything.

## Run the website on your computer
```
cd tillvora-commerce
npm ci
npm run setup:local     # local-only secrets
npm run build
npm run db:local        # local database and sample files
npm run dev             # http://localhost:8787
```
Payment is a stand-in page on your own computer. Emails are printed in the terminal.

## Tests
```
cd tillvora-commerce && npm run typecheck && npm test
cd tillvora-commerce && CHROME_PATH=/path/to/chrome npm run test:e2e
cd tillvora-pos && npm ci && npm run typecheck && npm run test:core && npm run test:db
```
Building the installer: `tillvora-pos/docs/INSTALLATION_AND_BUILD_GUIDE.md`.
