# Moonwell Grimoire · Pre-launch verification

Updated 12 December 2026.

## Verified

- The core update passed 36 automated tests before deployment, including all 31 distinct book selections with LIVE10, LIVE30 and LIVE50, invalid/expired promotions, closure failures and in-flight creation, paid-order preservation and owner authentication.
- Programme, free-resource and product metadata checks expanded the suite to 39 tests. Pull requests 1 and 2 passed their required build, static checks, tests and Cloudflare dry run.
- The deployed health response confirms checkout enabled and configured.
- An unauthenticated visit to /admin/ shows Cloudflare Access sign-in and does not expose dashboard markup.
- /my-library/ loads on a 390-pixel viewport and shows the correct empty-browser message and invoice recovery form.
- The one-minute live-expiry schedule is installed on the Worker.
- The six-page A4 free PDF was rendered with PDF.js and visually reviewed across all pages; the file checker validates page count, headings, footer and text bounds.
- Initial automated axe-core 4.11.3 checks at 320, 390, 768 and 1440 pixels found no horizontal overflow, missing images or duplicate h1 headings in the sampled views.
- That audit found invalid ARIA labels on decorative writing spaces. They were replaced with aria-hidden; the library filter group received an explicit group role. Post-deployment reruns of the practice page (320 px), library (1440 px) and homepage (390 px) returned zero violations for the configured WCAG A/AA rule sets, no horizontal overflow and no loaded-image failures. Color-contrast items remain for manual review.
- The social sharing card, YouTube banner, gold wordmark and avatar were rendered and visually reviewed. File dimensions and archive integrity are checked during the build.

## Actual limits

- Automated accessibility checks are a partial audit. Gradient text contrast produced manual-review items. Real keyboard interaction, screen-reader checks, physical devices and cross-browser testing remain open.
- The timing values from headless page loads are measurements of those runs only, not Lighthouse scores or Core Web Vitals certification.
- A full Stripe sandbox payment, invoice receipt, protected download on another device and refund test remains unfinished. The local workspace became available on 12 December. An isolated Stripe sandbox and a five-book Checkout Session were prepared; the final test-payment click was blocked by automatic review and requires owner handoff. No completed payment or received email is claimed. See docs/sandbox-check.md.
- The owner-only MailerLite test queue returned success for five draft messages. Inbox receipt has not been confirmed.
- New MailerLite welcome automation remains OFF. On 12 December the private address was removed from all five drafts and the saved messages were verified. The provider postal-address requirement and signup tests remain unresolved; the private address must not be restored or sent to subscribers.
- The three new forms remain empty/inactive; the browser sign-in for editing them was not completed. The 21 programme groups exist and are empty.
- Tax registration and effective dates need external confirmation. Checkout readiness does not certify international tax compliance.
- Additional social-account reservation and a formal trademark-register search are not complete.

## No live offers activated for testing

Deploying the owner dashboard does not activate a promotion. Live offers begin only through an authenticated owner action. The server rejects new discounted checkouts once an offer expires; it closes unpaid existing sessions in batches and retains the closing state until those actions succeed.

## Latest release evidence

- Main application release: 34957368ef48e5a6d7685828eb86e8517d2c4c11.
- The corresponding main-branch workflow completed successfully: https://github.com/zirkahermit/Moonwellgrimoire/actions/runs/48770355877.
- Brand ZIP integrity, all 12 entries, exact asset bytes and PNG dimensions passed validation.
- On 12 December all five Moonwell welcome drafts were corrected to remove the private postal lines. The automation remains disabled; no subscriber campaign was sent.

## Local follow-up on 12 December

- The existing production build completed locally. All 38 tests outside the Cloudflare runtime test passed.
- A full local test run and a Miniflare QA server were stopped by automatic review because of an unexpected workers.cloudflare.com connection with an unverified payload. They were not retried through another wrapper.
- A safer test harness uses the unchanged commerce Worker code in Node, a local SQLite adapter, local original PDFs and a real isolated Stripe sandbox. It loads no Cloudflare client or runtime. This does not replace a Cloudflare deployment test.
- The sandbox Checkout page visibly states that no real payments are processed, lists the five books and shows the agreed €69.97 bundle total. It contains only fictional buyer data and Stripe's documented test card. The session remains open/unpaid pending the owner click.
