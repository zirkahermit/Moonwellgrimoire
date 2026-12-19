# Gift card implementation and activation

18 December 2026. The transactional-email release is already deployed. Its production test to the owner was accepted by MailerSend and its email activity displays Delivered. GitHub release 580fe45c2106768043b768ae6bfc1bd0808c6439, run 50374880688, passed and deployed. No charge was created for that check.

19 December 2026: the activation release enables public Gift Card purchase and redemption after the provider verification below. data/gift-card-config.json controls both server gates and the purchase form. Private utility pages remain noindex and require the matching payment, card or browser authorization. Academy and Workshops remain marked Soon.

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

## Deployment configuration

- MailerSend Free is active at USD 0 monthly, with 500 emails per month. The verified moonwellgrimoire.com Sending access key is encrypted as MAILERSEND_API_TOKEN. Ordinary paid-book email delivery has already been confirmed delivered.
- The dedicated restricted live Stripe key is encrypted as GIFT_STRIPE_SECRET_KEY. The separate sandbox key is encrypted as GIFT_STRIPE_QA_SECRET_KEY. Existing ordinary-book credentials and the signed webhook secret remain unchanged.
- Runtime access is limited to Checkout Sessions, Customers, Invoices and Payment Records Write, plus Charges/Refunds and Prices Read and Stripe's documented read dependencies. Payment Records use custom.display_name alone; Stripe rejects combining it with custom.type.
- The approved live products are moonwell_gift_card_eur_v1 with tax code txcd_10502000 and moonwell_private_session_credit_v1 with txcd_20030000. Migration 0008 is applied to production D1. The signed live webhook preserves its original five Checkout/refund event types and additionally receives invoice.paid, invoice.payment_succeeded, invoice.voided and credit_note.created.
- Live Stripe Tax settings are active. Stripe returns no Tax Registrations. No Norwegian MVA or EU OSS registration was created or verified by this technical release.

## Provider verification, 19 December 2026

The owner-authorized sandbox Moonwell Gift Cards QA is an empty isolated Stripe account, acct_1Uo7qrHMpXbOffdi. GIFT_QA_DB is a separate D1 database, a594092e-4567-429e-aa51-a3b17e17b9da. The cron-only verifier refuses live credentials and the production DB binding. It has no public route. Test emails go only to the owner. Tax calculation is disabled in this sandbox; this tests payment and invoice behavior rather than tax registration.

Verified against Stripe and the isolated database:
- EUR 50 funding succeeded with Stripe's test Visa, without moving real money.
- MailerSend accepted the actual PDF attachment on its first attempt, and Gmail displayed the received email with Moonwell-Grimoire-Gift-Card.pdf. The message explicitly identifies the sandbox card as having no live value.
- An actual EUR 19.97 invoice was paid entirely by a custom PaymentRecord. The D1 balance became EUR 30.03, with no duplicate card or payment record.
- An actual abandoned EUR 9.91 remainder Checkout expired. Its EUR 30.03 hold was released without spending or restoring the credit twice.
- A second actual EUR 39.94 invoice was paid with EUR 30.03 gift credit plus a separate EUR 9.91 test-card payment. The balance and held credit both became zero. The actual private R2 PDF handler returned HTTP 200 with application/pdf.
- A full EUR 19.97 merchandise credit note restored EUR 19.97 once; a second reconciliation left the same balance and zero held credit.
- A full refund of the EUR 50 funding revoked the original card. The verification run reached refunds_verified with no error. No live charge was made.

Both approved live products are active. This release enables gift-card purchase and redemption flags and disables GIFT_QA_ENABLED. The sandbox runner's encrypted cookies and private Checkout links were cleared after verification. All three sandbox emails were accepted once, and the actual gift-card attachment was independently seen in Gmail.

The reusable sandbox catalogue prices were provisioned in the dashboard. Checkout inline prices are automatically archived and cannot act as reusable catalogue prices. Automatic-tax invoices still require inclusive catalogue prices; tax-disabled invoices explicitly create inclusive lines at the same agreed integer-cent totals.

The full local suite contains 97 passing tests, including unsigned access rejection, unpaid Checkout with a null PaymentIntent, exact bundle totals, once-only welcome gifts, PDF parsing, concurrent credit holds, expiry, refunds, and the Cloudflare runtime download path. GitHub repeats the suite and prebuilt validation before deploying an exact commit at 100% traffic. The deployment guard remains in place.

## Operational refund procedure

For a fully gift-funded merchandise refund, issue a full credit note against its original paid invoice and choose Credit outside of Stripe, because the app restores the original gift-card balance. Do not also credit Stripe's customer invoice balance. For a mixed payment, allocate refunds to the original cash and gift sources. The automatic restoration in this release handles full refunds, not arbitrary partial merchandise adjustments. Restored credit keeps its original expiry. Review partial adjustments manually before issuing them.

A full funding refund revokes the card and its related private access. Do not issue a replacement card or repeat a payment mutation to resolve an uncertain result; reconcile the existing Stripe and D1 references first. Incomplete orders older than 23 hours retain their holds and request owner reconciliation.

## Primary references

- https://developers.mailersend.com/api/v1/email
- https://developers.cloudflare.com/d1/worker-api/d1-database/
- https://docs.stripe.com/api/invoices/attach_payment
- https://docs.stripe.com/api/payment_records/report_payment
- https://docs.stripe.com/tax/tax-codes
