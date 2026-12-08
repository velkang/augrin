import type { ReactNode } from 'react'
import { WagmiProvider } from 'wagmi'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { appKit, walletConfig } from './config'

const queryClient = new QueryClient()

/** Wallet context for any sheet that signs (trade, make a call, settle a call): one config, one query client. */
export function WalletProviders({ children }: { readonly children: ReactNode }) {
  if (!appKit) return <p className="error" role="alert">Wallet connection isn't set up on this build yet.</p>
  return (
    <WagmiProvider config={walletConfig}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  )
}
