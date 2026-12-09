# Deployment status

Updated 9 December 2026.

- Public Cloudflare Worker: `moonwell-grimoire`, in Zirka's existing Cloudflare account.
- Public URL, verified in the browser with working reading samples and the five-book bundle: https://moonwell-grimoire.zirka-hermit.workers.dev
- Worker deployment: `958bbdd049684ca685c5f703cf0481d2`.
- Static assets: 76 files, 5,629,041 bytes, uploaded using Cloudflare's documented asset upload session and completion flow.
- Production domains attached to this Worker: `moonwellgrimoire.com` and `www.moonwellgrimoire.com`.
- Namecheap Custom DNS is saved with `chip.ns.cloudflare.com` and `kira.ns.cloudflare.com`; both values were checked in the domain control panel.
- Cloudflare zone status: active, activated at `2026-12-09T15:55:46Z`.
- Universal SSL is active for `moonwellgrimoire.com` and `*.moonwellgrimoire.com`, covering the apex and www.
- The two Worker-managed certificate packs are still pending validation at the last check. The browser's custom-domain request returns HTTP 403 with a generic Site Unavailable page; public website reachability on the custom domain has not yet been verified.
- Independent repository created by the user: `zirkahermit/Moonwellgrimoire`. The user authorized adding this repository to the existing ChatGPT Codex Connector installation on 9 December 2026. Website code and approved static assets are stored here.
- The existing `zirkahermit/Zirka-Hermit` repository, `zirka-hermit` Pages project and `zirkahermit.com` zone have not been modified.

## Build and deploy

Build with `python3 scripts/build.py --production`. Static output is `dist/`. The generated excerpts and complete contents are committed so deployment needs no complete paid PDFs.

For CLI deployment, install the development dependency and run `npm run deploy`. This uses `cf deploy dist` with `cloudflare.config.ts`. No Wrangler configuration is needed. Authentication is provided through a user-approved Cloudflare CLI login or a properly scoped API token kept outside Git.

The initial deployment used the connected Cloudflare API to register the manifest, a temporary upload-session JWT to upload the three asset buckets, and the connected API to attach the completed asset set and enable the Worker. No account API token or build token was created or committed.

## Remaining activation

Namecheap delegation and Cloudflare zone activation are complete. Verify public HTTPS on the apex and www after Cloudflare completes certificate validation. The initial Cloudflare release is deployed; automatic GitHub-to-Cloudflare builds remain to be connected.

Paid checkout remains disabled until server-verified Stripe payments and protected PDF delivery are implemented and tested. No live discount code is active. Initial video hosting remains YouTube; Cloudflare Stream is planned later.
