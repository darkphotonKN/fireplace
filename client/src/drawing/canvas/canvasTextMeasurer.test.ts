import { describe, expect, it, vi } from 'vitest'
import { textFont } from '../model/text'
import { canvasTextMeasurer, type MeasuringContext } from './canvasTextMeasurer'

describe('canvasTextMeasurer', () => {
  function fakeContext() {
    const ctx = {
      font: '',
      measureText: vi.fn(function (this: { font: string }, text: string) {
        // The width depends on the font in force, so a wrong font shows up in the result.
        return { width: text.length * parseInt(this.font, 10) }
      }),
    }
    return ctx satisfies MeasuringContext
  }

  it('should measure a line with the painter font string at the given size', () => {
    const ctx = fakeContext()
    const measurer = canvasTextMeasurer(() => ctx)

    expect(measurer.lineWidth('abc', 20)).toBe(60)
    expect(ctx.font).toBe(textFont(20))
    expect(measurer.lineWidth('abc', 36)).toBe(108)
  })

  it('should create its context once, on first use', () => {
    const create = vi.fn(fakeContext)
    const measurer = canvasTextMeasurer(create)
    expect(create).not.toHaveBeenCalled()

    measurer.lineWidth('a', 16)
    measurer.lineWidth('b', 16)

    expect(create).toHaveBeenCalledTimes(1)
  })

  it('should fall back to an estimate when no 2D context is available', () => {
    const measurer = canvasTextMeasurer(() => null)

    expect(measurer.lineWidth('abcd', 20)).toBeGreaterThan(0)
    expect(measurer.lineWidth('', 20)).toBe(0)
  })
})
