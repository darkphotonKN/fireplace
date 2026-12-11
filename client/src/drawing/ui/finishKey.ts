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
