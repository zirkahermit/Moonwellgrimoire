# Commerce implementation and activation

The checkout is implemented but disabled. `data/commerce-config.json` has both `configured` and `checkoutEnabled` set to `false`. Five Moonwell-specific products and EUR 19.97 one-time prices have been prepared in the merchant's live Stripe account, with both products and prices inactive. Two internal bundle coupons are restricted to those five products. No payment links, runtime keys or charges have been created.

## Merchant decision: Stripe plus Fiken

The merchant explicitly chose standard Stripe payments and Fiken for invoices and accounting on 9 December 2026. Managed Payments was evaluated and declined because it adds 3.5% to payment-processing fees. Do not activate Managed Payments, enable a paid tax plan, or switch the merchant-of-record arrangement without a new instruction.

Fiken's official Stripe guide separates the sale/invoice from the Stripe payout and fees. The sales document must cover the full customer payment. Fiken's Stripe connection can import payouts and fees; it does not by itself create the site's sales documentation. Configure valid sales invoices/documents and record the Stripe settlement separately. The merchant has not issued invoices yet and intends to use Fiken when sales begin.

On 10 December 2026, after reviewing Fiken's subscription and API costs, the merchant explicitly deferred its activation. No Fiken account, subscription, API add-on or automatic invoicing is to be started now. Resume that work only after a new instruction; the choice between manual entry and automatic invoicing remains pending.

The public checkout remains closed until the tax treatment of each customer market and the Fiken sales-document workflow are confirmed. Norway's book exemption should not be applied globally based only on the merchant's residence. No tax registrations should be inferred or created on the merchant's behalf.

References: [Fiken: Stripe](https://hjelp.fiken.no/stripe), [Fiken: online stores](https://hjelp.fiken.no/nettbutikker), [Skatteetaten: authors](https://www.skatteetaten.no/bedrift-og-organisasjon/rapportering-og-bransjer/bransjer-med-egne-regler/kunst-og-kultur/forfattere/), [EU non-Union OSS](https://vat-one-stop-shop.ec.europa.eu/one-stop-shop/register-oss_en).

## Implemented flow

1. The browser gets a signed, Secure, HttpOnly purchase cookie from `/api/shop-config` before it can start checkout. A Stripe session ID alone cannot authorize an order.
2. `/api/checkout` accepts only distinct, known book IDs and an idempotent request UUID. The server calculates EUR 19.97 / 39.94 / 47.97 / 67.94 / 69.97 for one to five books. It stores the exact Stripe request before calling Stripe. Retrying an ambiguous outcome reuses that request and its idempotency key.
3. Stripe-hosted Checkout uses five fixed EUR 19.97 prices and at most one fixed-value coupon: EUR 11.94 off for three or four books; EUR 29.88 off for five. Client amounts and coupon IDs are ignored. There is no active live offer and the API rejects invented offer codes.
4. The webhook verifies the signature against the raw request with Stripe’s SDK. Fulfillment retrieves the current session from Stripe and checks the merchant mode, order reference, catalog version, price IDs, quantities, currency, subtotal and final total. It requires a completed, paid session.
5. The original browser can access its order and receive per-book download links valid for 15 minutes. Each link is signed and bound to the order, book and purchase browser. The download handler checks the current Stripe state again and streams the file from a private R2 binding. Full refunds revoke old links; a delayed older event cannot reopen a refunded order.
6. Event recording and order updates share a D1 transaction. Duplicate events are harmless. No customer name, email, address or card details are copied to this database. The order and download responses use `private, no-store` and `no-referrer`.

## Provisioned

- D1 database: `moonwell-grimoire-orders`, EU jurisdiction, ID `2762b91f-9908-4499-aceb-a333e5ba2b56`.
- Tables: `orders`, `stripe_events`; schema in `migrations/0001_orders.sql`.
- R2 is active. Private Standard bucket `moonwell-grimoire-books` is in EEUR, default jurisdiction. All five complete paid PDFs were uploaded on 10 December 2026 and independently read back through the authenticated API; each SHA-256 and byte count matches its source. Public `r2.dev` access is disabled and no custom domain is attached. See `docs/private-books.md` for the verified object manifest. The Worker configuration binds this existing bucket as `BOOK_FILES` while commerce remains disabled.
- Cloudflare Worker build: bundled Stripe SDK, private `/api/*` routes and public static assets, validated by Cloudflare’s CLI dry run.
- Stripe account: `acct_1UP09iHBw54Tun9H`, live. Products `moonwell_grimoire_science`, `moonwell_grimoire_candles`, `moonwell_grimoire_kitchen`, `moonwell_grimoire_beauty`, `moonwell_grimoire_seven` and their prices are inactive. The non-secret price IDs and titles are recorded in `data/commerce-config.json`.
- Prices: EUR 19.97, one-time, inclusive tax behavior. This preserves the agreed customer total if tax is later configured; it does not enable tax collection or establish a zero rate. Product tax codes remain unset pending the merchant's tax setup.
- Internal coupons: `moonwell_bundle3_eur_v1` subtracts EUR 11.94 for a validated three- or four-book selection; `moonwell_bundle5_eur_v1` subtracts EUR 29.88 for five. Both are restricted to the five Moonwell products. No customer-facing promotion code or payment link was created. Stripe does not enforce the distinct-book count on these coupons: the server must continue to do so.

## Remaining setup

- Configure Fiken for sales invoices/documents and reconcile the full sale, Stripe fees and payout separately. Collect the required buyer details at Checkout and verify how they are transferred or entered into Fiken. No Fiken integration or automatic invoice creation has been enabled.
- Confirm the merchant’s actual tax collection requirements before activating sales. Stripe Tax was last observed with `status: pending`, a missing head office and no registrations. Do not add a registration inferred from an address or automatically opt into a billed tax service. Apply the verified ebook tax classification when the merchant's collection setup is established.
- After completing the launch prerequisites, activate only the five prepared Moonwell products and their prices. Retrieve each price and coupon again to verify its amount, currency, product restriction and mode. Preserve all existing Zirka products and links. Test data must use a separate sandbox catalog rather than these live IDs.
- Create a runtime restricted Stripe key with only the permissions needed for Checkout Session creation/retrieval and reading the expanded prices, discounts, PaymentIntents and charges. Store it only in the Worker’s `STRIPE_SECRET_KEY` secret.
- Register `/api/stripe/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, and `charge.refunded`. Save its signing secret as `STRIPE_WEBHOOK_SECRET` outside Git.
- Generate independent random secrets of at least 32 bytes for `BUYER_SIGNING_SECRET` and `DOWNLOAD_SIGNING_SECRET`, and store only in Worker secrets. Test and live secrets must remain separate.
- Confirm the purchase terms, privacy information and merchant details before opening sales. The current public privacy copy describes browsing while checkout is closed and must be updated at activation.
- Exercise a complete Stripe sandbox payment, failed and delayed payments, retries and a refund with the real webhook route and private R2 files. The connector currently exposes only the live account; no real test charge should be made as a substitute.
- Once these checks pass, set `configured: true` and then `checkoutEnabled: true`, deploy and verify from the canonical production domain.

## Dashboard access

Cloudflare sign-in and the merchant's R2 activation have succeeded. The annual, per-Worker deployment key has been saved in the Moonwell GitHub repository's encrypted secrets; see `docs/deployment.md`. The five full paid PDFs are stored only in the private R2 bucket. No runtime Stripe key or webhook secret has been created, and full paid PDFs are absent from Git and public static assets.

## Delivery limits to resolve before launch

The current implementation delivers files on the post-payment page in the original purchase browser. Its purchase cookie lasts 30 days. Order access on another device, email recovery, automatic delivery email and a customer account/history are not implemented. Configure and test the chosen recovery/delivery route before promising any of those features or opening sales that require them. A Stripe receipt alone is not a protected download-delivery system.

Live codes remain inactive. A later live-offer implementation must enforce the broadcast end at Stripe as well as on the server, including expiring any still-open discounted checkout sessions. It must replace the bundle coupon rather than stack with it.

## Validation

`npm run check` includes 15 commerce/security cases, five pricing cases and a compiled-Worker integration case using the local Cloudflare runtime, D1 and R2. Tests execute the actual migration and SQL in SQLite and mock Stripe responses; signature checks use Stripe’s actual webhook SDK. They cover all 31 selections, request retries, unknown Stripe outcomes, early/duplicate/older events, unauthorized browsers, altered totals and line items, failed payment, expired/altered download tokens and refund revocation. The normal site checks also ensure only approved excerpts and contents PDFs are public.

Official implementation references: [Stripe fulfillment](https://docs.stripe.com/checkout/fulfillment), [Checkout discounts](https://docs.stripe.com/payments/checkout/discounts), [Webhook signatures](https://docs.stripe.com/webhooks/signature), [API key permissions](https://docs.stripe.com/keys), [Cloudflare configuration](https://developers.cloudflare.com/cf/projects/cloudflare-config/).
