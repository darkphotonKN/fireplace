import type { Shape } from '../model/shape'

/** One paste's worth of the Clipboard: its shapes, and this paste's number since they were stored. */
export interface ClipboardPaste {
  shapes: readonly Shape[]
  /** 1 for the first paste after a copy, 2 for the next, and so on. */
  count: number
}

/**
 * The editor's own Clipboard: what the editor needs from wherever copied shapes live. The host
 * supplies an in-memory one; it is never saved.
 */
export interface Clipboard {
  /** Replaces the contents with `shapes` and resets the paste count to 0. */
  store(shapes: readonly Shape[]): void
  /** Counts one more paste and returns the contents with that count, or null when empty. */
  nextPaste(): ClipboardPaste | null
}
