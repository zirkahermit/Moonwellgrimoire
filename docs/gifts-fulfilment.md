# Complimentary English resources · 13 December 2026

The first confirmed paid Moonwell purchase unlocks one welcome pack per customer. The customer is matched across book Checkout and dedicated paid Cal.com events with a purpose-specific HMAC of the normalised payment/booking email. Raw email addresses are discarded after matching. Neither the browser cookie nor the Stripe Customer ID defines first-purchase eligibility: a different browser or another Stripe Customer object cannot issue a second pack for the same email. Paid-book access remains order-specific and never expands from an email match.

The existing book and session prices, bundle rules and live-code scope are unchanged. Gift values remain declared publisher estimates, not former prices. Already awarded resources can be downloaded again. A full refund of the qualifying purchase revokes further gift downloads without deleting the once-only award history.
| Resource | Pages | Estimated value | Private R2 object |
| --- | --- | --- | --- |
| Magical Calendar 2027 | 16 | €9.97 | gifts/Moonwell-Grimoire-Magical-Calendar-2027.pdf |
| Seven Chakra Workbook | 11 | €7.97 | gifts/Moonwell-Grimoire-Seven-Chakra-Workbook.pdf |
| Grimoire Reference Sheets | 15, including 13 selected sheets | €12.97 | gifts/Moonwell-Grimoire-Reference-Sheets.pdf |

The public repository contains only gift metadata and cover previews. The complete files are private R2 objects and separate Library deliverables. The calendar is adapted from Zirka’s original English 2027 calendar, with astronomical dates checked against the US Naval Observatory and converted to Europe/Rome. It includes no promises of Moonwell community events. The workbook expands the original observation sheet into seven reflection pages and a review. The reference pack contains one source sheet per category, including a lined writing sheet. Original illustration credits and the two Creative Commons photo licences are retained in the PDF. No portraits supplied as reference are used in these files.

## Award and access rules

`migrations/0005_welcome_gifts.sql` adds the unique customer award ledger and browser grants. The customer-hash primary key enforces one award atomically across purchase types. The qualifying purchase follows the earliest authoritative payment time even if its webhook arrives out of order. Before this migration the live database had no paid book orders and no paid-session gift records, so no historic paid-customer backfill was required.

A verified Checkout completion records the email hash and reserves the pack before the customer returns. First-order receipts show the three downloads. Later receipts point to the existing welcome pack in My books & orders. That page displays the pack once rather than repeating it under every order. Invoice recovery can reopen gift access while preserving access only to the particular purchased books covered by that invoice.

`/api/gifts/{id}` requires a matching signed browser cookie, short-lived welcome token, stored browser grant and a fresh check of the qualifying Stripe payment. Copied URLs, raw emails, unpaid payments and full refunds cannot unlock a file. `/api/my-gifts` returns the already-unlocked pack in an authorised browser.

## Cal.com fulfilment

The dedicated Moonwell event is **8270854**, `https://cal.com/zirka-hermit/moonwell-private-session`. The connection is scoped to this event and `BOOKING_PAID`. Preserve its 60-minute duration, €49 price, existing form fields, notice and buffers. Other Zirka events and global availability are outside scope.

The signed receiver is `https://moonwellgrimoire.com/api/cal/webhook`. Cal.com’s confirmation redirects to `https://moonwellgrimoire.com/welcome-gifts/` with the default forwarded UID. The page removes all personal query fields immediately and retains only the private booking reference in tab session storage. The legacy `/session-gifts/` page remains a private alias. The shared secret exists only in Cal.com and the Worker secret binding; never add it to GitHub.

The receiver checks the raw-body HMAC, configured event, organiser, signed attendee email, payment metadata where present and current Stripe PaymentIntent. A successful €49 EUR payment in the configured mode with an unrefunded paid charge reserves the same welcome award used by book purchases. A Cal booking UID never authorises paid books. First-session customers receive their welcome files; returning customers reopen the existing pack.

`data/gift-events.json` explicitly lists eligible paid booking links and their verified amounts. The ledger supports a workshop purchase category for future launch; no workshop is currently purchasable and no unknown or existing Zirka booking link qualifies automatically. When a workshop is ready, its genuine event, price, paid trigger and delivery must be configured before opening sales.

## Validation

The local Node suite covers the first-purchase rule in both directions (book then session and session then book), repeated purchases from new browsers, case/whitespace normalisation, distinct customer emails, concurrent award reservations including the future workshop adapter, late earlier-payment events, invoice recovery, wrong event/organiser/amount/mode/email, signatures, expiry and full-refund revocation. Raw emails and booking preparation answers stay out of fulfilment storage. The existing CI runtime check also exercises the compiled Worker and private gift download. No real charge, appointment or customer email was created for these checks.

Cal.com’s signed Ping test returned HTTP 200 for the dedicated receiver. The safe activation sequence is to verify the first-purchase Worker release, then enable the event-only Booking Paid webhook and save the welcome-download redirect. The public booking description states the once-per-customer welcome offer.

Primary references:

- https://cal.com/help/webhooks
- https://cal.com/help/event-types/booking-success-page-query-params
- https://aa.usno.navy.mil/data/MoonPhases
- https://aa.usno.navy.mil/data/Earth_Seasons
- https://creativecommons.org/licenses/by-sa/3.0/
