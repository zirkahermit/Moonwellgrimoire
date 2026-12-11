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

The merchant now requests standard Stripe payments, automatic paid invoices and Stripe Tax Basic. Fiken is deferred and is no longer a site dependency. The five original paid PDFs are verified in private R2 storage. Checkout, signed webhooks, durable orders, invoice creation, digital-delivery consent and private access recovery across devices are implemented. All 36 local checks/tests and the Cloudflare dry run pass with Stripe mocked.

The restricted live Stripe runtime key and enabled webhook are provisioned. At the merchant's explicit request, paid checkout is enabled while her accountant handles the outstanding tax registration. The Norwegian organisation number is not an MVA registration, and Stripe currently collects no VAT because its registration list is empty. No completed sandbox or live payment/invoice/refund test is claimed. See `docs/commerce-activation.md` for verification results and remaining work.

Never put full paid PDFs in public Git or static assets. The public preview PDFs contain only selected pages. Private file keys and integrity hashes are in `docs/private-books.md`.

Substack: https://substack.com/@moonwellgrimoire. YouTube: https://www.youtube.com/@MoonwellGrimoire. TikTok: https://www.tiktok.com/@moonwellgrimoire. Business contact: contact@zirkahermit.com. Academy and Workshops are in preparation.

## Agreed identity and hosting direction

Use `data/brand.json` for the exact approved brand identity. See `docs/agreed-decisions.md` for the decisions that must carry across revisions. Production hosting is live on Cloudflare at https://moonwell-grimoire.zirka-hermit.workers.dev. The custom domain is connected and Universal SSL is active. HTTPS on the custom domain is verified, with www redirecting to the apex; see `docs/deployment.md`. The ChatGPT Site remains the private working version. Initial video hosting is YouTube, with Cloudflare Stream planned later.

## Invoicing decision

On 10 December 2026 the merchant replaced the planned Fiken workflow with automatic Stripe post-payment invoices and approved Stripe Tax Basic on a usage basis. No fixed subscription or Managed Payments service is authorized. Seller address and phone belong only in private Stripe invoices, never public pages or Git. The merchant subsequently requested immediate purchase activation and chose her accountant for the outstanding tax registration; preserve that informed decision and report the unresolved tax collection accurately.

## Private shop and customer library

The private owner dashboard at `/admin/` manages named LIVE10, LIVE30 and LIVE50 sessions and shows sales and live-session history. The Worker verifies Cloudflare Access tokens and the exact owner email; private identity settings remain encrypted. `/my-library/` groups orders available in the purchase browser or restored from invoice links. This is explicitly a browser-authorized library, with per-order recovery on other devices. See `docs/shop-portals.md` for guarantees, closure timing and deployment prerequisites.
