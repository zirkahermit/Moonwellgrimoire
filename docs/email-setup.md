# Moonwell Grimoire · Email and programme interest setup

Updated 12 December 2026. These are dedicated resources in the existing MailerLite account. Existing Zirka lists and automations were left intact.

## Confirmed audience boundary

As of 12 December 2026, Moonwell is an independent English-language brand for international customers. Its dedicated signup and welcome resources are retained for new, confirmed Moonwell subscribers. The proposal to consolidate its subscription journey into Zirka's existing English list was not applied.

Existing Zirka subscribers, workflows, forms and messages remain separate. Sharing the MailerLite account does not merge the audiences. A purchase does not add a buyer to either newsletter. The Moonwell draft remains OFF until its existing activation checklist is complete.

## Actual state

- Newsletter group: 206520214937928753.
- Academy interest group: 206520702649501381.
- Workshop interest group: 206520706311129027.
- Newsletter form: 206520237468681237.
- Academy form: 206520769647216584.
- Workshop form: 206520773864588788.
- The three forms are empty/inactive. Double opt-in is configured, but their design and live confirmation path are not complete.
- Welcome automation: 206553375807898772. Five designed emails, at days 0, 2, 4, 7 and 10. Draft/OFF. The private postal lines were removed from all five messages on 12 December and the saved HTML was read back. Visible message text and link destinations were preserved; unsubscribe links remain intact.
- Five owner-only test emails were queued successfully. This is not proof of inbox receipt or a full signup-to-email test.
- The browser sign-in for form design was not completed. The API supports naming forms, not authoring their contents. Keep incomplete form URLs out of the public site.
- Substack remains the public subscription route for Notes, articles and announcements. The free practice PDF is available without a signup gate.

## Per-programme groups

All 21 groups were created empty. A future form must record the requested programme explicitly, preserve proof of consent and require email confirmation before adding an active subscriber. General newsletter consent must remain an independent choice.

| Programme | Group ID |
| --- | --- |
| The Subtle Anatomy of the Witch | 206553507382166571 |
| Meditation & Breathwork | 206553511630996863 |
| Shadow Work | 206553516480660925 |
| Elemental Magic | 206553520100345401 |
| Herbal Magic | 206553524970981239 |
| Moon Magic | 206553530038748635 |
| Planetary Magic | 206553535097079209 |
| Ancestral Magic | 206553540698571870 |
| Wheel of the Year | 206553545814574990 |
| Art of Tarot | 206553550014121704 |
| Foundations of Witchcraft | 206553554005001864 |
| Art of Ritual Magic | 206553557466350927 |
| The Arcane Path | 206553561345034121 |
| Ritual Candle Making | 206553565214279019 |
| Handcrafted Ritual Incense | 206553569404389370 |
| Spell Jars | 206553572878321184 |
| Crafting Your Grimoire | 206553577415509366 |
| Witch’s Ink | 206553581491324629 |
| Ritual Oils & Infusions | 206553584902341787 |
| Amulets & Charm Bags | 206553588410877555 |
| Witch’s Beauty Workshop | 206553592693262089 |

## Form content prepared for design

Newsletter heading: Keep your study moving.

Body: Receive Notes from the workbench, book news and announcements for Moonwell’s Academy and workshops. Start with six printable pages for your grimoire.

Email field label: Your email address.

Submit label: Send me the grimoire pages.

Consent: Send me Moonwell Grimoire’s study notes, book news and programme announcements by email. I can unsubscribe at any time.

Confirmation screen: Check your inbox. Confirm your email address to complete your subscription.

Programme heading: Hear when this programme opens.

Programme body: Receive the final content, format, materials, dates and price for the programme you choose. Enrolment is in preparation.

Programme field: Choose your programme. Use only the 21 agreed subjects.

Programme consent: Email me announcements about the programme I selected. I can unsubscribe at any time.

Keep a separate, optional, unticked checkbox for the general newsletter. Include a link to the site’s privacy page and MailerLite’s privacy information. Do not show the private seller address or phone on public signup pages.

## Sender footer release gate

The owner explicitly requested removal of the private postal address from newsletter emails. The five Moonwell drafts have now been edited and verified without that address; the automation remains OFF and the three forms remain inactive. This is a draft-content cleanup, not permission to activate or send an address-free marketing sequence.

MailerLite requires a postal address in email footers. The private account address must not be restored automatically or reused in subscriber emails. Before activating MailerLite, resolve a provider-compliant sender contact that respects the owner's privacy, or retain the existing public Substack route. Never substitute a fictitious postal address for a required sender contact.

Provider requirement: https://www.mailerlite.com/help/drag-and-drop-editor. Signup design, confirmation messages, fallback footers and subscriber delivery still require testing. Invoice-only seller contact information stays separate from newsletter settings.

## Activation checklist

1. Design the forms and their double-opt-in email in the dashboard.
2. Connect each programme choice to its corresponding group; confirm the behaviour with an entirely new test address controlled by the owner.
3. Confirm that an unconfirmed address receives no welcome or marketing sequence.
4. Confirm the selected topic, unsubscribe behaviour and independent general-newsletter consent.
5. Add only verified, working form URLs to the site. Update the privacy page to describe the actual MailerLite signup flow before it is used publicly.
6. Review the five email messages, footer, sender and reply address. Link the first message to the published practice PDF if used as the signup incentive.
7. Enable the welcome automation for future confirmed Moonwell signups. Do not enrol existing Zirka contacts by default.

## Transactional and post-purchase email

The owner completed an isolated Stripe sandbox Checkout payment on 12 December. A paid invoice PDF was generated and downloaded; all five original books, invoice-link recovery in a fresh cookie context and full-refund revocation passed with the unchanged local commerce code. Actual inbox receipt, live merchant template settings, physical devices and deployed-Worker webhook delivery remain unverified. A locally replayed authentic Stripe event is documented separately in docs/sandbox-check.md.

The Worker stores pseudonymous buyer access, not raw customer email addresses. It has no MailerLite API credential. A future purchase-driven integration needs an explicit service-email route and a separate record of any marketing consent. Do not add all purchasers to the newsletter merely because they paid.

Keep receipt and access support separate from optional book recommendations. Purchasing one book does not confer general marketing consent.

## Transactional delivery release, 18 December 2026

MailerSend now has a dedicated production Sending access token limited to moonwellgrimoire.com. Its value is bound as encrypted MAILERSEND_API_TOKEN and declared in cloudflare.config.ts so future publication retains it. The older unused token is paused. The current token expires 17 December 2027.

Migration 0007 creates an AES-GCM encrypted service-email outbox with per-message identity, expiring processing leases, bounded retry backoff and provider acceptance references. A dedicated HKDF context derives its encryption key from the stable download secret. Recipient addresses, private links and messages never enter logs, public APIs or source control. Message payloads are cleared on provider acceptance; failed payloads expire after 30 days. Only HTTP status codes and message IDs are kept in the audit fields. A provider-paused accepted message is held for owner review rather than resubmitted.

A verified paid book order queues its private cross-device access link once. A verified paid Moonwell Cal.com event queues its welcome-pack recovery link once. Purchase events are recorded after durable email preparation, so a database error can be retried without losing delivery. The existing every-minute cron processes the outbox independently of browser returns. MailerSend acceptance is not inbox-delivery proof. A network timeout after provider acceptance can still produce a duplicate service email on retry; credit/fulfilment is idempotent independently of email delivery.

The owner dashboard includes delivery counts and an owner-only send check behind the existing signed Cloudflare Access session. The release has one stable cron check identity, addressed only to ADMIN_OWNER_EMAIL. An existing sent identity prevents automatic repeats after redeployment. No marketing list is involved.

Gift Card purchasing and redemption remain a separate activation gate while the credit-payment implementation is completed. The published preview must retain its coming-soon status until those flows pass.
