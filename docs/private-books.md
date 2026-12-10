# Private book archive

Verified on 10 December 2026 after the merchant completed R2 activation.

- Account: the existing Zirka Cloudflare account.
- Bucket: `moonwell-grimoire-books`, Standard storage, EEUR location, default jurisdiction.
- Worker binding: `BOOK_FILES`. The remaining commerce configuration and checkout are disabled.
- Public managed domain: disabled. Custom domains: none. No public CORS policy is needed for server-side downloads.
- Complete PDFs are absent from Git, `dist/` and the public Worker assets.
- The `books/` folder marker is an additional zero-byte object, not a book.

Each uploaded PDF was independently retrieved through Cloudflare's authenticated object API. Its SHA-256 and exact byte count match the original source PDF.

| Book | Private object key | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| The Science of Magic | `books/science.pdf` | 1,254,583 | `420917e3a081fbfe3827f875636daa3855ac8ee20ad2bde2ccd7477969faa15d` |
| The Witch’s Candle Craft | `books/candles.pdf` | 1,974,704 | `5be4925715dca61c2144530b6c3079403afb71f81ed23987f1e5c848f2fb8326` |
| The Witches’ Pagan Kitchen | `books/kitchen.pdf` | 37,514,310 | `9e15e41a019f320bb3ee1fe7fcba1a8ebdfea39be32c2f9ed833cc7225358bf5` |
| Natural Beauty for Witches | `books/beauty.pdf` | 1,248,570 | `61d73adc623aeb9d6b4f495ad88bdf844fd0d4991a704de952d4e5846fd24044` |
| The Seven Days of Magic | `books/seven.pdf` | 2,515,304 | `4ad6ae985615d5587b1639b603f818049b0575372340988b6de7bb694c7b9472` |

Total paid PDF storage: **44,507,471 bytes**. Upload verification neither enables checkout nor proves a real Stripe payment, invoice or customer delivery. Those remain separate launch checks in `docs/commerce-activation.md`.
