# Test report, 28 December 2026

| What | Where | Result |
|---|---|---|
| Engine rules, real SQLite: 30 | Linux and **Windows Server (GitHub)** | 30 / 30 |
| Backup, licence, printer bytes: 9 | Linux and **Windows Server (GitHub)** | 9 / 9 |
| Screens against the real engine: 16 | Linux, Chrome | 16 / 16 |
| SQL migrations, Python: 12 | Linux | 12 / 12 |
| Website API in the Workers runtime, local D1 and R2: 48 | Linux and GitHub | 48 / 48 |
| Website in a browser, with the real desktop engine: 4 | Linux, Chrome | 4 / 4 |
| Types, desktop and website | Linux | no errors |

## Installer on Windows (GitHub runner)
`scripts/smoke-test-windows.ps1` built the full installer with WebView2 inside, then checked: silent install, Start menu shortcut, folder permissions, the program opens a window and closes normally, the database is created, installing again keeps the shop and copies it first, uninstall removes the program and keeps the data.

This was Windows **Server**, signed in as an administrator. It was not a clean Windows 10 or 11, a standard user, or a computer without internet. Nobody billed a sale by hand on Windows.

## What the 4 browser tests cover
19 public pages at phone and desktop width, with and without JavaScript. Then one full purchase: wrong code, right code, failed payment, second try, download, activation of the real engine online, sign-in by email link, computer change, admin approval with two factors, and activation of a second computer by file.

## Stand-ins
| Real thing | Used instead |
|---|---|
| Payments.lk | A local page with the documented fields and signature |
| Email | Terminal output |
| Cloudflare D1 and R2 | Local copies |
| Installer in the shop | A labelled sample file |
| Licence key | The public test key |

## Not tested
Real or sandbox payments, real email, physical printers, scanner, scale, USB drive, code signing, antivirus, load, an outside security test, screen readers with real users.
