import type { TargetKind } from './deleteKey'

/** What the Escape handler knows about one keydown. */
export interface EscapeKeyInput {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  /** `text-input` if the event target or the focused element is a text input. */
  targetKind: TargetKind
  /** A draw, move or Marquee gesture is between pointer-down and pointer-up/cancel. */
  gestureInProgress: boolean
  /** The Selection. */
  selectedIds: ReadonlySet<string>
}

/**
 * - `ignore`: not ours; the browser keeps the key (no `preventDefault`).
 * - `suppress`: `preventDefault` only; nothing changes.
 * - `clearSelection`: `preventDefault` and empty the Selection.
 */
export type EscapeKeyOutcome = 'ignore' | 'suppress' | 'clearSelection'

/** Classifies a keydown for deselection. */
export function classifyEscapeKey(input: EscapeKeyInput): EscapeKeyOutcome {
  if (input.key !== 'Escape' && input.key !== 'Esc') return 'ignore'
  if (input.metaKey || input.ctrlKey || input.altKey) return 'ignore'
  if (input.targetKind === 'text-input') return 'ignore'
  if (input.selectedIds.size === 0) return 'ignore'
  if (input.gestureInProgress) return 'suppress'
  // A stale id is cleared the same way.
  return 'clearSelection'
}
