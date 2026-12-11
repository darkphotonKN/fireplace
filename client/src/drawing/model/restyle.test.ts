import type { Tool } from '../editor/editorState'
import { describe, expect, it } from 'vitest'
import { MIXED, rearrow, recorner, restyle, selectionArrowheads, selectionCorners, selectionStyle, selectsOnlyLabelled, toolPanel } from './restyle'
import type { BoxShape, Drawing, LineShape, PenShape, TextShape } from './shape'
import { relabel } from './label'
import { DEFAULT_CURRENT_STYLE, DEFAULT_STYLE } from './style'
import { buildText, TEXT_SIZES } from './text'
import { fakeTextMeasurer } from '../test/fakeTextMeasurer'

const measurer = fakeTextMeasurer()
// Every fixture at 24px, so the boxes, the line and the text share one size.
const rect: BoxShape = { id: 'r', type: 'rectangle', x: 10, y: 20, width: 30, height: 40, ...DEFAULT_STYLE, fontSize: 24 }
const ellipse: BoxShape = { id: 'e', type: 'ellipse', x: 50, y: 60, width: 30, height: 40, ...DEFAULT_STYLE, fontSize: 24 }
const line: LineShape = {
  id: 'l', type: 'line', x1: 0, y1: 0, x2: 50, y2: 0, startArrow: false, endArrow: false, stroke: '#1e1e1e', strokeWidth: 2, fontSize: 24,
}
/** 'hi\nabc' at size L (24px) with the fake measurer: 3 × 12 = 36 wide, 2 × 30 = 60 tall. */
const words: TextShape = buildText({ x: 5, y: 6 }, 'hi\nabc', TEXT_SIZES.L, '#1e1e1e', 'w', fakeTextMeasurer())

describe('restyle font size', () => {
  it('should set a text fontSize to the px number and re-measure its width/height at it', () => {
    const [next] = restyle([words], new Set(['w']), { fontSize: TEXT_SIZES.XL }, measurer)

    expect(next).toEqual({ ...words, fontSize: 36, width: 3 * 18, height: 2 * 36 * 1.25 })
  })

  it('should re-measure with the given measurer at the new size', () => {
    const spy = fakeTextMeasurer()

    restyle([words], new Set(['w']), { fontSize: TEXT_SIZES.M }, spy)

    expect(spy.lineWidth.mock.calls).toEqual([
      ['hi', 16, 'plain'],
      ['abc', 16, 'plain'],
    ])
  })

  it('should set stroke and font size together on a text in one change', () => {
    const [next] = restyle([words], new Set(['w']), { stroke: '#e03131', fontSize: TEXT_SIZES.XL }, measurer)

    expect(next).toMatchObject({ stroke: '#e03131', fontSize: 36, width: 54, height: 90 })
  })

  it('should set the font size of a box, an ellipse and a line, changing nothing else on them', () => {
    const shapes = [rect, ellipse, line, words]

    const next = restyle(shapes, new Set(['r', 'e', 'l', 'w']), { fontSize: TEXT_SIZES.XL }, measurer)

    expect(next).toEqual([
      { ...rect, fontSize: 36 },
      { ...ellipse, fontSize: 36 },
      { ...line, fontSize: 36 },
      { ...words, fontSize: 36, width: 3 * 18, height: 2 * 36 * 1.25 },
    ])
  })

  it('should return the same list, measuring nothing, when the text already has the size', () => {
    const spy = fakeTextMeasurer()
    const shapes = [words]

    expect(restyle(shapes, new Set(['w']), { fontSize: TEXT_SIZES.L }, spy)).toBe(shapes)
    expect(spy.lineWidth).not.toHaveBeenCalled()
  })

  it('should return the same list when the selected boxes and lines already have the size', () => {
    const shapes = [rect, line, words]

    expect(restyle(shapes, new Set(['r', 'l']), { fontSize: TEXT_SIZES.L }, measurer)).toBe(shapes)
  })

  it('should resize an off-choice loaded size to the pick', () => {
    const loaded: TextShape = { ...words, fontSize: 20 }

    expect(restyle([loaded], new Set(['w']), { fontSize: TEXT_SIZES.L }, measurer)).toEqual([words])
  })
})

describe('restyle', () => {
  const changes: { name: string; pick: Parameters<typeof restyle>[2]; want: BoxShape }[] = [
    { name: 'sets the fill', pick: { fill: '#2f9e44' }, want: { ...rect, fill: '#2f9e44' } },
    { name: 'clears the fill to none', pick: { fill: null }, want: rect },
    { name: 'sets the stroke', pick: { stroke: '#e03131' }, want: { ...rect, stroke: '#e03131' } },
    { name: 'sets the stroke width', pick: { strokeWidth: 4 }, want: { ...rect, strokeWidth: 4 } },
  ]

  it.each(changes)('$name on the selected shape only, keeping the list order', ({ pick, want }) => {
    const filled = { ...rect, fill: '#1971c2' }
    const start = pick.fill === null ? [filled, ellipse] : [rect, ellipse]

    expect(restyle(start, new Set(['r']), pick, measurer)).toEqual([want, ellipse])
  })

  it('should leave the other shapes as the same objects', () => {
    const next = restyle([rect, ellipse], new Set(['r']), { stroke: '#e03131' }, measurer)

    expect(next[1]).toBe(ellipse)
  })

  const unchanged: { name: string; shapes: Drawing; ids: string[]; pick: Parameters<typeof restyle>[2] }[] = [
    { name: 'the shape already has the picked value', shapes: [rect], ids: ['r'], pick: { strokeWidth: 1 } },
    { name: 'the shape already has no fill', shapes: [rect], ids: ['r'], pick: { fill: null } },
    {
      name: 'the stored colour differs only in case (colours are kept as given)',
      shapes: [{ ...rect, stroke: '#E03131' }],
      ids: ['r'],
      pick: { stroke: '#e03131' },
    },
    { name: 'no id is given', shapes: [rect], ids: [], pick: { stroke: '#e03131' } },
    { name: 'the id is stale', shapes: [rect], ids: ['gone'], pick: { stroke: '#e03131' } },
    { name: 'the shape lacks the property (a line has no fill)', shapes: [line], ids: ['l'], pick: { fill: '#2f9e44' } },
  ]

  it.each(unchanged)('should return the same list when $name (no save)', ({ shapes, ids, pick }) => {
    expect(restyle(shapes, new Set(ids), pick, measurer)).toBe(shapes)
  })

  it('should never give a line a fill field', () => {
    const [next] = restyle([line], new Set(['l']), { fill: '#2f9e44', stroke: '#e03131' }, measurer)

    expect(next).toEqual({ ...line, stroke: '#e03131' })
    expect(next).not.toHaveProperty('fill')
  })

  it('should restyle every selected shape in one list', () => {
    expect(restyle([rect, ellipse], new Set(['r', 'e']), { strokeWidth: 4 }, measurer)).toEqual([
      { ...rect, strokeWidth: 4 },
      { ...ellipse, strokeWidth: 4 },
    ])
  })
})

describe('selectionStyle', () => {
  const text: TextShape = { id: 't', type: 'text', x: 0, y: 0, text: 'hi', fontSize: 24, width: 24, height: 30, stroke: '#e03131' }
  const styled: BoxShape = { ...rect, stroke: '#e03131', fill: '#2f9e44', strokeWidth: 4 }

  it("should show a lone selected rectangle's own values, its font size included", () => {
    expect(selectionStyle([ellipse, styled], new Set(['r']))).toEqual({ stroke: '#e03131', fill: '#2f9e44', strokeWidth: 4, fontSize: 24, font: 'plain' })
  })

  it('should show an off-palette value as stored, so the panel finds no matching choice', () => {
    expect(selectionStyle([{ ...rect, stroke: '#123456', strokeWidth: 3, fontSize: 20 }], new Set(['r']))).toEqual({
      stroke: '#123456',
      fill: null,
      strokeWidth: 3,
      fontSize: 20,
      font: 'plain',
    })
  })

  it('should be null when nothing is selected or every id is stale (the panel shows the Current style)', () => {
    expect(selectionStyle([rect], new Set())).toBeNull()
    expect(selectionStyle([rect], new Set(['gone']))).toBeNull()
  })

  it('should leave out the properties no selected shape has', () => {
    expect(selectionStyle([line], new Set(['l']))).toEqual({ stroke: '#1e1e1e', strokeWidth: 2, fontSize: 24, font: 'plain' })
    expect(selectionStyle([text], new Set(['t']))).toEqual({ stroke: '#e03131', fontSize: 24, font: 'plain' })
  })

  it('should show a text fontSize as stored and MIXED when selected texts differ', () => {
    const big: TextShape = { ...text, id: 'b', fontSize: 36 }

    expect(selectionStyle([{ ...text, fontSize: 20 }], new Set(['t']))?.fontSize).toBe(20)
    expect(selectionStyle([text, big], new Set(['t', 'b']))?.fontSize).toBe(MIXED)
    expect(selectionStyle([rect, text], new Set(['r', 't']))).toEqual({ stroke: MIXED, fill: null, strokeWidth: 1, fontSize: 24, font: 'plain' })
  })

  it('should mark the font size MIXED across a box, a line and a text with differing sizes', () => {
    const shapes = [{ ...rect, fontSize: 16 }, line, { ...text, fontSize: 36 }]

    expect(selectionStyle(shapes, new Set(['r', 'l', 't']))?.fontSize).toBe(MIXED)
    expect(selectionStyle(shapes, new Set(['l']))?.fontSize).toBe(24)
  })

  it('should mark a property MIXED when the selected shapes that have it differ', () => {
    expect(selectionStyle([styled, line], new Set(['r', 'l']))).toEqual({ stroke: MIXED, fill: '#2f9e44', strokeWidth: MIXED, fontSize: 24, font: 'plain' })
  })

  it('should treat colours differing only in case as shared', () => {
    const upper: BoxShape = { ...styled, id: 'u', stroke: '#E03131' }

    expect(selectionStyle([styled, upper], new Set(['r', 'u']))?.stroke).toBe('#e03131')
  })
})

describe('Pen strokes and the Style panel (FS-KP5R3 R186, R194)', () => {
  const stroke: PenShape = { id: 'p', type: 'pen', points: [0, 0, 10, 10], stroke: '#2B211C', strokeWidth: 1 }

  it('should show only Stroke and Width for a Selection of only strokes', () => {
    expect(selectionStyle([stroke, { ...stroke, id: 'q', strokeWidth: 4 }], new Set(['p', 'q']))).toEqual({ stroke: '#2B211C', strokeWidth: MIXED })
  })

  it('should show the union of groups for strokes selected with a box', () => {
    expect(Object.keys(selectionStyle([stroke, rect], new Set(['p', 'r']))!).sort()).toEqual(['fill', 'font', 'fontSize', 'stroke', 'strokeWidth'])
  })

  it('should restyle a stroke by a Stroke or Width pick, and leave it alone for a Fill, Font size or Font pick', () => {
    const picks = { stroke: '#E07A5F', strokeWidth: 4, fill: '#F2A98A', fontSize: 36, font: 'hand' as const }

    expect(restyle([stroke], new Set(['p']), picks, measurer)).toEqual([{ ...stroke, stroke: '#E07A5F', strokeWidth: 4 }])
    const untouched = [stroke]
    expect(restyle(untouched, new Set(['p']), { fill: '#F2A98A', fontSize: 36, font: 'hand' }, measurer)).toBe(untouched)
  })
})

describe('toolPanel: the Style panel with nothing selected (FS-KP5R3 R186)', () => {
  it('should show only the Current Stroke and Width under Pen, and hide Arrowheads and Corners', () => {
    expect(toolPanel('pen', DEFAULT_CURRENT_STYLE, 'both', 'sharp')).toEqual({
      style: { stroke: DEFAULT_CURRENT_STYLE.stroke, strokeWidth: 1 },
      arrowheads: undefined,
      corners: undefined,
    })
  })

  it.each<Tool>(['select', 'rectangle', 'ellipse', 'line', 'arrow', 'text'])('should show the whole Current style, heads and corners under %s', (tool) => {
    expect(toolPanel(tool, DEFAULT_CURRENT_STYLE, 'both', 'sharp')).toEqual({ style: DEFAULT_CURRENT_STYLE, arrowheads: 'both', corners: 'sharp' })
  })
})

describe('restyle font (FS-KP5R3 R104, R106, R108)', () => {
  it('should set the face of a text, a box and a line, re-measuring only the text, in one list', () => {
    const next = restyle([rect, line, words], new Set(['r', 'l', 'w']), { font: 'hand' }, measurer)

    expect(next).toEqual([
      { ...rect, font: 'hand' },
      { ...line, font: 'hand' },
      // 'abc' at 24 px in Hand with the fake measurer: 3 × 24 × 0.4.
      { ...words, font: 'hand', width: 3 * 24 * 0.4 },
    ])
  })

  it('should store Plain as no font key, re-measuring a text back in Plain', () => {
    const hand = restyle([rect, words], new Set(['r', 'w']), { font: 'hand' }, measurer)

    const next = restyle(hand, new Set(['r', 'w']), { font: 'plain' }, measurer)

    expect(next).toEqual([rect, words])
    expect(next[0]).not.toHaveProperty('font')
  })

  it('should return the same list when every selected shape already has the face, Plain included', () => {
    const shapes = [rect, words]

    expect(restyle(shapes, new Set(['r', 'w']), { font: 'plain' }, measurer)).toBe(shapes)
  })
})

describe('selectionStyle font', () => {
  it('should show each shape\'s face, Plain where it stores none, and MIXED when they differ', () => {
    const hand: BoxShape = { ...rect, font: 'hand' }

    expect(selectionStyle([hand], new Set(['r']))?.font).toBe('hand')
    expect(selectionStyle([words], new Set(['w']))?.font).toBe('plain')
    expect(selectionStyle([hand, words], new Set(['r', 'w']))?.font).toBe(MIXED)
    expect(selectionStyle([{ ...line, font: 'hand' }, hand], new Set(['l', 'r']))?.font).toBe('hand')
  })
})

describe('selectsOnlyLabelled', () => {
  const pen: PenShape = { id: 'p', type: 'pen', points: [0, 0, 10, 10], stroke: '#2B211C', strokeWidth: 1 }
  const shapes: Drawing = [rect, ellipse, line, words, pen]
  it.each<[string, string[], boolean]>([
    ['only a Pen stroke', ['p'], false],
    ['a Pen stroke and a box', ['p', 'r'], true],
    ['a Pen stroke and a text', ['p', 'w'], false],
    ['a rectangle', ['r'], true],
    ['an ellipse and a line', ['e', 'l'], true],
    ['a text', ['w'], false],
    ['a box and a text', ['r', 'w'], false],
    ['nothing', [], false],
    ['only a stale id', ['gone'], false],
    ['a box and a stale id', ['r', 'gone'], true],
  ])('should read %s as %s', (_, ids, want) => {
    expect(selectsOnlyLabelled(shapes, new Set(ids))).toBe(want)
  })
})

describe('rearrow', () => {
  const headless = { ...line, id: 'n' }
  const endOnly: LineShape = { ...line, id: 'e1', endArrow: true }
  const startOnly: LineShape = { ...line, id: 's1', startArrow: true }
  const both: LineShape = { ...line, id: 'b2', startArrow: true, endArrow: true }

  it.each<[string, LineShape, Parameters<typeof rearrow>[2], Pick<LineShape, 'startArrow' | 'endArrow'>]>([
    ['None clears both heads', both, 'none', { startArrow: false, endArrow: false }],
    ['Both sets both heads', headless, 'both', { startArrow: true, endArrow: true }],
    ['Both gives a start-only line its end head', startOnly, 'both', { startArrow: true, endArrow: true }],
    ['One end gives a headless line an end head', headless, 'one', { startArrow: false, endArrow: true }],
    ['One end takes the start head off a two-headed line', both, 'one', { startArrow: false, endArrow: true }],
  ])('%s', (_, shape, choice, want) => {
    expect(rearrow([shape], new Set([shape.id]), choice)).toEqual([{ ...shape, ...want }])
  })

  it.each<[string, Drawing, string[], Parameters<typeof rearrow>[2]]>([
    ['One end on a start-only line (a pick never moves a head)', [startOnly], ['s1'], 'one'],
    ['One end on an end-only line', [endOnly], ['e1'], 'one'],
    ['None on a headless line', [headless], ['n'], 'none'],
    ['a pick on a selection with no line', [rect, words], ['r', 'w'], 'both'],
    ['a stale id', [headless], ['gone'], 'both'],
  ])('should return the same list for %s (no step, no save)', (_, shapes, ids, choice) => {
    expect(rearrow(shapes, new Set(ids), choice)).toBe(shapes)
  })

  it('should change every selected line in one list, leaving boxes and unselected lines as the same objects', () => {
    const shapes: Drawing = [endOnly, rect, both, startOnly, headless]

    const next = rearrow(shapes, new Set(['e1', 'r', 'b2', 's1']), 'none')

    expect(next).toEqual([
      { ...endOnly, endArrow: false },
      rect,
      { ...both, startArrow: false, endArrow: false },
      { ...startOnly, startArrow: false },
      headless,
    ])
    expect(next[1]).toBe(rect)
    expect(next[4]).toBe(headless)
  })
})

describe('selectionArrowheads', () => {
  const shapes: Drawing = [
    rect,
    words,
    { ...line, id: 'none' },
    { ...line, id: 'end', endArrow: true },
    { ...line, id: 'start', startArrow: true },
    { ...line, id: 'both', startArrow: true, endArrow: true },
  ]

  it.each<[string, string[], ReturnType<typeof selectionArrowheads>]>([
    ['a headless line as None', ['none'], 'none'],
    ['an end-only line as One end', ['end'], 'one'],
    ['a start-only line as One end', ['start'], 'one'],
    ['an end-only and a start-only line together as One end', ['end', 'start'], 'one'],
    ['a two-headed line as Both', ['both'], 'both'],
    ['a headless and a two-headed line as MIXED', ['none', 'both'], MIXED],
    ['only the lines, beside a box and a text', ['r', 'w', 'both'], 'both'],
    ['boxes and text alone as hidden (undefined)', ['r', 'w'], undefined],
    ['nothing selected as null (the Current arrowheads)', [], null],
    ['only stale ids as null', ['gone'], null],
  ])('should read %s', (_, ids, want) => {
    expect(selectionArrowheads(shapes, new Set(ids))).toBe(want)
  })
})

describe('recorner (FS-KP5R3 R133)', () => {
  const sharp: BoxShape = { ...rect, id: 's', corners: 'sharp' }
  const round: BoxShape = { ...rect, id: 'o' }
  const rounder: BoxShape = { ...rect, id: 'u', corners: 'rounder' }

  it.each<[string, BoxShape, Parameters<typeof recorner>[2], BoxShape]>([
    ['Rounder rounds a Sharp rectangle', sharp, 'rounder', { ...sharp, corners: 'rounder' }],
    ['Sharp sets a Round rectangle Sharp', round, 'sharp', { ...round, corners: 'sharp' }],
    ['Round on a Rounder rectangle stores no key', rounder, 'round', { ...rect, id: 'u' }],
  ])('%s', (_, shape, choice, want) => {
    // toStrictEqual, so a `corners: undefined` left behind fails.
    expect(recorner([shape], new Set([shape.id]), choice)).toStrictEqual([want])
  })

  it('should change every selected rectangle in one list, leaving the ellipse, a line, a text and unselected rectangles as the same objects', () => {
    const shapes: Drawing = [sharp, ellipse, round, line, words, rounder]

    const next = recorner(shapes, new Set(['s', 'e', 'o', 'l', 'w']), 'rounder')

    expect(next).toEqual([{ ...sharp, corners: 'rounder' }, ellipse, { ...round, corners: 'rounder' }, line, words, rounder])
    for (const i of [1, 3, 4, 5]) expect(next[i]).toBe(shapes[i])
  })

  it.each<[string, Drawing, string[], Parameters<typeof recorner>[2]]>([
    ['Round on Round rectangles', [round, { ...round, id: 'o2' }], ['o', 'o2'], 'round'],
    ['Sharp on a Sharp rectangle', [sharp], ['s'], 'sharp'],
    ['a pick on a selection with no rectangle', [ellipse, line, words], ['e', 'l', 'w'], 'sharp'],
    ['a stale id', [round], ['gone'], 'sharp'],
  ])('should return the same list for %s (no step, no save)', (_, shapes, ids, choice) => {
    expect(recorner(shapes, new Set(ids), choice)).toBe(shapes)
  })
})

describe('selectionCorners (FS-KP5R3 R132)', () => {
  const shapes: Drawing = [
    { ...rect, id: 'round' },
    { ...rect, id: 'round2' },
    { ...rect, id: 'sharp', corners: 'sharp' },
    { ...rect, id: 'rounder', corners: 'rounder' },
    ellipse,
    line,
    words,
  ]

  it.each<[string, string[], ReturnType<typeof selectionCorners>]>([
    ['a rectangle with no corners as Round', ['round'], 'round'],
    ['a Sharp rectangle as Sharp', ['sharp'], 'sharp'],
    ['two Round rectangles as Round', ['round', 'round2'], 'round'],
    ['a Sharp and a Round rectangle as MIXED', ['sharp', 'round'], MIXED],
    ['only the rectangles, beside an ellipse, a line and a text', ['rounder', 'e', 'l', 'w'], 'rounder'],
    ['ellipses, lines and text alone as hidden (undefined)', ['e', 'l', 'w'], undefined],
    ['nothing selected as null (the Current corners)', [], null],
    ['only stale ids as null', ['gone'], null],
  ])('should read %s', (_, ids, want) => {
    expect(selectionCorners(shapes, new Set(ids))).toBe(want)
  })
})

describe('picks keep a line’s binds (FS-KP5R3 R181)', () => {
  const bound: LineShape = { ...line, bend: 12, startBind: 'r', endBind: 'e' }
  const ids = new Set(['l'])

  it('should keep both binds through a style, an arrowheads and a Label pick', () => {
    const binds = { startBind: 'r', endBind: 'e', bend: 12 }

    expect(restyle([rect, ellipse, bound], ids, { stroke: '#e03131', strokeWidth: 4, fontSize: 16 }, measurer)[2]).toMatchObject(binds)
    expect(rearrow([rect, ellipse, bound], ids, 'both')[2]).toMatchObject(binds)
    expect(relabel(bound, 'go')).toMatchObject({ ...binds, label: 'go' })
  })
})

