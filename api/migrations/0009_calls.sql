-- Day 5: calls indexed from CallLog events (CallLog is the source of truth; this is a read cache).
CREATE TABLE calls (
  call_id INTEGER PRIMARY KEY,
  author TEXT NOT NULL,            -- lower-case address
  ticker TEXT NOT NULL,
  direction TEXT NOT NULL,         -- 'up' | 'down'
  committed_at INTEGER NOT NULL,   -- unix seconds (block time)
  resolve_after INTEGER NOT NULL,
  ref_round_id TEXT NOT NULL,      -- uint80 as a decimal string
  ref_price REAL NOT NULL,         -- feed answer in USD
  ref_updated_at INTEGER NOT NULL,
  gap_at_commit REAL NOT NULL,
  reason_hash TEXT NOT NULL,
  outcome TEXT NOT NULL,           -- 'pending' | 'hit' | 'miss' | 'flat' | 'void'
  resolved_round_id TEXT,
  resolved_price REAL,
  resolved_updated_at INTEGER,
  resolver TEXT,
  commit_tx TEXT NOT NULL,
  resolve_tx TEXT
);
CREATE INDEX calls_pending ON calls (outcome, resolve_after);
CREATE INDEX calls_ticker ON calls (ticker, call_id);
CREATE INDEX calls_author ON calls (author, resolve_after);

-- The text behind each reasonHash Augrin commits, so anyone can check keccak256(body) = reason_hash.
CREATE TABLE call_reasons (
  reason_hash TEXT PRIMARY KEY,
  body TEXT NOT NULL
);

-- The keeper's last transaction per job and window. The row (with its nonce) is written before signing, so a
-- crash or retry can only ever replace that nonce, never send a second transaction for the same window.
CREATE TABLE keeper_txs (
  job TEXT NOT NULL,               -- 'commit' | 'resolve'
  window_key TEXT NOT NULL,        -- commit: resolveAfter; resolve: 'slot' (one resolve in flight at a time)
  nonce INTEGER NOT NULL,
  tx_hash TEXT,                    -- NULL until the RPC accepts the signed tx
  sent_at INTEGER NOT NULL,        -- unix ms
  sends INTEGER NOT NULL,          -- sends in this window (capped)
  PRIMARY KEY (job, window_key)
);

-- Where each log indexer resumes.
CREATE TABLE index_cursors (
  name TEXT PRIMARY KEY,
  next_block INTEGER NOT NULL
);
