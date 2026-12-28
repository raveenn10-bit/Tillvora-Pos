# Website admin guide

## First administrator
```
SESSION_SECRET=<the same value stored in Cloudflare> npm run admin:make -- you@example.com "Your name" owner > admin.sql
npx wrangler d1 execute DB --remote --file admin.sql
```
Add the authenticator secret it shows to an authenticator app, then delete `admin.sql`. Sign in at `/admin` with the emailed link and the 6-digit code.

## Roles
| Role | Can do |
|---|---|
| owner | Everything |
| admin | Orders, customers, licences, products. Not: approve refunds, settings, publish |
| support | Look up, resend email, answer questions, request refunds |
| finance | Approve refunds, see activity |
| release | Prepare and publish releases |

Important actions ask for a new code each time. A code works once, so wait for the next one between two actions. Every action is in **Activity**, which nobody can edit.

## Publish a version
1. Build and **sign** the installer. Scan it.
2. **Releases**, **New release**, upload the installer and the guides. The checksum is compared on arrival. A file over 95 MB (the installer with WebView2 inside) goes up from a computer signed in to Cloudflare: `npm run release:upload -- 1.1.0 installer path/to/TillvoraPOS-Setup-v1.1.0.exe`. Files over 300 MB are refused.
3. **Mark checked**: say whether it is signed and the scan result.
4. **Publish**. Published files cannot be changed. To fix one, publish a new version and withdraw the old.

## Computer changes
**Licences** lists the requests. Approving frees the slot. It cannot switch the old computer off, so read the reason before you approve.

## Open or stop sales
**Settings** shows what is still missing. **Stop sales** takes effect at once and does not affect paid customers.
