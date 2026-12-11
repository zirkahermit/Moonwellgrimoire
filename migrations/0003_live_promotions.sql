CREATE TABLE live_promotions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL CHECK(code IN ('LIVE10', 'LIVE30', 'LIVE50')),
  percent INTEGER NOT NULL CHECK(percent IN (10, 30, 50)),
  state TEXT NOT NULL CHECK(state IN ('active', 'closing', 'closed')),
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  closed_at INTEGER,
  created_at INTEGER NOT NULL,
  CHECK(ends_at >= starts_at)
);
CREATE UNIQUE INDEX one_open_live_promotion ON live_promotions ((1)) WHERE state IN ('active','closing');
ALTER TABLE orders ADD COLUMN promotion_id TEXT REFERENCES live_promotions(id);
ALTER TABLE orders ADD COLUMN offer_code TEXT;
ALTER TABLE orders ADD COLUMN promotion_checkout_closed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN refunded_cents INTEGER NOT NULL DEFAULT 0 CHECK(refunded_cents>=0);
CREATE INDEX orders_promotion ON orders(promotion_id, state);
CREATE TABLE admin_audit (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  promotion_id TEXT,
  created_at INTEGER NOT NULL
);
