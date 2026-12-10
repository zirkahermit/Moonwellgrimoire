CREATE TABLE IF NOT EXISTS order_access (
  order_id TEXT NOT NULL REFERENCES orders(id),
  buyer_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (order_id, buyer_hash)
);
