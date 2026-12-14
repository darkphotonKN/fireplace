import { chevronArms, curveShaft, headLook, lineArrowheads, lineShaft, notchPoint, pieceArrowheads, pieceShaft, sketchArms, type Arrowhead, type HeadLook } from '../model/arrowhead'
import { boxCentre, trimmedPiece } from '../model/bind'
import { cornerRadius, type Corners } from '../model/corners'
import { isBent, type CurvePiece } from '../model/curve'
import type { Box, Point } from '../model/geometry'
import { HANDLE_SIZE } from '../model/resize'
import { finishedLabel, layoutBoxLabel, layoutLineLabel, type BoxLabelLayout } from '../model/label'
import type { Segment } from '../model/bounds'
import type { ArrowFlags, BoxShape, BoxType, Drawing, LineShape, PenShape, ShapePreview, TextShape } from '../model/shape'
import type { Style } from '../model/style'
import { fontOf, textFont, textLineHeight, textLines, type Font, type FontFamilies, type TextMeasurer } from '../model/text'
import type { Size } from './canvasSize'
import type { FireLook } from './fireLook'
import { HALO_BLUR, HALO_PASSES, labelInk, paintedColour, paintedInk, type Backdrop, type PaintedInk } from './ink'
import { GRID_SPACING, gridSpacing, type View } from './view'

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
  /**
   * The box a line end being placed snaps to (FS-KP5R3 R175), outlined in the accent; absent or
   * null means none. Never in a thumbnail.
   */
  snap?: BoxShape | null
  /** The centres of the lone selected shape's handles; absent means none. */
  handles?: readonly Point[]
  /** Lays out box Labels: the same measurer the Label editor fits them with. */
  measurer: TextMeasurer
  /**
   * The family each face paints in, the measurer's own (FS-KP5R3 R108). Required: a default here
   * would paint in faces the measurer doesn't measure in.
   */
  families: FontFamilies
  /**
   * The open Label edit, if any: the edited shape is in `shapes` without its Label, which the editor
   * shows; a line's gap follows the editor's `text` instead. Absent means none.
   */
  labelEdit?: { id: string; text: string } | null
  /** The shown theme's fire look: the accent and the halo too-dark ink gets on its paper. */
  look: FireLook
  /**
   * The view's zoom the scene is painted at. The highlight, the handles and the Marquee keep their
   * size on screen, so they are painted at their screen sizes divided by it (FS-KP5R3 R85); shapes
   * scale. Absent means 100%.
   */
  zoom?: number
}

// Selection highlight: dashed, in the fire look's accent. Screen px, as is the Marquee's outline.
const SELECTION_WIDTH = 1
const SELECTION_DASH = [4, 4]

// The snap outline (R175): solid, in the accent, this wide and this far outside the box's outline,
// in screen px at every zoom. Tunables.
const SNAP_WIDTH = 2
const SNAP_GAP = 4

// Marquee: a thin solid accent outline over a light translucent accent fill.
const MARQUEE_WIDTH = 1
/** The fill's alpha, as a `#rrggbbaa` alpha byte (0x14 ≈ 0.08). */
const MARQUEE_FILL_ALPHA = '14'

/**
 * A fire look colour at another alpha: `alpha` is the two hex digits of a `#rrggbbaa`. Relies on
 * FireLook's contract that every colour is `#rrggbb` or `#rrggbbaa`, whatever the browser reported.
 */
const atAlpha = (lookColour: string, alpha: string): string => `${lookColour.slice(0, 7)}${alpha}`

/** The ember dot grid's dot radius, in screen px at every zoom (a tunable). */
const GRID_DOT_RADIUS = 1

/**
 * The glow's alpha at the top edge, as a share of the token's alpha at the bottom edge (R114): a
 * tunable reading of "only a little less warm" at the top.
 */
const GLOW_TOP_SHARE = 0.7

/**
 * A fire look colour with its alpha scaled by `share`. An opaque `#rrggbb` counts as alpha `ff`;
 * relies on FireLook's colour contract, as `atAlpha` does.
 */
function scaledAlpha(lookColour: string, share: number): string {
  const alpha = lookColour.length === 9 ? parseInt(lookColour.slice(7), 16) : 255
  return atAlpha(lookColour, Math.round(alpha * share).toString(16).padStart(2, '0'))
}

/**
 * The paper under the drawing (FS-KP5R3 R7) is two paints: this one, first, in screen space, then
 * `paintGrid` through the view. Every colour is the fire look's, so a theme switch repaints it.
 *
 * The paper colour and the ember glow over the whole canvas (R111, R113, R114). These stay fixed to
 * the view (R87, R115): they paint in screen space and never move with a pan or zoom. The glow is one vertical linear gradient, the
 * same in every column: the token's alpha at the bottom edge, `GLOW_TOP_SHARE` of it at the top, in
 * the glow's own colour throughout, so it never passes through grey and has no hot spot. A look with
 * no glow paints the paper alone.
 */
export function paintGround(ctx: CanvasRenderingContext2D, { width, height }: Size, look: FireLook): void {
  ctx.fillStyle = look.paper
  ctx.fillRect(0, 0, width, height)
  // A flat paper (every chosen paper but Warm, R157) has no glow.
  if (look.glow === null) return

  const glow = ctx.createLinearGradient(0, height, 0, 0)
  glow.addColorStop(0, look.glow)
  glow.addColorStop(1, scaledAlpha(look.glow, GLOW_TOP_SHARE))
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, width, height)
}

/**
 * Sets `ctx`, scaled to CSS px, to paint through `view` (R78): from here on it takes drawing
 * coordinates and paints them where the view shows them. Multiplies the transform in force, so a
 * context already through a view must be reset first; the canvas's next repaint resets it.
 */
export function applyView(ctx: CanvasRenderingContext2D, { x, y, zoom }: View): void {
  ctx.transform(zoom, 0, 0, zoom, -x * zoom, -y * zoom)
}

/**
 * The ember dot grid over `area`, in drawing space on a context already set to the view (R87): dots
 * anchored to drawing space, from half a spacing in, so they move and scale with the shapes. At
 * `zoom` each dot is `GRID_DOT_RADIUS` screen px and the spacing doubles until dots are far enough
 * apart (`gridSpacing`), so the paint stays bounded however far out the view is. One path, one fill.
 */
export function paintGrid(ctx: CanvasRenderingContext2D, area: Box, zoom: number, colour: string): void {
  const spacing = gridSpacing(zoom)
  const radius = GRID_DOT_RADIUS / zoom
  // The first dot at or past the area's edge, less a radius, so an edge dot still shows its part.
  const first = (from: number) => GRID_SPACING / 2 + Math.ceil((from - radius - GRID_SPACING / 2) / spacing) * spacing
  const right = area.x + area.width + radius
  const bottom = area.y + area.height + radius
  ctx.beginPath()
  for (let y = first(area.y); y < bottom; y += spacing) {
    for (let x = first(area.x); x < right; x += spacing) {
      ctx.moveTo(x + radius, y)
      ctx.arc(x, y, radius, 0, 2 * Math.PI)
    }
  }
  ctx.fillStyle = colour
  ctx.fill()
}

/**
 * Paints the scene onto a context already scaled to CSS pixels and cleared.
 * Canvas code only paints: shapes in list order, newest on top, each in its
 * own style as stored, then the preview in its style; then the selection
 * boxes, then the Marquee, on top. A line with a bound end paints trimmed at its box (R173), and
 * the snap target's outline paints over the shapes, under the highlight (R175). Ink (strokes, arrowheads, text) and fills paint as stored, but
 * the ink itself paints in the look's painted ink (FS-KP5R3 R137); a painted ink too dark for the
 * paper sits on the look's halo, where the paper has one.
 */
export function paintScene(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const { look, zoom = 1, families } = scene
  for (const shape of scene.shapes) {
    if (shape.type === 'line') {
      const typed = scene.labelEdit?.id === shape.id ? scene.labelEdit.text : undefined
      paintLabelledLine(ctx, shape, scene.shapes, scene.measurer, families, look, typed)
    }
    else if (shape.type === 'text') paintText(ctx, shape, families, look)
    else if (shape.type === 'pen') paintPen(ctx, shape.points, shape, look)
    else {
      paintShape(ctx, shape.type, shape, shape, look)
      paintBoxLabel(ctx, shape, scene.measurer, families, look)
    }
  }
  if (scene.preview) paintPreview(ctx, scene.preview, scene.shapes, look)
  if (scene.snap) paintSnapOutline(ctx, scene.snap, look.accent, zoom)
  if (scene.selection.length > 0) strokeSelection(ctx, scene.selection, look.accent, zoom)
  if (scene.handles && scene.handles.length > 0) paintHandles(ctx, scene.handles, look, zoom)
  if (scene.marquee) paintMarquee(ctx, scene.marquee, look.accent, zoom)
}

/**
 * Each handle an 8 screen px square centred on its point, filled with the paper and outlined in
 * the accent, above every shape and the highlight: one path, one fill, one stroke.
 */
function paintHandles(ctx: CanvasRenderingContext2D, handles: readonly Point[], look: FireLook, zoom: number): void {
  const side = HANDLE_SIZE / zoom
  const half = side / 2
  ctx.beginPath()
  for (const { x, y } of handles) ctx.rect(x - half, y - half, side, side)
  ctx.fillStyle = look.paper
  ctx.fill()
  ctx.lineWidth = HANDLE_LINE_WIDTH / zoom
  ctx.strokeStyle = look.accent
  ctx.stroke()
}

/** A handle's outline width, in screen px. A tunable. */
const HANDLE_LINE_WIDTH = 1.5

/**
 * The snap target's outline (R175): `SNAP_GAP` screen px outside its box's outline, a rectangle's
 * rectangle or an ellipse's ellipse, solid, `SNAP_WIDTH` screen px wide, in the accent.
 */
function paintSnapOutline(ctx: CanvasRenderingContext2D, box: BoxShape, accent: string, zoom: number): void {
  const gap = SNAP_GAP / zoom
  ctx.lineWidth = SNAP_WIDTH / zoom
  ctx.strokeStyle = accent
  if (box.type === 'rectangle') {
    ctx.strokeRect(box.x - gap, box.y - gap, box.width + 2 * gap, box.height + 2 * gap)
    return
  }
  const { x, y } = boxCentre(box)
  ctx.beginPath()
  ctx.ellipse(x, y, box.width / 2 + gap, box.height / 2 + gap, 0, 0, 2 * Math.PI)
  ctx.stroke()
}

/**
 * The preview, a line trimmed at the boxes in `shapes` its ends are bound to (R171, R173), a Pen
 * stroke as it will paint (R189).
 */
function paintPreview(ctx: CanvasRenderingContext2D, { shape, style }: StyledPreview, shapes: Drawing, backdrop: Backdrop): void {
  if (shape.type === 'line') paintLine(ctx, shape, style, backdrop, trimmedPiece(shape, shapes))
  else if (shape.type === 'pen') paintPen(ctx, shape.points, style, backdrop)
  // A rectangle's draft paints with the corners it will be drawn with (FS-KP5R3 R133).
  else paintShape(ctx, shape.type, { ...shape.box, corners: shape.corners }, style, backdrop)
}

/** Painted after the highlights, solid (the highlights leave the dash off), so the two never look alike. */
function paintMarquee(ctx: CanvasRenderingContext2D, { x, y, width, height }: Box, colour: string, zoom: number): void {
  ctx.fillStyle = atAlpha(colour, MARQUEE_FILL_ALPHA)
  ctx.fillRect(x, y, width, height)
  ctx.lineWidth = MARQUEE_WIDTH / zoom
  ctx.strokeStyle = colour
  ctx.strokeRect(x, y, width, height)
}

function strokeSelection(ctx: CanvasRenderingContext2D, boxes: readonly Box[], accent: string, zoom: number): void {
  ctx.lineWidth = SELECTION_WIDTH / zoom
  ctx.strokeStyle = accent
  ctx.setLineDash(SELECTION_DASH.map((length) => length / zoom))
  for (const box of boxes) ctx.strokeRect(box.x, box.y, box.width, box.height)
  // Leave the context solid so the next paint's shapes are not dashed.
  ctx.setLineDash([])
}

type LineGeometry = Pick<LineShape, 'x1' | 'y1' | 'x2' | 'y2' | 'startArrow' | 'endArrow' | 'bend'>
/**
 * Runs `paintInk` so that an ink too dark for the canvas (`halo` given) stands out on a soft halo:
 * `HALO_PASSES` times with a zero-offset shadow in the halo colour, blurred `HALO_BLUR` CSS px
 * (scaled by the transform), then once with the shadow off, so the ink itself is crisp on top
 * and the next paint has no shadow. `null` paints readable ink once, with no halo.
 */
function withHalo(ctx: CanvasRenderingContext2D, halo: string | null, paintInk: () => void): void {
  if (halo) {
    ctx.shadowColor = halo
    ctx.shadowBlur = HALO_BLUR * ctx.getTransform().a
    for (let pass = 0; pass < HALO_PASSES; pass++) paintInk()
    ctx.shadowBlur = 0
    ctx.shadowColor = 'transparent'
  }
  paintInk()
}

/** Strokes the current outline (`stroke`) in stored `ink`'s painted colour at `width`, on its halo when too dark. */
function strokeInk(ctx: CanvasRenderingContext2D, ink: string, width: number, backdrop: Backdrop, stroke: () => void): void {
  const { colour, halo } = paintedInk(ink, backdrop)
  ctx.lineWidth = width
  ctx.strokeStyle = colour
  withHalo(ctx, halo, stroke)
}

/**
 * A stroke from start to end, the curve when bent, stopping at the base of each arrowhead, then a
 * filled triangle in the stroke colour at each flagged end, along the curve's tangent there when
 * bent (FS-KP5R3 R102). A zero-length line paints nothing. A too-dark line paints every halo pass of shaft and heads before its crisp ink,
 * so no halo lightens the ink. Given its `piece`, the part a bound end leaves showing (R173), it
 * paints that piece the same way: heads at its ends along its tangent, the shaft between their bases.
 */
function paintLine(
  ctx: CanvasRenderingContext2D,
  line: LineGeometry,
  { stroke, strokeWidth, font }: Readonly<Pick<LineShape, 'stroke' | 'strokeWidth' | 'font'>>,
  backdrop: Backdrop,
  piece: CurvePiece | null = null,
): void {
  const bent = isBent(line)
  // The heads are drawn in the line's font's look (§Change: Arrowheads by font); the shaft stays plain.
  const look = headLook({ font })
  const { curve, shaft, heads } = piece ? pieceParts(piece, bent, line, strokeWidth, look) : {
    curve: bent ? curveShaft({ ...line, strokeWidth }, look) : null,
    shaft: bent ? null : lineShaft({ ...line, strokeWidth }, look),
    heads: lineArrowheads({ ...line, strokeWidth }),
  }
  const { colour, halo } = paintedInk(stroke, backdrop)
  ctx.lineWidth = strokeWidth
  ctx.strokeStyle = colour
  ctx.fillStyle = colour
  withHalo(ctx, halo, () => {
    if (curve) {
      traceCurve(ctx, curve)
      ctx.stroke()
    } else if (shaft) {
      ctx.beginPath()
      ctx.moveTo(shaft.x1, shaft.y1)
      ctx.lineTo(shaft.x2, shaft.y2)
      ctx.stroke()
    }
    for (const head of heads) paintArrowhead(ctx, head, look)
  })
}

/**
 * A Pen stroke (FS-KP5R3 R189): one smooth path from its first point, a quadratic curve through each
 * inner point joined at the midpoints between points, ending on its last; two points a straight
 * segment; one point a filled round dot its width across. Round caps and joins at a fixed width,
 * in the painted ink on its halo when too dark (R137, R8), as a line's stroke. The caps and joins
 * are restored after, so no other shape takes them.
 */
function paintPen(
  ctx: CanvasRenderingContext2D,
  points: readonly number[],
  { stroke, strokeWidth }: Readonly<Pick<PenShape, 'stroke' | 'strokeWidth'>>,
  backdrop: Backdrop,
): void {
  ctx.save()
  if (points.length === 2) {
    const { colour, halo } = paintedInk(stroke, backdrop)
    ctx.fillStyle = colour
    withHalo(ctx, halo, () => {
      ctx.beginPath()
      ctx.arc(points[0], points[1], strokeWidth / 2, 0, 2 * Math.PI)
      ctx.fill()
    })
  } else {
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    strokeInk(ctx, stroke, strokeWidth, backdrop, () => {
      tracePen(ctx, points)
      ctx.stroke()
    })
  }
  ctx.restore()
}

/** The smoothed path through two or more points (see `paintPen`). */
function tracePen(ctx: CanvasRenderingContext2D, points: readonly number[]): void {
  const count = points.length / 2
  const x = (i: number) => points[2 * i]
  const y = (i: number) => points[2 * i + 1]
  ctx.beginPath()
  ctx.moveTo(x(0), y(0))
  if (count === 2) {
    ctx.lineTo(x(1), y(1))
    return
  }
  for (let i = 1; i < count - 2; i++) ctx.quadraticCurveTo(x(i), y(i), (x(i) + x(i + 1)) / 2, (y(i) + y(i + 1)) / 2)
  ctx.quadraticCurveTo(x(count - 2), y(count - 2), x(count - 1), y(count - 1))
}

/** What a line paints: a bent shaft, or a straight one, and its heads. */
interface LineParts {
  curve: CurvePiece | null
  shaft: Segment | null
  heads: Arrowhead[]
}

/** The parts of a trimmed line's painted `piece` (R173): a straight line's piece is straight, so its shaft is a segment. */
function pieceParts(piece: CurvePiece, bent: boolean, arrows: Readonly<ArrowFlags>, strokeWidth: number, look: HeadLook): LineParts {
  const along = pieceShaft(piece, arrows, strokeWidth, look)
  const heads = pieceArrowheads(piece, arrows, strokeWidth)
  if (bent || !along) return { curve: along, shaft: null, heads }
  return { curve: null, shaft: { x1: along.start.x, y1: along.start.y, x2: along.end.x, y2: along.end.y }, heads }
}

/** A piece of a bent line's curve: its shaft between the heads' bases (FS-KP5R3 R102). */
function traceCurve(ctx: CanvasRenderingContext2D, { start, control, end }: CurvePiece): void {
  ctx.beginPath()
  ctx.moveTo(start.x, start.y)
  ctx.quadraticCurveTo(control.x, control.y, end.x, end.y)
}

/**
 * One head in its look, in the colour and width already set: solid a filled triangle, notched the
 * triangle with a notch cut into its base, both filled; sketch two bowed arms with round ends, and
 * chevron two straight arms with a sharp join, both stroked. Caps and joins are restored after.
 */
function paintArrowhead(ctx: CanvasRenderingContext2D, head: Arrowhead, look: HeadLook): void {
  const [tip, left, right] = head
  ctx.beginPath()
  if (look === 'solid' || look === 'notched') {
    ctx.moveTo(tip.x, tip.y)
    ctx.lineTo(left.x, left.y)
    if (look === 'notched') {
      const notch = notchPoint(head)
      ctx.lineTo(notch.x, notch.y)
    }
    ctx.lineTo(right.x, right.y)
    ctx.closePath()
    ctx.fill()
    return
  }
  ctx.save()
  if (look === 'sketch') {
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const { control, end } of sketchArms(head)) {
      ctx.moveTo(tip.x, tip.y)
      ctx.quadraticCurveTo(control.x, control.y, end.x, end.y)
    }
  } else {
    const [a, b] = chevronArms(head)
    ctx.lineCap = 'butt'
    ctx.lineJoin = 'miter'
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(tip.x, tip.y)
    ctx.lineTo(b.x, b.y)
  }
  ctx.stroke()
  ctx.restore()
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
function paintText(ctx: CanvasRenderingContext2D, shape: TextShape, families: FontFamilies, backdrop: Backdrop): void {
  const { x, y, text, fontSize, stroke } = shape
  const lineHeight = textLineHeight(fontSize)
  const baselineOffset = setTextFont(ctx, fontSize, fontOf(shape), families)
  const lines = textLines(text)
  const { colour, halo } = paintedInk(stroke, backdrop)
  ctx.fillStyle = colour
  withHalo(ctx, halo, () => lines.forEach((line, i) => ctx.fillText(line, x, y + i * lineHeight + baselineOffset)))
}

/**
 * Sets the font and baseline for text at `fontSize` in `font` and returns where, below a line box's
 * top, its baseline sits (see `paintText`).
 */
function setTextFont(ctx: CanvasRenderingContext2D, fontSize: number, font: Font, families: FontFamilies): number {
  const lineHeight = textLineHeight(fontSize)
  ctx.font = textFont(fontSize, font, families)
  const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = ctx.measureText('M')
  const hasFontBox = Boolean(ascent && descent)
  ctx.textBaseline = hasFontBox ? 'alphabetic' : 'top'
  return hasFontBox ? (lineHeight - (ascent + descent)) / 2 + ascent : (lineHeight - fontSize) / 2
}

/**
 * A box's Label, laid out afresh from its full text on every paint: each line filled at its
 * laid-out place, in the shape's face, in the ink that reads on its backdrop: on a fill, the stroke
 * colour when it reads there, else black or white; unfilled, the stroke colour on the halo when too
 * dark. The layout already keeps every line inside the label area; the clip to the inside of the
 * stroke also holds glyphs that overhang their measured box, so nothing of a Label ever paints
 * outside its shape.
 */
function paintBoxLabel(
  ctx: CanvasRenderingContext2D,
  shape: BoxShape,
  measurer: TextMeasurer,
  families: FontFamilies,
  backdrop: Backdrop,
): void {
  if (shape.label === undefined) return
  const layout = layoutBoxLabel(shape.label, shape, measurer)
  if (layout.lines.length === 0) return
  ctx.save()
  clipInsideStroke(ctx, shape)
  fillLabel(ctx, layout, textFace(shape, families), labelInk(shape.stroke, shape.fill, backdrop))
  ctx.restore()
}

/** A Label's face: its shape's font, and the families to resolve it with. */
interface TextFace {
  font: Font
  families: FontFamilies
}

const textFace = (shape: { font?: Font }, families: FontFamilies): TextFace => ({ font: fontOf(shape), families })

/** Fills each laid-out line of a Label in its face, in `ink` on its halo, if any. */
function fillLabel(
  ctx: CanvasRenderingContext2D,
  { fontSize, lines }: Pick<BoxLabelLayout, 'fontSize' | 'lines'>,
  { font, families }: TextFace,
  ink: PaintedInk,
): void {
  const baselineOffset = setTextFont(ctx, fontSize, font, families)
  ctx.fillStyle = ink.colour
  withHalo(ctx, ink.halo, () => lines.forEach((line) => ctx.fillText(line.text, line.x, line.y + baselineOffset)))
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
  shapes: Drawing,
  measurer: TextMeasurer,
  families: FontFamilies,
  backdrop: Backdrop,
  typed?: string,
): void {
  const label = typed === undefined ? line.label : finishedLabel(typed)
  // Its Label stays at the stored curve's middle (R174); only the stroke and heads are trimmed.
  const piece = trimmedPiece(line, shapes)
  if (label === undefined) {
    paintLine(ctx, line, line, backdrop, piece)
    return
  }
  const layout = layoutLineLabel(label, line, measurer)
  const { x, y, width, height } = layout.box
  ctx.save()
  ctx.beginPath()
  ctx.rect(-LINE_CLIP_EXTENT, -LINE_CLIP_EXTENT, 2 * LINE_CLIP_EXTENT, 2 * LINE_CLIP_EXTENT)
  ctx.rect(x, y, width, height)
  ctx.clip('evenodd')
  paintLine(ctx, line, line, backdrop, piece)
  ctx.restore()
  // A line has no fill: its Label's backdrop is the canvas.
  if (typed === undefined) fillLabel(ctx, layout, textFace(line, families), labelInk(line.stroke, null, backdrop))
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

/**
 * A box and, for a rectangle, its corners: none is Round, as for a preview, which carries none yet.
 * Only the painted outline is rounded; hit-testing, bounds and the Label clip stay the box (R136).
 */
type PaintedBox = Box & { corners?: Corners }

/**
 * The fill (if any, in its painted colour) goes under the stroke, so a wide stroke is never half-covered by it.
 * A rectangle's fill and stroke follow one path, its box with rounded corners, the stroke centred on
 * the edge (FS-KP5R3 R135).
 */
function paintShape(ctx: CanvasRenderingContext2D, type: BoxType, box: PaintedBox, style: Readonly<PaintedStyle>, backdrop: Backdrop): void {
  if (style.fill !== null) ctx.fillStyle = paintedColour(style.fill, backdrop)
  switch (type) {
    case 'rectangle':
      ctx.beginPath()
      ctx.roundRect(box.x, box.y, box.width, box.height, cornerRadius(box))
      if (style.fill !== null) ctx.fill()
      strokeInk(ctx, style.stroke, style.strokeWidth, backdrop, () => ctx.stroke())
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
