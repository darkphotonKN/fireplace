import { isFont, type Font } from '../model/text'

/**
 * The account's last-picked font (FS-KP5R3 §Change: The font follows you): a browser preference, as
 * the paper is (R159), never part of a drawing. Every drawing opens with it as the Current font, a new
 * one included. One shared key when no user is known.
 */
function recordKey(userId: string | undefined): string {
  return userId ? `drawingFont:${userId}` : 'drawingFont'
}

/** The remembered font, or null when there is none, it names no face, or storage can't be read. */
export function readRememberedFont(userId: string | undefined): Font | null {
  try {
    const value = window.localStorage.getItem(recordKey(userId))
    return isFont(value) ? value : null
  } catch {
    return null
  }
}

/** Remembers `font` as the account's pick; one that can't be written lasts only in the open editor. */
export function rememberFont(userId: string | undefined, font: Font): void {
  try {
    window.localStorage.setItem(recordKey(userId), font)
  } catch {
    // Not remembered: the pick still applies in the open editor.
  }
}
