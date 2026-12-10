import { vi } from 'vitest'
import type { TextMeasurer } from '../model/text'

/**
 * jsdom has no `measureText`, so tests measure with this: every character is half the font size
 * wide. A spy, so a test can assert what was (or was not) measured.
 */
export function fakeTextMeasurer() {
  const measurer = { lineWidth: vi.fn((line: string, fontSize: number) => line.length * fontSize * 0.5) }
  return measurer satisfies TextMeasurer
}
