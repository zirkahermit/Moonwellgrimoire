# Deployment status

Updated 9 December 2026.

- Public Cloudflare Worker: `moonwell-grimoire`, in Zirka's existing Cloudflare account.
- Public URL, verified in the browser with working reading samples and the five-book bundle: https://moonwell-grimoire.zirka-hermit.workers.dev
- Worker deployment: `b6610f77bc6f472da0521b5eceaffe9c`, serving code from GitHub commit `8ee2b4a0d55a656f247145ad18478533fc760bd4`.
- Static assets: 78 files, 5,643,144 bytes, uploaded using Cloudflare's documented asset upload session and completion flow.
- Production domains attached to this Worker: `moonwellgrimoire.com` and `www.moonwellgrimoire.com`.
- Namecheap Custom DNS is saved with `chip.ns.cloudflare.com` and `kira.ns.cloudflare.com`; both values were checked in the domain control panel.
- Cloudflare zone status: active, activated at `2026-12-09T15:55:46Z`.
- Universal SSL is active for `moonwellgrimoire.com` and `*.moonwellgrimoire.com`, covering the apex and www.
- Both Worker-managed certificate packs and Universal SSL are active. External HTTPS verification now returns HTTP 200 with the correct site at https://moonwellgrimoire.com/. The www host redirects with HTTP 301 to the apex while preserving the path and query string.
- Independent repository created by the user: `zirkahermit/Moonwellgrimoire`. The user authorized adding this repository to the existing ChatGPT Codex Connector installation on 9 December 2026. Website code and approved static assets are stored here.
- The existing `zirkahermit/Zirka-Hermit` repository, `zirka-hermit` Pages project and `zirkahermit.com` zone have not been modified.

## Build and deploy

Run `npm ci --ignore-scripts`, `npm run build` and `npm run check`. Python 3.12 and PyMuPDF 1.26.6 are required for the site checks. The public site output is `dist/`; the server bundle and public assets are assembled in the ignored `.cloudflare/output/v1/` directory using Cloudflare’s official build-output helpers. Generated excerpts and complete contents are committed, so building needs no complete paid PDFs.

`npm run deploy` uses `cf deploy --prebuilt` with `cloudflare.config.ts`. `npx cf deploy --prebuilt --dry-run` has passed without uploading or changing traffic. Authentication is provided by a user-approved Cloudflare CLI login or a scoped deployment token outside Git. The configuration explicitly preserves both custom domains and the workers.dev preview.

The connected Cloudflare API can deploy the same compiled Worker and assets without an account-wide token: register the asset manifest, upload with the temporary upload-session JWT, and publish the completed asset set with the Worker bundle.

The new EU-jurisdiction D1 database `moonwell-grimoire-orders` has been created and the migration in `migrations/0001_orders.sql` has been applied. Its ID is recorded in `data/commerce-config.json`. No customer orders have been created.

## Remaining activation

Namecheap delegation and all Cloudflare certificates are active. External HTTPS verification has passed on the apex and the www canonical redirect. The Cloudflare dashboard returned HTTP 500, “Internal server error: could not load static asset”, on the settings page and one reload. This blocks the dashboard-only R2 activation and GitHub build connection in the cloud browser.

GitHub Actions run `48351279187` passed: build, all 21 tests/site checks, and Cloudflare dry-run validation. Automatic GitHub-to-Cloudflare deployment is still unconnected; no deploy token or account token has been created.

The commerce backend has passed 15 payment/security cases covering all 31 book selections, five pricing cases, and one integration case exercising the compiled Worker, Stripe SDK, signatures, D1 transactions and private R2 downloads in the local Cloudflare runtime. Stripe is mocked in these tests. They are not a real or sandbox payment test. Paid checkout remains disabled until the remaining Stripe/R2 configuration and the purchase terms are verified; see `docs/commerce-activation.md`. No live discount code is active. Initial video hosting remains YouTube; Cloudflare Stream is planned later.

## Commercial administration decision

The merchant chose standard Stripe payments and Fiken for invoices and bookkeeping on 9 December 2026, explicitly declining the additional 3.5% Managed Payments fee. No Managed Payments service has been enabled. Fiken is not connected to the site yet. International tax treatment and the invoice/reconciliation workflow remain to be configured before sales open.

Live smoke checks: `/api/shop-config` returns `checkoutEnabled: false`; `/api/health` returns `ready: false` and `checkoutEnabled: false`; the order page returns HTTP 200; the private-book path `/books/science.pdf` returns HTTP 404. No paid full PDF is public.
