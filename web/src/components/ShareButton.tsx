import { useState } from 'react'
import { postJson } from '../lib/api'
import { xIntentUrl } from '../lib/share'
import type { CardLinks } from '../lib/types'

export type ShareRequest = { readonly kind: 'brief' } | { readonly kind: 'stock'; readonly ticker: string } | { readonly kind: 'call'; readonly callId: number }

type State =
  | { readonly kind: 'idle' }
  | { readonly kind: 'making' }
  | { readonly kind: 'ready'; readonly links: CardLinks; readonly copied: boolean }
  | { readonly kind: 'error'; readonly message: string }

/** "Share": makes a card of this moment, then offers Post on X, Copy link, and the image itself. */
export function ShareButton({ request, text, label = 'Share' }: { readonly request: ShareRequest; readonly text: string; readonly label?: string }) {
  const [state, setState] = useState<State>({ kind: 'idle' })

  const make = async () => {
    setState({ kind: 'making' })
    try {
      setState({ kind: 'ready', links: await postJson<CardLinks>('/api/cards', request), copied: false })
    } catch (error) {
      setState({ kind: 'error', message: error instanceof Error ? error.message : 'Could not make the card' })
    }
  }

  const copy = async (links: CardLinks) => {
    try {
      await navigator.clipboard.writeText(links.shareUrl)
      setState({ kind: 'ready', links, copied: true })
    } catch {
      setState({ kind: 'error', message: `Copy this link: ${links.shareUrl}` })
    }
  }

  if (state.kind !== 'ready') {
    return (
      <span className="share">
        <button type="button" className="share-button" onClick={() => void make()} disabled={state.kind === 'making'}>
          {state.kind === 'making' ? 'Making the card…' : label}
        </button>
        {state.kind === 'error' && <span className="share-error" role="alert">{state.message}</span>}
      </span>
    )
  }
  const { links, copied } = state
  return (
    <span className="share share-open" role="group" aria-label="Share">
      <a className="share-button share-x" href={xIntentUrl(text, links.shareUrl)} target="_blank" rel="noreferrer">
        Post on X
      </a>
      <button type="button" className="share-button" onClick={() => void copy(links)}>
        {copied ? 'Link copied' : 'Copy link'}
      </button>
      <a className="share-link" href={links.imageUrl} target="_blank" rel="noreferrer">
        See the image
      </a>
    </span>
  )
}
