import type { Clipboard } from './clipboard'
import type { Shape } from '../model/shape'

/**
 * The app's Clipboard, held in memory: synchronous, one per page load, so a reload or
 * another tab starts empty. It keeps its own list of the stored shapes.
 */
export function inMemoryClipboard(): Clipboard {
  let shapes: readonly Shape[] = []
  let count = 0
  return {
    store(next) {
      shapes = [...next]
      count = 0
    },
    nextPaste() {
      if (shapes.length === 0) return null
      count += 1
      return { shapes, count }
    },
  }
}
