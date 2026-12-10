# Augrin

**Wall Street closes. Base doesn't. Augrin shows which way Monday will open.**

Live: **https://augrin.velkan.xyz** · Base mainnet · Base Builder Quest, Stocks Maxxing: *Programmable Stock Markets*

Wall Street is closed about 128 hours a week, but Coinbase's tokenized stocks trade on Base the whole time. When news
breaks on a Saturday, the Base price moves while Chainlink's feed holds Friday's last price. Augrin turns that gap into
a read on the next open, writes direction calls onchain before the open, and lets anyone settle them from Chainlink
once the market opens.

## What it does

- **The weekend brief.** Ten stocks (AAPL, AMZN, GOOGL, META, MSFT, MSTR, NVDA, SNDK, SPCX, TSLA): the live Base pool
  price next to the last oracle price, ranked by gap, with 48-hour charts, pool depth and 24-hour onchain volume. A
  denser **Terminal** view shows the same data as a table.
- **Why the gap?** When a gap is large, GPT reads the last 72 hours of company news and explains the move. Every claim
  cites a headline, and each citation must quote that headline word for word, or the answer becomes "No clear news".
- **Calls onchain.** Every Sunday at 7:30 PM ET, every stock 1% or more from Wall Street's last price gets a call
  (higher or lower at the next open), written to the `CallLog` contract. **Anyone can make their own call** from a
  stock's page with their wallet, and **anyone can settle any call** once the market opens. Results build a public
  track record and a leaderboard.
- **One-tap trading.** Buy or sell the tokenized stock with USDC through 0x, from any wallet via Reown (Base Account
  inside the picker). Every trade carries Augrin's Builder Code. Trading is blocked for US users.
- **Share cards.** Any stock, call or the whole brief becomes an image card with an X preview.

## Track record (live, onchain)

Two weekends, 13 calls, **9 right (69%)**. Every call was committed before the open and settled from Chainlink's first
price after it. Nothing can be edited or deleted.

| # | Stock | Call | Result | Committed | Settled |
|---|---|---|---|---|---|
| 0 | AMZN | higher | ✅ hit | [Nov 29](https://basescan.org/tx/0x66f5eeded131ae49073959cb5834c10a479f38a55c6138f5b21ec75a9fa4b1fb) | [tx](https://basescan.org/tx/0xadf1de1ddfd69edd11a37e49edf855d2d6f8971e499a2f35364405c38de35028) |
| 1 | GOOGL | higher | ✅ hit | [Nov 29](https://basescan.org/tx/0x66f5eeded131ae49073959cb5834c10a479f38a55c6138f5b21ec75a9fa4b1fb) | [tx](https://basescan.org/tx/0x612c90bcee44504eca0a094d6043681a2327bc64c43ec7214b943e96d5082e5d) |
| 2 | NVDA | higher | ❌ miss | [Nov 29](https://basescan.org/tx/0x66f5eeded131ae49073959cb5834c10a479f38a55c6138f5b21ec75a9fa4b1fb) | [tx](https://basescan.org/tx/0xfcec2856e2ccd7f0b9eb141a3617fbb8eba4525850f2bedfdb2a7a662e25f38a) |
| 3 | SNDK | higher | ✅ hit | [Nov 29](https://basescan.org/tx/0x66f5eeded131ae49073959cb5834c10a479f38a55c6138f5b21ec75a9fa4b1fb) | [tx](https://basescan.org/tx/0xfcec2856e2ccd7f0b9eb141a3617fbb8eba4525850f2bedfdb2a7a662e25f38a) |
| 4 | TSLA | higher | ✅ hit | [Nov 29](https://basescan.org/tx/0x66f5eeded131ae49073959cb5834c10a479f38a55c6138f5b21ec75a9fa4b1fb) | [tx](https://basescan.org/tx/0xfcec2856e2ccd7f0b9eb141a3617fbb8eba4525850f2bedfdb2a7a662e25f38a) |
| 5 | AMZN | higher | ✅ hit | [Dec 6](https://basescan.org/tx/0x5619f6bd7a1ade65587715a965e3ae44675d2938128ba8e85f60feaeca76b914) | [tx](https://basescan.org/tx/0x86589bcdb106f872009ca483fb78fe3ac7a2c5301c0ae5d50401991715cf2619) |
| 6 | GOOGL | higher | ✅ hit | [Dec 6](https://basescan.org/tx/0x5619f6bd7a1ade65587715a965e3ae44675d2938128ba8e85f60feaeca76b914) | [tx](https://basescan.org/tx/0x86589bcdb106f872009ca483fb78fe3ac7a2c5301c0ae5d50401991715cf2619) |
| 7 | META | higher | ✅ hit | [Dec 6](https://basescan.org/tx/0x5619f6bd7a1ade65587715a965e3ae44675d2938128ba8e85f60feaeca76b914) | [tx](https://basescan.org/tx/0x86589bcdb106f872009ca483fb78fe3ac7a2c5301c0ae5d50401991715cf2619) |
| 8 | MSTR | higher | ✅ hit | [Dec 6](https://basescan.org/tx/0x5619f6bd7a1ade65587715a965e3ae44675d2938128ba8e85f60feaeca76b914) | [tx](https://basescan.org/tx/0x86589bcdb106f872009ca483fb78fe3ac7a2c5301c0ae5d50401991715cf2619) |
| 9 | NVDA | higher | ❌ miss | [Dec 6](https://basescan.org/tx/0x5619f6bd7a1ade65587715a965e3ae44675d2938128ba8e85f60feaeca76b914) | [tx](https://basescan.org/tx/0xc38d68102f7958341b01f3512bc2892d285fa79ecf884bcabf9f917ab2fb0303) |
| 10 | SNDK | higher | ❌ miss | [Dec 6](https://basescan.org/tx/0x5619f6bd7a1ade65587715a965e3ae44675d2938128ba8e85f60feaeca76b914) | [tx](https://basescan.org/tx/0x86589bcdb106f872009ca483fb78fe3ac7a2c5301c0ae5d50401991715cf2619) |
| 11 | SPCX | higher | ✅ hit | [Dec 6](https://basescan.org/tx/0x5619f6bd7a1ade65587715a965e3ae44675d2938128ba8e85f60feaeca76b914) | [tx](https://basescan.org/tx/0xc38d68102f7958341b01f3512bc2892d285fa79ecf884bcabf9f917ab2fb0303) |
| 12 | TSLA | higher | ❌ miss | [Dec 6](https://basescan.org/tx/0x5619f6bd7a1ade65587715a965e3ae44675d2938128ba8e85f60feaeca76b914) | [tx](https://basescan.org/tx/0x86589bcdb106f872009ca483fb78fe3ac7a2c5301c0ae5d50401991715cf2619) |

Each weekend's calls go in as one batched transaction. The live record is at https://augrin.velkan.xyz/calls.

**Why the rule is "1% on Sunday night":** a backtest before any code was written. On xStocks (Solana, 25 weekends) a
Sunday-night gap of 1% or more called the direction of the next open 46 of 55 times (84%). On Base since launch it was
23 of 35 (66%), and 9 of 10 in the main pools since Oct 22. The direction holds up; the size of the move doesn't, and
3-day weekends are weaker, so those calls are marked low confidence.

## Onchain

| What | Address |
|---|---|
| `CallLog` (Augrin's contract) | [`0x64119CE44E3D806a361738107CF9d92783A9bff2`](https://basescan.org/address/0x64119CE44E3D806a361738107CF9d92783A9bff2) · [deploy tx](https://basescan.org/tx/0x51f2b2caddfbe41ec7efc15c39488def07fb10f14e18d489feb23c8ec1fb2ec9) · [verified on Sourcify](https://repo.sourcify.dev/contracts/full_match/8453/0x64119CE44E3D806a361738107CF9d92783A9bff2/) (exact match) |
| Keeper (commits and settles Augrin's calls) | [`0x28dFB0fBF503f37895617ea10D09ACf49a54CF46`](https://basescan.org/address/0x28dFB0fBF503f37895617ea10D09ACf49a54CF46) |
| Fee recipient (0.25% of each trade) | [`0xE660474012AEA3ba0860c09bF45D0E049eb17Bba`](https://basescan.org/address/0xE660474012AEA3ba0860c09bF45D0E049eb17Bba) |
| 0x AllowanceHolder (trades) | [`0x0000000000001fF3684f28c67538d4D072C22734`](https://basescan.org/address/0x0000000000001fF3684f28c67538d4D072C22734) |
| Tokenized stock policy registry (pause and multiplier) | [`0x8453000000000000000000000000000000000002`](https://basescan.org/address/0x8453000000000000000000000000000000000002) |
| Builder Code | `bc_8dea9cyv` |

Real trades through the app: a [buy](https://basescan.org/tx/0x6c8f77baecabfb88c52b102732c605547a8b50742629f99447c63750fcc9e92f)
and a [sell](https://basescan.org/tx/0x537a3b41a0c631c7bb1dd3c959a78e77d31189e8ebed6e404cb4e12b7ed4c13d), whose
calldata ends with the Builder Code suffix.

### CallLog: a primitive anyone can build on

`CallLog` holds no funds and has no admin over calls. Markets can only be added, never changed or removed, by one
address that can renounce that power.

- `gap(ticker)`: the pool's 30-minute TWAP versus the Chainlink feed, minus one (18 decimals). It reverts while the
  token is paused. `gapInfo(ticker)` returns every part of it.
- `commitCall(ticker, direction, reasonHash, resolveAfter)`: anyone can call higher (0) or lower (1). The contract only
  accepts it once the feed has held still for 12 hours (the market is closed), and `resolveAfter` must be 6 hours to 7
  days away, so nobody can call into a price they already know.
- `resolve(callId, roundId)`: anyone can settle with the feed's first round at or after `resolveAfter`. The contract
  checks that the round is the first one after `resolveAfter` and comes from the feed's current phase, so a settler
  can't pick a convenient price. A split or multiplier change in between voids the call.
- `commitCalls` and `resolveMany` batch the same thing; `voidCall` clears a call nobody settled within 14 days.

Try it from a terminal ([Foundry](https://getfoundry.sh)):

```bash
cast call 0x64119CE44E3D806a361738107CF9d92783A9bff2 "gap(string)(int256)" NVDA --rpc-url https://mainnet.base.org
```

To settle a call yourself, get its arguments from the API (no key needed), then send `resolve`:

```bash
curl -s https://augrin.velkan.xyz/api/calls/4/settle
```

## How it's built

```
web/        React + Vite app, served by a Cloudflare Worker (augrin-web); /api/* goes to the API over a service binding
api/        Hono API on a Cloudflare Worker (augrin-api), D1 database, two cron triggers
chain/      @augrin/chain: addresses, ABIs, multicall and price maths shared by the API and the app
contracts/  Foundry: CallLog.sol with GapMath and TickMath libraries
```

- **Recorder (every minute):** one Multicall3 read of all 10 pools, Chainlink feeds and the policy registry into D1,
  rolled up into 15-minute bars. Swap volume comes from Envio HyperSync.
- **Keeper (every 2 minutes):** indexes `CallLog` events, commits Augrin's calls in the Sunday window, and settles them
  30 minutes after the open (leaving the first half hour to anyone else). Sends are nonce-ledgered with capped fees.
- **Explanations:** Finnhub news and OpenAI Structured Outputs. Citations are checked against the source text before
  anything is shown.
- **Trading:** 0x Swap API with a 0.25% fee, checked on the server (pool depth, price impact, token policy) and
  again in the browser (the transaction must go to 0x's AllowanceHolder for the exact amount). Wallets via Reown
  AppKit and wagmi; Base Account batches approve and swap into one confirmation.
- **Share cards:** drawn once by Cloudflare Browser Run and stored in R2.
- All on the Cloudflare free plan, with edge caching and rate limits on the endpoints that cost anything.

## Run it locally

Needs Node 22+, pnpm 10+ and [Foundry](https://getfoundry.sh).

```bash
pnpm install
```

```bash
pnpm db:migrate:local
```

```bash
pnpm dev
```

```bash
pnpm web:dev
```

The API runs on Wrangler's local D1 and cron. Explanations, trading and HyperSync volume need their own keys as Worker
secrets (`OPENAI_API_KEY`, `FINNHUB_API_KEY`, `ZEROX_API_KEY`, `HYPERSYNC_TOKEN`); without them those features say
they're not set up and everything else works.

## Tests

```bash
pnpm check
```

```bash
pnpm test
```

```bash
pnpm contracts:test
```

250 API tests (unit and integration on the Workers runtime), 98 web, 38 chain and 71 contract tests (100% line and
branch coverage on `CallLog`). `pnpm contracts:fork` replays a real weekend against pinned Base blocks.

## Built during the Quest

Everything here was written during the Base Builder Quest: the repository starts on Nov 21 2026, `CallLog` was deployed
on Nov 23, and the first calls went onchain on Nov 29.

## Notes

- Not available to US persons for trading: the app checks the visitor's country and asks for a one-time declaration.
- Calls are a public record of a rule, not financial advice. Tokenized stocks don't give shareholder rights.

## License

MIT. See [LICENSE](LICENSE).
