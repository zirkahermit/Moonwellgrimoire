ALTER TABLE orders ADD COLUMN payment_kind TEXT NOT NULL DEFAULT 'checkout';
ALTER TABLE orders ADD COLUMN stripe_invoice_id TEXT;
CREATE UNIQUE INDEX orders_invoice ON orders(stripe_invoice_id) WHERE stripe_invoice_id IS NOT NULL;
CREATE TABLE gift_card_redemptions (
  order_id TEXT PRIMARY KEY REFERENCES orders(id),
  card_id TEXT NOT NULL REFERENCES gift_cards(id),
  input_hash TEXT NOT NULL,
  billing_cipher TEXT NOT NULL,
  credit_cents INTEGER NOT NULL CHECK(credit_cents>0),
  stripe_customer_id TEXT UNIQUE,
  stripe_credit_id TEXT UNIQUE,
  stripe_invoice_id TEXT UNIQUE,
  stage TEXT NOT NULL DEFAULT 'creating' CHECK(stage IN ('creating','open','paid','void','review')),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX gift_redemptions_due ON gift_card_redemptions(stage,expires_at);
