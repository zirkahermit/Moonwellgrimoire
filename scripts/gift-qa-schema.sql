-- Apply only to the separate GIFT_QA_DB after migrations 0001 through 0008.
CREATE TABLE IF NOT EXISTS gift_qa_runs(id TEXT PRIMARY KEY,stage TEXT NOT NULL,payload TEXT,last_error TEXT,checkout_url TEXT);
