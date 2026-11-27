import { useEffect, useState } from 'react'
import { CardView } from '../components/cards/CardViews'
import { getJson } from '../lib/api'
import type { CardData } from '../lib/types'

/**
 * A share card at exactly 1200×630, for Browser Run to screenshot. `data-card-ready` appears only once the card's
 * frozen data and the fonts have loaded, so the screenshot never catches a half-drawn card.
 */
export function CardPage({ id }: { readonly id: string }) {
  const [card, setCard] = useState<CardData | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getJson<CardData>(`/api/cards/${encodeURIComponent(id)}`, controller.signal)
      .then(async (data) => {
        setCard(data)
        await document.fonts.ready
        setReady(true)
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'No such card')
      })
    return () => controller.abort()
  }, [id])

  if (error) return <p className="error" role="alert">{error}</p>
  if (!card) return null
  return (
    <div className="card-stage" data-card-ready={ready ? 'true' : undefined}>
      <CardView card={card} />
    </div>
  )
}
