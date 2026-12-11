/**
 * The ink rule (FS-KP5R3 R8): every ink paints in its stored colour, and ink too dark for the
 * paper sits on a soft light halo. Display only: nothing here changes a stored colour. It depends
 * only on the stored colour and the backdrop, so a drawing reads the same to every viewer of a
 * theme.
 */

/**
 * What ink paints on: the paper's `#rrggbb`, and the halo too-dark ink gets there, or `null` where
 * the paper needs none (the light paper, where only the ink and rust reach 3:1; coral, peach and
 * amber fall under it and get no halo there).
 */
export interface Backdrop {
  paper: string
  halo: string | null
}

/** The halo's shadow blur in CSS px (tunable): how far it fades out from the ink. */
export const HALO_BLUR = 6

/** How many times the ink is painted with its halo before once crisp (tunable): its strength. */
export const HALO_PASSES = 3

/** Below this contrast on the paper an ink is too dark; exactly this is readable. */
const MIN_INK_CONTRAST = 3

const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i

/** WCAG 2 relative luminance of a `#rrggbb` colour (either case). */
function relativeLuminance(hex: string): number {
  const match = HEX.exec(hex)
  if (!match) throw new Error(`not a #rrggbb colour: ${hex}`)
  const [r, g, b] = match.slice(1).map((channel) => {
    const c = parseInt(channel, 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG 2 contrast ratio of two `#rrggbb` colours, from 1 to 21, in either order. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/**
 * The halo to paint under a stored ink (stroke or text colour): the backdrop's halo when the ink is
 * too dark on its paper (either case), else `null` for none. Never for a fill.
 */
export function inkHalo(stored: string, backdrop: Backdrop): string | null {
  if (backdrop.halo === null) return null
  return contrastRatio(stored, backdrop.paper) < MIN_INK_CONTRAST ? backdrop.halo : null
}

/**
 * `halo` as a CSS `text-shadow` the way the canvas paints it at `zoom` (a halo scales with its ink),
 * for an edit overlay; none for `null`.
 */
export function haloTextShadow(halo: string | null, zoom = 1): string | undefined {
  if (!halo) return undefined
  return Array.from({ length: HALO_PASSES }, () => `0 0 ${HALO_BLUR * zoom}px ${halo}`).join(', ')
}

/** The contrast a Label needs on its shape's fill (WCAG AA for text; tunable). */
const MIN_LABEL_CONTRAST = 4.5

/** The inks a Label falls back to on a fill its stroke does not read on (tunable). */
const LABEL_DARK = '#000000'
const LABEL_LIGHT = '#ffffff'

/** What a Label paints in: its colour, and the halo under it (`null` for none). */
export interface LabelInk {
  colour: string
  halo: string | null
}

/**
 * The ink of a Label on a shape with this stored `stroke` and `fill`. With no fill its backdrop is
 * the paper, and it is any ink's: the stroke colour, on the halo when too dark. On a fill it is the
 * stroke colour when that reads on the fill, else black or white, whichever reads better, never
 * haloed: the fill sets it off. One of the two always reaches 4.5:1. Display only.
 */
export function labelInk(stroke: string, fill: string | null, backdrop: Backdrop): LabelInk {
  if (fill === null) return { colour: stroke, halo: inkHalo(stroke, backdrop) }
  if (contrastRatio(stroke, fill) >= MIN_LABEL_CONTRAST) return { colour: stroke, halo: null }
  const colour = contrastRatio(LABEL_DARK, fill) >= contrastRatio(LABEL_LIGHT, fill) ? LABEL_DARK : LABEL_LIGHT
  return { colour, halo: null }
}
