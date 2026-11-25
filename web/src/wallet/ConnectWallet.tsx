import { useConnect, useConnection, useConnectors, useDisconnect } from 'wagmi'

const short = (address: string): string => `${address.slice(0, 6)}…${address.slice(-4)}`

const labelOf = (id: string, name: string): string => (id === 'baseAccount' ? 'Base Account' : name === 'Injected' ? 'Browser wallet' : name)

/** Connect with Base Account or a browser wallet; shows the address once connected. */
export function ConnectWallet() {
  const connection = useConnection()
  const connectors = useConnectors()
  const { mutate: connect, isPending, error } = useConnect()
  const { mutate: disconnect } = useDisconnect()

  if (connection.status === 'connected' && connection.address) {
    return (
      <p className="trade-wallet">
        <span className="num">{short(connection.address)}</span>{' '}
        <button type="button" className="link-button" onClick={() => disconnect()}>
          Disconnect
        </button>
      </p>
    )
  }
  return (
    <div className="trade-connect">
      {connectors.map((connector) => (
        <button key={connector.uid} type="button" className="button" disabled={isPending} onClick={() => connect({ connector })}>
          {labelOf(connector.id, connector.name)}
        </button>
      ))}
      {error && <p className="error" role="alert">{error.message.split('\n')[0]}</p>}
    </div>
  )
}
