# Moonwell Grimoire

Source for the English-language bookshop and teaching website for Zirka Hermit.

The current revision includes a visible purple star field, gold gradient headings, two newly generated first-person working scenes, three selected interior reading pages per book and every book's complete table of contents. The user's personal portraits are reference material only and are not included in the website.

## Build and verify

Use Node 24.22 or newer within the Node 24 release, Python 3.12 and PyMuPDF 1.26.6. Run `npm ci --ignore-scripts`, `npm run build` and `npm run check`.

The public website is generated in `dist/`. The build also bundles the server and writes validated Cloudflare Build Output Specification files to the ignored `.cloudflare/output/v1/` directory. `npm run deploy` publishes the full output with `cf deploy --prebuilt`. `npx cf deploy --prebuilt --dry-run` validates it without changing traffic. The canonical deployment configuration is `cloudflare.config.ts`; no Wrangler project is introduced.

The GitHub workflow builds the site, validates the HTML and permitted PDF samples, runs the pricing and payment-handler tests, and validates the Cloudflare deployment package. Successful pushes to `main` then publish the verified output with the repository secret `MOONWELL_CLOUDFLARE_DEPLOY_TOKEN`. The account-owned token is restricted to Editor access on `moonwell-grimoire` and expires on 10 December 2027. Pull requests do not receive the deployment secret or publish production changes. See `docs/deployment.md` for the verified run and remaining activation work.

## Commercial rules

- One distinct PDF: EUR 19.97.
- Any three distinct PDFs: EUR 47.97.
- Four: the three-book bundle plus one single PDF, EUR 67.94.
- All five distinct PDFs: EUR 69.97. Upgrade from four: EUR 2.03.
- Live promotion: 50% of regular individual book prices, as an alternative to bundle pricing, only for explicitly selected live events and only while that event is running.
- There is no publicly active promotional code in this version.

## Launch dependencies

The Stripe app is reconnected to the merchant's Zirkahermit live account. Five Moonwell products and one-time EUR 19.97 prices are prepared and inactive, with two internal coupons restricted to those products. A server-side Checkout integration, signed webhook handler, durable orders and expiring private download routes are implemented and tested with Stripe mocked. The private R2 archive now contains all five complete PDFs, verified against their source hashes, with public access disabled. Production activation still needs the restricted runtime key, webhook configuration, Fiken sales-document workflow and the merchant’s tax settings. Paid checkout remains disabled. See `docs/commerce-activation.md` for the precise remaining setup and current delivery limitations. Never put the complete paid PDFs in `dist`, in public Git, in static assets, or in publicly readable redirect URLs. The `dist/assets/previews` files contain only the selected sample pages.

The user has now created the English Substack profile at https://substack.com/@moonwellgrimoire. Newsletter buttons link to that profile so subscriptions happen on Substack. YouTube is confirmed at https://www.youtube.com/@MoonwellGrimoire. The business contact email is moonwellgrimoire@gmail.com. TikTok is set to the user-confirmed English account, https://www.tiktok.com/@moonwellgrimoire.

The backend uses Stripe-hosted Checkout Sessions with fixed product prices and one server-selected bundle coupon. It recomputes the selection and checks the current Stripe session, purchased price IDs, quantities, currency, total, payment mode and order reference before issuing download access. The display calculation is not payment authorisation. Live-code eligibility and start/end times must be enforced by the payment provider or server, and the code must replace the bundle discount.

The academy and workshops are presented as in preparation. No curriculum dates, enrolment fees, reviews or sales statistics have been invented.

Complete source PDFs are kept outside this repository and served only through the private R2 binding. Non-secret object keys and integrity hashes are recorded in `docs/private-books.md`.

## Agreed identity and hosting direction

Use `data/brand.json` for the exact approved brand identity. See `docs/agreed-decisions.md` for the decisions that must carry across revisions. Production hosting is live on Cloudflare at https://moonwell-grimoire.zirka-hermit.workers.dev. The custom domain is connected and Universal SSL is active. HTTPS on the custom domain is verified, with www redirecting to the apex; see `docs/deployment.md`. The ChatGPT Site remains the private working version. Initial video hosting is YouTube, with Cloudflare Stream planned later.

## Invoicing decision

Use standard Stripe payments, with Fiken for sales invoices and accounting. The merchant declined Stripe Managed Payments and its additional 3.5% fee. Fiken setup and international tax treatment remain launch prerequisites; purchases stay disabled until these are complete.
