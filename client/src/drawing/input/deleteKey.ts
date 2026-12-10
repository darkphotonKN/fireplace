/** Whether a key event lands where text is edited. */
export type TargetKind = 'text-input' | 'other'

/** What the delete-key handler knows about one keydown. */
export interface DeleteKeyInput {
  key: string
  shiftKey: boolean
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  /** `text-input` if the event target or the focused element is a text input. */
  targetKind: TargetKind
  /** A draw or move gesture is between pointer-down and pointer-up/cancel. */
  gestureInProgress: boolean
  /** The Selection; it may hold stale ids. */
  selectedIds: ReadonlySet<string>
  /** The id of every shape in the Drawing. */
  shapeIds: ReadonlySet<string>
}

/**
 * - `ignore`: not ours; the browser keeps the key (no `preventDefault`).
 * - `suppress`: `preventDefault` only; nothing changes.
 * - `clearSelection`: `preventDefault`, nothing deleted, the all-stale Selection is cleared.
 * - `{ delete }`: `preventDefault`, remove these shapes (the selected ids that still exist, never
 *   empty) and clear the Selection.
 */
export type DeleteKeyOutcome = 'ignore' | 'suppress' | 'clearSelection' | { delete: ReadonlySet<string> }

/** Classifies a keydown for shape deletion. */
export function classifyDeleteKey(input: DeleteKeyInput): DeleteKeyOutcome {
  if (input.key !== 'Delete' && input.key !== 'Backspace') return 'ignore'
  // Modifier combinations belong to the OS and browser; Shift alone does not count.
  if (input.metaKey || input.ctrlKey || input.altKey) return 'ignore'
  if (input.targetKind === 'text-input') return 'ignore'
  // Key repeat after a delete finds the Selection empty here.
  if (input.gestureInProgress || input.selectedIds.size === 0) return 'suppress'
  const existing = new Set([...input.selectedIds].filter((id) => input.shapeIds.has(id)))
  if (existing.size === 0) return 'clearSelection'
  return { delete: existing }
}

const EDITABLE = '[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]'

/** `text-input` for an `input`, `textarea`, `select`, or anything inside a contentEditable element (FS-KP5R3 R3). */
export function targetKind(target: EventTarget | null): TargetKind {
  if (!(target instanceof Element)) return 'other'
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
    return 'text-input'
  }
  // `isContentEditable` covers inheritance in browsers; jsdom lacks it, so the attribute check backs it up.
  if ((target instanceof HTMLElement && target.isContentEditable) || target.closest(EDITABLE)) return 'text-input'
  return 'other'
}

/** A key press belongs to a text input if either its target or the focused element is one. */
export function eventTargetKind(target: EventTarget | null, focused: Element | null): TargetKind {
  return targetKind(target) === 'text-input' ? 'text-input' : targetKind(focused)
}
