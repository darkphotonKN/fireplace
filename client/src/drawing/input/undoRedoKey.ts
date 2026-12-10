import type { TargetKind } from './deleteKey'

/** What the undo/redo handler knows about one keydown. */
export interface UndoRedoKeyInput {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  /** The Shift modifier, not the letter's case, separates undo from redo. */
  shiftKey: boolean
  /** `text-input` if the event target or the focused element is a text input. */
  targetKind: TargetKind
  /** A text edit is open, wherever focus is. */
  editOpen: boolean
  /** A draw, move or Marquee gesture is between pointer-down and pointer-up/cancel. */
  gestureInProgress: boolean
  /** The History has a step to undo. */
  canUndo: boolean
  /** The History has a step to redo. */
  canRedo: boolean
}

/**
 * - `ignore`: not ours; the browser keeps the key (no `preventDefault`).
 * - `suppress`: `preventDefault` only; nothing changes.
 * - `undo`: `preventDefault` and undo one step.
 * - `redo`: `preventDefault` and redo one step.
 */
export type UndoRedoKeyOutcome = 'ignore' | 'suppress' | 'undo' | 'redo'

/**
 * Which command a key combination names, before any state is consulted, or null if none.
 * Caps Lock changes only the letter's case, never the command: Shift decides undo versus redo on Z.
 * Ctrl+Y redoes with or without Shift; Cmd+Y is left to the browser.
 */
function command({ key, ctrlKey, metaKey, shiftKey }: UndoRedoKeyInput): 'undo' | 'redo' | null {
  const letter = key.toLowerCase()
  if (letter === 'z' && (ctrlKey || metaKey)) return shiftKey ? 'redo' : 'undo'
  if (letter === 'y' && ctrlKey) return 'redo'
  return null
}

/** Classifies a keydown for undo and redo. */
export function classifyUndoRedoKey(input: UndoRedoKeyInput): UndoRedoKeyOutcome {
  const wanted = command(input)
  if (!wanted) return 'ignore'
  // Alt combinations belong to the OS and browser.
  if (input.altKey) return 'ignore'
  // A text edit or any text input keeps its own text undo and redo.
  if (input.editOpen || input.targetKind === 'text-input') return 'ignore'
  // Always prevented from here on, even when nothing happens.
  if (input.gestureInProgress) return 'suppress'
  const possible = wanted === 'undo' ? input.canUndo : input.canRedo
  return possible ? wanted : 'suppress'
}
