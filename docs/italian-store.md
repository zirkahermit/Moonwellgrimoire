# Italian direct sales on zirkahermit.com

The Italian store uses a Pages service binding to the existing commerce Worker.
Requests retain the zirkahermit.com hostname and origin. The five Italian PDFs,
Stripe product IDs, card codes, browser cookies, order access links and SQL tables
are separate from the Moonwell storefront. The existing authenticated email
sender delivers messages under the name Zirka Hermit.

Author-approved Italian prices, revised on 20 December 2026: EUR 11.11 per
practical book, EUR 26.66 for three, EUR 37.77 for four, EUR 38.89 for five.
The selection rules match Moonwell; Italian prices and fixed-amount bundle coupons
are independent of the English storefront. The author approved these new bundle totals.
The Italian deity PDFs remain existing free newsletter resources.

`src/italian/` is adapted from the existing checkout, paid-download and gift-card
implementation at ffac81f65357d514a74a870f3c8b1561deaf9c19. Shared provider secrets
remain encrypted in the original Worker. No secret or complete paid PDF is stored
in Git. The five books live under private R2 `zirka-it/books/` keys.

Migration 0009 creates only `zh_` tables, indexes and triggers. It was applied to
the production D1 before activation. The first deployment keeps
`data/italian/store.json.enabled` false while importing the private files.
Imports validate byte counts and SHA-256 through R2, then remove temporary parts.

The existing Stripe webhook verifies the same signature in each store, and each
store processes only its own app IDs. Fulfilment remains driven by confirmed paid
provider state. The existing cron sends queued email and reconciles Italian card
redemptions, using the isolated table namespace.

Italian gift cards start at EUR 30 and expire after six calendar months. They buy
the five PDF books, a EUR 49 / 60-minute consultation or a EUR 49 / 90-minute lesson.
Card-funded appointments are arranged by email and do not require a second paid
Cal.com reservation. Existing Moonwell card balances stay in the English store.

Stripe Tax settings were active on 20 December 2026; the provider returned no
active tax registrations. Automatic tax therefore does not establish collection
in any jurisdiction. No tax registration or account setting was changed here.
Prices preserve the existing inclusive behavior and existing product tax codes.

Validation includes the original suite, Italian paid funding and redemption
cases, table isolation, matching bundle prices, Italian PDF routing and an actual
Cloudflare-runtime streaming import with checksum validation. These automated
checks do not represent a real charged customer purchase.
