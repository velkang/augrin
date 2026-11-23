import { formatGap } from '../lib/format'

export function GapPill({ gap, large = false }: { readonly gap: number | null; readonly large?: boolean }) {
  const { text, tone } = formatGap(gap)
  return <span className={`pill pill-${tone}${large ? ' pill-large' : ''}`}>{text}</span>
}
