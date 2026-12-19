-- Stored-value cards. All amounts are integer EUR cents. Bearer codes stay out of storage.
CREATE TABLE IF NOT EXISTS gift_card_purchases (
 id TEXT PRIMARY KEY,buyer_hash TEXT NOT NULL,request_id TEXT NOT NULL,
 amount_cents INTEGER NOT NULL CHECK(amount_cents BETWEEN 3000 AND 100000),
 delivery TEXT NOT NULL,stripe_params TEXT NOT NULL,stripe_session_id TEXT UNIQUE,
 payment_intent_id TEXT,state TEXT NOT NULL DEFAULT 'creating',created_at INTEGER NOT NULL,paid_at INTEGER,
 UNIQUE(buyer_hash,request_id)
);
CREATE TABLE IF NOT EXISTS gift_cards (
 id TEXT PRIMARY KEY REFERENCES gift_card_purchases(id),
 value_cents INTEGER NOT NULL CHECK(value_cents>0),balance_cents INTEGER NOT NULL,
 held_cents INTEGER NOT NULL DEFAULT 0,state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','revoked')),
 issued_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,
 CHECK(balance_cents BETWEEN 0 AND value_cents),CHECK(held_cents BETWEEN 0 AND balance_cents)
);
CREATE TABLE IF NOT EXISTS gift_redemptions (
 id TEXT PRIMARY KEY,card_id TEXT NOT NULL REFERENCES gift_cards(id),buyer_hash TEXT NOT NULL,request_id TEXT NOT NULL,
 selection TEXT NOT NULL,total_cents INTEGER NOT NULL CHECK(total_cents>0),credit_cents INTEGER NOT NULL CHECK(credit_cents>0),
 state TEXT NOT NULL CHECK(state IN ('reserving','pending','paid','cancelled','refunded')),
 gift_customer_hash TEXT,payload TEXT,invoice_id TEXT UNIQUE,customer_id TEXT,payment_record_id TEXT,
 stripe_session_id TEXT UNIQUE,stripe_params TEXT,cash_payment_intent_id TEXT,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,paid_at INTEGER,
 UNIQUE(buyer_hash,request_id),CHECK(credit_cents<=total_cents)
);
CREATE TRIGGER IF NOT EXISTS gift_redemption_hold_check BEFORE INSERT ON gift_redemptions BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM gift_cards WHERE id=NEW.card_id AND state='active' AND expires_at>NEW.created_at AND balance_cents-held_cents>=NEW.credit_cents) THEN RAISE(ABORT,'gift_credit_unavailable') END;
END;
CREATE TRIGGER IF NOT EXISTS gift_redemption_hold AFTER INSERT ON gift_redemptions BEGIN
 UPDATE gift_cards SET held_cents=held_cents+NEW.credit_cents WHERE id=NEW.card_id;
END;
CREATE TRIGGER IF NOT EXISTS gift_redemption_transition BEFORE UPDATE OF state ON gift_redemptions
 WHEN NEW.state<>OLD.state BEGIN
 SELECT CASE WHEN NOT ((OLD.state='reserving' AND NEW.state IN ('pending','paid','cancelled')) OR (OLD.state='pending' AND NEW.state IN ('paid','cancelled')) OR (OLD.state='paid' AND NEW.state='refunded')) THEN RAISE(ABORT,'invalid_gift_transition') END;
END;
CREATE TRIGGER IF NOT EXISTS gift_redemption_spend AFTER UPDATE OF state ON gift_redemptions
 WHEN OLD.state IN ('reserving','pending') AND NEW.state='paid' BEGIN
 UPDATE gift_cards SET held_cents=held_cents-NEW.credit_cents,balance_cents=balance_cents-NEW.credit_cents WHERE id=NEW.card_id;
END;
CREATE TRIGGER IF NOT EXISTS gift_redemption_release AFTER UPDATE OF state ON gift_redemptions
 WHEN OLD.state IN ('reserving','pending') AND NEW.state='cancelled' BEGIN
 UPDATE gift_cards SET held_cents=held_cents-NEW.credit_cents WHERE id=NEW.card_id;
END;
CREATE TRIGGER IF NOT EXISTS gift_redemption_restore AFTER UPDATE OF state ON gift_redemptions
 WHEN OLD.state='paid' AND NEW.state='refunded' BEGIN
 UPDATE gift_cards SET balance_cents=balance_cents+NEW.credit_cents WHERE id=NEW.card_id;
END;
CREATE INDEX IF NOT EXISTS gift_redemptions_due ON gift_redemptions(state,expires_at);
CREATE TABLE IF NOT EXISTS gift_redemption_access (
 redemption_id TEXT NOT NULL REFERENCES gift_redemptions(id),buyer_hash TEXT NOT NULL,
 PRIMARY KEY(redemption_id,buyer_hash)
);
