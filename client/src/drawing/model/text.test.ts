import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_CURRENT_STYLE, DEFAULT_STYLE, type Style } from './style'
import {
  buildText,
  isBlankText,
  measureTextBox,
  newTextStyle,
  PLAIN_FAMILIES,
  resizeText,
  faceSize,
  textFont,
  textLines,
  TEXT_FONT_FAMILY,
  TEXT_LINE_HEIGHT,
  TEXT_SIZES,
  type Font,
  type TextMeasurer,
} from './text'

/** One px per character, times font size / 10, so widths are easy to read; Hand is twice as wide. */
function fakeMeasurer() {
  const measurer = {
    lineWidth: vi.fn((line: string, fontSize: number, font: Font) => ((font === 'hand' ? 2 : 1) * line.length * fontSize) / 10),
  }
  return measurer satisfies TextMeasurer
}

describe('text tunables', () => {
  it('should name S/M/L/XL as 12/16/24/36 px, a 1.25 line height and one sans-serif stack', () => {
    expect(TEXT_SIZES).toEqual({ S: 12, M: 16, L: 24, XL: 36 })
    expect(TEXT_LINE_HEIGHT).toBe(1.25)
    expect(TEXT_FONT_FAMILY).toMatch(/sans-serif$/)
  })

  it('should give new text the default stroke and size M from the default style, in Plain (no font key)', () => {
    expect(newTextStyle(DEFAULT_CURRENT_STYLE)).toEqual({ stroke: DEFAULT_STYLE.stroke, fontSize: 16 })
  })

  it('should build the canvas font string from the px size and the face\'s family', () => {
    const families = { fireplace: "'Lora', serif", plain: TEXT_FONT_FAMILY, hand: "'Caveat', cursive", code: "'JetBrains Mono', monospace" }

    expect(textFont(20, 'plain', PLAIN_FAMILIES)).toBe(`20px ${TEXT_FONT_FAMILY}`)
    expect(textFont(20, 'fireplace', families)).toBe("20px 'Lora', serif")
    expect(textFont(20, 'code', families)).toBe("20px 'JetBrains Mono', monospace")
  })

  it('should paint Hand a step larger than its stored px at every size, and every other face at its px', () => {
    const families = { ...PLAIN_FAMILIES, hand: "'Caveat', cursive" }

    expect(Object.values(TEXT_SIZES).map((px) => textFont(px, 'hand', families))).toEqual([
      "14.4px 'Caveat', cursive",
      "19.2px 'Caveat', cursive",
      "28.8px 'Caveat', cursive",
      "43.2px 'Caveat', cursive",
    ])
    expect(faceSize(24, 'fireplace')).toBe(24)
    expect(faceSize(24, 'plain')).toBe(24)
    expect(faceSize(24, 'code')).toBe(24)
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

  it('should measure each line at the given font size, in Plain when no face is given', () => {
    const measurer = fakeMeasurer()
    measureTextBox('ab\ncde', 36, measurer)
    expect(measurer.lineWidth.mock.calls).toEqual([
      ['ab', 36, 'plain'],
      ['cde', 36, 'plain'],
    ])
  })

  it('should measure in the given face, the height the same in every face', () => {
    const plain = measureTextBox('abcd', 20, fakeMeasurer())
    const hand = measureTextBox('abcd', 20, fakeMeasurer(), 'hand')

    expect(hand.width).toBeCloseTo(2 * plain.width, 10)
    expect(hand.height).toBe(plain.height)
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
      width: measurer.lineWidth('cde', 24, 'plain'),
      height: 2 * 24 * 1.25,
      stroke: '#1e1e1e',
    })
  })

  it('should store a Fireplace or Hand face and measure in it, and store none for Plain', () => {
    const hand = buildText({ x: 0, y: 0 }, 'abc', 20, '#1e1e1e', 't', fakeMeasurer(), 'hand')
    const plain = buildText({ x: 0, y: 0 }, 'abc', 20, '#1e1e1e', 't', fakeMeasurer(), 'plain')

    expect(hand.font).toBe('hand')
    expect(hand.width).toBeCloseTo(12, 10)
    expect(plain).not.toHaveProperty('font')
    expect(plain.width).toBeCloseTo(6, 10)
  })

  it('should store the string as typed, untrimmed', () => {
    const shape = buildText({ x: 0, y: 0 }, '  hi \n\n', 16, '#ff0000', 't', fakeMeasurer())
    expect(shape.text).toBe('  hi \n\n')
    expect(shape.height).toBe(3 * 16 * 1.25)
  })
})

describe('newTextStyle', () => {
  it('should take the Current stroke as the text colour, the Current font size and the Current font', () => {
    const current: Style = { stroke: '#e03131', fill: '#ffffff', strokeWidth: 4, fontSize: TEXT_SIZES.XL, font: 'hand' }
    expect(newTextStyle(current)).toEqual({
      stroke: '#e03131',
      fontSize: 36,
      font: 'hand',
    })
  })
})

describe('resizeText', () => {
  const shape = buildText({ x: 10, y: 20 }, 'ab\ncde', 24, '#e03131', 't1', fakeMeasurer())

  const cases: { name: string; fontSize: number; want: { width: number; height: number } }[] = [
    { name: 'XL', fontSize: 36, want: { width: 3 * 3.6, height: 2 * 36 * 1.25 } },
    { name: 'M', fontSize: 16, want: { width: 3 * 1.6, height: 2 * 16 * 1.25 } },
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
      ['ab', 36, 'plain'],
      ['cde', 36, 'plain'],
    ])
    expect(shape).toEqual(before)
  })

  it('should re-measure a text in its own face', () => {
    const hand = buildText({ x: 0, y: 0 }, 'abc', 20, '#1e1e1e', 't', fakeMeasurer(), 'hand')

    expect(resizeText(hand, 30, fakeMeasurer()).width).toBeCloseTo(18, 10)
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
