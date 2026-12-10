# Deployment status

Updated 10 December 2026.

- Public Cloudflare Worker: `moonwell-grimoire`, in Zirka's existing Cloudflare account.
- Public URL, verified in the browser with working reading samples and the five-book bundle: https://moonwell-grimoire.zirka-hermit.workers.dev
- Initial Worker version: `b6610f77-bc6f-472d-a052-1b5eceaffe9c`, in deployment `ccebf741-aa0f-4e5f-acc7-2f5187e12383`, serving code from GitHub commit `8ee2b4a0d55a656f247145ad18478533fc760bd4`.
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

## Continuous deployment

The merchant explicitly authorized an account-owned deployment token with a one-year lifetime. It was created through the reviewed custom-token form, with only `Individual Workers Editor` on `moonwell-grimoire`, and expires on 10 December 2027. Token ID: `7847f6d77effa6e469b4ee6cf73f5f70`. Its value is stored only as the encrypted GitHub repository secret `MOONWELL_CLOUDFLARE_DEPLOY_TOKEN`; it was not written to Git or a local credentials file.

The workflow in `.github/workflows/checks.yml` runs the build, site checks, all 21 tests and Cloudflare dry-run validation before publishing. Only a push to `main` can run the deployment step. The deployment secret is provided only to that step, GitHub permissions are read-only, and deployments for the same branch are serialized. Bound resources use existing identifiers; the key cannot create new storage resources.

`scripts/deploy-ci.mjs` uploads the verified build with `cf workers versions create --prebuilt`, identifies the exact version by its unique GitHub commit/run message, checks that the active release has not changed during upload, and activates that version with `cf workers deployments create`. It refuses to replace an active traffic split and never uses force or bypass flags. The workflow updates code, assets and bindings without reconciling domain/trigger settings. Changes to domains or triggers must be made separately through an authorized Cloudflare account. A direct Cloudflare Builds connection is not used.

GitHub Actions run `48432160856` passed the build, all 21 tests/site checks, dry-run validation and automatic publication. Cloudflare activated version `8cc08efd-379b-4d8a-92d4-0b1686047c13` at 100% in deployment `488ec5e0-b063-4dbb-b53a-d84ec87c4ab6`. Its version annotation identifies commit `0d1d7f79f06153ce8932116a3e11140b49f3056c` and GitHub run `48432160856.1`. The account-owned token was the verified uploader. Domain and trigger management remain outside this workflow and outside the key's permissions.

R2 follow-up run `48554828105` also passed all checks and automatic publication for commit `8eca3afe2308bb912cb27c63af54a79c120a8e7b`. Cloudflare deployment `5ae58fa7-4608-4598-88f1-47c35ea5a8ee` serves version `454c619f-367f-42cd-99c9-551f96635514` at 100%. An independent version API read confirms `BOOK_FILES` is bound to the private `moonwell-grimoire-books` bucket and `CHECKOUT_ENABLED` remains `false`.

## Remaining activation

Namecheap delegation and all Cloudflare certificates are active. External HTTPS verification has passed on the apex and the www canonical redirect. Cloudflare dashboard sign-in and the merchant's approved R2 activation have succeeded. Private bucket `moonwell-grimoire-books` was created in EEUR on 10 December 2026. All five complete paid PDFs, totaling 44,507,471 bytes, have been uploaded and read back through the authenticated API with matching source SHA-256 hashes. Public access is disabled and no custom domain is attached. See `docs/private-books.md` for the object manifest. The deployment configuration now includes the private `BOOK_FILES` binding independently of the remaining Stripe setup.

The commerce backend has passed 15 payment/security cases covering all 31 book selections, five pricing cases, and one integration case exercising the compiled Worker, Stripe SDK, signatures, D1 transactions and private R2 downloads in the local Cloudflare runtime. Stripe is mocked in these tests. They are not a real or sandbox payment test. Paid checkout remains disabled until the remaining Stripe configuration, invoicing, tax treatment, delivery and purchase terms are verified; see `docs/commerce-activation.md`. No live discount code is active. Initial video hosting remains YouTube; Cloudflare Stream is planned later.

## Commercial administration decision

The merchant now requests automatic Stripe paid invoices and approved Stripe Tax Basic on a usage basis. Fiken activation remains deferred; it is no longer the site's invoice dependency. Managed Payments and fixed tax subscriptions remain outside scope. See `docs/commerce-activation.md` for current launch requirements and verified configuration.

The invoice/private-access revision passes all 27 local tests and the Cloudflare dry run. The `order_access` migration and two independent browser/download signing secrets are provisioned. Live Stripe runtime credentials, a separate sandbox payment and the verified tax registrations for EU customers remain outstanding. Checkout stays disabled while these are completed.

## Purchase activation requested on 10 December 2026

The merchant explicitly requests immediate purchase activation while her accountant handles tax registration. This release sets `checkoutEnabled: true`. The live runtime key and enabled webhook are provisioned, and all six encrypted secret bindings must be preserved by publication. Stripe currently has no tax registrations and collects no VAT. The earlier launch-dependency paragraphs above describe historical states; `docs/commerce-activation.md` contains the current status. Confirm actual production health, Checkout creation through the site, bundle totals and the successful GitHub deployment before reporting the shop as open. No real charge or invoice delivery is claimed.
