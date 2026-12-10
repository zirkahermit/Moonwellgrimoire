# Commerce implementation and activation

Updated 10 December 2026. Live runtime credentials are provisioned. The merchant explicitly requests opening purchases now while her accountant handles the outstanding tax registration. This release enables Checkout; deployment and live unpaid validation must be verified before reporting it as open.

## Current merchant decision

The merchant now requests standard Stripe payments and automatic Stripe post-payment invoices instead of Fiken. Post-payment invoices cost 0.4% of the transaction total, capped at USD 2 or its local equivalent. The merchant also explicitly approved Stripe Tax Basic at 0.5% per applicable Checkout transaction, without a monthly subscription. Managed Payments and Tax Complete remain outside the approved scope. Do not activate Fiken.

The requested launch includes private customers in the EU. Only verified existing tax registrations may be recorded in Stripe. The Norwegian business registration was verified against Brønnøysund; business registration and MVA registration are distinct. No Norwegian MVA or EU OSS registration has been added to Stripe. The merchant chose an accountant for registration and explicitly requested immediate technical activation while that work is pending. She was informed that Stripe collects no EU VAT until the actual registration is recorded. Tax collection remains unresolved; technical activation is not a statement of tax compliance. Do not infer registration from a business number or a Stripe onboarding flag, invent a registration or change the books to a nontaxable code.

Stripe Tax Settings now has the verified Norwegian head-office address and reports `active`. This is the settings status, not proof of tax collection: the registration list is empty. No preset tax code or default tax behavior for the account's other businesses was changed. All five Moonwell products have the verified catalog code `txcd_10302000`, Digital Books, downloadable, non-subscription, permanent rights. All five Moonwell products and their prices are active in Stripe; this release enables the website purchase switch. Their EUR 19.97 prices use inclusive tax behavior, preserving the agreed buyer totals.

## Implemented purchase and invoice flow

1. A signed, Secure, HttpOnly, SameSite=Lax cookie identifies the purchase browser for 30 days. Checkout accepts only known unique books, a request UUID and express consent to the current digital-delivery terms.
2. The server computes EUR 19.97 / 39.94 / 47.97 / 67.94 / 69.97 for one to five books. Exact Stripe parameters are recorded durably before creation and reused on retries. Adaptive Pricing is disabled to retain the verified EUR totals. Dynamic payment methods remain enabled.
3. Hosted Checkout creates a Customer and collects the invoice name, billing address and optional tax ID. `invoice_creation.enabled` creates a paid invoice. Per-order invoice fields contain the seller identity and organisation number; the footer contains consent confirmation, the contact email and a private book-access link.
4. A signed webhook verifies the raw event with Stripe's SDK. Fulfilment retrieves current Stripe state and verifies the catalog, price IDs, quantities, currency, order reference, mode and agreed gross total. Download access requires a completed, paid session. Duplicate and older events are harmless.
5. The paid order page provides per-book download links valid for 15 minutes and Stripe invoice links when ready. Private R2 objects are streamed only after payment is checked again. Full refunds revoke downloads.
6. The private link in the customer's invoice authorizes another browser through a same-origin POST after the current payment is checked. The fragment stays out of HTTP URLs and referrers. The `order_access` table records pseudonymous browser grants. A session ID or copied short-lived download link alone cannot authorize a different browser.
7. A refund also revokes every restored browser and prevents reuse of the invoice access link. Keep `DOWNLOAD_SIGNING_SECRET` stable: changing it invalidates outstanding invoice-access capabilities as well as download tokens.

Customer names, email addresses, billing addresses and card numbers are not copied into the order database. Stripe retains invoice and payment information. Responses containing orders, credentials or paid PDFs use `private, no-store` and `no-referrer`.

## Provisioned and validated

- Worker `moonwell-grimoire`, production domains and automatic GitHub publication are active.
- EU D1 `moonwell-grimoire-orders`, ID `2762b91f-9908-4499-aceb-a333e5ba2b56`. Both `0001_orders.sql` and `0002_order_access.sql` are applied. There are no customer orders.
- Private R2 `moonwell-grimoire-books` in EEUR holds all five original paid PDFs. Authenticated read-back hashes match their originals. Public access is disabled. See `docs/private-books.md`.
- Independent random `BUYER_SIGNING_SECRET` and `DOWNLOAD_SIGNING_SECRET` were generated and stored directly as encrypted Worker secrets. Existing values are preserved. Their values were not written into source or public files.
- Live Stripe account `acct_1UP09iHBw54Tun9H` can accept payments and payouts. The five Moonwell products/prices and restricted bundle coupons are prepared. Existing Zirka products and payment links are preserved.
- Purchase terms, seller information, privacy, private access and invoice links are implemented. Public business identity comes from the official registry. No MVA suffix is inferred from the organisation number.
- All 27 local checks/tests and the Cloudflare dry run pass. These include 21 commerce/security cases, five pricing cases and a compiled-Worker integration case. Stripe is mocked: this is not a real sandbox payment test.
- The email-only public contact release is deployed through GitHub run 48590993909, attempt 2, commit `ebf21d4d0ac72569da8dc16eb3bba3e7001b53ea`. Production version `393f7c8f-122e-463f-a1e6-f6ef4cffc5c6` retains both encrypted invoice-contact bindings. Their private values are absent from the repository and public pages.
- The merchant completed the Stripe Dashboard sign-in. The Successful payments email setting is now enabled, and invoice PDF links and attachments were already enabled. No real payment or invoice delivery has been tested. The Dashboard support reply address remains the account's existing address; the Moonwell invoice footer uses `contact@zirkahermit.com`.
- The merchant explicitly approved the dedicated runtime key and its storage in Cloudflare. Its six resource permissions are Checkout Sessions (Write), Charges and Refunds (Read), Invoices (Read), Payment Intents (Read), Prices (Read), and Products (Read). The key is stored only as encrypted `STRIPE_SECRET_KEY`; its value is absent from the repository.
- Live webhook endpoint `we_1UlB1vHBw54Tun9HDxSWmjk6` targets `/api/stripe/webhook`, API version `2026-09-30.endive`, for the five payment/refund events listed below. Its signing secret is stored as encrypted `STRIPE_WEBHOOK_SECRET`. The endpoint is enabled after verification of the configured Worker release and preservation of all six encrypted secrets.
- Three unpaid live Checkout Sessions were created through the Stripe connector to verify the real API accepts customer creation, invoice creation, automatic tax and the prepared catalog/coupons. Their totals matched EUR 19.97, 47.97 and 69.97. Their URLs were not shared or published and the sessions expire automatically after 31 minutes. No payment, customer invoice or refund was performed. This verifies API setup, not a completed customer purchase or the runtime key's API access.
- Live invoice previews for consumer locations in Italy and Norway both returned automatic tax status `complete` and `taxability_reason: not_collecting`. No tax registration exists in Stripe. Do not interpret successful tax calculation or unchanged gross totals as evidence that VAT is being collected.

The merchant explicitly requests email-only public contact at `contact@zirkahermit.com`. Seller address and telephone are permitted only in Stripe invoices, never on public site pages or in GitHub. Invoice creation reads encrypted Worker secret bindings, not static files or order API responses. The merchant was informed that invoice-only disclosure after payment does not meet pre-contract seller-information requirements and explicitly requested proceeding with the technical setup while keeping those contacts private. Preserve that instruction, and do not claim the invoice-only arrangement is legally compliant. The Norwegian Consumer Authority explains the pre-contract requirements under angrerettloven section 8 and ehandelsloven section 8.

## Outstanding verification and tax administration

- The configured Worker release retains all six encrypted secret bindings and its prepared webhook is enabled. Its events are `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, and `charge.refunded`.
- Verify the generated paid invoice and receipt include the intended seller identity, organisation number, invoice-only contacts and any verified tax IDs. Successful-payment emails and invoice PDF attachments are enabled.
- The merchant's accountant will confirm the Norwegian tax position and complete the chosen EU registration path. Recording a registration in Stripe does not register the business with a tax authority. Automatic tax remains enabled so new sessions can use future verified registrations; it currently collects no tax. After the actual registration is available, obtain confirmation before recording it and verify the taxability reason using an invoice preview in live mode, not a billed live calculation. Do not describe `not_collecting` as a working VAT setup.
- Add a separate Stripe sandbox for a complete hosted test payment, real webhook, invoice, private recovery and refund check. The connector currently exposes only the live account. Do not make a real charge as a substitute.
- Only the five Moonwell products/prices have been activated. Runtime configuration has automatic tax and `checkoutEnabled: true` as explicitly requested. Verify the deployed switch and create unpaid live sessions through the actual site for a single book and both bundles. A real charge is outside this validation.

Live offers remain inactive. Any future broadcast offer must replace bundle savings and enforce its end at both the server and Stripe.

## Primary references

- [Stripe receipts and paid invoices](https://docs.stripe.com/receipts)
- [Post-payment invoice pricing](https://support.stripe.com/questions/pricing-for-post-payment-invoices-for-one-time-purchases-via-checkout-and-payment-links)
- [Stripe Tax Basic pricing](https://stripe.com/en-no/tax/pricing)
- [Stripe tax code catalog](https://docs.stripe.com/tax/tax-codes)
- [EU tax registration guidance](https://docs.stripe.com/tax/supported-countries/european-union)
- [Norwegian public business record](https://virksomhet.brreg.no/nb/oppslag/enheter/937853327)
- [Norwegian Consumer Authority: pre-contract seller information, section 3.1.1](https://www.forbrukertilsynet.no/wp-content/uploads/2024/01/krav-til-inngaelse-av-abonnement-i-helsekostbransjen-2025004.pdf)
