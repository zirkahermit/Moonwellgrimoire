-- Encrypted, single-purpose delivery queue. No recipient or private link in plaintext.
CREATE TABLE IF NOT EXISTS transactional_email (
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
CREATE INDEX IF NOT EXISTS transactional_email_due ON transactional_email(state,next_attempt);
