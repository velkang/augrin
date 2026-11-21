import { privateKeyToAccount } from 'viem/accounts'
import { encodeFunctionData, parseAbi, type Hex } from 'viem'

/**
 * Throwaway Day-1 check Worker (deployed as `offhours-checks`, deleted after):
 *  /coinbase  — can a Worker reach the public Coinbase Tokenized Stocks API?
 *  /sign?n=N  — CPU cost of signing N Base transactions with a fresh random key (never a real key).
 */

const abi = parseAbi(['function commitCall(bytes32 ticker, int8 direction, uint256 gapBps)'])

function randomKey(): Hex {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return `0x${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`
}

async function sign(n: number): Promise<Response> {
  const account = privateKeyToAccount(randomKey())
  const data = encodeFunctionData({ abi, functionName: 'commitCall', args: [`0x${'4e564441'.padEnd(64, '0')}`, 1, 125n] })
  const sigs = await Promise.all(
    Array.from({ length: n }, (_, i) =>
      account.signTransaction({
        chainId: 8453, type: 'eip1559', nonce: i, gas: 120_000n, maxFeePerGas: 10_000_000n, maxPriorityFeePerGas: 1_000_000n,
        to: '0x0000000000000000000000000000000000000001', data,
      }),
    ),
  )
  return Response.json({ signed: sigs.length, bytes: (sigs[0].length - 2) / 2 })
}

async function coinbase(): Promise<Response> {
  const res = await fetch('https://api.coinbase.com/v1/tokenized-stocks?page_size=100', { headers: { accept: 'application/json' } })
  const text = await res.text()
  try {
    const json = JSON.parse(text) as { tokens?: { symbol: string; multiplier?: string; nav_price?: string; nav_price_updated_at?: string; paused_features?: unknown; contract_address?: string; decimals?: number }[] }
    const tokens = json.tokens ?? []
    return Response.json({ status: res.status, count: tokens.length, sample: tokens.filter((t) => /SNDK|NVDA/.test(t.symbol)) })
  } catch {
    return Response.json({ status: res.status, body: text.slice(0, 300) })
  }
}

export default {
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url)
    if (url.pathname === '/coinbase') return coinbase()
    if (url.pathname === '/sign') return sign(Math.min(Math.max(Number(url.searchParams.get('n') ?? 1) || 1, 1), 20))
    return new Response('not found', { status: 404 })
  },
}
