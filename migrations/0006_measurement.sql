CREATE TABLE IF NOT EXISTS shop_measurement_daily (
  day INTEGER NOT NULL,
  event TEXT NOT NULL,
  page TEXT NOT NULL,
  book TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL,
  device TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 1 CHECK(total BETWEEN 1 AND 1000000),
  PRIMARY KEY(day,event,page,book,source,device)
) WITHOUT ROWID;
