import { describe, expect, it } from 'vitest'
import type { BoxShape } from '../model/shape'
import { DEFAULT_STYLE } from '../model/style'
import { inMemoryClipboard } from './inMemoryClipboard'

const a: BoxShape = { id: 'a', type: 'rectangle', x: 10, y: 10, width: 100, height: 50, ...DEFAULT_STYLE }
const b: BoxShape = { ...a, id: 'b', x: 300 }

describe('inMemoryClipboard', () => {
  it('should start empty: nothing to paste', () => {
    expect(inMemoryClipboard().nextPaste()).toBeNull()
  })

  it('should count each paste of the stored shapes, which stay the same', () => {
    const clipboard = inMemoryClipboard()
    clipboard.store([a, b])

    expect(clipboard.nextPaste()).toEqual({ shapes: [a, b], count: 1 })
    expect(clipboard.nextPaste()).toEqual({ shapes: [a, b], count: 2 })
    expect(clipboard.nextPaste()).toEqual({ shapes: [a, b], count: 3 })
  })

  it('should reset the count when new shapes are stored', () => {
    const clipboard = inMemoryClipboard()
    clipboard.store([a])
    clipboard.nextPaste()
    clipboard.nextPaste()

    clipboard.store([b])

    expect(clipboard.nextPaste()).toEqual({ shapes: [b], count: 1 })
  })

  it('should keep its own list, unaffected by later changes to the stored array', () => {
    const clipboard = inMemoryClipboard()
    const shapes = [a]
    clipboard.store(shapes)

    shapes.push(b)

    expect(clipboard.nextPaste()?.shapes).toEqual([a])
  })

  it('should be independent per instance, as each tab or reload gets its own', () => {
    const first = inMemoryClipboard()
    first.store([a])

    expect(inMemoryClipboard().nextPaste()).toBeNull()
  })
})
