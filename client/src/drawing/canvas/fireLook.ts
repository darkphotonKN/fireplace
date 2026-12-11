import { useLayoutEffect, useState } from 'react'
import type { Backdrop } from './ink'

/**
 * The fire look the canvas paints in (FS-KP5R3 R7): warm paper, an ember dot grid, a soft ember
 * glow, the accent of the selection, Marquee and handles, the halo too-dark ink gets, and the colour
 * the ink paints in on this paper (R137). All of it
 * is the `--drawing-*` tokens in `globals.css`, one set per theme.
 *
 * Every colour is lowercase hex: `#rrggbb`, or `#rrggbbaa` where it is translucent, and the paper is
 * always opaque. Code that derives a colour from one (a fade, an alpha) may rely on that, and on
 * nothing else: `readFireLook` is what makes it so, whatever form the browser reports a token in.
 */
export interface FireLook extends Backdrop {
  grid: string
  /** The ember glow over the paper, or `null` on a flat paper: every chosen paper but Warm (R157). */
  glow: string | null
  accent: string
}

/**
 * What paints before the tokens are read, or where they are missing (a page without
 * `globals.css`, a test): the light theme's look. A test holds it equal to the tokens.
 */
export const FALLBACK_LOOK: Readonly<FireLook> = Object.freeze({
  paper: '#fbf8f3',
  grid: '#e07a5f47',
  glow: '#ec9b5f14',
  accent: '#d4573b',
  halo: null,
  inkPainted: '#2b211c',
})

/**
 * What the dark theme falls back to where a token is missing or unreadable, so the dark paper
 * keeps its halo (R8) rather than taking the light look's none. A test holds it equal to the tokens.
 */
export const DARK_FALLBACK_LOOK: Readonly<FireLook> = Object.freeze({
  paper: '#1b1714',
  grid: '#ec9b5f38',
  glow: '#e07a5f1a',
  accent: '#f76f53',
  halo: '#eadfcf',
  inkPainted: '#eadfcf',
})

/** What reading the tokens needs from a computed style. */
type TokenSource = Pick<CSSStyleDeclaration, 'getPropertyValue'>

const HEX_COLOUR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const RGB_COLOUR = /^rgba?\(([^)]*)\)$/i
const NUMBER = /^(\d+(?:\.\d*)?|\.\d+)(%?)$/

/** `channels` (0–255) and `alpha` (0–1) as FireLook's hex: `#rrggbb` when opaque, else `#rrggbbaa`. */
function toHex(channels: readonly number[], alpha: number): string {
  const byte = (n: number) => Math.round(n).toString(16).padStart(2, '0')
  const a = Math.round(alpha * 255)
  return `#${channels.map(byte).join('')}${a === 255 ? '' : byte(a)}`
}

/** One `rgb()` argument: a channel (0–255) or, with `alpha`, an alpha (0–1); `null` if neither. */
function rgbNumber(text: string, alpha: boolean): number | null {
  const match = NUMBER.exec(text)
  if (!match) return null
  const value = match[2] ? (Number(match[1]) / 100) * (alpha ? 1 : 255) : Number(match[1])
  return value <= (alpha ? 1 : 255) ? value : null
}

/**
 * A CSS colour in a form a browser reports it in (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()`,
 * `rgba()`, comma or space separated) as FireLook's hex, or `null` for any other.
 */
function hexColour(css: string): string | null {
  if (HEX_COLOUR.test(css)) {
    const digits = css.slice(1).toLowerCase()
    const full = digits.length <= 4 ? [...digits].map((d) => d + d).join('') : digits
    return full.endsWith('ff') && full.length === 8 ? `#${full.slice(0, 6)}` : `#${full}`
  }
  const args = RGB_COLOUR.exec(css)?.[1].trim().split(/\s*[,/]\s*|\s+/)
  if (!args || args.length < 3 || args.length > 4) return null
  const channels = args.slice(0, 3).map((arg) => rgbNumber(arg, false))
  const alpha = args.length === 4 ? rgbNumber(args[3], true) : 1
  if (alpha === null || channels.some((c) => c === null)) return null
  return toHex(channels as number[], alpha)
}

/**
 * Reads the fire look from a computed style, token by token, as FireLook's hex. A token that is
 * missing, or not a colour it can read (or a paper that isn't opaque), falls back to `fallback`:
 * the shown theme's look (FALLBACK_LOOK, or DARK_FALLBACK_LOOK on the dark theme).
 */
export function readFireLook(style: TokenSource, fallback: Readonly<FireLook> = FALLBACK_LOOK): FireLook {
  const reported = (name: string) => style.getPropertyValue(`--drawing-${name}`).trim()
  const token = (name: 'paper' | 'grid' | 'accent') => hexColour(reported(name)) ?? fallback[name]
  const inkPainted = hexColour(reported('ink-painted'))
  const paper = token('paper')
  const halo = reported('halo')
  return {
    paper: paper.length === 7 ? paper : fallback.paper,
    grid: token('grid'),
    glow: hexColour(reported('glow')) ?? fallback.glow,
    accent: token('accent'),
    halo: halo === 'none' ? null : (hexColour(halo) ?? fallback.halo),
    // An ink is painted opaque: a translucent token falls back, as the paper does.
    inkPainted: inkPainted?.length === 7 ? inkPainted : fallback.inkPainted,
  }
}

/** The shown theme's look, falling back per theme: the toggle sets `.dark` on `<html>`. */
function readShownLook(root: HTMLElement): FireLook {
  return readFireLook(getComputedStyle(root), root.classList.contains('dark') ? DARK_FALLBACK_LOOK : FALLBACK_LOOK)
}

const sameLook = (a: FireLook, b: FireLook) =>
  a.paper === b.paper &&
  a.grid === b.grid &&
  a.glow === b.glow &&
  a.accent === b.accent &&
  a.halo === b.halo &&
  a.inkPainted === b.inkPainted

/**
 * The shown theme's fire look, read at mount and again each time `<html>`'s class changes
 * (the theme toggle sets `.dark` there), so switching the theme repaints. A class change that
 * leaves every token as it was keeps the same object, so it repaints nothing.
 */
export function useFireLook(): FireLook {
  // Read at once where there is a document, so the first paint is already in the theme's look.
  const [look, setLook] = useState<FireLook>(() =>
    typeof document === 'undefined' ? FALLBACK_LOOK : readShownLook(document.documentElement),
  )
  useLayoutEffect(() => {
    const root = document.documentElement
    const read = () => {
      const next = readShownLook(root)
      setLook((current) => (sameLook(current, next) ? current : next))
    }
    read()
    const observer = new MutationObserver(read)
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])
  return look
}
