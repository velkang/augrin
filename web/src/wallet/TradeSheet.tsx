import type { TradeSide } from '../lib/types'
import { WagmiProvider } from 'wagmi'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { appKit, walletConfig } from './config'
import { TradeForm } from './TradeForm'
import { WalletChip } from './WalletChip'

const queryClient = new QueryClient()

/** Loaded on demand from the ticker page, so the wallet libraries never weigh on the board. */
export default function TradeSheet({ ticker, symbol, initialSide }: { readonly ticker: string; readonly symbol: string; readonly initialSide?: TradeSide }) {
  if (!appKit) return <p className="error" role="alert">Wallet connection isn't set up on this build yet.</p>
  return (
    <WagmiProvider config={walletConfig}>
      <QueryClientProvider client={queryClient}>
        <div className="trade-head">
          <WalletChip />
        </div>
        <TradeForm ticker={ticker} symbol={symbol} initialSide={initialSide} />
        <p className="trade-fine muted">
          Swaps run through 0x on Base. Augrin's fee is 0.25% and 0x adds its own; both are in Details before you confirm. Information, not advice.
        </p>
      </QueryClientProvider>
    </WagmiProvider>
  )
}
