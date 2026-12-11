import { describe, expect, it } from 'vitest'
import { finishStroke, MAX_PEN_POINTS, sampleStroke } from './pen'

describe('sampleStroke (FS-KP5R3 R187)', () => {
  it('should keep each point 1 screen px or more from the last kept one, in order', () => {
    expect(sampleStroke([0, 0], [{ x: 0.5, y: 0 }, { x: 1, y: 0 }, { x: 1.5, y: 0 }, { x: 3, y: 0 }])).toEqual([0, 0, 1, 0, 3, 0])
  })

  it('should measure the 1 px in screen px: at 200% a point 0.5 drawing px away is kept, one 0.4 away dropped', () => {
    expect(sampleStroke([0, 0], [{ x: 0.4, y: 0 }], 2)).toEqual([0, 0])
    expect(sampleStroke([0, 0], [{ x: 0.5, y: 0 }], 2)).toEqual([0, 0, 0.5, 0])
  })

  it('should return the same array when nothing is kept, so a no-op is no change', () => {
    const points = [0, 0]

    expect(sampleStroke(points, [{ x: 0.2, y: 0.2 }])).toBe(points)
  })

  it(`should stop growing at MAX_PEN_POINTS (${MAX_PEN_POINTS}) points, keeping what was drawn`, () => {
    let points: readonly number[] = [0, 0]
    for (let i = 1; i <= 6000; i++) points = sampleStroke(points, [{ x: i, y: i % 2 }])

    expect(points.length).toBe(2 * MAX_PEN_POINTS)
    expect(points.slice(-2)).toEqual([MAX_PEN_POINTS - 1, (MAX_PEN_POINTS - 1) % 2])
  })
})

describe('finishStroke (FS-KP5R3 R188)', () => {
  it('should simplify a straight 100-point drag to its two ends', () => {
    const points = Array.from({ length: 100 }, (_, i) => [i * 2, 10]).flat()

    expect(finishStroke(points)).toEqual([0, 10, 198, 10])
  })

  it('should keep a corner further than 0.5 screen px off the chord, and drop a wobble nearer than it', () => {
    expect(finishStroke([0, 0, 10, 0.4, 20, 0])).toEqual([0, 0, 20, 0])
    expect(finishStroke([0, 0, 10, 0.6, 20, 0])).toEqual([0, 0, 10, 0.6, 20, 0])
  })

  it('should simplify at 0.5 screen px: at 50% a 0.6 drawing px wobble goes', () => {
    expect(finishStroke([0, 0, 10, 0.6, 20, 0], 0.5)).toEqual([0, 0, 20, 0])
  })

  it('should round every coordinate to 0.1 drawing px', () => {
    const stroke = finishStroke([0.04, 1.26, 10.333, -5.55, 20.01, 3.149])

    expect(stroke).toEqual([0, 1.3, 10.3, -5.5, 20, 3.1])
    for (const n of stroke) expect(String(n)).toMatch(/^-?\d+(\.\d)?$/)
  })

  it('should merge consecutive points equal after rounding', () => {
    expect(finishStroke([0, 0, 0.02, 0.01, 5, 5])).toEqual([0, 0, 5, 5])
  })

  it('should keep a single point as a one-point dot', () => {
    expect(finishStroke([3.14, 2.72])).toEqual([3.1, 2.7])
  })

  it('should keep a closed loop, whose ends are equal', () => {
    expect(finishStroke([0, 0, 10, 0, 10, 10, 0, 10, 0, 0])).toEqual([0, 0, 10, 0, 10, 10, 0, 10, 0, 0])
  })
})
