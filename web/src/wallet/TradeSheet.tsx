import type { TradeSide } from '../lib/types'
import { TradeForm } from './TradeForm'
import { WalletChip } from './WalletChip'
import { WalletProviders } from './WalletProviders'

/** Loaded on demand from the ticker page, so the wallet libraries never weigh on the board. */
export default function TradeSheet({ ticker, symbol, initialSide }: { readonly ticker: string; readonly symbol: string; readonly initialSide?: TradeSide }) {
  return (
    <WalletProviders>
      <div className="trade-head">
        <WalletChip />
      </div>
      <TradeForm ticker={ticker} symbol={symbol} initialSide={initialSide} />
      <p className="trade-fine muted">
        Swaps run through 0x on Base. Augrin's fee is 0.25% and 0x adds its own; both are in Details before you confirm. Information, not advice.
      </p>
    </WalletProviders>
  )
}
