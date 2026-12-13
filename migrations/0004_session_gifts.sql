-- Only pseudonymous fulfilment records. Never store Cal.com answers or attendee details.
CREATE TABLE IF NOT EXISTS session_gifts (
  uid_hash TEXT PRIMARY KEY,
  payment_intent_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('paid','refunded')),
  created_at INTEGER NOT NULL,
  verified_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS session_gifts_payment ON session_gifts(payment_intent_id);
CREATE TABLE IF NOT EXISTS session_gift_access (
  uid_hash TEXT NOT NULL REFERENCES session_gifts(uid_hash),
  buyer_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(uid_hash,buyer_hash)
);
