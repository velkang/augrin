-- Backtest results (docs/prototypes/backtest-result.md), loaded from seeds/backtest.sql. Insert-only.
CREATE TABLE backtest_rows (
  dataset   TEXT    NOT NULL,   -- 'base' (set B: Base pools vs Chainlink, 12 weekends) | 'xstocks' (set C: Solana xStocks, 25 weekends)
  ticker    TEXT    NOT NULL,
  weekend   TEXT    NOT NULL,   -- label of the Friday (e.g. Aug28, 2026-05-30)
  gap       REAL    NOT NULL,   -- Sun 20:00 ET price / Friday reference - 1
  pre_open  REAL,               -- 9:00 ET read on the open day (xstocks only)
  actual    REAL    NOT NULL,   -- next open / Friday reference - 1
  volume_usd REAL,              -- weekend pool volume (base only)
  stale_h   REAL,               -- hours between last oracle update and Friday close (base only)
  long_weekend INTEGER NOT NULL,
  is_index  INTEGER NOT NULL,   -- SPY/QQQ (xstocks)
  PRIMARY KEY (dataset, ticker, weekend)
) WITHOUT ROWID;
