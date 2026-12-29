# Remaining risks
No system is impossible to break into. These remain:

| Risk | Level | What to do |
|---|---|---|
| No real card payment has been made with the live keys | High for sales | Make one purchase before advertising |
| Installer without a code signature | Medium | Buy a certificate. Until then the SHA-256 is shown on the download page |
| Someone with Windows administrator rights on the counter computer can copy or change the shop's database file | Medium | Windows password, BitLocker, a separate Windows user for cashiers, backups with a password |
| A computer already activated keeps working after a refund, because it never goes online | Low | Accepted when the product was designed |
| Admin depends on one email account and one phone | Medium | Turn on two-step sign-in for that email; add a second owner |
| No cloud staging site | Medium | See ENVIRONMENT_SETUP.md |
| No outside penetration test; ZAP, Semgrep, CodeQL and Gitleaks not run | Medium | Run them, or have them run, before large sales |
| The backup is in the same Cloudflare account as the database | Medium | Download one copy a month to another place |
| Policies were not checked by a lawyer | Medium | Have them checked |
| The daily copy could outgrow the free plan's time limit | Low | The owner gets an email if it fails |

Upkeep: the package and secret checks run on every push and every Monday night. GitHub emails when they fail.
