-- One welcome pack per Moonwell payment email across all eligible purchase types.
-- The email is discarded after a purpose-specific keyed hash is computed.
ALTER TABLE orders ADD COLUMN gift_customer_hash TEXT;
ALTER TABLE session_gifts ADD COLUMN customer_hash TEXT;
ALTER TABLE session_gifts ADD COLUMN event_type_id INTEGER NOT NULL DEFAULT 8270854;
CREATE TABLE IF NOT EXISTS welcome_gift_awards (
  customer_hash TEXT PRIMARY KEY,
  qualifying_kind TEXT NOT NULL CHECK(qualifying_kind IN ('order','session','workshop')),
  qualifying_reference TEXT NOT NULL,
  payment_intent_id TEXT NOT NULL,
  paid_at INTEGER NOT NULL,
  awarded_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS welcome_gift_access (
  customer_hash TEXT NOT NULL REFERENCES welcome_gift_awards(customer_hash),
  buyer_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(customer_hash,buyer_hash)
);
CREATE INDEX IF NOT EXISTS welcome_gift_browser ON welcome_gift_access(buyer_hash);
