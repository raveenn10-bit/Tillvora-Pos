# Payment setup (Payments.lk)

Do this only after you decide to. Test first, live last. Checked against the Payments.lk documentation on 28 December 2026; check it again before you start.

## Your account, as seen in the dashboard on 28 December 2026
- Test access and live payments are both **activated**. Trading name: Harsh Apex Digital Solutions. Plan: Growth, 2.49%, up to Rs. 3,000,000 a month. No live payments yet.
- The dashboard is `app.payable.lk`. The API is still `api.payments.lk`, and checkout pages are on `payments.lk`.
- Set up on 28 December 2026: sandbox key **TILLVORA POS** and a sandbox webhook to `https://pos.harshapex.com.lk/api/webhooks/payments-lk`, limited to that key, with the seven events listed below. Two older webhooks from October point to the same address with other secrets. This website refuses their messages with 400, so they can be deleted.
- Payable also asks which websites customers return to (**Business settings**, **Websites customers return to**). It knows `harshapex.com.lk` already. Add the TILLVORA address if it is on another domain.
- "Go straight to the card page" is on, but Payable's minimal mode is off, so live customers will be asked for their details again. Your account manager can switch it on.

## Never
Never put a key in chat, email, git, `wrangler.jsonc` or the desktop program.

## Test mode
1. In the Payments.lk dashboard, switch to **test** and create a **new secret key only for this website**. It starts with `sk_test_`.
2. Deploy the website to a test address (`DEPLOYMENT_PLAN.md`).
3. In the dashboard add a webhook: `https://YOUR-TEST-ADDRESS/api/webhooks/payments-lk`. Limit it to the key from step 1, so events from your other apps do not arrive here. Tick `payment.succeeded`, `payment.failed`, `payment.authorized`, `checkout.expired`, `refund.succeeded`, `refund.failed` and `refund.canceled`. Copy its signing secret.
4. Store both. Each command asks for the value:
   ```
   npx wrangler secret put PAYMENTS_LK_SECRET_KEY
   npx wrangler secret put PAYMENTS_LK_WEBHOOK_SECRET
   ```
5. Set `PAYMENTS_MODE` to `test` in `wrangler.jsonc` and deploy.
6. Send the dashboard's test event. Then buy with the test card from the Developers page (expiry 01/39 approves, 05/39 declines) and check: the order is paid once, the email arrives, the download works, a licence activates, a refund is recorded.

## Live mode
Sandbox and live are separate all the way: other key, other webhook address, other licence key, other installer. A sandbox order can never make a licence that works in the program you sell.

1. In the dashboard create a **live** secret key only for this website (`sk_live_...`). It needs to create and read checkouts. It does not need to make refunds.
2. Add a **live** webhook, limited to that key, with the same seven events:
   `https://pos.harshapex.com.lk/api/webhooks/payments-lk/live`
3. In Cloudflare, `tillvora`, **Settings**, **Variables and secrets**, add two secrets: `PAYMENTS_LK_LIVE_SECRET_KEY` and `PAYMENTS_LK_LIVE_WEBHOOK_SECRET`.
4. In admin, **Settings**, both live lines must say "set". This changes nothing for customers yet.
5. After the owner's yes, set `PAYMENTS_MODE` to `live` in `wrangler.jsonc` and push. The checkout still stays closed until all of these are true: prices approved, all nine policies approved, the installer for sale published, and sales switched on.
6. Make one small real purchase and refund it.

Customers return to `https://pos.harshapex.com.lk/orders/return?order=...`, with `&cancelled=1` if they go back. The address proves nothing: the server asks Payments.lk. Currency is LKR only.

## Changing the webhook secret
Put the old value in `PAYMENTS_LK_WEBHOOK_SECRET_PREVIOUS` and the new one in `PAYMENTS_LK_WEBHOOK_SECRET`. Both work. Delete the old one after a day. For live, the names are `PAYMENTS_LK_LIVE_WEBHOOK_SECRET_PREVIOUS` and `PAYMENTS_LK_LIVE_WEBHOOK_SECRET`.

## Refunds
One person requests, another approves, then you send the money from the **Payments.lk dashboard**. The website never sends money. It records the refund when Payments.lk confirms it. A full refund closes downloads and new activations; a computer already activated keeps working.

## Problems
| What you see | Cause and action |
|---|---|
| Paid at the bank, order still waiting | Press **Check payment** on the order. The timer also checks every 5 minutes |
| Webhook answers 400 | Wrong secret, test and live mixed, or the computer clock is off by more than 5 minutes |
| "charged more than once" | The customer paid twice. One licence was given. Refund the extra payment |
| "payment events waiting or refused" on Overview | Compare the event with the order in the Payments.lk dashboard |
