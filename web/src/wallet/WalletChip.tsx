import { useAppKit } from '@reown/appkit/react'
import { useConnection } from 'wagmi'

const short = (address: string): string => `${address.slice(0, 6)}…${address.slice(-4)}`

/** The connected wallet, top right of the sheet; tapping it opens Reown's account view (switch or disconnect). */
export function WalletChip() {
  const { open } = useAppKit()
  const connection = useConnection()
  if (connection.status !== 'connected' || !connection.address) return null
  return (
    <button type="button" className="wallet-chip num" onClick={() => void open({ view: 'Account' })} aria-label={`Wallet ${connection.address}. Open wallet menu`}>
      <span className="wallet-dot" aria-hidden="true" />
      {short(connection.address)}
    </button>
  )
}
