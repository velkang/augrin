/** The terminal view: every stock in one table, filtered, searchable and driven from the keyboard. */
import { companyOf } from './brief'
import type { BoardRow } from './types'

export type Filter = 'all' | 'past' | 'below' | 'above'

export const FILTERS: readonly { readonly id: Filter; readonly label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'past', label: 'Past 1%' },
  { id: 'below', label: 'Below' },
  { id: 'above', label: 'Above' },
]

const live = (r: BoardRow): boolean => r.status === 'ok' && r.gap !== null

const MATCHES: Readonly<Record<Filter, (r: BoardRow) => boolean>> = {
  all: () => true,
  past: (r) => live(r) && r.headline,
  below: (r) => live(r) && (r.gap ?? 0) < 0,
  above: (r) => live(r) && (r.gap ?? 0) > 0,
}

/** Rows for a filter tab and a find query (ticker or company name, any case). */
export function filterRows(rows: readonly BoardRow[], filter: Filter, query: string): readonly BoardRow[] {
  const q = query.trim().toLowerCase()
  const found = (r: BoardRow) => !q || r.ticker.toLowerCase().includes(q) || companyOf(r.ticker).toLowerCase().includes(q)
  return rows.filter((r) => MATCHES[filter](r) && found(r))
}

/** The next selected ticker after moving up (−1) or down (+1); stops at the ends; null when nothing is visible. */
export function moveSelection(visible: readonly string[], current: string | null, delta: 1 | -1): string | null {
  if (visible.length === 0) return null
  const i = current === null ? -1 : visible.indexOf(current)
  if (i === -1) return visible[0]
  return visible[Math.min(visible.length - 1, Math.max(0, i + delta))]
}

export type Shortcut = 'down' | 'up' | 'open' | 'buy' | 'sell' | 'find' | 'clear'

const KEYS: Readonly<Record<string, Shortcut>> = {
  ArrowDown: 'down', j: 'down', ArrowUp: 'up', k: 'up', Enter: 'open', b: 'buy', s: 'sell', '/': 'find',
}

/** The action for a key press. While typing in a field only Escape counts; modified keys never do. */
export function shortcutOf({ key, typing, modified }: { readonly key: string; readonly typing: boolean; readonly modified: boolean }): Shortcut | null {
  if (modified) return null
  if (typing) return key === 'Escape' ? 'clear' : null
  return KEYS[key] ?? KEYS[key.toLowerCase()] ?? null
}
