-- Day 3: 15-minute rollups per ticker, so the board, sparklines, 24 h volume and charts read hundreds of rows
-- instead of scanning minute snapshots (D1 bills rows scanned: the free plan's 5M/day was hit on 2026-11-23).
-- Rebuilt from `snapshots` (the source of truth, still insert-only) for the current bucket every minute.
CREATE TABLE bars_15m (
  ticker        TEXT    NOT NULL,
  bucket_ts     INTEGER NOT NULL,   -- bucket start, unix seconds, multiple of 900
  pool_sum      REAL,               -- sum of pool_price over the bucket's minutes (NULL if none)
  pool_n        INTEGER NOT NULL,   -- minutes with a pool price
  feed_last     REAL,               -- cl_price at the bucket's last recorded minute
  minute_last   INTEGER NOT NULL,   -- that minute
  volume_usd    REAL,               -- swap volume (USDC side) recorded in the bucket
  volume_blocks INTEGER,            -- blocks those swap reads covered (NULL: no swap reads)
  PRIMARY KEY (ticker, bucket_ts)
) WITHOUT ROWID;

CREATE INDEX bars_15m_bucket ON bars_15m (bucket_ts);

-- Backfill every bucket recorded so far (one pass over snapshots).
WITH g AS (
  SELECT ticker, (minute_ts / 900) * 900 AS bucket_ts, SUM(pool_price) AS pool_sum, COUNT(pool_price) AS pool_n,
         MAX(minute_ts) AS minute_last, SUM(swap_volume_usd) AS volume_usd, SUM(swap_blocks) AS volume_blocks
  FROM snapshots GROUP BY ticker, bucket_ts
)
INSERT OR REPLACE INTO bars_15m (ticker, bucket_ts, pool_sum, pool_n, feed_last, minute_last, volume_usd, volume_blocks)
SELECT g.ticker, g.bucket_ts, g.pool_sum, g.pool_n, s.cl_price, g.minute_last, g.volume_usd, g.volume_blocks
FROM g JOIN snapshots s ON s.ticker = g.ticker AND s.minute_ts = g.minute_last;
