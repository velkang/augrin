import { describe, expect, it } from 'vitest'
import { splitCitations } from '../src/lib/citations'

describe('splitCitations', () => {
  it('splits a bullet into text and citation numbers', () => {
    expect(splitCitations('A big order lifts it [1]. Chips fell [2][3].')).toEqual([
      { text: 'A big order lifts it ' }, { ref: 1 }, { text: '. Chips fell ' }, { ref: 2 }, { ref: 3 }, { text: '.' },
    ])
  })
  it('leaves plain text and odd brackets alone', () => {
    expect(splitCitations('No citations here [a].')).toEqual([{ text: 'No citations here [a].' }])
    expect(splitCitations('')).toEqual([])
  })
})
