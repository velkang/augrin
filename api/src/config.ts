/** App rules: market calendar, gap thresholds, API caching. Onchain addresses live in @augrin/chain. */

export const API_CACHE_SECONDS = 30

/**
 * NYSE calendar. Dates are ET calendar days. 2026 and Jan–Feb 2027 checked on nyse.com (2026-11-21); the rest of
 * 2027 follows NYSE's observance rules (re-check against nyse.com). marketStatus throws after CALENDAR_LAST_DAY.
 */
export const MARKET_TIME_ZONE = 'America/New_York'
export const MARKET_OPEN_MINUTE = 9 * 60 + 30
export const MARKET_CLOSE_MINUTE = 16 * 60
export const EARLY_CLOSE_MINUTE = 13 * 60
export const NYSE_HOLIDAYS: ReadonlySet<string> = new Set([
  '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18',
  '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
])
export const NYSE_EARLY_CLOSES: ReadonlySet<string> = new Set(['2026-11-27', '2026-12-24', '2027-11-26'])
export const CALENDAR_LAST_DAY = '2027-12-31'
/** Gaps from a snapshot older than this are not shown (recorder stopped). */
export const MAX_SNAPSHOT_AGE_MINUTES = 5
/** A closure longer than this (a normal weekend is 65.5 h) is a long weekend: calls are "low confidence". */
export const LONG_WEEKEND_HOURS = 72

/** Gap rules (spec §4, §6). */
export const CALL_THRESHOLD = 0.01
export const FLAT_THRESHOLD = 0.0005
/** Liquidity guard: pool depth only for now. The spec's 24 h volume ≥ $500K is dropped until an indexer (e.g. HyperSync) supplies it. */
export const MIN_DEPTH_USD = 200_000
/** An oracle update more than this long before the last close is labelled stale. */
export const STALE_BEFORE_CLOSE_HOURS = 1

/** Board and ticker page (Day 3). */
export const BOARD_CACHE_SECONDS = 30
export const ONCHAIN_GAP_CACHE_SECONDS = 60
export const TICKER_CACHE_SECONDS = 60
export const SPARK_HOURS = 48
export const SPARK_BUCKET_SECONDS = 15 * 60
/** 24 h volume and ticker charts change once per 15-minute bar: cached that long (D1 bills rows read). */
export const BAR_CACHE_SECONDS = 15 * 60
export const HISTORY_MAX_HOURS = 168
/** Edge cache keys live under this made-up origin; it is never fetched. */
export const CACHE_ORIGIN = 'https://cache.augrin.internal'

/**
 * Swap volume (24 h), from Envio HyperSync: the pools' Swap logs each minute. Base makes 5 blocks a second
 * (measured 2026-11-23). GeckoTerminal/DexScreener answer 429 to Cloudflare egress and keyless RPCs cap eth_getLogs.
 */
export const HYPERSYNC_URL = 'https://base.hypersync.xyz/query'
export const HYPERSYNC_TIMEOUT_MS = 8_000
/** HyperSync may stop early (~10 s of scanning per request); follow next_block at most this many times. */
export const HYPERSYNC_MAX_PAGES = 5
export const BLOCKS_PER_SECOND = 5
export const BLOCKS_PER_MINUTE = BLOCKS_PER_SECOND * 60
/** The most blocks one minute's read covers (30 minutes); after a longer outage the oldest blocks are skipped. */
export const MAX_LOG_BLOCKS = 9_000
/** 24 h volume is shown only if the recorded logs cover at least this share of the day's blocks. */
export const MIN_VOLUME_COVERAGE = 0.9

/** AI explanations (spec §5). Never called an "agent"; no "prediction market" wording. */
export const EXPLAIN_GAP_THRESHOLD = 0.015
export const EXPLAIN_MOVE_THRESHOLD = 0.01
/** A stored explanation is reused this long, unless the gap moved by more than EXPLAIN_REGAP since. */
export const EXPLANATION_FRESH_MINUTES = 120
export const EXPLAIN_REGAP = 0.005
export const NEWS_LOOKBACK_HOURS = 72
export const NEWS_MAX_ITEMS = 8
export const NEWS_SUMMARY_CHARS = 280
export const FINNHUB_NEWS_URL = 'https://finnhub.io/api/v1/company-news'
export const COINBASE_BTC_SPOT_URL = 'https://api.coinbase.com/v2/prices/BTC-USD/spot'
export const EXTERNAL_TIMEOUT_MS = 6_000
/** Day 1 check: gpt-6-luna, $0.10 / $0.50 per 1M tokens, Structured Outputs on the Responses API. */
export const OPENAI_MODEL = 'gpt-6-luna'
export const OPENAI_TIMEOUT_MS = 25_000
/** Caps the cost of one call, even if a planted headline asks for long output. */
export const OPENAI_MAX_OUTPUT_TOKENS = 800
export const BULLET_MAX_CHARS = 300
export const HEADLINE_MAX_CHARS = 200
/** One generation attempt per ticker per window; a failure waits for the next window. */
export const EXPLAIN_CLAIM_WINDOW_SECONDS = 600
/** OpenAI called directly (no AI Gateway for now); the spending cap is set in the OpenAI project. */
export const OPENAI_BASE_URL = 'https://api.openai.com/v1'
/** Keeps reasoning short so the output cap leaves room for the JSON answer. */
export const OPENAI_REASONING_EFFORT = 'low'
/** A cited headline needs a verbatim phrase from it at least this long (after trimming), so one name can't count as support. */
export const QUOTE_MIN_CHARS = 12
export const QUOTE_MAX_CHARS = 200

/**
 * Calls and keeper (spec §6, Day 5). The keeper commits once in this window, before the 24/5 feeds restart at
 * Sun 20:00 ET, and resolves after the open. CallLog's own limits (MIN_HELD 12 h, MIN_LEAD 6 h) are mirrored here.
 */
export const COMMIT_WINDOW_START_MINUTE = 19 * 60 + 30
export const COMMIT_WINDOW_END_MINUTE = 19 * 60 + 55
export const CALL_MIN_HELD_SECONDS = 12 * 3600
export const CALL_MIN_LEAD_SECONDS = 6 * 3600
export const CALL_RULE_TEXT = '|onchain gap| >= 1% on Sunday 19:30 ET'
/** The keeper's own Cron Trigger (separate from the minute recorder, so it gets its own CPU budget). */
export const KEEPER_CRON = '*/2 * * * *'
/** An unmined keeper tx older than this is replaced (same nonce, higher fee). Base confirms in seconds. */
export const KEEPER_TX_STALE_MS = 4 * 60_000
/** Sends (first try, replacements and retries after a revert) allowed per window: bounds what a lying RPC can burn. */
export const KEEPER_MAX_SENDS = 3
/** Fee and gas caps per keeper tx (Base fees are ~0.01 gwei): at most 0.0003 ETH, whatever an RPC reports. */
export const KEEPER_MAX_FEE_PER_GAS = 100_000_000n
export const KEEPER_MAX_GAS = 3_000_000n
/** At most this many calls per resolve tx (bounds gas and the per-item simulations). */
export const KEEPER_RESOLVE_BATCH = 20
/** The indexer re-reads this many recent blocks each tick (30 s on Base), so a short reorg is picked up. */
export const CALL_INDEX_REORG_BLOCKS = 150
/** CallLog.VOID_AFTER: after this, a call can only be voided, so the keeper stops trying to resolve it. */
export const CALL_VOID_AFTER_SECONDS = 14 * 86_400
/** The track record changes a few times a week: cached a minute. */
export const CALLS_CACHE_SECONDS = 60
/** The pre-open read (spec §3) is the gap at this many minutes before the open (9:00 ET). Never a call. */
export const PRE_OPEN_READ_MINUTES = 30

/** Trade quotes (spec §8, Day 6). 0x Swap API v2, allowance-holder flow. */
export const ZEROX_BASE_URL = 'https://api.0x.org'
export const ZEROX_TIMEOUT_MS = 8_000
/** Quotes whose price impact (vs the pool's mid price, incl. pool fee) is above this are refused. */
export const TRADE_MAX_IMPACT = 0.03
/** Trade size limits in USDC (sells are valued at the pool price). The cap keeps a first version's mistakes small. */
export const TRADE_MIN_USDC = 1
export const TRADE_MAX_USDC = 5_000
/**
 * Countries that may not trade (spec §8: the FAQ requires a US block): the US and its territories, plus Tor (T1) and
 * unknown (XX), from Cloudflare's request.cf.country. A request with no country at all is refused too.
 */
export const TRADE_BLOCKED_COUNTRIES: readonly string[] = Object.freeze(['US', 'PR', 'GU', 'VI', 'AS', 'MP', 'UM', 'T1', 'XX'])

/** Share cards (Day 7): the public site, the card size X and others preview (1.91:1), and render limits. */
export const SITE_URL = 'https://augrin.velkan.xyz'
export const CARD_WIDTH = 1200
export const CARD_HEIGHT = 630
export const CARD_RENDER_TIMEOUT_MS = 20_000
/** Keep a card browser alive this long for the next render (free plan: few new browsers a minute). */
export const CARD_BROWSER_KEEP_ALIVE_MS = 120_000
/** Waits between render attempts when the browser limit is hit; stays inside a Worker's 30 s waitUntil window. */
export const CARD_RENDER_RETRY_MS: readonly number[] = Object.freeze([3_000, 8_000])
/** The keeper settles calls only this long after their resolveAfter: anyone else can settle first (demo + proof). */
export const KEEPER_RESOLVE_DELAY_SECONDS = 30 * 60
/** The settle endpoint's answer is cached per call this long (its RPC search costs ~10 eth_calls). */
export const SETTLE_CACHE_SECONDS = 60
