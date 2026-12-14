# Conversion revision · 14 December 2026

## Commercial journey implemented

The revision concerns Moonwell Grimoire only. Approved brand wording, artwork, prices, Stripe scope, original book samples and first-purchase gift eligibility remain in place.

- The homepage opens with a clear study-to-practice benefit and separate routes to books and private sessions. Three starting choices lead to the relevant available collection. The founder's recommendation is presented as a recommendation, with the real chapter and page counts.
- All 15 book pages now describe a concrete use, reader fit, verified contents and a first reading step. A priced purchase summary follows the contents, samples, related books and FAQ. A compact purchase bar appears while the initial and final offers are outside the viewport. Preview dialogs provide a direct route to the selected book's bag.
- Library filters sit beside the books and accept direct links to the practical and deity collections. Bundle buttons show their totals. When three books are selected, the selector explains how to swap a title.
- Welcome gifts use a compact summary beside the offer. The detailed gift page keeps each publisher-estimated standalone value and explicitly distinguishes it from a former selling price. One pack is assigned once per customer using the verified payment email across books and sessions. Downloads remain conditional on confirmed payment.
- The bag retains the required digital-delivery consent and price calculation. The live-code field appears only while a real promotion is active and eligible practical guides are selected. The live page shows an offer and deadline only from the server's active promotion. Bundle and live discounts never stack.
- Private sessions explain the single focus, 60-minute duration, EUR 49 price, English Google Meet format and 18-day booking notice before the booking button. Programme pages remain in preparation and point to related books that can be purchased today.
- The free-practice page includes a clearly labelled example of how to keep a study record. After a paid book order, an on-site reading panel suggests the purchased book's first step and an optional connected subject. These suggestions cannot grant download access and are suppressed on refreshed non-paid orders.
- Existing Moonwell Substack links provide the optional email-return route. No MailerLite automation is activated, no marketing message is sent and no Zirka audience or website is changed.

## Measurement and privacy

Migration `0006_measurement.sql` creates a separate daily-counter table. Apply it before deploying the new Worker. It does not change order, booking, gift or payment records.

Optional statistics start only after an explicit Allow choice. Use essentials only has equal prominence. GPC and DNT disable measurement, including after an attempted opt-in. The footer reopens the choice; withdrawal propagates to other open tabs. The preference lasts 180 days. Private order, booking, recovery, customer-library and owner pages emit no activity events.

Only fixed action, page, public book, broad source and viewport categories reach the endpoint. No raw query strings, referral URLs, names, emails, customer IDs, IP addresses or payment answers are stored in the counters. Source labels stay in session storage for the current tab. Daily aggregates expire after 90 days, with cleanup through the existing cron. Existing host security processing is separate from these counters.

The protected owner report labels these as voluntary, repeatable event counts, rather than unique visitors or conversion rates. Verified paid-book totals remain the authoritative commerce figures. Session revenue remains in Cal.com and Stripe; this revision does not combine it with the book-order dashboard.

## Verification

Local production build, static-site checks and the 74 Node tests outside the Cloudflare runtime passed. Coverage includes every agreed bundle combination, payment and refund states, private access, cross-type once-only gifts, aggregate validation and consent behaviour. The unchanged main-branch workflow supplies the compiled Cloudflare runtime test and deployment checks. No local Miniflare runtime is started and no real payment, booking or customer email is created for this revision.

The initial conversion release, commit `3e7707bf2db6f93b1094a8bab239af162d1f4551`, passed all 75 CI tests, build and dry-run deployment: https://github.com/zirkahermit/Moonwellgrimoire/actions/runs/49191912218. Production Worker version `cf528117-bc88-477a-84c7-0e5eea62c61d` was verified after deployment. Browser checks confirmed the five-book EUR 69.97 total, closed live-code entry, sample-to-bag flow, three-volume selector and swap instructions, sticky purchase bar and final priced offer. The optional-statistics notice was declined for these checks. A final layout refinement moves the opening CTA before its supporting paragraph and tightens the brand block while preserving the approved identity.

## Published principles consulted

The copy is original and grounded in the available books and services. These published materials inform clarity, concrete benefits, useful product proof and an obvious next action. They are references, not personal consultations or endorsements.

- Dan Kennedy, direct-response principles: https://magneticmarketing.com/blog/key-takeaways-from-dan-kennedys-latest-book-on-direct-marketing
- Gary Halbert, a specific offer and response: https://www.thegaryhalbertletter.com/newsletters/zhkl_get_it_going.htm
- April Dunford, useful positioning context: https://www.aprildunford.com/post/an-introduction-to-positioning
- Donald Miller, clear message and next step: https://storybrand.com/
- Jay Abraham, relevant value and recommendations: https://abraham.com/frameworks/strategy-of-preeminence
- Nielsen Norman Group, clear information architecture: https://www.nngroup.com/articles/3-ia-mistakes/

The earlier audit and marketing-launch document retain the broader method references. No testimonials, sales figures, guaranteed outcomes or artificial deadlines are added. Actual sales changes require observation over comparable periods and cannot be inferred from the copy revision alone.
