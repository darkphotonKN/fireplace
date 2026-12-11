import { describe, expect, it } from 'vitest'
import { selectionBox, selectionBoxes, toggleSelection } from './selection'
import type { Box } from './geometry'
import type { BoxShape, LineShape, Shape } from './shape'
import { DEFAULT_STYLE } from './style'
import { boundFixture } from '../test/boundLine'

describe('selectionBox', () => {
  const cases: { name: string; shape: BoxShape }[] = [
    { name: 'a rectangle', shape: { id: 'r', type: 'rectangle', x: 10, y: 20, width: 100, height: 50, ...DEFAULT_STYLE } },
    { name: 'an ellipse (the box, not an outline)', shape: { id: 'e', type: 'ellipse', x: 10, y: 20, width: 100, height: 50, ...DEFAULT_STYLE } },
  ]

  for (const tc of cases) {
    it(`should sit 4px outside ${tc.name}`, () => {
      expect(selectionBox(tc.shape, [])).toEqual({ x: 6, y: 16, width: 108, height: 58 })
    })
  }
})

describe('selectionBox for a line', () => {
  const line = (x1: number, y1: number, x2: number, y2: number): LineShape => ({
    id: 'l', type: 'line', x1, y1, x2, y2, startArrow: false, endArrow: false, stroke: '#1e1e1e', strokeWidth: 2, fontSize: 24,
  })
  const cases: { name: string; line: LineShape; want: Box }[] = [
    { name: 'a diagonal drawn up-left', line: line(110, 70, 10, 20), want: { x: 6, y: 16, width: 108, height: 58 } },
    { name: 'a horizontal line (8px tall)', line: line(10, 30, 70, 30), want: { x: 6, y: 26, width: 68, height: 8 } },
    { name: 'a vertical line (8px wide)', line: line(40, 90, 40, 10), want: { x: 36, y: 6, width: 8, height: 88 } },
  ]

  for (const tc of cases) {
    it(`should pad the bounding box of ${tc.name} by 4px`, () => {
      expect(selectionBox(tc.line, [])).toEqual(tc.want)
    })
  }

  it('should give a selected line a box among the others, in list order', () => {
    const r: Shape = { id: 'r', type: 'rectangle', x: 10, y: 20, width: 100, height: 50, ...DEFAULT_STYLE }
    const l = line(0, 0, 20, 10)

    expect(selectionBoxes([l, r], new Set(['r', 'l']))).toEqual([{ x: -4, y: -4, width: 28, height: 18 }, selectionBox(r, [])])
  })
})

describe('selectionBoxes', () => {
  const a: Shape = { id: 'a', type: 'rectangle', x: 10, y: 20, width: 100, height: 50, ...DEFAULT_STYLE }
  const b: Shape = { id: 'b', type: 'ellipse', x: 200, y: 100, width: 40, height: 30, ...DEFAULT_STYLE }

  const cases: { name: string; selected: string[]; want: ReturnType<typeof selectionBoxes> }[] = [
    { name: 'no box for an empty Selection', selected: [], want: [] },
    { name: 'one box for one selected shape', selected: ['b'], want: [selectionBox(b, [])] },
    { name: 'nothing for a stale id', selected: ['gone'], want: [] },
    { name: 'one box per selected shape, in list order', selected: ['b', 'a'], want: [selectionBox(a, []), selectionBox(b, [])] },
  ]

  for (const tc of cases) {
    it(`should paint ${tc.name}`, () => {
      expect(selectionBoxes([a, b], new Set(tc.selected))).toEqual(tc.want)
    })
  }
})

describe('toggleSelection', () => {
  const cases: { name: string; selected: string[]; id: string; want: string[] }[] = [
    { name: 'adds an unselected id to an empty Selection', selected: [], id: 'a', want: ['a'] },
    { name: 'adds an unselected id to the others', selected: ['a'], id: 'b', want: ['a', 'b'] },
    { name: 'removes a selected id, keeping the others', selected: ['a', 'b'], id: 'a', want: ['b'] },
    { name: 'removes the only selected id, leaving it empty', selected: ['a'], id: 'a', want: [] },
  ]

  for (const tc of cases) {
    it(`should; ${tc.name}`, () => {
      expect(toggleSelection(new Set(tc.selected), tc.id)).toEqual(new Set(tc.want))
    })
  }

  it('should never mutate the Selection it is given', () => {
    const selected = new Set(['a'])

    toggleSelection(selected, 'b')
    toggleSelection(selected, 'a')

    expect(selected).toEqual(new Set(['a']))
  })
})

describe('selectionBox for a bound line', () => {
  it('should wrap the painted piece', () => {
    const { line, drawing } = boundFixture()
    const box = selectionBox(line, drawing)
    expect(box.x).toBeCloseTo(97, 6)
    expect(box.width).toBeCloseTo(207, 6)
    expect(box.y).toBeCloseTo(46, 6)
    expect(selectionBoxes(drawing, new Set(['l']))).toEqual([box])
  })
})
