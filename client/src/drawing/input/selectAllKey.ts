import type { TargetKind } from './deleteKey'

/** What the select-all handler knows about one keydown. */
export interface SelectAllKeyInput {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  /** `text-input` if the event target or the focused element is a text input. */
  targetKind: TargetKind
  /** A draw, move or Marquee gesture is between pointer-down and pointer-up/cancel. */
  gestureInProgress: boolean
  /** How many shapes the Drawing holds. */
  shapeCount: number
}

/**
 * - `ignore`: not ours; the browser keeps the key (no `preventDefault`).
 * - `suppress`: `preventDefault` only; nothing changes, Tool included.
 * - `selectAll`: `preventDefault`, switch to Select and select every shape.
 */
export type SelectAllKeyOutcome = 'ignore' | 'suppress' | 'selectAll'

/** Classifies a keydown for select-all. */
export function classifySelectAllKey(input: SelectAllKeyInput): SelectAllKeyOutcome {
  // Shift turns the key into `A` but does not change the meaning.
  if (input.key !== 'a' && input.key !== 'A') return 'ignore'
  if (!input.ctrlKey && !input.metaKey) return 'ignore'
  // Alt combinations belong to the OS and browser, as for Delete.
  if (input.altKey) return 'ignore'
  // The edit overlay and any other text input keep their own select-all.
  if (input.targetKind === 'text-input') return 'ignore'
  // Always prevented from here on, so the page's text is never selected.
  if (input.gestureInProgress || input.shapeCount === 0) return 'suppress'
  return 'selectAll'
}
