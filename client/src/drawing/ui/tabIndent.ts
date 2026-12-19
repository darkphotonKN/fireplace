import { isComposing, type EditorKey } from './finishKey'

/**
 * What Tab types in the text and Label editors (FS-KP5R3 R206): spaces, never a tab character,
 * which the canvas would paint as one space.
 */
export const INDENT = '    '

/** A plain Tab, outside a composition. Tab with any modifier stays the browser's. */
export function isIndentKey(key: EditorKey): boolean {
  if (key.key !== 'Tab' || isComposing(key)) return false
  return !(key.metaKey || key.ctrlKey || key.altKey || key.shiftKey)
}

/**
 * Types the indent over the textarea's selection, caret after it. Through `insertText` where the
 * browser has it, so the textarea's own undo takes it back; else by hand, firing the input event
 * a controlled textarea reports its change by.
 */
export function typeIndent(textarea: HTMLTextAreaElement): void {
  if (typeof document.execCommand === 'function' && document.execCommand('insertText', false, INDENT)) return
  textarea.setRangeText(INDENT, textarea.selectionStart, textarea.selectionEnd, 'end')
  textarea.dispatchEvent(new Event('input', { bubbles: true }))
}
