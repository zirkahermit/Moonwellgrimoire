import { readFileSync } from "node:fs";
import { bindings, defineConfig, triggers } from "cf/config";

const commerce = JSON.parse(readFileSync(new URL("./data/commerce-config.json", import.meta.url), "utf8"));
const merchant = JSON.parse(readFileSync(new URL("./data/merchant.json", import.meta.url), "utf8"));

const giftCards=JSON.parse(readFileSync(new URL("./data/gift-card-config.json",import.meta.url),"utf8"));

const admin=JSON.parse(readFileSync(new URL("./data/admin-config.json",import.meta.url),"utf8"));

export default defineConfig({
  accountId: "1eb53640ab8e7265f9ece780dd029995",
  worker: {
    name: "moonwell-grimoire",
    compatibilityDate: "2026-12-09",
    entrypoint: "./src/worker.mjs",
    domains: ["moonwellgrimoire.com", "www.moonwellgrimoire.com"],
    workersDev: true,
    previewUrls: true,
    triggers: [triggers.scheduled({schedule:"* * * * *"})],
    assets: {
      htmlHandling: "auto-trailing-slash",
      notFoundHandling: "404-page",
      runWorkerFirst: ["/api/*", "/admin", "/admin/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      PUBLIC_ORIGIN: bindings.text("https://moonwellgrimoire.com"),
      COMMERCE_PORTAL_ENABLED: bindings.text(commerce.portalEnabled ? "true":"false"),
      STRIPE_LIVE_COUPONS: bindings.json(commerce.liveCoupons || {}),
      ADMIN_ACCESS_ISSUER: bindings.text(admin.accessIssuer),
      ADMIN_ACCESS_AUD: bindings.text(admin.accessAudience),
      ADMIN_OWNER_EMAIL: bindings.secret(),
      CHECKOUT_ENABLED: bindings.text(commerce.configured && commerce.checkoutEnabled ? "true" : "false"),
      DB: bindings.d1({ id: commerce.databaseId }),
      BOOK_FILES: bindings.r2({ name: commerce.pdfBucket }),
      BUYER_SIGNING_SECRET: bindings.secret(),
      DOWNLOAD_SIGNING_SECRET: bindings.secret(),
      CAL_WEBHOOK_SECRET: bindings.secret(),
      MAILERSEND_API_TOKEN: bindings.secret(),
      GIFT_STRIPE_QA_SECRET_KEY: bindings.secret(),
      GIFT_QA_DB: bindings.d1({id:'a594092e-4567-429e-aa51-a3b17e17b9da'}),
      GIFT_QA_ENABLED: bindings.text('true'),
      ...(giftCards.stripeConfigured ? {
        GIFT_STRIPE_SECRET_KEY: bindings.secret(),
        GIFT_CARDS_ENABLED: bindings.text(giftCards.enabled?'true':'false'),
        GIFT_REDEMPTION_ENABLED: bindings.text(giftCards.redemptionEnabled?'true':'false'),
        GIFT_CARD_PRODUCT: bindings.text(giftCards.product),
        ...(giftCards.sessionProduct?{GIFT_SESSION_PRODUCT:bindings.text(giftCards.sessionProduct)}:{}),
        GIFT_BOOK_TERMS_VERSION: bindings.text('2026-12-13.2'),
      }:{}),
      INVOICE_SELLER_ADDRESS: bindings.secret(),
      INVOICE_SELLER_PHONE: bindings.secret(),
      ...(commerce.configured ? {
        STRIPE_CATALOG: bindings.json(commerce.catalog),
        STRIPE_COLLECTION_COUPONS: bindings.json(commerce.collectionCoupons || {}),
        STRIPE_BUNDLE_3_COUPON: bindings.text(commerce.threeBookCoupon),
        STRIPE_BUNDLE_5_COUPON: bindings.text(commerce.fiveBookCoupon),
        STRIPE_LIVEMODE: bindings.text(commerce.stripeLiveMode ? "true" : "false"),
        STRIPE_AUTOMATIC_TAX: bindings.text(commerce.stripeAutomaticTax ? "true" : "false"),
        STRIPE_INVOICE_TAX_IDS: bindings.json(commerce.invoiceTaxIds || []),
        INVOICE_SELLER_NAME: bindings.text(merchant.legalName),
        INVOICE_ORGANISATION_NUMBER: bindings.text(merchant.organisationNumber),
        INVOICE_CONTACT_EMAIL: bindings.text(merchant.email),
        STRIPE_SECRET_KEY: bindings.secret(),
        STRIPE_WEBHOOK_SECRET: bindings.secret(),
      } : {}),
    },
  },
});
