import { describe, expect, it } from 'vitest'
import { MIXED, restyle, selectionStyle, selectsOnlyLabelled } from './restyle'
import type { BoxShape, Drawing, LineShape, TextShape } from './shape'
import { DEFAULT_STYLE } from './style'
import { buildText, TEXT_SIZES } from './text'
import { fakeTextMeasurer } from '../test/fakeTextMeasurer'

const measurer = fakeTextMeasurer()
const rect: BoxShape = { id: 'r', type: 'rectangle', x: 10, y: 20, width: 30, height: 40, ...DEFAULT_STYLE }
const ellipse: BoxShape = { id: 'e', type: 'ellipse', x: 50, y: 60, width: 30, height: 40, ...DEFAULT_STYLE }
const line: LineShape = {
  id: 'l', type: 'line', x1: 0, y1: 0, x2: 50, y2: 0, startArrow: false, endArrow: false, stroke: '#1e1e1e', strokeWidth: 2, fontSize: 24,
}
/** 'hi\nabc' at size M with the fake measurer: 3 × 12 = 36 wide, 2 × 30 = 60 tall. */
const words: TextShape = buildText({ x: 5, y: 6 }, 'hi\nabc', TEXT_SIZES.M, '#1e1e1e', 'w', fakeTextMeasurer())

describe('restyle font size', () => {
  it('should set a text fontSize to the px number and re-measure its width/height at it', () => {
    const [next] = restyle([words], new Set(['w']), { fontSize: TEXT_SIZES.L }, measurer)

    expect(next).toEqual({ ...words, fontSize: 36, width: 3 * 18, height: 2 * 36 * 1.25 })
  })

  it('should re-measure with the given measurer at the new size', () => {
    const spy = fakeTextMeasurer()

    restyle([words], new Set(['w']), { fontSize: TEXT_SIZES.S }, spy)

    expect(spy.lineWidth.mock.calls).toEqual([
      ['hi', 16],
      ['abc', 16],
    ])
  })

  it('should set stroke and font size together on a text in one change', () => {
    const [next] = restyle([words], new Set(['w']), { stroke: '#e03131', fontSize: TEXT_SIZES.L }, measurer)

    expect(next).toMatchObject({ stroke: '#e03131', fontSize: 36, width: 54, height: 90 })
  })

  it('should set the font size of a box, an ellipse and a line, changing nothing else on them', () => {
    const shapes = [rect, ellipse, line, words]

    const next = restyle(shapes, new Set(['r', 'e', 'l', 'w']), { fontSize: TEXT_SIZES.L }, measurer)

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

    expect(restyle(shapes, new Set(['w']), { fontSize: TEXT_SIZES.M }, spy)).toBe(shapes)
    expect(spy.lineWidth).not.toHaveBeenCalled()
  })

  it('should return the same list when the selected boxes and lines already have the size', () => {
    const shapes = [rect, line, words]

    expect(restyle(shapes, new Set(['r', 'l']), { fontSize: TEXT_SIZES.M }, measurer)).toBe(shapes)
  })

  it('should resize an off-choice loaded size to the pick', () => {
    const loaded: TextShape = { ...words, fontSize: 20 }

    expect(restyle([loaded], new Set(['w']), { fontSize: TEXT_SIZES.M }, measurer)).toEqual([words])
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
    { name: 'the shape already has the picked value', shapes: [rect], ids: ['r'], pick: { strokeWidth: 2 } },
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
    expect(restyle([rect, ellipse], new Set(['r', 'e']), { strokeWidth: 1 }, measurer)).toEqual([
      { ...rect, strokeWidth: 1 },
      { ...ellipse, strokeWidth: 1 },
    ])
  })
})

describe('selectionStyle', () => {
  const text: TextShape = { id: 't', type: 'text', x: 0, y: 0, text: 'hi', fontSize: 24, width: 24, height: 30, stroke: '#e03131' }
  const styled: BoxShape = { ...rect, stroke: '#e03131', fill: '#2f9e44', strokeWidth: 4 }

  it("should show a lone selected rectangle's own values, its font size included", () => {
    expect(selectionStyle([ellipse, styled], new Set(['r']))).toEqual({ stroke: '#e03131', fill: '#2f9e44', strokeWidth: 4, fontSize: 24 })
  })

  it('should show an off-palette value as stored, so the panel finds no matching choice', () => {
    expect(selectionStyle([{ ...rect, stroke: '#123456', strokeWidth: 3, fontSize: 20 }], new Set(['r']))).toEqual({
      stroke: '#123456',
      fill: null,
      strokeWidth: 3,
      fontSize: 20,
    })
  })

  it('should be null when nothing is selected or every id is stale (the panel shows the Current style)', () => {
    expect(selectionStyle([rect], new Set())).toBeNull()
    expect(selectionStyle([rect], new Set(['gone']))).toBeNull()
  })

  it('should leave out the properties no selected shape has', () => {
    expect(selectionStyle([line], new Set(['l']))).toEqual({ stroke: '#1e1e1e', strokeWidth: 2, fontSize: 24 })
    expect(selectionStyle([text], new Set(['t']))).toEqual({ stroke: '#e03131', fontSize: 24 })
  })

  it('should show a text fontSize as stored and MIXED when selected texts differ', () => {
    const big: TextShape = { ...text, id: 'b', fontSize: 36 }

    expect(selectionStyle([{ ...text, fontSize: 20 }], new Set(['t']))?.fontSize).toBe(20)
    expect(selectionStyle([text, big], new Set(['t', 'b']))?.fontSize).toBe(MIXED)
    expect(selectionStyle([rect, text], new Set(['r', 't']))).toEqual({ stroke: MIXED, fill: null, strokeWidth: 2, fontSize: 24 })
  })

  it('should mark the font size MIXED across a box, a line and a text with differing sizes', () => {
    const shapes = [{ ...rect, fontSize: 16 }, line, { ...text, fontSize: 36 }]

    expect(selectionStyle(shapes, new Set(['r', 'l', 't']))?.fontSize).toBe(MIXED)
    expect(selectionStyle(shapes, new Set(['l']))?.fontSize).toBe(24)
  })

  it('should mark a property MIXED when the selected shapes that have it differ', () => {
    expect(selectionStyle([styled, line], new Set(['r', 'l']))).toEqual({ stroke: MIXED, fill: '#2f9e44', strokeWidth: MIXED, fontSize: 24 })
  })

  it('should treat colours differing only in case as shared', () => {
    const upper: BoxShape = { ...styled, id: 'u', stroke: '#E03131' }

    expect(selectionStyle([styled, upper], new Set(['r', 'u']))?.stroke).toBe('#e03131')
  })
})

describe('selectsOnlyLabelled', () => {
  const shapes: Drawing = [rect, ellipse, line, words]
  it.each<[string, string[], boolean]>([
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
