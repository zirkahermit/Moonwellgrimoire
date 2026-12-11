# Isolated Stripe checkout verification

Status recorded on 12 December 2026. This is a prepared test, not a completed purchase.

## Prepared and observed

- The unchanged commerce code from application commit d1daa2433f54e5ef71b1c3a8384d0a76bfe1f6b7 is running in an isolated local harness.
- Stripe is a temporary, unclaimed sandbox, with five test products at EUR 19.97 and the agreed fixed bundle coupons. It is separate from the merchant's live account settings and tax registrations.
- Orders use local SQLite with the repository migrations. The five original PDF files stay local. The harness has no production database, production bucket or live Stripe credential.
- A child Stripe CLI listener forwards genuine test events to the local webhook handler. No completed-checkout event has arrived yet.
- A real Stripe-hosted Checkout Session displays five books, subtotal EUR 99.85, discount EUR 29.88 and total EUR 69.97. Its banner explicitly states that real payments are not processed.
- Fictional buyer details and Stripe's documented test card are entered. No private owner address is used. The final Pay action was rejected by automatic approval review and is being handed to the owner.
- The latest API read shows status open and payment_status unpaid. No invoice receipt, download fulfilment or refund is asserted.
- All 38 local tests excluding the Cloudflare runtime test passed after the current build. The full Cloudflare runtime test remains blocked because of unverified external egress; the replacement local harness does not retry that blocked action.

## Continue after the owner completes the sandbox payment

1. Check Stripe's authoritative Checkout state for complete/paid and livemode false.
2. Confirm a genuine signed completion event reached the handler and changed the local order to paid without relying on the redirect.
3. Confirm the paid invoice exists and contains the private recovery link and sandbox-only seller fixtures.
4. Download all five PDFs and compare their SHA-256 digests with the originals. Check that an unauthorised browser cannot reuse a copied download URL.
5. Restore access in a fresh browser context through the invoice capability and download again.
6. Refund only the test PaymentIntent. Verify revocation of the existing download token and the restored browser's access.
7. Save the results, stop the local harness and listener, and leave production resources untouched.

## Remaining limits

The remote browser cannot open the local app. A hosted Checkout payment and local access checks do not establish a complete browser journey on the deployed Cloudflare Worker. This temporary sandbox also does not verify the actual merchant account's invoice branding, tax settings or automatic delivery emails. Stripe test payments do not send automatic receipt emails; a separate permitted owner-only receipt test remains necessary.

References: https://docs.stripe.com/testing and https://docs.stripe.com/receipts.
