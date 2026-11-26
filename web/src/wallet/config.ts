import { WagmiAdapter } from '@reown/appkit-adapter-wagmi'
import { createAppKit } from '@reown/appkit/react'
import { base } from '@reown/appkit/networks'
import { baseAccount } from 'wagmi/connectors'

import { BUILDER_CODE_SUFFIX } from '../lib/trade'

/**
 * Reown Cloud project id (public: it ships in the page; domains are allow-listed in the Reown dashboard).
 * VITE_REOWN_PROJECT_ID overrides it at build time (e.g. a separate project for local development).
 */
export const REOWN_PROJECT_ID: string =
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_REOWN_PROJECT_ID ?? '2f999af39372f2109a5b750f9a87709f'

/** Base Account's id in the WalletConnect wallet directory (Reown's PresetsUtil.ConnectorExplorerIds.baseAccount). */
const BASE_ACCOUNT_WALLET_ID = 'fd20dc426fb37566d803205b19bbc1d4096b248ac04548e3cfb6b3a38bd033aa'

const wagmiAdapter = new WagmiAdapter({
  networks: [base],
  projectId: REOWN_PROJECT_ID,
  // Our own Base Account connector (Reown then doesn't add its default one): Coinbase telemetry off, and Base Account
  // appends the Builder Code to its own batch calldata.
  connectors: [baseAccount({ appName: 'Augrin', preference: { attribution: { dataSuffix: BUILDER_CODE_SUFFIX }, telemetry: false } })],
})

export const walletConfig = wagmiAdapter.wagmiConfig

/**
 * One familiar wallet picker (Jakob's law): browser wallets, Base Account and WalletConnect for phone wallets.
 * Everything that isn't connecting a wallet is off here: no email or social login, swaps, on-ramp, Reown analytics or
 * the Coinbase Wallet SDK. (Settings in the Reown dashboard can still switch features on remotely.)
 */
export const appKit = REOWN_PROJECT_ID
  ? createAppKit({
      adapters: [wagmiAdapter],
      networks: [base],
      defaultNetwork: base,
      projectId: REOWN_PROJECT_ID,
      metadata: { name: 'Augrin', description: 'Weekend stock prices on Base', url: window.location.origin, icons: [] },
      features: { analytics: false, email: false, socials: false, swaps: false, onramp: false, send: false, history: false },
      enableCoinbase: false,
      enableWalletGuide: false,
      // Reown 1.8 registers Base Account but doesn't list it; featuring its wallet-directory id puts it first.
      featuredWalletIds: [BASE_ACCOUNT_WALLET_ID],
      // The brief's paper-and-ink look: light, ink accent, square corners.
      themeMode: 'light',
      themeVariables: { '--w3m-accent': '#16140f', '--w3m-border-radius-master': '0px', '--w3m-font-family': "'Inter Tight', system-ui, sans-serif" },
    })
  : null

declare module 'wagmi' {
  interface Register {
    config: typeof walletConfig
  }
}
