import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { MarginItem } from '@/lib/margin'
import { miniMapLines, PlanMiniMap, type MapLine } from './PlanMiniMap'

/** FS-KP5R3 R66, G29: where the clip lands in the chosen plan, at most five rows. */
const task = (id: string): MarginItem => ({ id, type: 'task', description: id })
const drawing = (id: string): MarginItem => ({ id, type: 'drawing', description: id })

/** A line as words: a row as `item[slots]`, the lead row's item as `-`, a gap as `…`. */
const words = (lines: MapLine[]) =>
  lines.map((l) => (l.kind === 'row' ? `${l.item?.id ?? '-'}[${l.slots.join(',')}]` : l.kind === 'gap' ? '…' : 'ghost'))

afterEach(cleanup)

describe('miniMapLines', () => {
  const plan = [task('a'), drawing('d1'), task('b'), task('c'), drawing('d2'), drawing('d3'), task('e'), task('f')]

  it('should show a new copy as the last four rows, the rows left out as …, and a ghost at the end', () => {
    expect(words(miniMapLines(plan, { kind: 'new' }))).toEqual(['…', 'b[]', 'c[filled,filled]', 'e[]', 'f[]', 'ghost'])
    expect(words(miniMapLines([task('a'), drawing('d1')], { kind: 'new' }))).toEqual(['a[filled]', 'ghost'])
  })

  it("should show an update as the copy's row, outlined, with one row either side", () => {
    expect(words(miniMapLines(plan, { kind: 'update', itemId: 'd3' }))).toEqual(['…', 'b[]', 'c[filled,landing]', 'e[]', '…'])
    expect(words(miniMapLines(plan, { kind: 'update', itemId: 'd1' }))).toEqual(['a[landing]', 'b[]', '…'])
  })

  it('should show a lead-row copy beside an empty plan cell', () => {
    expect(words(miniMapLines([drawing('d0'), task('a')], { kind: 'update', itemId: 'd0' }))).toEqual(['-[landing]', 'a[]'])
  })

  it('should show an empty plan as the ghost alone', () => {
    expect(words(miniMapLines([], { kind: 'new' }))).toEqual(['ghost'])
  })
})

describe('PlanMiniMap', () => {
  it('should say an empty plan has no items yet', () => {
    render(<PlanMiniMap items={[]} landing={{ kind: 'new' }} />)
    expect(screen.getByText('This plan has no items yet')).toBeTruthy()
  })

  it("should say so when the plan's items couldn't be read", () => {
    render(<PlanMiniMap items="failed" landing={{ kind: 'new' }} />)
    expect(screen.getByText("Couldn't show this plan's margin")).toBeTruthy()
  })
})
