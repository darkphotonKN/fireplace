import { vi } from 'vitest'
import type { Font, TextMeasurer } from '../model/text'

/** Each face's character width as a share of the font size: Plain the round half, the others not. */
const CHAR_WIDTH: Readonly<Record<Font, number>> = { plain: 0.5, fireplace: 0.6, hand: 0.4, code: 0.6 }

/**
 * jsdom has no `measureText`, so tests measure with this: every Plain character is half the font
 * size wide, a Fireplace one wider and a Hand one narrower, so a face shows in what is measured.
 * A spy, so a test can assert what was (or was not) measured.
 */
export function fakeTextMeasurer() {
  const measurer = {
    lineWidth: vi.fn((line: string, fontSize: number, font: Font = 'plain') => line.length * fontSize * CHAR_WIDTH[font]),
  }
  return measurer satisfies TextMeasurer
}
