# Digital gift cards: implementation checkpoint

This branch is a guarded implementation draft, not an activated gift-card shop. Main and the live site are unchanged.

## Agreed offer

- EUR amount chosen by the purchaser, minimum €25, including cents.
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
- The first-purchase PDF welcome pack is not awarded for gift-card funding. It should be assigned on qualifying redemption.

## Blocking work before activation

1. Use the user’s existing MailerLite setup. Its official documentation directs transactional emails to MailerSend, which supports PDF attachments and SSO with MailerLite. The MailerLite connector confirms a verified Gmail sender; it cannot confirm a MailerSend account or sending domain. Verify that account and domain before connecting a narrowly scoped MailerSend token to the Worker. Do not create a paid subscription or add gift recipients to a marketing list. The earlier Brevo login was stopped after the user corrected the service. No real email was sent. The user has authorized free-only setup. The MailerSend account-name form is prepared, but browser automatic review rejected accepting its legal terms without specific action-time confirmation. Do not retry that checkbox automatically; hand the prepared form to the user.
2. Configure the gift-card funding product in Stripe as a multi-purpose voucher. Confirm its treatment and use an appropriate supported product configuration. No live product or payment was created in this task.
3. Complete and verify post-tax monetary redemption in the actual Stripe account. Gift credit must be a payment, not a tax-reducing coupon. The intended invoice/PaymentRecord route needs account capabilities and narrowly scoped invoice/payment-record write permissions that the existing Checkout-only Worker key does not have. The reserve/debit primitives are implemented, but no customer checkout currently calls them.
4. Complete the paid-session redemption path with Cal.com. The current event collects €49 independently, so it must not be reused as a prepaid link. The Cal connector only supports ordinary bookings, not the necessary event/payment configuration. Do not offer a public reusable free event as a shortcut. Determine and test the authorized prepaid integration before enabling gift-card funding.
5. Implement redemption refunds back to the original sources, welcome-pack eligibility on gift-funded purchases, and access/fulfilment for gift-funded invoices. Funding refund freeze is implemented; redemption refunds are not yet connected.
6. Verify real delivery and full/partial redemption with an isolated sandbox. Only the live Stripe account is connected; no real test charge is authorized or has been made.
7. Apply additive migration 0007 in D1 before deploying any Worker code that refers to its tables. Leave both activation flags false until all above checks pass.

## Configuration and deployment

`data/gift-card-config.json` starts disabled with empty sender/product fields. Cloudflare configuration adds secret bindings only after a product is configured, and retains them when sales are paused. Store secrets only in Cloudflare, never in the repository or browser assets. A missing or unverified redemption setup makes the funding API return 503 without creating a Stripe session.

Do not merge this draft just to expose a non-functional checkout. Once complete, regenerate the static pages, run `npm run build`, `npm run check`, and `npx cf deploy --prebuilt --dry-run`, then publish through the existing GitHub workflow. Preserve all unrelated branding changes in the user's original working directory.

## Verification at this checkpoint

92 tests passed locally, including 17 new gift-card tests. Real SQLite migrations and the Cloudflare runtime integration test were included. Test cases cover precise amounts, UTC calendar expiry and leap years, encrypted data, activation gate, origin/email/terms validation, exact retry parameters, unpaid redirects, repeated signed events, mismatched payments, competing reservations, idempotent spend, expiry, funding refunds, recipient-only PDF email, private status and lookup limits.

These tests verify the implementation listed above. They do not prove live delivery, actual Stripe invoice redemption or prepaid Cal booking, which remain blocked and unimplemented as described.

## Primary references consulted

- Stripe Payment Records: https://docs.stripe.com/payments/payment-records
- Stripe invoice payment attachment: https://docs.stripe.com/api/invoices/attach_payment
- MailerLite transactional email guidance: https://www.mailerlite.com/features/transactional-emails
- MailerSend Email API and PDF attachments: https://developers.mailersend.com/api/v1/email

MailerSend does not document an idempotency key for this endpoint. The outbox therefore blocks ambiguous sends and crashed send leases for manual provider-log review; it does not automatically retry them.
- Cal.com private links: https://cal.com/features/private-links
- Cal API private links: https://cal.com/docs/api-reference/v2/event-types-private-links/create-a-private-link-for-an-event-type
- Norwegian gift-card validity guidance: https://www.ung.no/forbruker/3204_Gavekort_og_bytterett_%E2%80%93_dette_b%C3%B8r_du_vite.html
- Norwegian VAT handbook on vouchers: https://www.skatteetaten.no/en/rettskilder/type/handboker/merverdiavgiftshandboken/gjeldende/M-1/M-1-3/M-1-3.2/
