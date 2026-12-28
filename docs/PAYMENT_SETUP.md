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
Use a separate database and separate secrets. The key starts with `sk_live_`. The website refuses to sell in live mode until the installer is signed and published, the prices and all four policies are approved, sales are switched on, and the licence key is set.

## Changing the webhook secret
Put the old value in `PAYMENTS_LK_WEBHOOK_SECRET_PREVIOUS` and the new one in `PAYMENTS_LK_WEBHOOK_SECRET`. Both work. Delete the old one after a day.

## Refunds
One person requests, another approves, then you send the money from the **Payments.lk dashboard**. The website never sends money. It records the refund when Payments.lk confirms it. A full refund closes downloads and new activations; a computer already activated keeps working.

## Problems
| What you see | Cause and action |
|---|---|
| Paid at the bank, order still waiting | Press **Check payment** on the order. The timer also checks every 5 minutes |
| Webhook answers 400 | Wrong secret, test and live mixed, or the computer clock is off by more than 5 minutes |
| "charged more than once" | The customer paid twice. One licence was given. Refund the extra payment |
| "payment events waiting or refused" on Overview | Compare the event with the order in the Payments.lk dashboard |
