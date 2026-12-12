# Isolated Stripe checkout verification

Updated 12 December 2026. The isolated sandbox payment, local fulfilment and full-refund checks are complete. The production release gates below remain open.

## Result

The owner manually completed the five-book Stripe-hosted Checkout using fictional buyer details and Stripe's test card. Stripe's API confirmed status complete, payment_status paid, livemode false and EUR 69.97. The invoice status was paid. No real funds moved.

The unchanged commerce code from application commit d1daa2433f54e5ef71b1c3a8384d0a76bfe1f6b7 ran in Node with the repository's SQL migrations, local SQLite and the five original PDF files. Its Stripe client called a separate temporary sandbox. No live credential, production database or production bucket was used.

All **31 integration checks passed**:

| Check | Observed result |
| --- | --- |
| Checkout total | Five EUR 19.97 books, subtotal EUR 99.85, fixed discount EUR 29.88, total EUR 69.97. |
| Payment and invoice | Stripe confirmed a completed test payment and a paid invoice. The invoice PDF downloaded successfully. |
| Invoice content | All five titles, the total and private recovery instructions were readable in a one-page PDF; its rendering was reviewed. Seller details were sandbox-only fixtures. |
| Book delivery | All five downloads matched the original PDFs byte for byte by SHA-256. Responses were private and uncached. |
| Copied link | A copied download URL without the authorised cookie was refused. A token issued for another cookie context was also refused. |
| Recovery | The actual private capability in the invoice restored all five books in a fresh cookie context; a recovered download succeeded. |
| Full test refund | Stripe returned succeeded for EUR 69.97. |
| Revocation | The original download returned 403. The recovered context showed refunded with no books. The invoice capability could not restore access again. |

Machine-readable, redacted check results are saved in docs/sandbox-results.json.

## Webhook evidence and limits

The local listener did **not** record automatic delivery of the completion event. An authentic checkout.session.completed event for the paid test session was retrieved from Stripe's API, signed with a local test secret and replayed into the local webhook handler. The handler verified that signature and fetched the current Stripe Session before recording the order as paid.

That is a **local replay**, not evidence of an actual HTTP delivery from Stripe to the deployed Cloudflare Worker. No delivery success is inferred from the completed payment or the browser redirect.

## Other checks

The production build completed locally and all **38 existing tests outside the Cloudflare runtime test passed**. These are distinct from the 31 real-sandbox integration assertions. The Cloudflare runtime test and Miniflare QA server were stopped by automatic review over unverified external egress; they were not retried indirectly.

The first test Checkout Session expired unpaid. The replacement was completed manually by the owner and then fully refunded in the sandbox. The test state, signing fixtures and redacted evidence were kept privately for review; credentials, capability links and the sandbox invoice are not committed.

## Remaining production release gates

1. Verify signed webhook delivery to the deployed Worker using an isolated non-production configuration, including duplicate, delayed and failure events.
2. Complete the full browser journey against that Worker and check an independent physical device. The current recovery test used separate cookie contexts.
3. Verify the real merchant account's invoice template, branding, tax settings and applicable registrations.
4. Verify an owner-only email receipt and actual inbox delivery. No newsletter recipient was added or emailed by this test.

References: https://docs.stripe.com/testing and https://docs.stripe.com/receipts.
