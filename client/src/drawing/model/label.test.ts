import { describe, expect, it } from 'vitest'
import { fakeTextMeasurer } from '../test/fakeTextMeasurer'
import type { Box } from './geometry'
import {
  boxLabelArea,
  boxLabelEditorLayout,
  LINE_LABEL_GAP,
  layoutBoxLabel,
  layoutLineLabel,
  lineLabelEditorLayout,
  type LabelledBox,
} from './label'

// The fake measurer makes every character half the font size wide.
const measurer = fakeTextMeasurer()
const rect = (width: number, height: number, strokeWidth = 2, fontSize = 24): LabelledBox => ({
  type: 'rectangle',
  x: 0,
  y: 0,
  width,
  height,
  strokeWidth,
  fontSize,
})
const texts = (text: string, shape: LabelledBox) => layoutBoxLabel(text, shape, measurer).lines.map((line) => line.text)

describe('layoutBoxLabel', () => {
  it('should wrap at the space and centre each line and the block in the inset area', () => {
    // Area: inset 8 + 1 → x 9..91 (82 wide), y 9..51 (42 high). At 24px 'hello world' (132) is too
    // wide; 'hello'/'world' (60 each) at 24px need 60 high: too tall. At 16px: 'hello world' = 88 >
    // 82, wrapped 2 × 20 = 40 ≤ 42, each 40 wide → fits.
    const layout = layoutBoxLabel('hello world', rect(100, 60), measurer)

    expect(layout.fontSize).toBe(16)
    expect(layout.lineHeight).toBe(20)
    expect(layout.lines).toEqual([
      { text: 'hello', x: 30, y: 10, width: 40 },
      { text: 'world', x: 30, y: 30, width: 40 },
    ])
  })

  it('should keep the shape font size when the label fits at it, centred', () => {
    const layout = layoutBoxLabel('hi', rect(200, 100, 2, 36), measurer)

    expect(layout).toMatchObject({ fontSize: 36, lineHeight: 45 })
    expect(layout.lines).toEqual([{ text: 'hi', x: 82, y: 27.5, width: 36 }])
  })

  it('should start a new line at every \\n, keeping empty lines', () => {
    expect(texts('a\n\nb', rect(200, 200))).toEqual(['a', '', 'b'])
  })

  it("should lay an ellipse's label out in its inscribed rectangle, inset the same way", () => {
    const area = boxLabelArea({ ...rect(200, 100), type: 'ellipse', x: 10, y: 20 })

    expect(area.x).toBeCloseTo(48.2893, 4)
    expect(area.y).toBeCloseTo(43.6447, 4)
    expect(area.width).toBeCloseTo(123.4214, 4)
    expect(area.height).toBeCloseTo(52.7107, 4)
  })

  describe('a word wider than the area', () => {
    // Area 52 × 82.
    it('should shrink the whole label until the word fits, keeping it whole', () => {
      const layout = layoutBoxLabel('ab abcdefgh', rect(70, 100), measurer)

      expect(layout.fontSize).toBe(13)
      expect(layout.lines.map((line) => line.text)).toEqual(['ab', 'abcdefgh'])
    })

    it('should break it mid-word, as many characters per line as fit, only at 12px', () => {
      const layout = layoutBoxLabel('abcdefghij xy', rect(70, 100), measurer)

      expect(layout.fontSize).toBe(12)
      expect(layout.lines.map((line) => line.text)).toEqual(['abcdefgh', 'ij xy'])
    })
  })

  describe('cut off at 12px', () => {
    it('should keep the lines that fit and end the last with a "…" that fits', () => {
      // Area 82 × 32: two 15px lines of at most 13 characters.
      expect(texts('one two three four five six seven eight', rect(100, 50))).toEqual(['one two three', 'four five si…'])
    })

    it('should wrap a Small (12px) Label at 12px and cut it with "…", never shrinking below the floor (FS-KP5R3 R126)', () => {
      const layout = layoutBoxLabel('one two three four five six seven eight', rect(100, 50, 2, 12), measurer)

      expect(layout.fontSize).toBe(12)
      expect(layout.lines.map((line) => line.text)).toEqual(['one two three', 'four five si…'])
    })

    it('should paint nothing when not even one line fits the height', () => {
      expect(texts('a', rect(100, 30))).toEqual([])
    })

    it('should paint nothing when not even "…" fits the width', () => {
      expect(texts('a', rect(22, 100))).toEqual([])
    })

    it('should paint nothing for a zero-size shape', () => {
      expect(texts('a', rect(0, 0))).toEqual([])
    })
  })

  it('should lay the full text out again when there is room again', () => {
    const text = 'one two three four five six seven eight'
    expect(texts(text, rect(100, 50))).not.toEqual([text])

    expect(texts(text, rect(1000, 100, 2, 36))).toEqual([text])
  })

  describe('never spills outside the label area', () => {
    const labels = {
      word: 'hello',
      sentence: 'the quick brown fox jumps over the lazy dog',
      longWord: 'supercalifragilisticexpialidocious',
      manyLines: Array.from({ length: 40 }, (_, i) => `line ${i}`).join('\n'),
      spaces: '   lots   of   spaces   ',
      emoji: '🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂',
    }
    const sizes = [
      [0, 0],
      [1, 1],
      [20, 20],
      [36, 36],
      [60, 40],
      [18, 300],
      [400, 6],
      [400, 40],
      [2000, 1500],
    ]
    const cases = Object.entries(labels).flatMap(([name, text]) =>
      (['rectangle', 'ellipse'] as const).flatMap((type) =>
        sizes.flatMap(([width, height]) =>
          [16, 24, 36, 10].flatMap((fontSize) =>
            [1, 8].map((strokeWidth) => ({ name, text, shape: { type, x: 5, y: 7, width, height, strokeWidth, fontSize } })),
          ),
        ),
      ),
    )

    it.each(cases)('$name in $shape.type $shape.width×$shape.height at $shape.fontSize px, stroke $shape.strokeWidth', ({ text, shape }) => {
      const area = boxLabelArea(shape)
      const layout = layoutBoxLabel(text, shape, measurer)

      expect(layout.fontSize).toBeLessThanOrEqual(shape.fontSize)
      expect(layout.fontSize).toBeGreaterThanOrEqual(Math.min(12, shape.fontSize))
      for (const line of layout.lines) {
        expect(line.width).toBe(measurer.lineWidth(line.text, layout.fontSize))
        expect(line.x).toBeGreaterThanOrEqual(area.x - 1e-9)
        expect(line.y).toBeGreaterThanOrEqual(area.y - 1e-9)
        expect(line.x + line.width).toBeLessThanOrEqual(area.x + area.width + 1e-9)
        expect(line.y + layout.lineHeight).toBeLessThanOrEqual(area.y + area.height + 1e-9)
      }
    })
  })
})

describe('a Label in its face (FS-KP5R3 R108)', () => {
  it('should wrap and shrink a box Label measured in the box\'s face', () => {
    // Area 102 × 42. 'hello world' on one line is 11 characters: in Plain (0.5 of the size each) it
    // fits at 18px; in Hand (0.4) at 23px; in Fireplace (0.6) one line needs ≤ 15px, so it wraps to
    // two at 16px instead.
    const box = { ...rect(120, 60), label: 'hello world' }
    const sizes = (font?: 'hand' | 'fireplace') => {
      const layout = layoutBoxLabel(box.label, { ...box, font }, measurer)
      return [layout.fontSize, layout.lines.length]
    }

    expect(sizes()).toEqual([18, 1])
    expect(sizes('hand')).toEqual([23, 1])
    expect(sizes('fireplace')).toEqual([16, 2])
    expect(boxLabelEditorLayout(box.label, { ...box, font: 'hand' }, measurer).fontSize).toBe(23)
  })

  it('should measure a line Label in the line\'s face', () => {
    const layout = layoutLineLabel('abcd', { x1: 0, y1: 0, x2: 100, y2: 0, fontSize: 20, font: 'hand' }, measurer)

    expect(layout.lines[0].width).toBe(4 * 20 * 0.4)
  })
})

describe('boxLabelEditorLayout', () => {
  it('should cover exactly the painted block: the area wide, the lines tall, at the fitted size', () => {
    // The same fit as the first layoutBoxLabel case: 16px, two 20px lines centred in 9..51.
    expect(boxLabelEditorLayout('hello world', rect(100, 60), measurer)).toEqual({
      box: { x: 9, y: 10, width: 82, height: 40 },
      fontSize: 16,
      lineHeight: 20,
      scroll: false,
      wrap: true,
    })
  })

  it('should keep one centred line for an empty Label, so the caret sits where the text will', () => {
    expect(boxLabelEditorLayout('', rect(100, 60), measurer)).toMatchObject({
      box: { x: 9, y: 15, width: 82, height: 30 },
      fontSize: 24,
      scroll: false,
    })
  })

  it('should fill the label area at 12px and scroll when the text overflows even there (OQ1)', () => {
    expect(boxLabelEditorLayout('one two three four five six seven eight', rect(100, 50), measurer)).toEqual({
      box: { x: 9, y: 9, width: 82, height: 32 },
      fontSize: 12,
      lineHeight: 15,
      scroll: true,
      wrap: true,
    })
  })

  it('should never reach outside the label area, nor have a negative size', () => {
    for (const shape of [rect(0, 0), rect(30, 30), rect(400, 40), { ...rect(200, 100), type: 'ellipse' as const }]) {
      for (const text of ['a', 'supercalifragilisticexpialidocious', 'a\nb\nc\nd\ne\nf']) {
        const area = boxLabelArea(shape)
        const { box } = boxLabelEditorLayout(text, shape, measurer)
        expect(box.width).toBeGreaterThanOrEqual(0)
        expect(box.height).toBeGreaterThanOrEqual(0)
        expect(box.width).toBeLessThanOrEqual(Math.max(0, area.width))
        expect(box.height).toBeLessThanOrEqual(Math.max(0, area.height))
        expect(box.x).toBeGreaterThanOrEqual(area.x - 1e-9)
        expect(box.y).toBeGreaterThanOrEqual(area.y - 1e-9)
      }
    }
  })
})

describe('layoutLineLabel', () => {
  const line = { x1: 0, y1: 0, x2: 100, y2: 40, fontSize: 16 }

  it('should centre each line on the midpoint, the block vertically, and grow the text box by the 4px gap', () => {
    // Midpoint (50, 20); at 16px (line height 20) 'ab' is 16 wide, 'longer' 48: a 48 × 40 block.
    expect(LINE_LABEL_GAP).toBe(4)
    expect(layoutLineLabel('ab\nlonger', line, measurer)).toEqual({
      fontSize: 16,
      lineHeight: 20,
      lines: [
        { text: 'ab', x: 42, y: 0, width: 16 },
        { text: 'longer', x: 26, y: 20, width: 48 },
      ],
      box: { x: 22, y: -4, width: 56, height: 48 },
    })
  })

  it('should never wrap or shrink, whatever the line length, and lay out on a zero-length line', () => {
    const name = 'a name far longer than its line'
    const zero = { x1: 10, y1: 10, x2: 10, y2: 10, fontSize: 24 }

    const layout = layoutLineLabel(name, zero, measurer)

    // 31 characters at 24px: 372 wide, one 30px line, centred on (10, 10).
    expect(layout.fontSize).toBe(24)
    expect(layout.lines).toEqual([{ text: name, x: -176, y: -5, width: 372 }])
    expect(layout.box).toEqual({ x: -180, y: -9, width: 380, height: 38 })
  })
})

describe('a bent line’s Label', () => {
  // Horizontal, bent 20 down: the curve's middle is (50, 20); the chord's midpoint (50, 0).
  const bent = { x1: 0, y1: 0, x2: 100, y2: 0, bend: 20, fontSize: 16 }
  const centre = ({ x, y, width, height }: Box) => [x + width / 2, y + height / 2]

  it('should be centred on the curve’s middle, unrotated, and the Label editor should open there', () => {
    const layout = layoutLineLabel('ab\nlonger', bent, measurer)
    expect(centre(layout.box)).toEqual([50, 20])
    expect(layout.lines.map(({ y }) => y)).toEqual([0, 20])
    expect(centre(lineLabelEditorLayout('ab\nlonger', bent, measurer).box)).toEqual([50, 20])
  })
})

describe('lineLabelEditorLayout', () => {
  const line = { x1: 0, y1: 0, x2: 100, y2: 40, fontSize: 16 }

  it("should cover the painted text box, centred on the midpoint at the line's size, unwrapped, with 1px each side for the caret", () => {
    // As layoutLineLabel: 'ab\nlonger' is a 48 × 40 block centred on (50, 20), x 26..74, y 0..40.
    expect(lineLabelEditorLayout('ab\nlonger', line, measurer)).toEqual({
      box: { x: 25, y: 0, width: 50, height: 40 },
      fontSize: 16,
      lineHeight: 20,
      scroll: false,
      wrap: false,
    })
  })

  it('should grow about the midpoint as lines are added, and keep one line for an empty Label', () => {
    const centre = ({ box }: { box: Box }) => [box.x + box.width / 2, box.y + box.height / 2]

    expect(lineLabelEditorLayout('', line, measurer).box).toEqual({ x: 49, y: 10, width: 2, height: 20 })
    for (const text of ['ab', 'ab\n', 'ab\nlonger\nthird']) expect(centre(lineLabelEditorLayout(text, line, measurer))).toEqual([50, 20])
    expect(lineLabelEditorLayout('ab\nlonger\nthird', line, measurer).box.height).toBe(60)
  })
})
