# Complimentary English resources · 13 December 2026

Every paid book selection receives the same three resources, with no added Stripe line item or change to the agreed gross price. Estimated standalone values are labelled as publisher estimates, rather than previous selling prices. The customer sees the three items on the order page and in the browser’s recovered order library. The stable private invoice link restores that particular paid order and its gifts.

| Resource | Pages | Estimated value | Private R2 object |
| --- | --- | --- | --- |
| Magical Calendar 2027 | 16 | €9.97 | gifts/Moonwell-Grimoire-Magical-Calendar-2027.pdf |
| Seven Chakra Workbook | 11 | €7.97 | gifts/Moonwell-Grimoire-Seven-Chakra-Workbook.pdf |
| Grimoire Reference Sheets | 15, including 13 selected sheets | €12.97 | gifts/Moonwell-Grimoire-Reference-Sheets.pdf |

The public repository contains only gift metadata and cover previews. The complete files are private R2 objects and separate Library deliverables. The calendar is adapted from Zirka’s original English 2027 calendar, with astronomical dates checked against the US Naval Observatory and converted to Europe/Rome. It includes no promises of Moonwell community events. The workbook expands the original observation sheet into seven reflection pages and a review. The reference pack contains one source sheet per category, including a lined writing sheet. Original illustration credits and the two Creative Commons photo licences are retained in the PDF. No portraits supplied as reference are used in these files.

## Private book fulfilment

`/api/orders` and `/api/my-library` mint 15-minute gift tokens after the existing authoritative Stripe check. `/api/gifts/{id}` requires the signed buyer cookie, matching paid order ownership, matching gift token and a fresh payment/refund check. A copied URL, a different browser, expired token, unpaid order or full refund cannot download the resource. Paid book routes retain their separate book-membership checks.

## Dedicated Cal.com session integration

Server integration is prepared and tested. External event configuration remains pending until browser access is available. Public delivery information includes an email fulfilment fallback for session bookings while this external connection is pending.

Configure only event **8270854**, Moonwell Grimoire Private Session, `https://cal.com/zirka-hermit/moonwell-private-session`. Preserve its 60-minute duration, €49 price, payment requirement, form questions, notice and buffers. Do not alter other Zirka events or global schedules.

1. In this event’s Webhooks tab, create an active webhook to `https://moonwellgrimoire.com/api/cal/webhook`, subscribed only to `BOOKING_PAID`.
2. Use the dedicated `CAL_WEBHOOK_SECRET` already stored as a secret binding in the Moonwell Worker. Never commit the value to GitHub or add it to a public page.
3. In the same event’s Confirmation tab, set Redirect on booking to `https://moonwellgrimoire.com/session-gifts/`, forwarding the default query parameters so the random `uid` reaches the page.
4. Keep the secret out of the confirmation URL. Add a brief mention of the three included English PDF gifts to the event description.
5. Verify the saved webhook’s event scope and confirmation URL. Do not create a real appointment or charge to test the setup without separate authorisation.

The webhook verifies the raw-body HMAC, event ID, organiser, amount and currency, then retrieves the PaymentIntent from Stripe. Only a successful €49 EUR payment in the configured live/test mode with a paid, unrefunded charge creates an entitlement. The database stores only a UID hash, payment reference, payment state, timestamps and browser-access hashes. Attendee email, names, birth details and preparation answers are discarded.

The success page removes forwarded parameters immediately and keeps only the random booking reference in tab session storage. The UID authorises complimentary resources after a verified paid webhook; it never authorises purchased books. Gift downloads remain browser-bound and expire after 15 minutes. Full refunds revoke further downloads based on current Stripe state.

## Validation

Production build and static link/content checks pass. The Node suite passes 55 tests, including eight gift-specific tests using the actual SQL migration and mocked Stripe payments. Coverage includes unpaid payments, signature tampering, wrong event, organiser, amount and mode, duplicate events, browser binding, expired links, invoice recovery and full-refund revocation. No real charge, booking or email was created. The existing CI runtime check runs as part of the normal deployment workflow. A fresh responsive visual review could not be completed in the local environment because the installed Chromium launcher has no browser binary; existing responsive breakpoints and automated content checks are preserved.

Primary references:

- https://cal.com/help/webhooks
- https://cal.com/help/event-types/booking-success-page-query-params
- https://aa.usno.navy.mil/data/MoonPhases
- https://aa.usno.navy.mil/data/Earth_Seasons
- https://creativecommons.org/licenses/by-sa/3.0/
