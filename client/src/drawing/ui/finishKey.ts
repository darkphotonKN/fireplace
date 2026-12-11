/** What the editors' finishing rule reads from a keydown; a native `KeyboardEvent` is one. */
export interface EditorKey {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  isComposing: boolean
  keyCode: number
}

/**
 * The key belongs to an IME composition, and is the IME's. Safari ends a composition with
 * `isComposing` already false, flagging that keydown only by `keyCode` 229.
 */
export function isComposing(key: Pick<EditorKey, 'isComposing' | 'keyCode'>): boolean {
  return key.isComposing || key.keyCode === 229
}

/**
 * The text and Label editors' one finishing key (FS-KP5R3 R127, R128): Enter with ⌘, Ctrl, Alt
 * or Shift, on every platform, outside a composition. Plain Enter is the textarea's new line.
 */
export function isFinishKey(key: EditorKey): boolean {
  if (key.key !== 'Enter' || isComposing(key)) return false
  return key.metaKey || key.ctrlKey || key.altKey || key.shiftKey
}

/**
 * The hint an open editor shows (R130): ⌘↵ on a Mac, iPhone or iPad, Alt↵ elsewhere. `platform`
 * is the browser's platform string, read here only for the hint's words, never for the keys.
 */
export function finishHint(platform: string): string {
  return /Mac|iPhone|iPad/i.test(platform) ? '⌘↵ to finish' : 'Alt↵ to finish'
}

/**
 * What the stuck count reads from a keydown: an `EditorKey`, the physical key (`code`, as `KeyC`),
 * and whether it is a held key's repeat.
 */
export interface StuckKey extends EditorKey {
  code: string
  repeat: boolean
}

/**
 * A press as the stuck count sees it (R150): a plain Enter; a ⌘, Ctrl or Alt combination that may
 * do nothing (it counts only if the text is unchanged after it, which the caller learns later);
 * any other press, which starts the Enters again; or none at all (a lone modifier, a repeat).
 */
export type StuckPress = 'enter' | 'combo' | 'other' | 'none'

const MODIFIERS = new Set(['Meta', 'Control', 'Alt', 'Shift', 'AltGraph', 'OS'])

/**
 * The ordinary editing shortcuts (R150): never a sign of being stuck, whatever modifier holds them.
 * The letters match by the Latin letter typed, so Dvorak's or AZERTY's own letters count; only a key
 * that types no Latin letter (Russian, Greek) is matched by its physical key instead.
 */
const EDITING_LETTERS = new Set(['a', 'c', 'x', 'v', 'z', 'y'])
const EDITING_LETTER_CODES = new Set(['KeyA', 'KeyC', 'KeyX', 'KeyV', 'KeyZ', 'KeyY'])
const EDITING_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', 'Backspace', 'Delete'])

export function stuckPress(key: StuckKey): StuckPress {
  if (key.repeat || MODIFIERS.has(key.key)) return 'none'
  if (isComposing(key)) return 'other'
  const modified = key.metaKey || key.ctrlKey || key.altKey
  if (key.key === 'Enter') return modified || key.shiftKey ? 'other' : 'enter'
  if (!modified || EDITING_KEYS.has(key.key) || isEditingLetter(key)) return 'other'
  return 'combo'
}

function isEditingLetter(key: StuckKey): boolean {
  return /^[a-z]$/i.test(key.key) ? EDITING_LETTERS.has(key.key.toLowerCase()) : EDITING_LETTER_CODES.has(key.code)
}

/** Plain Enters in a row, and combinations that did nothing, in one edit. */
export interface StuckCount {
  enters: number
  combos: number
}

export const NOT_STUCK: StuckCount = { enters: 0, combos: 0 }

/**
 * One press counted (R150): stuck at a third plain Enter in a row or a second combination that did
 * nothing, and then both counts start again. A combination that typed something is `other`.
 */
export function countStuck(count: StuckCount, press: StuckPress): { count: StuckCount; stuck: boolean } {
  if (press === 'none') return { count, stuck: false }
  const next =
    press === 'enter'
      ? { ...count, enters: count.enters + 1 }
      : { enters: 0, combos: count.combos + (press === 'combo' ? 1 : 0) }
  const stuck = next.enters >= 3 || next.combos >= 2
  return { count: stuck ? NOT_STUCK : next, stuck }
}
