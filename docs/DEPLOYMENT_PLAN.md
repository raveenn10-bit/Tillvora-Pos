# Deployment plan

Nothing here has been run, except that an empty D1 database `tillvora-commerce` was created in the chamodhasini2003@gmail.com Cloudflare account. Each step needs the owner's go-ahead.

1. **Owner decisions:** seller's legal name, domain, prices, tax, refund, licence and privacy texts, the 14-day evaluation.
2. **Cloudflare:** switch on R2 (Cloudflare asks for a payment card), then `npx wrangler r2 bucket create tillvora-releases`. Leave public access off.
3. **Licence key:** on an offline computer, `npm run keys:make -- live-2027-a`. Back up the private file in two places. Put the public values in `wrangler.jsonc` and in the desktop build.
4. **Secrets:** `npx wrangler secret put` for `LICENSE_SIGNING_PRIVATE_KEY`, `SESSION_SECRET` (32 random bytes), and `EMAIL_PROVIDER_API_KEY`. Set `EMAIL_FROM` after the mail domain is verified.
5. **Database:** `npx wrangler d1 migrations apply DB --remote`. Never run `database/fixtures/local.sql` on it.
6. **Website:** set `APP_URL`, then `SITE_URL=https://your-domain npm run build` and `npx wrangler deploy`. Without `SITE_URL`, search engines are told to stay away.
7. **Check with payments off:** pages, sign-in email, admin, security headers.
8. **Test payments:** `PAYMENT_SETUP.md`, on a separate test copy.
9. **Release:** signed installer, tested on a clean Windows 10 and 11, published in admin.
10. **Live:** after a separate yes from the owner. Make one small real purchase and refund it.

## Going back
`npx wrangler rollback` returns the previous website. D1 Time Travel restores the database to an earlier minute. **Stop sales** in admin closes the checkout. If the website is down, activated shops are not affected.

## Look after it
Export D1 every week and keep a copy outside Cloudflare. Practise a restore every three months. Look at **Overview** each day for "Needs a person". Check Cloudflare, email and Payments.lk prices before launch; running costs are not zero.
