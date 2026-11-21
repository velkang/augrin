-- One row per cron run: whether the snapshot was recorded, and why not. Insert-only.
CREATE TABLE cron_runs (
  minute_ts    INTEGER NOT NULL,
  started_at   INTEGER NOT NULL,   -- unix ms
  duration_ms  INTEGER NOT NULL,   -- wall time (includes RPC wait), not CPU
  ok           INTEGER NOT NULL,   -- 1 recorded, 0 failed
  inserted     INTEGER NOT NULL,
  failed       TEXT,               -- comma-separated tickers with a failed read
  error        TEXT                -- error message (never contains the RPC URL)
);
CREATE INDEX cron_runs_minute ON cron_runs (minute_ts);
