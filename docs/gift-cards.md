# Digital gift cards: implementation checkpoint

This branch is a guarded implementation draft, not an activated gift-card shop. Main publishes the Gift Card presentation with €30/€50/€100 preview buttons and a €30 custom minimum. Actual funding and redemption remain disabled. This branch contains the guarded functional draft.

## Agreed offer

- Fixed €30, €50 and €100 denominations plus a custom EUR amount, minimum €30, including cents.
- Email delivery to the selected recipient or purchaser.
- English branded PDF containing face value, private code and exact expiry.
- Six calendar months from verified successful payment. Clamp month-end dates and keep UTC time.
- Intended for the products and services available on Moonwell, including books and sessions.
- Remaining credit stays on the card. It pays after applicable bundle discounts and tax. Pay any shortfall separately.

## Implemented in this branch

- New gift-card landing page, form with repeated recipient email, optional message/from-name, separate terms and private order/balance pages.
- Dedicated Stripe Checkout parameters with a custom amount, durable exact-parameter idempotency and separate purchaser billing.
- Authoritative paid-session checks, one-time issuance and encrypted recipient/code storage.
- PDF generated with the approved logo using pdf-lib. The sample certificate has no spendable value. Its revised design uses an original antique-gold botanical and lunar frame, while amounts, codes and dates remain selectable PDF text. The on-site preview uses the same frame.
- Separate monetary ledger with atomic balance reservation, explicit release, idempotent debit and freeze on funding refunds.
- Email outbox, provider request timeout, send leases, retries only for explicit rate rejections, and review holds for ambiguous/failed delivery.
- Balance lookup with same-origin checks, no-store responses and hashed rate-limit buckets.
- The first-purchase PDF welcome pack is not awarded for gift-card funding. Gift-funded book invoices assign it once on verified redemption, using the same cross-channel customer ledger.

## Blocking work before activation

1. MailerSend was created through the existing MailerLite SSO after the user specifically confirmed its three legal policies. It starts on a 14-day Professional free trial and the official documentation says it automatically moves to Free without a charge. No paid plan or payment method was selected. The Moonwell domain was added and the exact displayed SPF, DKIM, ownership and return-path DNS records were inserted in Cloudflare. Domain confirmation and a domain-limited Sending access token valid one year are awaiting the specific browser action-time confirmation requested from the user. The broader Email Full access option was rejected by automatic review; no token was generated and that scope must not be used. No real email was sent.
2. Configure the funding product in Stripe as a multi-purpose voucher. No live product or payment has been created.
3. Book redemption is implemented using a dedicated Stripe customer per order, a negative customer invoice balance and an invoice with the original catalogue prices and legitimate bundle coupons. Credit applies after tax, preserving the taxable goods value. Exact parameters and idempotency keys cover customer, invoice, line items, balance credit and finalization. Partial orders keep credit held until authoritative paid verification. A scheduled expiry voids open invoices, removes returned Stripe balance, then releases the internal hold. An unknown or incomplete draft remains reserved for operator review. The existing Worker key still needs Customers/balance and Invoices/invoice-items write access; no live verification was performed.
4. Finish Cal.com prepaid session redemption. The current event collects €49 independently and cannot be reused as a prepaid link. The connector cannot configure a separate event/payment gate. Do not create a public reusable free confirmed event. This remains an activation blocker for shop-wide gift cards.
5. Cash refunds, credit notes and gift-funding refunds revoke gift-funded downloads and hold the order for review. Automated allocation of legally required redemption refunds back to the gift card and original cash source still needs an operator-safe implementation. No voluntary refund flow is offered.
6. Verify delivery and full/partial redemption in an isolated Stripe sandbox. Only the live Stripe account is connected. No real test charge or appointment is authorized or has been made.
7. Apply additive migrations 0007 and 0008 before deploying the Worker. Leave funding and redemption activation flags false until the live integration requirements above are satisfied.

## Configuration and deployment

`data/gift-card-config.json` starts disabled with empty sender/product fields. Cloudflare configuration adds secret bindings only after a product is configured, and retains them when sales are paused. Store secrets only in Cloudflare, never in the repository or browser assets. A missing or unverified redemption setup makes the funding API return 503 without creating a Stripe session.

Do not merge this draft just to expose a non-functional checkout. Once complete, regenerate the static pages, run `npm run build`, `npm run check`, and `npx cf deploy --prebuilt --dry-run`, then publish through the existing GitHub workflow. Preserve all unrelated branding changes in the user's original working directory.

## Verification at this checkpoint

100 tests passed locally, including 17 funding/email/ledger tests and 8 invoice-redemption tests. Real SQLite migrations and the Cloudflare runtime integration test were included. Test cases cover precise amounts, UTC calendar expiry and leap years, encrypted data, activation gate, origin/email/terms validation, exact retry parameters, unpaid redirects, repeated signed events, mismatched payments, competing reservations, idempotent spend, expiry, funding refunds, recipient-only PDF email, private status and lookup limits.

These tests verify the implementation listed above. They do not prove live delivery, actual Stripe invoice redemption or prepaid Cal booking, which remain unverified in the actual accounts. Session redemption remains unimplemented.

## Primary references consulted

- Stripe customer invoice balance and post-tax/void behaviour: https://docs.stripe.com/billing/customer/balance
- Stripe invoice finalization: https://docs.stripe.com/invoicing/integration/workflow-transitions
- Stripe invoice items: https://docs.stripe.com/api/invoiceitems/create
- Stripe customer balance transactions: https://docs.stripe.com/api/customer_balance_transactions/create
- MailerLite transactional email guidance: https://www.mailerlite.com/features/transactional-emails
- MailerSend Email API and PDF attachments: https://developers.mailersend.com/api/v1/email

MailerSend does not document an idempotency key for this endpoint. The outbox therefore blocks ambiguous sends and crashed send leases for manual provider-log review; it does not automatically retry them.
- Cal.com private links: https://cal.com/features/private-links
- Cal API private links: https://cal.com/docs/api-reference/v2/event-types-private-links/create-a-private-link-for-an-event-type
- Norwegian gift-card validity guidance: https://www.ung.no/forbruker/3204_Gavekort_og_bytterett_%E2%80%93_dette_b%C3%B8r_du_vite.html
- Norwegian VAT handbook on vouchers: https://www.skatteetaten.no/en/rettskilder/type/handboker/merverdiavgiftshandboken/gjeldende/M-1/M-1-3/M-1-3.2/
