import { arrowheadPoints, lineShaft, type Arrowhead } from '../model/arrowhead'
import type { Box, Point } from '../model/geometry'
import { HANDLE_SIZE } from '../model/resize'
import { finishedLabel, layoutBoxLabel, layoutLineLabel, type BoxLabelLayout } from '../model/label'
import type { BoxShape, BoxType, Drawing, LineShape, ShapePreview, TextShape } from '../model/shape'
import type { Style } from '../model/style'
import { textFont, textLineHeight, textLines, type TextMeasurer } from '../model/text'
import type { CanvasExtent } from '../model/geometry'
import type { FireLook } from './fireLook'
import { HALO_BLUR, HALO_PASSES, inkHalo, labelInk, type Backdrop, type LabelInk } from './ink'

/**
 * The Style properties a box or line paints with. Its font size only sizes a Label, which a preview
 * never has, so painting a shape's outline never reads it.
 */
type PaintedStyle = Pick<Style, 'stroke' | 'fill' | 'strokeWidth'>

/** A shape being drawn and the style it paints in: the Current style it will be made with. */
export interface StyledPreview {
  shape: ShapePreview
  style: Readonly<PaintedStyle>
}

/** What the canvas shows: the committed shapes, the preview while dragging, and the selection highlight. */
export interface Scene {
  shapes: Drawing
  preview: StyledPreview | null
  /** One highlight box per selected shape, already computed. */
  selection: readonly Box[]
  /** The Marquee rectangle while one is dragged; absent or null means none. */
  marquee?: Box | null
  /** The centres of the lone selected shape's handles; absent means none. */
  handles?: readonly Point[]
  /** Lays out box Labels: the same measurer the Label editor fits them with. */
  measurer: TextMeasurer
  /**
   * The open Label edit, if any: the edited shape is in `shapes` without its Label, which the editor
   * shows; a line's gap follows the editor's `text` instead. Absent means none.
   */
  labelEdit?: { id: string; text: string } | null
  /** The shown theme's fire look: the accent and the halo too-dark ink gets on its paper. */
  look: FireLook
}

// Selection highlight: dashed, in the fire look's accent.
const SELECTION_WIDTH = 1
const SELECTION_DASH = [4, 4]

// Marquee: a thin solid accent outline over a light translucent accent fill.
const MARQUEE_WIDTH = 1
/** The fill's alpha, as a `#rrggbbaa` alpha byte (0x14 ≈ 0.08). */
const MARQUEE_FILL_ALPHA = '14'

/**
 * A fire look colour at another alpha: `alpha` is the two hex digits of a `#rrggbbaa`. Relies on
 * FireLook's contract that every colour is `#rrggbb` or `#rrggbbaa`, whatever the browser reported.
 */
const atAlpha = (lookColour: string, alpha: string): string => `${lookColour.slice(0, 7)}${alpha}`

/** The ember dot grid's spacing and dot radius, in CSS px (tunables). */
const GRID_SPACING = 24
const GRID_DOT_RADIUS = 1

/**
 * The paper under the drawing (FS-KP5R3 R7), painted first over the whole canvas: the paper colour,
 * a soft ember glow rising from the bottom edge, and the ember dot grid. Every colour is the fire
 * look's, so a theme switch repaints it. The grid is one path, so it is one fill however many dots.
 */
export function paintPaper(ctx: CanvasRenderingContext2D, { width, height }: CanvasExtent, look: FireLook): void {
  ctx.fillStyle = look.paper
  ctx.fillRect(0, 0, width, height)

  const radius = Math.max(width, height) * 0.75
  const glow = ctx.createRadialGradient(width / 2, height, 0, width / 2, height, radius)
  glow.addColorStop(0, look.glow)
  // The glow's own colour at no alpha, so the fade never passes through grey.
  glow.addColorStop(1, atAlpha(look.glow, '00'))
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, width, height)

  ctx.beginPath()
  for (let y = GRID_SPACING / 2; y < height; y += GRID_SPACING) {
    for (let x = GRID_SPACING / 2; x < width; x += GRID_SPACING) {
      ctx.moveTo(x + GRID_DOT_RADIUS, y)
      ctx.arc(x, y, GRID_DOT_RADIUS, 0, 2 * Math.PI)
    }
  }
  ctx.fillStyle = look.grid
  ctx.fill()
}

/**
 * Paints the scene onto a context already scaled to CSS pixels and cleared.
 * Canvas code only paints: shapes in list order, newest on top, each in its
 * own style as stored, then the preview in its style; then the selection
 * boxes, then the Marquee, on top. Ink (strokes, arrowheads, text) and fills paint as stored;
 * ink too dark for the paper sits on the look's halo, where the paper has one.
 */
export function paintScene(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const { look } = scene
  for (const shape of scene.shapes) {
    if (shape.type === 'line') {
      const typed = scene.labelEdit?.id === shape.id ? scene.labelEdit.text : undefined
      paintLabelledLine(ctx, shape, scene.measurer, look, typed)
    }
    else if (shape.type === 'text') paintText(ctx, shape, look)
    else {
      paintShape(ctx, shape.type, shape, shape, look)
      paintBoxLabel(ctx, shape, scene.measurer, look)
    }
  }
  if (scene.preview) paintPreview(ctx, scene.preview, look)
  if (scene.selection.length > 0) strokeSelection(ctx, scene.selection, look.accent)
  if (scene.handles && scene.handles.length > 0) paintHandles(ctx, scene.handles, look)
  if (scene.marquee) paintMarquee(ctx, scene.marquee, look.accent)
}

/**
 * Each handle an 8 px square centred on its point, filled with the paper and outlined in
 * the accent, above every shape and the highlight: one path, one fill, one stroke.
 */
function paintHandles(ctx: CanvasRenderingContext2D, handles: readonly Point[], look: FireLook): void {
  const half = HANDLE_SIZE / 2
  ctx.beginPath()
  for (const { x, y } of handles) ctx.rect(x - half, y - half, HANDLE_SIZE, HANDLE_SIZE)
  ctx.fillStyle = look.paper
  ctx.fill()
  ctx.lineWidth = HANDLE_LINE_WIDTH
  ctx.strokeStyle = look.accent
  ctx.stroke()
}

/** A handle's outline width, in CSS px. A tunable. */
const HANDLE_LINE_WIDTH = 1.5

function paintPreview(ctx: CanvasRenderingContext2D, { shape, style }: StyledPreview, backdrop: Backdrop): void {
  if (shape.type === 'line') paintLine(ctx, shape, style, backdrop)
  else paintShape(ctx, shape.type, shape.box, style, backdrop)
}

/** Painted after the highlights, solid (the highlights leave the dash off), so the two never look alike. */
function paintMarquee(ctx: CanvasRenderingContext2D, { x, y, width, height }: Box, colour: string): void {
  ctx.fillStyle = atAlpha(colour, MARQUEE_FILL_ALPHA)
  ctx.fillRect(x, y, width, height)
  ctx.lineWidth = MARQUEE_WIDTH
  ctx.strokeStyle = colour
  ctx.strokeRect(x, y, width, height)
}

function strokeSelection(ctx: CanvasRenderingContext2D, boxes: readonly Box[], accent: string): void {
  ctx.lineWidth = SELECTION_WIDTH
  ctx.strokeStyle = accent
  ctx.setLineDash(SELECTION_DASH)
  for (const box of boxes) ctx.strokeRect(box.x, box.y, box.width, box.height)
  // Leave the context solid so the next paint's shapes are not dashed.
  ctx.setLineDash([])
}

type LineGeometry = Pick<LineShape, 'x1' | 'y1' | 'x2' | 'y2' | 'startArrow' | 'endArrow'>
/**
 * Runs `paintInk` so that `ink`, when too dark for the canvas, stands out on a soft halo:
 * `HALO_PASSES` times with a zero-offset shadow in the halo colour, blurred `HALO_BLUR` CSS px
 * (scaled by the transform), then once with the shadow off, so the ink itself is crisp on top
 * and the next paint has no shadow. Readable ink is painted once, with no halo.
 */
function withHalo(ctx: CanvasRenderingContext2D, ink: string, backdrop: Backdrop, paintInk: () => void): void {
  withHaloOf(ctx, inkHalo(ink, backdrop), paintInk)
}

/** `withHalo` with the halo already decided: `null` paints the ink once, with none. */
function withHaloOf(ctx: CanvasRenderingContext2D, halo: string | null, paintInk: () => void): void {
  if (halo) {
    ctx.shadowColor = halo
    ctx.shadowBlur = HALO_BLUR * ctx.getTransform().a
    for (let pass = 0; pass < HALO_PASSES; pass++) paintInk()
    ctx.shadowBlur = 0
    ctx.shadowColor = 'transparent'
  }
  paintInk()
}

/** Strokes the current outline (`stroke`) in `ink` at `width`, on its halo when too dark. */
function strokeInk(ctx: CanvasRenderingContext2D, ink: string, width: number, backdrop: Backdrop, stroke: () => void): void {
  ctx.lineWidth = width
  ctx.strokeStyle = ink
  withHalo(ctx, ink, backdrop, stroke)
}

/**
 * A straight stroke from start to end, stopping at the base of each arrowhead,
 * then a filled triangle in the stroke colour at each flagged end. A zero-length line paints
 * nothing. A too-dark line paints every halo pass of shaft and heads before its crisp ink,
 * so no halo lightens the ink.
 */
function paintLine(
  ctx: CanvasRenderingContext2D,
  line: LineGeometry,
  { stroke, strokeWidth }: Readonly<Pick<LineShape, 'stroke' | 'strokeWidth'>>,
  backdrop: Backdrop,
): void {
  const { x1, y1, x2, y2 } = line
  const shaft = lineShaft({ ...line, strokeWidth })
  const start = { x: x1, y: y1 }
  const end = { x: x2, y: y2 }
  const heads = [
    line.startArrow ? arrowheadPoints(start, end, strokeWidth) : null,
    line.endArrow ? arrowheadPoints(end, start, strokeWidth) : null,
  ].filter((head): head is Arrowhead => head !== null)
  ctx.lineWidth = strokeWidth
  ctx.strokeStyle = stroke
  ctx.fillStyle = stroke
  withHalo(ctx, stroke, backdrop, () => {
    if (shaft) {
      ctx.beginPath()
      ctx.moveTo(shaft.x1, shaft.y1)
      ctx.lineTo(shaft.x2, shaft.y2)
      ctx.stroke()
    }
    for (const head of heads) {
      traceArrowhead(ctx, head)
      ctx.fill()
    }
  })
}

function traceArrowhead(ctx: CanvasRenderingContext2D, [tip, left, right]: Arrowhead): void {
  ctx.beginPath()
  ctx.moveTo(tip.x, tip.y)
  ctx.lineTo(left.x, left.y)
  ctx.lineTo(right.x, right.y)
  ctx.closePath()
}

/**
 * One `fillText` per line in the text's stroke colour, line `i`'s box starting at
 * `y + i × lineHeight`, so it lands where the overlay's textarea showed it. A too-dark text paints
 * every line's halo before any line's crisp ink. CSS centres the font's ascent + descent in the
 * line box, so each line sits on its alphabetic baseline at
 * `lineTop + (lineHeight − (ascent + descent)) / 2 + ascent`. Where the context reports no font box
 * (no canvas, e.g. jsdom), it falls back to a top baseline plus the em-based half-leading
 * `(lineHeight − fontSize) / 2`. The font box depends only on the font, so it is measured once per
 * shape on a fixed sample.
 */
function paintText(ctx: CanvasRenderingContext2D, { x, y, text, fontSize, stroke }: TextShape, backdrop: Backdrop): void {
  const lineHeight = textLineHeight(fontSize)
  const baselineOffset = setTextFont(ctx, fontSize)
  const lines = textLines(text)
  ctx.fillStyle = stroke
  withHalo(ctx, stroke, backdrop, () => lines.forEach((line, i) => ctx.fillText(line, x, y + i * lineHeight + baselineOffset)))
}

/**
 * Sets the font and baseline for text at `fontSize` and returns where, below a line box's top, its
 * baseline sits (see `paintText`).
 */
function setTextFont(ctx: CanvasRenderingContext2D, fontSize: number): number {
  const lineHeight = textLineHeight(fontSize)
  ctx.font = textFont(fontSize)
  const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = ctx.measureText('M')
  const hasFontBox = Boolean(ascent && descent)
  ctx.textBaseline = hasFontBox ? 'alphabetic' : 'top'
  return hasFontBox ? (lineHeight - (ascent + descent)) / 2 + ascent : (lineHeight - fontSize) / 2
}

/**
 * A box's Label, laid out afresh from its full text on every paint: each line filled at its
 * laid-out place, in the font of text, in the ink that reads on its backdrop: on a fill, the stroke
 * colour when it reads there, else black or white; unfilled, the stroke colour on the halo when too
 * dark. The layout already keeps every line inside the label area; the clip to the inside of the
 * stroke also holds glyphs that overhang their measured box, so nothing of a Label ever paints
 * outside its shape.
 */
function paintBoxLabel(ctx: CanvasRenderingContext2D, shape: BoxShape, measurer: TextMeasurer, backdrop: Backdrop): void {
  if (shape.label === undefined) return
  const layout = layoutBoxLabel(shape.label, shape, measurer)
  if (layout.lines.length === 0) return
  ctx.save()
  clipInsideStroke(ctx, shape)
  fillLabel(ctx, layout, labelInk(shape.stroke, shape.fill, backdrop))
  ctx.restore()
}

/** Fills each laid-out line of a Label in the font of text, in `ink` on its halo, if any. */
function fillLabel(ctx: CanvasRenderingContext2D, { fontSize, lines }: Pick<BoxLabelLayout, 'fontSize' | 'lines'>, ink: LabelInk): void {
  const baselineOffset = setTextFont(ctx, fontSize)
  ctx.fillStyle = ink.colour
  withHaloOf(ctx, ink.halo, () => lines.forEach((line) => ctx.fillText(line.text, line.x, line.y + baselineOffset)))
}

/**
 * Half the side of the clip region a line is painted in around its label box: farther than any
 * canvas, and any line's arrowheads and halo, reach.
 */
const LINE_CLIP_EXTENT = 1e6

/**
 * A line and its Label. Unlabelled, the line paints as it always has.
 * Labelled, everything the line draws (shaft, halo passes, arrowheads) is clipped out of the label
 * box by an even-odd clip, so the gap shows whatever lies under it and is never a painted patch;
 * then the Label is filled at the midpoint, unclipped, so it may run past the line's
 * ends, even on a line too short to show or of zero length.
 *
 * While its Label is edited (`typed` given), the gap is the one finishing with `typed` would leave,
 * and no Label is filled: the editor shows it there.
 */
function paintLabelledLine(
  ctx: CanvasRenderingContext2D,
  line: LineShape,
  measurer: TextMeasurer,
  backdrop: Backdrop,
  typed?: string,
): void {
  const label = typed === undefined ? line.label : finishedLabel(typed)
  if (label === undefined) {
    paintLine(ctx, line, line, backdrop)
    return
  }
  const layout = layoutLineLabel(label, line, measurer)
  const { x, y, width, height } = layout.box
  ctx.save()
  ctx.beginPath()
  ctx.rect(-LINE_CLIP_EXTENT, -LINE_CLIP_EXTENT, 2 * LINE_CLIP_EXTENT, 2 * LINE_CLIP_EXTENT)
  ctx.rect(x, y, width, height)
  ctx.clip('evenodd')
  paintLine(ctx, line, line, backdrop)
  ctx.restore()
  // A line has no fill: its Label's backdrop is the canvas.
  if (typed === undefined) fillLabel(ctx, layout, labelInk(line.stroke, null, backdrop))
}

function clipInsideStroke(ctx: CanvasRenderingContext2D, { type, x, y, width, height, strokeWidth }: BoxShape): void {
  const half = strokeWidth / 2
  const innerWidth = Math.max(0, width - strokeWidth)
  const innerHeight = Math.max(0, height - strokeWidth)
  ctx.beginPath()
  if (type === 'rectangle') ctx.rect(x + half, y + half, innerWidth, innerHeight)
  else ctx.ellipse(x + width / 2, y + height / 2, innerWidth / 2, innerHeight / 2, 0, 0, 2 * Math.PI)
  ctx.clip()
}

/** The fill (if any, as stored) goes under the stroke, so a wide stroke is never half-covered by it. */
function paintShape(ctx: CanvasRenderingContext2D, type: BoxType, box: Box, style: Readonly<PaintedStyle>, backdrop: Backdrop): void {
  if (style.fill !== null) ctx.fillStyle = style.fill
  switch (type) {
    case 'rectangle':
      if (style.fill !== null) ctx.fillRect(box.x, box.y, box.width, box.height)
      strokeInk(ctx, style.stroke, style.strokeWidth, backdrop, () => ctx.strokeRect(box.x, box.y, box.width, box.height))
      return
    case 'ellipse': {
      // Inscribed in the bounding box.
      const rx = box.width / 2
      const ry = box.height / 2
      ctx.beginPath()
      ctx.ellipse(box.x + rx, box.y + ry, rx, ry, 0, 0, 2 * Math.PI)
      if (style.fill !== null) ctx.fill()
      strokeInk(ctx, style.stroke, style.strokeWidth, backdrop, () => ctx.stroke())
      return
    }
  }
}
