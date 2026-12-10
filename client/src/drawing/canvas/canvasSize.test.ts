import { describe, expect, it } from 'vitest'
import { canvasSize } from './canvasSize'

describe('canvasSize', () => {
  const cases = [
    { name: 'ratio 1 keeps CSS size', css: { width: 800, height: 600 }, ratio: 1, want: { width: 800, height: 600 } },
    { name: 'ratio 2 doubles', css: { width: 800, height: 600 }, ratio: 2, want: { width: 1600, height: 1200 } },
    { name: 'ratio 1.5 rounds to whole pixels', css: { width: 801, height: 333 }, ratio: 1.5, want: { width: 1202, height: 500 } },
    { name: 'fractional CSS size rounds', css: { width: 100.4, height: 50.6 }, ratio: 1, want: { width: 100, height: 51 } },
    { name: 'zero size stays zero', css: { width: 0, height: 0 }, ratio: 2, want: { width: 0, height: 0 } },
    { name: 'missing or invalid ratio falls back to 1', css: { width: 300, height: 200 }, ratio: 0, want: { width: 300, height: 200 } },
    { name: 'NaN ratio falls back to 1', css: { width: 300, height: 200 }, ratio: Number.NaN, want: { width: 300, height: 200 } },
  ]

  it.each(cases)('$name', ({ css, ratio, want }) => {
    const got = canvasSize(css, ratio)
    expect(got.backing).toEqual(want)
  })

  it('reports the scale to apply to the 2D context so painting is in CSS pixels', () => {
    expect(canvasSize({ width: 800, height: 600 }, 2).scale).toBe(2)
    expect(canvasSize({ width: 800, height: 600 }, 0).scale).toBe(1)
  })

  it('keeps the CSS (layout) size unchanged', () => {
    expect(canvasSize({ width: 800, height: 600 }, 2).css).toEqual({ width: 800, height: 600 })
  })
})
