import type { Address } from 'viem'

/** All onchain addresses and fixed numbers live here. Verified onchain on Base, 2026-11-21. */

export const BASE_CHAIN_ID = 8453

export const MULTICALL3: Address = '0xcA11bde05977b3631167028862bE2a173976CA11'

/** Coinbase Onchain Registry: getOracleParams(token) → (multiplier 1e18, paused). ABI read from bytecode selectors. */
export const ONCHAIN_REGISTRY: Address = '0x3f3E8cf41cdd3b1D118c16471aB0113DfDDd5CaD'

/** Augrin CallLog on Base: append-only markets, calls anyone can settle. Deployed 2026-11-23 (tx 0x51f2b2ca…2ec9). */
export const CALL_LOG: Address = '0x64119CE44E3D806a361738107CF9d92783A9bff2'
export const CALL_LOG_DEPLOY_BLOCK = 61_212_128
/**
 * Augrin's keeper (a hot wallet that only commits and resolves; it has no powers over CallLog). Its calls are
 * "Augrin's calls" in the track record. Public address; the key is the Worker secret KEEPER_PRIVATE_KEY.
 */
export const KEEPER_ADDRESS: Address | null = '0x28dFB0fBF503f37895617ea10D09ACf49a54CF46'

export const USDC: Address = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'
export const USDC_DECIMALS = 6
export const STOCK_DECIMALS = 8
export const FEED_DECIMALS = 8
export const MULTIPLIER_DECIMALS = 18

export const RPC_TIMEOUT_MS = 8_000
/**
 * Keyless Base RPCs tried in order after the keyed secret and BASE_RPC_URL. mainnet.base.org is last:
 * it answers 429 to Cloudflare egress most minutes (seen 2026-11-21).
 */
export const PUBLIC_RPC_FALLBACKS: readonly string[] = Object.freeze([
  'https://base-rpc.publicnode.com',
  'https://base.drpc.org',
  'https://base-mainnet.public.blastapi.io',
  'https://mainnet.base.org',
])
/** The public Base RPC rejects some user agents. */
export const RPC_USER_AGENT = 'augrin-recorder/0.1'

export interface TickerConfig {
  readonly ticker: string
  readonly symbol: string
  readonly token: Address
  /** Aerodrome Slipstream USDC pool (the Oct 22 2026 pools, highest liquidity). */
  readonly pool: Address
  /** Chainlink price feed proxy (8 decimals, holds the last price when the market is closed). */
  readonly feed: Address
  readonly token0Decimals: number
  readonly token1Decimals: number
  /** true if the stock is token0. In all 10 pools USDC is token0 and the stock is token1. */
  readonly stockIsToken0: boolean
}

const usdcPool = (ticker: string, token: Address, pool: Address, feed: Address): TickerConfig =>
  Object.freeze({
    ticker,
    symbol: `${ticker}c`,
    token,
    pool,
    feed,
    token0Decimals: USDC_DECIMALS,
    token1Decimals: STOCK_DECIMALS,
    stockIsToken0: false,
  })

export const TICKERS: readonly TickerConfig[] = Object.freeze([
  usdcPool('AAPL', '0xb200000000000000000000c2e324d24d7eecd1fb', '0xf5fcb9cdafce67d50afef298f88e709d2b946ba6', '0x787f13dEa48Db0897CbCDD985de77809D837F988'),
  usdcPool('AMZN', '0xb200000000000000000000d9192b6b456483c2e8', '0x532e0f46d1e528507fc9454d5847c231f23bddf6', '0x06A8E4b3aBB3B7543d8396FB2B763d22820cB295'),
  usdcPool('GOOGL', '0xb2000000000000000000002d0ba3164cc74f58b7', '0x16c70f04c3080a127486cdf5a4c33c066bbf47c3', '0x5bF49E0ffA937CE2FfF033c739aD7C634c4D34F2'),
  usdcPool('META', '0xb2000000000000000000008bc8786b856e61707c', '0xd072410fa13d242e1d53721bcf7af02e3455dc96', '0x6526aE6797A76123638b863AeE4dD27Ba4E4b27D'),
  usdcPool('MSFT', '0xb200000000000000000000ab99cfa739e253872b', '0x2740c0faab738f6e346e545fde02aef9b1a01ee7', '0xeB10A6c9aa7E537aEd766C08c35Dae35B321b18c'),
  usdcPool('MSTR', '0xb2000000000000000000004884b426556b92883d', '0x66dcd42e6314b287110922ae36cb2a8bdeecc153', '0xB3cE282CD188b35DA0E38D8Bc7d58e33173D202a'),
  usdcPool('NVDA', '0xb20000000000000000000078ee7ce2fe4908108c', '0xf668e21993f0acd7ab00bb1cfbaed0df28a3c8ec', '0x04689a41629776563E6822F76f2e57D148d28513'),
  usdcPool('SNDK', '0xb200000000000000000000397293cb8cda9a10c5', '0x2836e062a3fe75943a7f4a552e2365b98e414e75', '0x388b0dC46C0Fb05A74BeE0994fa5b02c6Fcca2eA'),
  usdcPool('SPCX', '0xb2000000000000000000007b9fcbd005511acbd5', '0x880db7dda4407d99508574e680d067d1164b3cfe', '0x6A634B235903C4ad6376892180d6fF8612e3Fa68'),
  usdcPool('TSLA', '0xb2000000000000000000001e800a7f5189430cd0', '0x7a33000372f3f028f074182ccb9d16cbeefbf920', '0xFaf869185383a24F8cb00e27BdA6b63B9905DCb4'),
])

/** Base Builder Code (ERC-8021), public: appended to swap calldata as a data suffix. Registered 2026-11-21. */
export const BUILDER_CODE = 'bc_8dea9cyv'
/** Attribution.toDataSuffix({ codes: [BUILDER_CODE] }) from ox/erc8021, checked 2026-11-21. */
export const BUILDER_CODE_SUFFIX = '0x62635f38646561396379760b0080218021802180218021802180218021'
/** Our 0x integrator fee: 0.25%. 0x adds its own 0.15% on top (seen in a live quote, 2026-11-21). */
export const SWAP_FEE_BPS = 25
export const ZEROX_FEE_BPS_SEEN = 15
/** Max slippage on a trade quote: 1%. Base has no public mempool, so sandwich risk is low; the 3% price-impact limit is separate. */
export const SWAP_SLIPPAGE_BPS = 100
/** Receives the 0.25% integrator fee: the user's `main` wallet (also CallLog's adder). Nothing in the app signs with it. */
export const AUGRIN_FEE_RECIPIENT: Address = '0xE660474012AEA3ba0860c09bF45D0E049eb17Bba'
/** 0x AllowanceHolder on Base: `transaction.to` of every allowance-holder quote and the spender to approve. */
export const ALLOWANCE_HOLDER: Address = '0x0000000000001fF3684f28c67538d4D072C22734'
/** B20 PolicyRegistry precompile: `isAuthorized(uint64 policyId, address account) → bool` (never reverts). */
export const POLICY_REGISTRY: Address = '0x8453000000000000000000000000000000000002'
/**
 * B20 policy scopes (keccak256 of the name), read per token with `policyId(bytes32) → uint64`. On transfer and
 * transferFrom the token checks `from` (sender), `to` (receiver) and msg.sender (executor). All 10 stocks used
 * policy 5 for all three on 2026-11-25. approve() is not gated.
 */
export const POLICY_SCOPES = Object.freeze({
  sender: '0xb81736c875ab819dd97f59f2a6542cfb731ad52b4ae15a6f24df2fb02b0327f5',
  receiver: '0x8a4b3fa2d8b921852bc0089c6ef0958aa6961897be36fd731330fe2cd23f8363',
  executor: '0x10be5173aff2a44e748bd9acd8b19fe34689581398a9db7ba2fb671e786ff7d8',
} as const)
