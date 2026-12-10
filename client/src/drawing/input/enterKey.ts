import { targetKind } from './deleteKey'

/**
 * Where an Enter press lands: in a text input (which types it), on a control such as a button or
 * link (which presses it), or on the page itself.
 */
export type FocusKind = 'text-input' | 'control' | 'page'

/** What the Enter handler knows about one keydown. */
export interface EnterKeyInput {
  key: string
  shiftKey: boolean
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  /** The key belongs to an IME composition (`isComposing`, or Safari's `keyCode` 229). */
  composing: boolean
  focus: FocusKind
  /** A draw, move, resize or Marquee gesture is between pointer-down and pointer-up/cancel. */
  gestureInProgress: boolean
  /** A text or Label edit is open: its own editor has the keyboard. */
  editOpen: boolean
  /** How many ids the Selection holds. */
  selectedCount: number
}

/**
 * - `ignore`: not ours; the browser (or the focused control) keeps the key.
 * - `editSelected`: `preventDefault`, and open the editor on the one selected shape.
 */
export type EnterKeyOutcome = 'ignore' | 'editSelected'

/** Classifies a keydown for "Enter edits the selected shape". */
export function classifyEnterKey(input: EnterKeyInput): EnterKeyOutcome {
  if (input.key !== 'Enter') return 'ignore'
  if (input.shiftKey || input.metaKey || input.ctrlKey || input.altKey || input.composing) return 'ignore'
  if (input.focus !== 'page') return 'ignore'
  if (input.gestureInProgress || input.editOpen || input.selectedCount !== 1) return 'ignore'
  return 'editSelected'
}

const CONTROL = 'button, a[href], summary, [role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="checkbox"], [role="radio"], [role="option"]'

function kindOf(element: EventTarget | null): FocusKind {
  if (targetKind(element) === 'text-input') return 'text-input'
  if (element instanceof Element && element.closest(CONTROL)) return 'control'
  return 'page'
}

/** Where a key lands, from its target or, failing that, the focused element. */
export function focusKind(target: EventTarget | null, focused: Element | null): FocusKind {
  const kind = kindOf(target)
  return kind !== 'page' ? kind : kindOf(focused)
}
