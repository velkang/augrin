-- Day 4: AI explanations of a ticker's gap (spec §5). Insert-only: one row per generated explanation.
CREATE TABLE explanations (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  ticker        TEXT    NOT NULL,
  created_at    INTEGER NOT NULL,   -- unix ms
  trigger_kind  TEXT    NOT NULL,   -- 'gap' (|gap| >= 1.5%) or 'move' (>= 1% within an hour)
  gap           REAL,               -- the gap when it was written
  move_1h       REAL,
  model         TEXT    NOT NULL,
  confidence    TEXT    NOT NULL,   -- low | medium | high
  no_clear_news INTEGER NOT NULL,   -- 1: "No clear news, likely flow-driven."
  bullets       TEXT    NOT NULL,   -- JSON array of strings
  sources       TEXT    NOT NULL,   -- JSON array of {id, headline, source, url, publishedAt}, all from the input
  input_tokens  INTEGER,
  output_tokens INTEGER
);

CREATE INDEX explanations_ticker_time ON explanations (ticker, created_at);
