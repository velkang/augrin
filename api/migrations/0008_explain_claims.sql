-- Day 4 review: at most one explanation attempt per ticker per 10-minute window (stops a burst of viewers from
-- starting several paid OpenAI calls, and backs off after a failure). outcome: NULL running, 'ok', 'failed'.
CREATE TABLE explain_claims (
  ticker     TEXT    NOT NULL,
  window_ts  INTEGER NOT NULL,   -- unix seconds, multiple of 600
  claimed_at INTEGER NOT NULL,   -- unix ms
  outcome    TEXT,
  PRIMARY KEY (ticker, window_ts)
) WITHOUT ROWID;
