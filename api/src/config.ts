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
export const MIN_VOLUME_24H_USD = 500_000
export const MIN_DEPTH_USD = 200_000
/** An oracle update more than this long before the last close is labelled stale. */
export const STALE_BEFORE_CLOSE_HOURS = 1

/** Board and ticker page (Day 3). */
/** 24 h volume per pool: DexScreener first, GeckoTerminal as fallback (it answers 429 to Cloudflare's shared egress). */
export const DEXSCREENER_PAIRS_URL = 'https://api.dexscreener.com/latest/dex/pairs/base/'
export const GECKO_POOLS_URL = 'https://api.geckoterminal.com/api/v2/networks/base/pools/multi/'
export const VOLUME_TIMEOUT_MS = 5_000
/** Some public APIs refuse requests without a user agent (Workers send none by default). */
export const HTTP_USER_AGENT = 'augrin/0.1 (+https://augrin-web.velikanghost.workers.dev)'
/** 24 h volume barely moves minute to minute: one upstream call per 5 minutes. */
export const VOLUME_CACHE_SECONDS = 300
export const BOARD_CACHE_SECONDS = 30
export const ONCHAIN_GAP_CACHE_SECONDS = 60
export const SPARK_HOURS = 48
export const SPARK_BUCKET_SECONDS = 15 * 60
export const HISTORY_BUCKET_SECONDS = 5 * 60
export const HISTORY_MAX_HOURS = 168
/** Edge cache keys live under this made-up origin; it is never fetched. */
export const CACHE_ORIGIN = 'https://cache.augrin.internal'
