import { erc20Abi, type Address } from 'viem'
import { useReadContracts } from 'wagmi'
import { base } from 'wagmi/chains'
import { USDC } from '../lib/trade'

export interface Balances {
  readonly usdc: bigint | null
  readonly stock: bigint | null
}

/** USDC and stock balances of the connected wallet, refreshed every 20 s (and after a trade via refetch). */
export function useBalances(owner: Address | undefined, stockToken: Address | null) {
  const contracts = owner && stockToken
    ? [
        { address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [owner], chainId: base.id },
        { address: stockToken, abi: erc20Abi, functionName: 'balanceOf', args: [owner], chainId: base.id },
      ] as const
    : undefined
  const { data, refetch } = useReadContracts({ contracts, query: { enabled: !!contracts, refetchInterval: 20_000 } })
  const value = (i: number): bigint | null => {
    const r = data?.[i]
    return r && r.status === 'success' ? (r.result as bigint) : null
  }
  const balances: Balances = { usdc: value(0), stock: value(1) }
  return { balances, refetch }
}
