import { defineConfig } from "cf/config";

export default defineConfig({
  accountId: "1eb53640ab8e7265f9ece780dd029995",
  worker: {
    name: "moonwell-grimoire",
    compatibilityDate: "2026-12-09",
    assets: {
      htmlHandling: "auto-trailing-slash",
      notFoundHandling: "404-page",
    },
  },
});
