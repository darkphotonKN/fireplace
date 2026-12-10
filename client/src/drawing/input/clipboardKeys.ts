import type { TargetKind } from './deleteKey'

/** What the copy/paste handler knows about one keydown. */
export interface ClipboardKeyInput {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  /** `text-input` if the event target or the focused element is a text input. */
  targetKind: TargetKind
  /** A text edit is open, wherever focus is: the overlay owns the keys. */
  editOpen: boolean
  /** A draw, move or Marquee gesture is between pointer-down and pointer-up/cancel. */
  gestureInProgress: boolean
}

/**
 * - `ignore`: not ours; the browser keeps the key (no `preventDefault`).
 * - `suppress`: `preventDefault` only; nothing changes.
 * - `copy`: `preventDefault` and copy the Selection (which may then find nothing to copy).
 * - `cut`: `preventDefault` and cut the Selection (which may then find nothing to cut).
 * - `paste`: `preventDefault` and paste the Clipboard (which may then be empty).
 * - `duplicate`: `preventDefault` and duplicate the Selection (which may then find nothing);
 *   always prevented, so the browser's bookmark dialog never opens on the canvas.
 */
export type ClipboardKeyOutcome = 'ignore' | 'suppress' | ClipboardCommand

/** The clipboard commands, one per letter in COMMANDS. */
export type ClipboardCommand = 'copy' | 'cut' | 'paste' | 'duplicate'

/** The command a letter names with Ctrl or Cmd, case-insensitively; a new command is one row. */
const COMMANDS: Readonly<Record<string, ClipboardCommand>> = { c: 'copy', x: 'cut', v: 'paste', d: 'duplicate' }

/** Classifies a keydown for copy, cut, paste and duplicate. */
export function classifyClipboardKey(input: ClipboardKeyInput): ClipboardKeyOutcome {
  const wanted = COMMANDS[input.key.toLowerCase()]
  if (!wanted || (!input.ctrlKey && !input.metaKey)) return 'ignore'
  // Shift and Alt combinations belong to the OS and browser, e.g. Ctrl+Shift+C devtools.
  if (input.altKey || input.shiftKey) return 'ignore'
  // The overlay and any other text input keep their own copy and paste.
  if (input.editOpen || input.targetKind === 'text-input') return 'ignore'
  // Always prevented from here on, even when nothing then happens.
  if (input.gestureInProgress) return 'suppress'
  return wanted
}
