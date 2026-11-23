-- Day 3: pool depth read onchain every minute (USDC.balanceOf(pool), stock.balanceOf(pool)).
-- Older rows keep NULL here (insert-only: never back-filled).
ALTER TABLE snapshots ADD COLUMN quote_balance REAL;
ALTER TABLE snapshots ADD COLUMN stock_balance REAL;
ALTER TABLE snapshots ADD COLUMN depth_usd REAL;
