import { STYLE_PALETTE, sameColour } from '../model/style'

/**
 * The ink rule (FS-KP5R3 R8, R137–R140): every ink paints in its stored colour, except the ink
 * itself (`#2B211C`), which paints in the paper's painted ink: itself on the light paper, warm
 * off-white on the dark. A painted colour too dark for the paper sits on a soft light halo. Display
 * only: nothing here changes a stored colour. It depends only on the stored colour and the backdrop,
 * so a drawing reads the same to every viewer of a theme.
 */

/**
 * What ink paints on: the paper's `#rrggbb`, the halo too-dark ink gets there, or `null` where the
 * paper needs none (the light paper, where only the ink and rust reach 3:1; coral, peach and amber
 * fall under it and get no halo there), and the colour the ink paints in there.
 */
export interface Backdrop {
  paper: string
  halo: string | null
  /** The colour the ink `#2B211C` paints in on this paper (FS-KP5R3 R137): itself on the light one. */
  inkPainted: string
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

/** The ink, the palette's first colour: the one stored colour that paints by theme (R137). */
const INK = STYLE_PALETTE.strokes[0]

/**
 * The colour a stored stroke, fill or text colour paints in on `backdrop` (R137): the backdrop's
 * painted ink for the ink (either case), else the stored colour. Where the painted ink is the ink
 * itself (the light paper) the stored colour is kept as given, as it always painted.
 */
export function paintedColour(stored: string, backdrop: Backdrop): string {
  return sameColour(stored, INK) && !sameColour(backdrop.inkPainted, stored) ? backdrop.inkPainted : stored
}

/**
 * The halo to paint under a painted ink (stroke or text colour): the backdrop's halo when the ink is
 * too dark on its paper (either case), else `null` for none. Never for a fill.
 */
export function inkHalo(ink: string, backdrop: Backdrop): string | null {
  if (backdrop.halo === null) return null
  return contrastRatio(ink, backdrop.paper) < MIN_INK_CONTRAST ? backdrop.halo : null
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

/** What an ink or a Label paints in: its colour, and the halo under it (`null` for none). */
export interface PaintedInk {
  colour: string
  halo: string | null
}

/**
 * What a stored stroke or text colour paints in on `backdrop`: its painted colour, on the halo when
 * that is too dark for the paper (R140). So on the dark paper the ink paints off-white, with none.
 */
export function paintedInk(stored: string, backdrop: Backdrop): PaintedInk {
  const colour = paintedColour(stored, backdrop)
  return { colour, halo: inkHalo(colour, backdrop) }
}

/**
 * The ink of a Label on a shape with this stored `stroke` and `fill`, decided on the colours they
 * paint in (R139). With no fill its backdrop is the paper, and it is any ink's: the painted stroke,
 * on the halo when too dark. On a fill it is the painted stroke when that reads on the painted fill,
 * else black or white, whichever reads better, never haloed: the fill sets it off. One of the two
 * always reaches 4.5:1. Display only.
 */
export function labelInk(stroke: string, fill: string | null, backdrop: Backdrop): PaintedInk {
  if (fill === null) return paintedInk(stroke, backdrop)
  const colour = paintedColour(stroke, backdrop)
  const paintedFill = paintedColour(fill, backdrop)
  if (contrastRatio(colour, paintedFill) >= MIN_LABEL_CONTRAST) return { colour, halo: null }
  const readable = contrastRatio(LABEL_DARK, paintedFill) >= contrastRatio(LABEL_LIGHT, paintedFill) ? LABEL_DARK : LABEL_LIGHT
  return { colour: readable, halo: null }
}
