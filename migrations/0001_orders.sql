CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  buyer_hash TEXT NOT NULL,
  request_id TEXT NOT NULL,
  book_ids TEXT NOT NULL,
  expected_cents INTEGER NOT NULL CHECK(expected_cents > 0),
  stripe_params TEXT NOT NULL,
  stripe_session_id TEXT UNIQUE,
  stripe_payment_intent_id TEXT,
  state TEXT NOT NULL CHECK(state IN ('creating', 'processing', 'paid', 'expired', 'failed', 'refunded')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(buyer_hash, request_id)
);
CREATE INDEX IF NOT EXISTS orders_payment_intent ON orders(stripe_payment_intent_id);
CREATE TABLE IF NOT EXISTS stripe_events (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  processed_at INTEGER NOT NULL
);
