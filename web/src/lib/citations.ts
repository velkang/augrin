export type CitationPart = { readonly text: string } | { readonly ref: number }

/** "Rises on an order [1]." → text, citation 1, text. Empty text pieces are dropped. */
export function splitCitations(bullet: string): readonly CitationPart[] {
  return bullet
    .split(/(\[\d{1,2}\])/)
    .filter((piece) => piece !== '')
    .map((piece) => {
      const match = /^\[(\d{1,2})\]$/.exec(piece)
      return match ? { ref: Number(match[1]) } : { text: piece }
    })
}
