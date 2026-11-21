-- One row per ticker per minute. Insert-only: rows are never updated (INSERT OR IGNORE on the key).
CREATE TABLE snapshots (
  minute_ts       INTEGER NOT NULL,           -- cron minute, unix seconds (UTC)
  ticker          TEXT    NOT NULL,           -- e.g. NVDA (token NVDAc)
  block_number    INTEGER NOT NULL,
  block_timestamp INTEGER NOT NULL,           -- unix seconds
  sqrt_price_x96  TEXT,                       -- Slipstream slot0, exact (uint160 as decimal)
  tick            INTEGER,
  pool_price      REAL,                       -- USDC per stock token, decimals and token order applied
  cl_round_id     TEXT,                       -- Chainlink roundId (uint80 as decimal; phase << 64 | aggregator round)
  cl_answer       TEXT,                       -- Chainlink answer, 8 decimals, exact
  cl_price        REAL,                       -- cl_answer / 1e8
  cl_updated_at   INTEGER,                    -- unix seconds
  multiplier_wad  TEXT,                       -- registry getOracleParams multiplier, 1e18 = 1.0, exact
  multiplier      REAL,
  paused          INTEGER,                    -- registry pause flag: 1 paused, 0 not; NULL if the read failed
  PRIMARY KEY (ticker, minute_ts)
) WITHOUT ROWID;

CREATE INDEX snapshots_minute ON snapshots (minute_ts);
