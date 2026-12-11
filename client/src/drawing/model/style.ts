import { TEXT_SIZES, type Font } from './text'

/**
 * Every Style property: stroke colour, fill, stroke width, font size and font. The
 * Current style holds them all; each shape type stores only its own subset, saved with it.
 * Colours are `#rrggbb` in either case, kept as given; `fill: null` is no fill;
 * `strokeWidth` and `fontSize` are px, any finite number > 0. No `font` is Plain (R105): a shape
 * in Plain holds no key, the Current style always holds one.
 */
export interface Style {
  stroke: string
  fill: string | null
  strokeWidth: number
  fontSize: number
  font?: Font
}

/**
 * The Style a rectangle or ellipse stores: every property, the font size and font
 * being its Label's, held whether or not it has a Label.
 */
export type BoxStyle = Style

/** The Style a line stores: everything but the fill. */
export type LineStyle = Omit<Style, 'fill'>

/**
 * The fire ink palette (FS-KP5R3 R7, R8): the ink, then the logo's coral, peach, rust and amber.
 * Stored as these values, so a drawing reads the same in either theme. `globals.css` holds the same
 * values as the `--drawing-ink*` tokens; a test holds the two equal.
 */
const PALETTE_COLOURS = ['#2B211C', '#E07A5F', '#F2A98A', '#B9583F', '#EC9B5F'] as const

/** The default style: the ink, thin 1px (FS-KP5R3 R144), no fill, font size M (Medium, 16px; R124). */
export const DEFAULT_STYLE: Readonly<Style> = Object.freeze({ stroke: PALETTE_COLOURS[0], fill: null, strokeWidth: 1, fontSize: TEXT_SIZES.M })

/** The default style the Current style starts as: DEFAULT_STYLE, font size M, in Plain (R106). */
export const DEFAULT_CURRENT_STYLE: Readonly<Style> = Object.freeze({ ...DEFAULT_STYLE, font: 'plain' })

/** Colours are kept as given in either case, so `#e07a5f` is the palette's `#E07A5F`. */
export function sameColour(a: string | null, b: string | null): boolean {
  return a === null || b === null ? a === b : a.toLowerCase() === b.toLowerCase()
}

/** A stroke-width or font-size choice: the name the panel shows and the px it sets. */
export interface SizeChoice {
  name: string
  value: number
}

/**
 * The style panel's choices, a tunable: retuning it is tuning, not a behavior
 * change. Font sizes are text's TEXT_SIZES; this only offers them. Shapes keep whatever they
 * store, so an off-palette value still paints.
 */
export const STYLE_PALETTE: Readonly<{
  strokes: readonly string[]
  fills: readonly (string | null)[]
  widths: readonly Readonly<SizeChoice>[]
  fontSizes: readonly Readonly<SizeChoice>[]
}> = Object.freeze({
  strokes: PALETTE_COLOURS,
  fills: [null, ...PALETTE_COLOURS],
  widths: [
    { name: 'thin', value: 1 },
    { name: 'medium', value: 2 },
    { name: 'thick', value: 4 },
  ],
  fontSizes: Object.entries(TEXT_SIZES).map(([name, value]) => ({ name, value })),
})

/**
 * The Arrowheads choice (FS-KP5R3 R91): no head, one head, or a head at each end. Lines store
 * the two flags, never this; a line with one head at either end reads as `'one'`.
 */
export type Arrowheads = 'none' | 'one' | 'both'

/** The Current arrowheads every mount starts with: One end, the Arrow tool's head (R94). */
export const DEFAULT_ARROWHEADS: Arrowheads = 'one'
