# Gift card implementation and activation

18 December 2026. The transactional-email release is already deployed. Its production test to the owner was accepted by MailerSend and its email activity displays Delivered. GitHub release 580fe45c2106768043b768ae6bfc1bd0808c6439, run 50374880688, passed and deployed. No charge was created for that check.

The Gift Card implementation remains gated by data/gift-card-config.json. The public sales page stays Coming soon while the missing production and sandbox configuration is completed. Utility pages and APIs are private/noindex and do not make a card purchasable by themselves.

## Implemented flow

- EUR 30 minimum, EUR 1,000 maximum, two decimal places. Recipient, optional message and express acceptance of the card terms. Stripe-hosted Checkout collects purchaser billing separately from the recipient's gift email.
- Funding grants value only after retrieving a matching paid Checkout and paid, unrefunded charge. A partial or full refund of funding revokes the card. A signed event or browser redirect alone never grants value.
- Six calendar months from the actual paid charge, clamped at month end. The card code is a random purchase UUID plus a context-specific HMAC. It is not stored in plaintext or placed in a request URL. The PDF includes the value, code, redemption route and exact UTC expiry.
- The encrypted MailerSend queue sends the card as an actual PDF attachment and retains only provider acceptance metadata after a successful request. The purchaser's invoice does not go to the gift recipient.
- Redemption checks the original funding against Stripe again. Integer-cent ledger triggers hold credit atomically, reject overspending and charge it once on completed fulfilment. An abandoned cash Checkout keeps its hold until Stripe confirms expiry. Returning balance queries distinguish total remaining from temporarily available credit.
- Ordinary book bundle totals are calculated first. Invoice lines retain their original product identity and include the full merchandise price. Gift credit is recorded as a payment, never a tax-reducing coupon.
- A partial redemption collects the exact difference through a separate Stripe Checkout as prepaid card value. It does not create a second post-payment invoice. After cash confirmation, one full merchandise invoice is created, using the customer's billing location and the existing automatic-tax setting. The confirmed cash PaymentIntent is attached to that invoice along with the custom gift-card PaymentRecord. Full gift-credit purchases use the same invoice route without another cash charge.
- If the remainder is below Stripe’s EUR 0.50 minimum, reserve less gift credit so the cash payment is exactly EUR 0.50; the UI states this and the unused credit stays on the card.
- Each Stripe creation or mutation has its own stable idempotency identity. Invoice and credit-preparation failures leave funds held and downloads closed, and the cron retries preparation. Uncertain outcomes never release a card reservation. After 23 hours, automated Stripe mutations stop before its 24-hour idempotency-retention boundary; an owner-only service email requests reconciliation of the existing references while the credit stays held.
- Private book downloads require a matching browser grant, a fresh paid invoice check and valid funding. An emailed signed recovery capability restores only its specific redemption on another device. Funding and full merchandise refunds revoke downloads.
- Session credit purchases cost EUR 49 and generate a fully paid session request for the owner. The owner arranges the 60-minute time directly with the customer by email. The gift-credit page explicitly describes this process; the ordinary paid Cal.com page must not be used for a second payment. Automated slot booking for card-funded sessions is outside this release.
- A qualifying redemption participates in the existing once-per-payment-email welcome-pack ledger. Funding a gift card itself does not qualify. Book or session redemption uses the recipient's purchase identity, not the purchaser's email.

## Activation gates

1. Confirm Stripe product tax classification. Stripe's live catalogue search returned candidate **txcd_10502000, Gift Card**, described as electronically delivered and assumed multi-purpose. The owner must confirm this classification before it is applied. Preserve the actual original book product tax codes on redemption invoices. For live individual consultations, the catalogue also returned candidate **txcd_20030000, General - Services** (human-delivered services rather than automated electronic services). Confirm the applicable classification for the services before creating their product; do not silently apply a training or medical category.
2. Create a separate restricted runtime Stripe key for this gift-card integration, stored only as encrypted GIFT_STRIPE_SECRET_KEY. Required operations are Checkout Sessions create/read/expire, Prices read, Products read, Customers create/read, Invoices create/read/add lines/finalize/attach payment and Payment Records report/read. Existing ordinary-book credentials remain unchanged. Some accounts may not enable custom Payment Records; verify access in the account and a genuine Stripe sandbox before activation.
3. Confirm the funding product and optional session product IDs in data/gift-card-config.json. Apply migration 0008 to the existing D1 database. Enable invoice.paid, invoice.payment_succeeded, invoice.voided and credit_note.created for the existing signed Stripe webhook, preserving its existing event types and endpoint secret.
4. Exercise the actual sandbox funding, PDF delivery, full-credit and partial-cash redemption, abandoned checkout expiry, full funding refund and full merchandise credit-note flow. Unit tests mock Stripe; they do not establish account permission or provider capability.
5. Set stripeConfigured and redemptionEnabled only after credentials and product IDs are valid. Set enabled true and regenerate the site only after the sandbox checks and real email attachment delivery succeed. Reconcile the explicitly approved new bindings with the strict CI deployment checker before publication.

The existing Stripe Tax registration gap is unchanged: the project does not hold a verified EU OSS or active Norwegian MVA registration. A technically successful payment must not be described as proof of tax registration or collection. No registration is created by this code.

## Evidence

Node tests exercise month-end expiry, single issuance/email, PDF parsing, tampered and expired codes, refunded funding, concurrent credit reservations, idempotent spending and restoration, full-credit invoicing, partial-cash timing and session owner notification. The existing commerce and Cloudflare-runtime suites remain required.

Primary API references:
- https://developers.mailersend.com/api/v1/email
- https://developers.cloudflare.com/d1/worker-api/d1-database/
- https://docs.stripe.com/api/invoices/attach_payment
- https://docs.stripe.com/api/payment_records/report_payment
- https://docs.stripe.com/tax/tax-codes

## Activation progress after owner confirmation

The owner confirmed the sandbox, dedicated Stripe credentials and the two proposed product classifications. Created a new empty Stripe sandbox, Moonwell Gift Cards QA (acct_1Uo7qrHMpXbOffdi), without copying the live account. Created inactive live products moonwell_gift_card_eur_v1 (txcd_10502000) and moonwell_private_session_credit_v1 (txcd_20030000). Applied migration 0008 to the existing production D1 database and verified the four new tables and zero issued cards. GitHub PR #5 passed its complete verification workflow on rerun; its first attempt failed at checkout because GitHub was unreachable.

Live Tax Settings are active; the account still returns no Tax Registrations. No registration or default tax setting was changed.

Activation is still disabled. The browser's automatic approval review rejected saving the business billing address into MailerSend without data-and-destination-specific confirmation, and rejected Customers Write on the proposed restricted Stripe key without explicit permission-level confirmation. Both focused confirmations are pending. Added invoice.paid, invoice.payment_succeeded, invoice.voided and credit_note.created to the existing live webhook while preserving its five original event types, destination, API version and signing secret. The prepared Free checkout displays USD 0.00. No Stripe key has been created, no live charge has been made, and the existing live webhook secret and destination are preserved.

## Sandbox verification runner, 19 December

MailerSend Free is activated, monthly USD 0 with 500 emails. Business billing details are saved. Created the restricted Moonwell Gift Cards QA key: Customers, Invoices, Checkout Sessions and Payment Records Write; Charges and Refunds and Prices Read. Checkout includes Products and Payment Intents Read. The key is stored only as encrypted GIFT_STRIPE_QA_SECRET_KEY in the Worker. No broad key was created.

The cron-only verifier uses separate GIFT_QA_DB (a594092e-4567-429e-aa51-a3b17e17b9da) and refuses live keys or the production DB binding. Its staged checkout operations use the sandbox, EUR 50 funding, EUR 19.97 full-credit purchase and a partial-credit purchase. Test emails go only to the account owner. Stripe Tax is disabled only in this new empty sandbox; these tests verify payments and invoicing, not tax registration or collection. No public QA endpoint exists. Encrypted state retains test browser cookies; API errors are reduced to short codes. Remove or disable this runner after verification. Public sales remain disabled.
