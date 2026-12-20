-- Separate Italian store. Existing Moonwell records are unchanged.
CREATE TABLE IF NOT EXISTS zh_orders (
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
CREATE INDEX IF NOT EXISTS zh_orders_payment_intent ON zh_orders(stripe_payment_intent_id);
CREATE TABLE IF NOT EXISTS zh_stripe_events (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES zh_orders(id),
  processed_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS zh_order_access (
  order_id TEXT NOT NULL REFERENCES zh_orders(id),
  buyer_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (order_id, buyer_hash)
);

CREATE TABLE zh_live_promotions (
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
CREATE UNIQUE INDEX zh_one_open_live_promotion ON zh_live_promotions ((1)) WHERE state IN ('active','closing');
ALTER TABLE zh_orders ADD COLUMN promotion_id TEXT REFERENCES zh_live_promotions(id);
ALTER TABLE zh_orders ADD COLUMN offer_code TEXT;
ALTER TABLE zh_orders ADD COLUMN promotion_checkout_closed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE zh_orders ADD COLUMN refunded_cents INTEGER NOT NULL DEFAULT 0 CHECK(refunded_cents>=0);
CREATE INDEX zh_orders_promotion ON zh_orders(promotion_id, state);
CREATE TABLE zh_admin_audit (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  promotion_id TEXT,
  created_at INTEGER NOT NULL
);

-- Only pseudonymous fulfilment records. Never store Cal.com answers or attendee details.
CREATE TABLE IF NOT EXISTS zh_session_gifts (
  uid_hash TEXT PRIMARY KEY,
  payment_intent_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('paid','refunded')),
  created_at INTEGER NOT NULL,
  verified_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS zh_session_gifts_payment ON zh_session_gifts(payment_intent_id);
CREATE TABLE IF NOT EXISTS zh_session_gift_access (
  uid_hash TEXT NOT NULL REFERENCES zh_session_gifts(uid_hash),
  buyer_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(uid_hash,buyer_hash)
);

-- One welcome pack per Moonwell payment email across all eligible purchase types.
-- The email is discarded after a purpose-specific keyed hash is computed.
ALTER TABLE zh_orders ADD COLUMN gift_customer_hash TEXT;
ALTER TABLE zh_session_gifts ADD COLUMN customer_hash TEXT;
ALTER TABLE zh_session_gifts ADD COLUMN event_type_id INTEGER NOT NULL DEFAULT 8270854;
CREATE TABLE IF NOT EXISTS zh_welcome_gift_awards (
  customer_hash TEXT PRIMARY KEY,
  qualifying_kind TEXT NOT NULL CHECK(qualifying_kind IN ('order','session','workshop')),
  qualifying_reference TEXT NOT NULL,
  payment_intent_id TEXT NOT NULL,
  paid_at INTEGER NOT NULL,
  awarded_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS zh_welcome_gift_access (
  customer_hash TEXT NOT NULL REFERENCES zh_welcome_gift_awards(customer_hash),
  buyer_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(customer_hash,buyer_hash)
);
CREATE INDEX IF NOT EXISTS zh_welcome_gift_browser ON zh_welcome_gift_access(buyer_hash);

CREATE TABLE IF NOT EXISTS zh_shop_measurement_daily (
  day INTEGER NOT NULL,
  event TEXT NOT NULL,
  page TEXT NOT NULL,
  book TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL,
  device TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 1 CHECK(total BETWEEN 1 AND 1000000),
  PRIMARY KEY(day,event,page,book,source,device)
) WITHOUT ROWID;

-- Encrypted, single-purpose delivery queue. No recipient or private link in plaintext.
CREATE TABLE IF NOT EXISTS zh_transactional_email (
 id TEXT PRIMARY KEY,
 payload TEXT,
 state TEXT NOT NULL CHECK(state IN ('pending','sending','sent','paused','failed')),
 attempts INTEGER NOT NULL DEFAULT 0,
 next_attempt INTEGER NOT NULL,
 lease_until INTEGER,
 lease_token TEXT,
 message_id TEXT,
 last_status INTEGER,
 created_at INTEGER NOT NULL,
 sent_at INTEGER
);
CREATE INDEX IF NOT EXISTS zh_transactional_email_due ON zh_transactional_email(state,next_attempt);

-- Stored-value cards. All amounts are integer EUR cents. Bearer codes stay out of storage.
CREATE TABLE IF NOT EXISTS zh_gift_card_purchases (
 id TEXT PRIMARY KEY,buyer_hash TEXT NOT NULL,request_id TEXT NOT NULL,
 amount_cents INTEGER NOT NULL CHECK(amount_cents BETWEEN 3000 AND 100000),
 delivery TEXT NOT NULL,stripe_params TEXT NOT NULL,stripe_session_id TEXT UNIQUE,
 payment_intent_id TEXT,state TEXT NOT NULL DEFAULT 'creating',created_at INTEGER NOT NULL,paid_at INTEGER,
 UNIQUE(buyer_hash,request_id)
);
CREATE TABLE IF NOT EXISTS zh_gift_cards (
 id TEXT PRIMARY KEY REFERENCES zh_gift_card_purchases(id),
 value_cents INTEGER NOT NULL CHECK(value_cents>0),balance_cents INTEGER NOT NULL,
 held_cents INTEGER NOT NULL DEFAULT 0,state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','revoked')),
 issued_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,
 CHECK(balance_cents BETWEEN 0 AND value_cents),CHECK(held_cents BETWEEN 0 AND balance_cents)
);
CREATE TABLE IF NOT EXISTS zh_gift_redemptions (
 id TEXT PRIMARY KEY,card_id TEXT NOT NULL REFERENCES zh_gift_cards(id),buyer_hash TEXT NOT NULL,request_id TEXT NOT NULL,
 selection TEXT NOT NULL,total_cents INTEGER NOT NULL CHECK(total_cents>0),credit_cents INTEGER NOT NULL CHECK(credit_cents>0),
 state TEXT NOT NULL CHECK(state IN ('reserving','pending','paid','cancelled','refunded')),
 gift_customer_hash TEXT,payload TEXT,invoice_id TEXT UNIQUE,customer_id TEXT,payment_record_id TEXT,
 stripe_session_id TEXT UNIQUE,stripe_params TEXT,cash_payment_intent_id TEXT,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,paid_at INTEGER,
 UNIQUE(buyer_hash,request_id),CHECK(credit_cents<=total_cents)
);
CREATE TRIGGER IF NOT EXISTS zh_gift_redemption_hold_check BEFORE INSERT ON zh_gift_redemptions BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM zh_gift_cards WHERE id=NEW.card_id AND state='active' AND expires_at>NEW.created_at AND balance_cents-held_cents>=NEW.credit_cents) THEN RAISE(ABORT,'gift_credit_unavailable') END;
END;
CREATE TRIGGER IF NOT EXISTS zh_gift_redemption_hold AFTER INSERT ON zh_gift_redemptions BEGIN
 UPDATE zh_gift_cards SET held_cents=held_cents+NEW.credit_cents WHERE id=NEW.card_id;
END;
CREATE TRIGGER IF NOT EXISTS zh_gift_redemption_transition BEFORE UPDATE OF state ON zh_gift_redemptions
 WHEN NEW.state<>OLD.state BEGIN
 SELECT CASE WHEN NOT ((OLD.state='reserving' AND NEW.state IN ('pending','paid','cancelled')) OR (OLD.state='pending' AND NEW.state IN ('paid','cancelled')) OR (OLD.state='paid' AND NEW.state='refunded')) THEN RAISE(ABORT,'invalid_gift_transition') END;
END;
CREATE TRIGGER IF NOT EXISTS zh_gift_redemption_spend AFTER UPDATE OF state ON zh_gift_redemptions
 WHEN OLD.state IN ('reserving','pending') AND NEW.state='paid' BEGIN
 UPDATE zh_gift_cards SET held_cents=held_cents-NEW.credit_cents,balance_cents=balance_cents-NEW.credit_cents WHERE id=NEW.card_id;
END;
CREATE TRIGGER IF NOT EXISTS zh_gift_redemption_release AFTER UPDATE OF state ON zh_gift_redemptions
 WHEN OLD.state IN ('reserving','pending') AND NEW.state='cancelled' BEGIN
 UPDATE zh_gift_cards SET held_cents=held_cents-NEW.credit_cents WHERE id=NEW.card_id;
END;
CREATE TRIGGER IF NOT EXISTS zh_gift_redemption_restore AFTER UPDATE OF state ON zh_gift_redemptions
 WHEN OLD.state='paid' AND NEW.state='refunded' BEGIN
 UPDATE zh_gift_cards SET balance_cents=balance_cents+NEW.credit_cents WHERE id=NEW.card_id;
END;
CREATE INDEX IF NOT EXISTS zh_gift_redemptions_due ON zh_gift_redemptions(state,expires_at);
CREATE TABLE IF NOT EXISTS zh_gift_redemption_access (
 redemption_id TEXT NOT NULL REFERENCES zh_gift_redemptions(id),buyer_hash TEXT NOT NULL,
 PRIMARY KEY(redemption_id,buyer_hash)
);

