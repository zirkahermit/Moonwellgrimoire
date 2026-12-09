# Moonwell Grimoire

Source for the English-language bookshop and teaching website for Zirka Hermit.

The current revision includes a visible purple star field, gold gradient headings, two newly generated first-person working scenes, three selected interior reading pages per book and every book's complete table of contents. The user's personal portraits are reference material only and are not included in the website.

## Build and verify

Run `python3 scripts/build.py`, then `node --test tests/pricing.test.mjs` and `python3 scripts/check_site.py`. The static deployment directory is `dist`.

For the independent production domain, build with `python3 scripts/build.py --production`. See `docs/deployment.md` for the separate GitHub/Cloudflare setup and current activation status.

## Commercial rules

- One distinct PDF: EUR 19.97.
- Any three distinct PDFs: EUR 47.97.
- Four: the three-book bundle plus one single PDF, EUR 67.94.
- All five distinct PDFs: EUR 69.97. Upgrade from four: EUR 2.03.
- Live promotion: 50% of regular individual book prices, as an alternative to bundle pricing, only for explicitly selected live events and only while that event is running.
- There is no publicly active promotional code in this version.

## Launch dependencies

The Stripe app is reconnected to the merchant's Zirkahermit live account. The app connection enables account administration; the published Site still needs its own server-side restricted key, verified webhook handler, private file storage and secure download delivery. Paid checkout stays disabled until payment routing and fulfilment are configured and verified. Never put the complete paid PDFs in `dist`, in public Git, in static assets, or in publicly readable redirect URLs. The `dist/assets/previews` files contain only the selected sample pages.

The user has now created the English Substack profile at https://substack.com/@moonwellgrimoire. Newsletter buttons link to that profile so subscriptions happen on Substack. YouTube is confirmed at https://www.youtube.com/@MoonwellGrimoire. The business contact email is moonwellgrimoire@gmail.com. TikTok is set to the user-confirmed English account, https://www.tiktok.com/@moonwellgrimoire.

Payment links must use immutable Stripe prices reflecting the selected book set and a secure fulfilment mechanism. A future backend must recompute the order from product IDs and verify paid status before issuing download access. The display calculation is not payment authorisation. Live-code eligibility and start/end times must be enforced by the payment provider or server, and the code must replace the bundle discount.

The academy and workshops are presented as in preparation. No curriculum dates, enrolment fees, reviews or sales statistics have been invented.

Complete source PDFs and private storage references are kept outside this repository.

## Agreed identity and hosting direction

Use `data/brand.json` for the exact approved brand identity. See `docs/agreed-decisions.md` for the decisions that must carry across revisions. Production hosting is live on Cloudflare at https://moonwell-grimoire.zirka-hermit.workers.dev. The custom domain is connected and Universal SSL is active. Public reachability on the custom domain still needs to be verified; see `docs/deployment.md`. The ChatGPT Site remains the private working version. Initial video hosting is YouTube, with Cloudflare Stream planned later.
