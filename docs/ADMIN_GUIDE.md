# Website admin guide

## First administrator
Add a row to `admin_users` with an empty `totp_secret_enc`, and the role in `role_assignments`. The person opens `/admin`, asks for a link, and sets up the authenticator app at the first sign-in. The key is shown only then. `npm run admin:make` is the other way, when you know the session secret.

If someone loses the phone, set their `totp_secret_enc` to an empty text in D1. They set up a new one at the next sign-in.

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
