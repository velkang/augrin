import { createConfig, http } from 'wagmi'
import { base } from 'wagmi/chains'
import { baseAccount, injected } from 'wagmi/connectors'

/** Augrin's Builder Code as an ERC-8021 data suffix (same as @augrin/chain BUILDER_CODE_SUFFIX). */
export const BUILDER_CODE_SUFFIX = '0x62635f38646561396379760b0080218021802180218021802180218021'

/**
 * Base only. Base Account (Smart Wallet, passkeys) batches approve + swap in one confirmation and appends the
 * Builder Code to its own batch calldata; browser wallets get the calls one by one.
 */
export const walletConfig = createConfig({
  chains: [base],
  connectors: [
    baseAccount({ appName: 'Augrin', preference: { attribution: { dataSuffix: BUILDER_CODE_SUFFIX }, telemetry: false } }),
    injected(),
  ],
  transports: { [base.id]: http() },
})

declare module 'wagmi' {
  interface Register {
    config: typeof walletConfig
  }
}
