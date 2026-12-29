# Separation between businesses
**POS program.** Each shop has its own database on its own computer. There is no server that holds two shops, so one shop has no path to another. Inside a shop, roles are checked in the engine for every command.

**Website.** Buyers share one D1 database. D1 has no row-level security, so each request finds the person from the sign-in cookie, and `ownOrder` / `ownLicense` check the owner before anything is read or changed. Numbers sent by the browser are never trusted alone.

## Tested with two shops, A and B
B was signed in with real records of its own, then a visitor without a sign-in did the same. Both tried A's: order status, payment check, new payment, invoice, activation code, activation, computer change, download. **All 16 tries were refused**, and no record changed. B's account page held none of A's order, licence, invoice or computer numbers, name or email.

Requests that name their own customer, price, payment state, environment or role are refused.

## Roles
Every admin address (more than 30) refused a visitor and a signed-in buyer. Support, finance, release and admin roles were tried on 11 sections each; only their own opened. A new admin address without a check would fail this test by itself.
