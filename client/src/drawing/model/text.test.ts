import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_CURRENT_STYLE, DEFAULT_STYLE, type Style } from './style'
import {
  buildText,
  isBlankText,
  measureTextBox,
  newTextStyle,
  resizeText,
  textFont,
  textLines,
  TEXT_FONT_FAMILY,
  TEXT_LINE_HEIGHT,
  TEXT_SIZES,
  type TextMeasurer,
} from './text'

/** One px per character, times font size / 10, so widths are easy to read. */
function fakeMeasurer() {
  const measurer = { lineWidth: vi.fn((line: string, fontSize: number) => (line.length * fontSize) / 10) }
  return measurer satisfies TextMeasurer
}

describe('text tunables', () => {
  it('should name S/M/L as 16/24/36 px, a 1.25 line height and one sans-serif stack', () => {
    expect(TEXT_SIZES).toEqual({ S: 16, M: 24, L: 36 })
    expect(TEXT_LINE_HEIGHT).toBe(1.25)
    expect(TEXT_FONT_FAMILY).toMatch(/sans-serif$/)
  })

  it('should give new text the default stroke and size M from the default style', () => {
    expect(newTextStyle(DEFAULT_CURRENT_STYLE)).toEqual({ stroke: DEFAULT_STYLE.stroke, fontSize: 24 })
  })

  it('should build the canvas font string from the px size and the stack', () => {
    expect(textFont(20)).toBe(`20px ${TEXT_FONT_FAMILY}`)
  })
})

describe('textLines', () => {
  const cases: { text: string; want: string[] }[] = [
    { text: '', want: [''] },
    { text: 'ab', want: ['ab'] },
    { text: 'ab\ncde', want: ['ab', 'cde'] },
    { text: 'ab\n', want: ['ab', ''] },
    { text: '\n\n', want: ['', '', ''] },
  ]
  for (const tc of cases) {
    it(`should split ${JSON.stringify(tc.text)} into ${tc.want.length} line(s)`, () => {
      expect(textLines(tc.text)).toEqual(tc.want)
    })
  }
})

describe('measureTextBox', () => {
  const cases: { name: string; text: string; fontSize: number; want: { width: number; height: number } }[] = [
    { name: 'one line', text: 'abcd', fontSize: 20, want: { width: 8, height: 25 } },
    { name: 'the widest line', text: 'ab\ncde\nf', fontSize: 20, want: { width: 6, height: 75 } },
    { name: 'a trailing newline as a line', text: 'ab\n', fontSize: 24, want: { width: 4.8, height: 60 } },
    { name: 'an off-choice size as stored', text: 'abcde', fontSize: 20, want: { width: 10, height: 25 } },
  ]
  for (const tc of cases) {
    it(`should measure ${tc.name}`, () => {
      const box = measureTextBox(tc.text, tc.fontSize, fakeMeasurer())
      expect(box.width).toBeCloseTo(tc.want.width, 10)
      expect(box.height).toBeCloseTo(tc.want.height, 10)
    })
  }

  it('should measure a huge multi-line paste without overflowing the stack', () => {
    const text = `${'a\n'.repeat(200_000)}abc`
    const measurer = { lineWidth: (line: string, fontSize: number) => line.length * fontSize }

    const box = measureTextBox(text, 20, measurer)

    expect(box.width).toBe(60)
    expect(box.height).toBe(200_001 * 25)
  })

  it('should measure each line at the given font size', () => {
    const measurer = fakeMeasurer()
    measureTextBox('ab\ncde', 36, measurer)
    expect(measurer.lineWidth.mock.calls).toEqual([
      ['ab', 36],
      ['cde', 36],
    ])
  })
})

describe('buildText', () => {
  it('should place the text at the point with the widest measured line and lines × size × 1.25', () => {
    const measurer = fakeMeasurer()

    const shape = buildText({ x: 10, y: 20 }, 'ab\ncde', 24, '#1e1e1e', 't1', measurer)

    expect(shape).toEqual({
      id: 't1',
      type: 'text',
      x: 10,
      y: 20,
      text: 'ab\ncde',
      fontSize: 24,
      width: measurer.lineWidth('cde', 24),
      height: 2 * 24 * 1.25,
      stroke: '#1e1e1e',
    })
  })

  it('should store the string as typed, untrimmed', () => {
    const shape = buildText({ x: 0, y: 0 }, '  hi \n\n', 16, '#ff0000', 't', fakeMeasurer())
    expect(shape.text).toBe('  hi \n\n')
    expect(shape.height).toBe(3 * 16 * 1.25)
  })
})

describe('newTextStyle', () => {
  it('should take the Current stroke as the text colour and the Current font size', () => {
    const current: Style = { stroke: '#e03131', fill: '#ffffff', strokeWidth: 4, fontSize: TEXT_SIZES.L }
    expect(newTextStyle(current)).toEqual({
      stroke: '#e03131',
      fontSize: 36,
    })
  })
})

describe('resizeText', () => {
  const shape = buildText({ x: 10, y: 20 }, 'ab\ncde', 24, '#e03131', 't1', fakeMeasurer())

  const cases: { name: string; fontSize: number; want: { width: number; height: number } }[] = [
    { name: 'L', fontSize: 36, want: { width: 3 * 3.6, height: 2 * 36 * 1.25 } },
    { name: 'S', fontSize: 16, want: { width: 3 * 1.6, height: 2 * 16 * 1.25 } },
    { name: 'an off-choice size', fontSize: 20, want: { width: 6, height: 2 * 20 * 1.25 } },
  ]
  for (const tc of cases) {
    it(`should set fontSize ${tc.name} and re-measure width/height at it, keeping everything else`, () => {
      const next = resizeText(shape, tc.fontSize, fakeMeasurer())

      expect(next).toEqual({ ...shape, fontSize: tc.fontSize, width: expect.any(Number), height: expect.any(Number) })
      expect(next.width).toBeCloseTo(tc.want.width, 10)
      expect(next.height).toBeCloseTo(tc.want.height, 10)
    })
  }

  it('should measure every line at the new size and leave the original untouched', () => {
    const measurer = fakeMeasurer()
    const before = { ...shape }

    resizeText(shape, 36, measurer)

    expect(measurer.lineWidth.mock.calls).toEqual([
      ['ab', 36],
      ['cde', 36],
    ])
    expect(shape).toEqual(before)
  })
})

describe('isBlankText', () => {
  const cases: { text: string; want: boolean }[] = [
    { text: '', want: true },
    { text: '   ', want: true },
    { text: '\n\t \n', want: true },
    { text: 'a', want: false },
    { text: '  a\n', want: false },
  ]
  for (const tc of cases) {
    it(`should call ${JSON.stringify(tc.text)} ${tc.want ? 'blank' : 'not blank'}`, () => {
      expect(isBlankText(tc.text)).toBe(tc.want)
    })
  }
})
