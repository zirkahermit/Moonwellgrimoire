-- Monetary gift cards are separate from the complimentary welcome-PDF ledger.
-- Codes and recipient details are encrypted; only a keyed code digest is indexed.
CREATE TABLE gift_card_purchases (
  id TEXT PRIMARY KEY,
  buyer_hash TEXT NOT NULL,
  request_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK(amount_cents >= 2500 AND amount_cents <= 99999999),
  recipient_cipher TEXT NOT NULL,
  input_hash TEXT NOT NULL,
  stripe_params TEXT NOT NULL,
  stripe_session_id TEXT UNIQUE,
  stripe_payment_intent_id TEXT UNIQUE,
  state TEXT NOT NULL DEFAULT 'creating' CHECK(state IN ('creating','processing','paid','expired','failed','refunded','review')),
  created_at INTEGER NOT NULL,
  paid_at INTEGER,
  updated_at INTEGER NOT NULL,
  UNIQUE(buyer_hash,request_id)
);
CREATE TABLE gift_cards (
  id TEXT PRIMARY KEY REFERENCES gift_card_purchases(id),
  code_hash TEXT NOT NULL UNIQUE,
  code_cipher TEXT NOT NULL,
  original_cents INTEGER NOT NULL CHECK(original_cents >= 2500),
  balance_cents INTEGER NOT NULL CHECK(balance_cents >= 0 AND balance_cents <= original_cents),
  state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','frozen','refunded')),
  issued_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  CHECK(expires_at > issued_at)
);
CREATE TABLE gift_card_movements (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES gift_cards(id),
  reference TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK(kind IN ('issue','reserve','release','spend','restore','refund')),
  amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
  created_at INTEGER NOT NULL
);
CREATE TABLE gift_card_holds (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES gift_cards(id),
  order_id TEXT NOT NULL UNIQUE,
  amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
  state TEXT NOT NULL DEFAULT 'held' CHECK(state IN ('held','spent','released')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX gift_card_holds_card ON gift_card_holds(card_id,state);
-- Financial state and the delivery obligation commit together. External delivery
-- is retried using a stable provider idempotency key, never a second card code.
CREATE TABLE gift_card_mail (
  card_id TEXT PRIMARY KEY REFERENCES gift_cards(id),
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','sent','blocked')),
  attempt INTEGER NOT NULL DEFAULT 0,
  retry_at INTEGER NOT NULL,
  lease_until INTEGER,
  provider_id TEXT,
  first_attempt_at INTEGER,
  sent_at INTEGER
);
CREATE INDEX gift_card_mail_due ON gift_card_mail(state,retry_at);
CREATE TABLE gift_card_rate_limits (
  bucket TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TRIGGER gift_card_spend_active BEFORE UPDATE OF state ON gift_card_holds
WHEN NEW.state='spent' AND OLD.state='held' AND
  (SELECT state FROM gift_cards WHERE id=NEW.card_id)!='active'
BEGIN SELECT RAISE(ABORT,'gift_card_frozen'); END;
