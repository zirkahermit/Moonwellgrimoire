# Shop portals and live offers

Implemented on 11 December 2026. Preserve the user-approved star field.

## Private owner dashboard

`/admin/` and `/api/admin/*` are protected by the same Cloudflare Access application. Only the owner email in the encrypted `ADMIN_OWNER_EMAIL` binding is allowed. The Worker verifies RS256 signatures, issuer, audience, token lifetime and exact owner email; a forged identity header cannot authorize access. The same gate applies on alternate Worker hostnames. HTML and JSON responses containing private data are not cached.

The dashboard shows paid totals after recorded refunds, paid order count, average paid order, refunded amounts, recent order references and the history of live offers. Amounts include applicable tax; processor fees are not deducted. It never returns Stripe creation parameters, private seller address, phone, buyer hashes or invoice-recovery capabilities.

## LIVE10, LIVE30 and LIVE50

The owner starts a named offer for 1 to 240 minutes. No offer is activated by deploying this feature. The server permits only one active or closing offer and records administrative changes in D1.

Codes apply to regular individual prices and replace bundle savings. Currency rounding is performed once on the final gross total. The five quantities each have a pre-provisioned fixed-amount EUR coupon for each code. The coupons are limited to the five Moonwell products and are never exposed as a general Stripe promotion-code entry. The price and coupon are chosen by the server. The customer is shown the cheaper bundle alternative when applicable.

Stopping a promotion immediately blocks new discounted checkouts. Open promotional sessions are expired through Stripe in batches of ten. A failed expiry leaves the offer in `closing`; the dashboard does not claim closure until all tracked open sessions have been closed. A one-minute scheduled job retries due or closing offers. The owner can retry closure from the dashboard. Native Stripe expiry is set to the offer deadline when the remaining duration meets Stripe's minimum 30 minutes. Recent sessions below that minimum require the background closure. Payments completed before the session was closed are still reconciled and fulfilled normally.

The database stores the precise promotion ID and code on each order. An older browser selection cannot silently join a later broadcast with the same reusable code. Creation retries keep their durable Stripe idempotency key; an in-flight checkout is checked again before its URL is returned.

## Customer books and orders

`/my-library/` brings together orders authorized in the purchase browser and orders explicitly recovered from private invoice links. It shows order history, refreshed short-lived PDF downloads and invoice links. Another browser's orders are never returned. Pagination includes both time and order ID so simultaneous orders are not skipped.

This is a browser-authorized library, not an email/password account. Opening a private invoice link on another device grants only that invoice's order. It does not silently broaden the old per-order capability to every purchase made with the same email. The interface explains how to recover another order and makes no claim that all devices are automatically synchronized.

## Deployment prerequisites

- Apply `migrations/0003_live_promotions.sql` before enabling `COMMERCE_PORTAL_ENABLED`.
- Preserve the seven encrypted bindings, including `ADMIN_OWNER_EMAIL`.
- Keep `/admin`, `/admin/*` and `/api/*` in the Worker-first asset routes.
- Reconcile the scheduled trigger separately when publishing via the versions-only CI pipeline; uploading a version deliberately does not replace existing triggers.
- Keep the existing live payment account and private paid-book storage separate from any checkout test sandbox.

## Validation

36 automated tests cover the existing fulfilment flow, owner authentication, all 31 book selections with all three live codes, invalid and stale offers, closure failures, creation/closure races, preservation of paid access, browser-library ownership and private report output. Stripe is simulated in these tests. Actual payment completion and email delivery require separate verification and must not be inferred from these results.
