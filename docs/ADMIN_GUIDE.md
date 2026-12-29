# Website admin guide

## First administrator
**Signing in.** Email and password. The first time, or when the password is forgotten, choose "First time, or forgot the password?": an emailed link opens the page where the password is chosen, with a code from the authenticator app. Each new phone or computer asks for that code once and is then remembered for 180 days. Sensitive actions (prices, refunds, releases, settings) always ask for a fresh code.

**Who may sign in.** Only the address in `ADMIN_EMAIL` (`wrangler.jsonc`). Every other address is refused, also when it is in the database. To add a helper later, this check has to be widened first.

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

## Packages, prices and codes
**Packages and prices**: edit a package, set its price, run a promotion between two dates, make a discount code. The website follows within a minute. A new package stays hidden until its price is approved and you switch it on. Old orders keep their terms.

## Policies
**Policies** holds nine texts in English and Sinhala. Fill in the part "To be decided by the owner", remove that heading, and approve. An approved text cannot change; editing it starts a new version. Each order records which versions the buyer accepted, and when.

## Publish a version
1. Change `version` in `release/RELEASE.json`, `tillvora-pos/package.json`, `tauri.conf.json` and both `Cargo.toml` files, and push. GitHub builds, tests and scans the installer on Windows and stores it.
2. The **sandbox** build is published for test purchases. The build **for sale** appears as "verified" in **Releases**.
3. Press **Publish** when you are ready. An unsigned installer is refused unless you allow it in **Settings**. Published files cannot be changed.

## Computer changes
**Licences** lists the requests. Approving frees the slot. It cannot switch the old computer off, so read the reason before you approve.

## Open or stop sales
**Settings** shows what is still missing. **Stop sales** takes effect at once and does not affect paid customers.
