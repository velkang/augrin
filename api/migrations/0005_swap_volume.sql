-- Day 3: swap volume per minute from the pools' Swap logs (USDC side), and how many blocks it covers.
-- NULL when the log read failed for that minute; the board's 24 h volume reports its block coverage.
ALTER TABLE snapshots ADD COLUMN swap_volume_usd REAL;
ALTER TABLE snapshots ADD COLUMN swap_count INTEGER;
ALTER TABLE snapshots ADD COLUMN swap_blocks INTEGER;
