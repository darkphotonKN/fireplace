import type { TargetKind } from './deleteKey'

/** What the Space handler knows about one keydown. */
export interface SpaceKeyInput {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  /** `text-input` if the event target or the focused element is a text input. */
  targetKind: TargetKind
  /** A draw, move, resize or Marquee is between pointer-down and pointer-up/cancel. */
  gestureInProgress: boolean
}

/**
 * - `ignore`: not ours; the browser keeps the key (no `preventDefault`).
 * - `suppress`: `preventDefault` only, so the page doesn't scroll; nothing changes.
 * - `pan`: `preventDefault`, and Space is held: a primary drag on the canvas pans the view.
 */
export type SpaceKeyOutcome = 'ignore' | 'suppress' | 'pan'

/** Classifies a keydown for Space+drag panning (FS-KP5R3 R80, R81). Never changes the tool. */
export function classifySpaceKey(input: SpaceKeyInput): SpaceKeyOutcome {
  if (input.key !== ' ') return 'ignore'
  // Ctrl, ⌘ and Alt with Space belong to the OS (Spotlight, input sources).
  if (input.ctrlKey || input.metaKey || input.altKey) return 'ignore'
  // A text field, the text editor or the Label editor types the space.
  if (input.targetKind === 'text-input') return 'ignore'
  // One gesture at a time: Space does nothing until the gesture ends.
  if (input.gestureInProgress) return 'suppress'
  return 'pan'
}
