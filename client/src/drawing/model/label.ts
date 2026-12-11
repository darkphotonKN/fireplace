import { curveMiddle } from './curve'
import type { Box } from './geometry'
import type { BoxShape, LineShape, Shape } from './shape'
import { fontOf, isBlankText, textLineHeight, textLines, type TextMeasurer } from './text'

/** The smallest size a box Label shrinks to, in px. A tunable. */
export const MIN_LABEL_SIZE = 12

/** Space between a box's stroke and its Label, in px, on top of half the stroke. A tunable. */
export const LABEL_PADDING = 8

/** Ends the last visible line of a Label cut off at the minimum size. */
const ELLIPSIS = '…'

/** What a box needs to lay out its Label: its geometry, stroke width, font size and font (none is Plain). */
export type LabelledBox = Pick<BoxShape, 'type' | 'x' | 'y' | 'width' | 'height' | 'strokeWidth' | 'fontSize' | 'font'>

/** One line's width at a size, in the face of the Label being laid out. */
type LineWidth = (line: string, size: number) => number

/** `measurer` bound to the face of `shape`, so every measure of its Label is in that face (FS-KP5R3 R108). */
function widthIn(measurer: TextMeasurer, shape: { font?: BoxShape['font'] }): LineWidth {
  const font = fontOf(shape)
  return (line, size) => measurer.lineWidth(line, size, font)
}

/**
 * The most characters a Label may have, counted as Unicode code points. The servers store the
 * document opaquely, so this cap lives here alone.
 */
export const MAX_LABEL_LENGTH = 200

/** `text` cut to its first MAX_LABEL_LENGTH code points, or `text` itself when it is no longer. */
export function capLabel(text: string): string {
  // A string never has fewer UTF-16 units than code points, so a short one needs no counting.
  if (text.length <= MAX_LABEL_LENGTH) return text
  const chars = Array.from(text)
  return chars.length <= MAX_LABEL_LENGTH ? text : chars.slice(0, MAX_LABEL_LENGTH).join('')
}

/** The Label a finish with `text` leaves: none when blank, else `text` exactly as typed. */
export function finishedLabel(text: string): string | undefined {
  return isBlankText(text) ? undefined : text
}

/** Whether `shape` may carry a Label: a rectangle, an ellipse or a line; never a text or a Pen stroke (FS-KP5R3 R192). */
export function isLabelled(shape: Shape): shape is BoxShape | LineShape {
  return shape.type !== 'text' && shape.type !== 'pen'
}

/** `shape` with its Label set to `label`, or with no `label` key at all when undefined. */
export function relabel<T extends BoxShape | LineShape>(shape: T, label: string | undefined): T {
  const next = { ...shape }
  if (label === undefined) delete next.label
  else next.label = label
  return next
}

/** One laid-out line: its text and the top-left and width of its box, one line height tall. */
export interface LabelLine {
  text: string
  x: number
  y: number
  width: number
}

/**
 * A box Label as painted: the size it was fitted at, its line height, and its lines,
 * centred in the label area. No lines means nothing is painted. Never stored.
 */
export interface BoxLabelLayout {
  fontSize: number
  lineHeight: number
  lines: LabelLine[]
}

/**
 * Where a box lays out its Label: a rectangle's box, or an ellipse's inscribed rectangle
 * (`width/√2 × height/√2`, centred), inset on every side by `LABEL_PADDING` + half the stroke.
 * Its width or height is negative when the shape is too small to have any room.
 */
export function boxLabelArea({ type, x, y, width, height, strokeWidth }: LabelledBox): Box {
  const scale = type === 'ellipse' ? Math.SQRT1_2 : 1
  const inset = LABEL_PADDING + strokeWidth / 2
  const innerWidth = width * scale
  const innerHeight = height * scale
  return {
    x: x + (width - innerWidth) / 2 + inset,
    y: y + (height - innerHeight) / 2 + inset,
    width: innerWidth - 2 * inset,
    height: innerHeight - 2 * inset,
  }
}

/**
 * Lays out `text` as `shape`'s Label, measured by `measurer` in the shape's face: wrapped at spaces,
 * at the shape's font size or the largest whole px below it, down to `MIN_LABEL_SIZE`, at which it
 * fits the label area. Pure, so the painter and the Label editor fit a Label the same way.
 */
export function layoutBoxLabel(text: string, shape: LabelledBox, measurer: TextMeasurer): BoxLabelLayout {
  const width = widthIn(measurer, shape)
  const { area, size, lines } = fitBoxLabel(text, shape, width)
  return place(cutOff(lines, area, size, width), area, size, width)
}

/** Space between a line Label's text and the line, in px, on every side of the text. A tunable. */
export const LINE_LABEL_GAP = 4

/** What a line needs to lay out its Label: its endpoints, bend, font size and font (none is Plain). */
export type LabelledLine = Pick<LineShape, 'x1' | 'y1' | 'x2' | 'y2' | 'bend' | 'fontSize' | 'font'>

/**
 * A line Label as painted: its lines at the line's font size, and its label box, the
 * text's box grown by `LINE_LABEL_GAP` on every side, which the line is clipped out of and
 * which hits the line. Never stored.
 */
export interface LineLabelLayout {
  fontSize: number
  lineHeight: number
  lines: LabelLine[]
  box: Box
}

/**
 * Lays out `text` as `line`'s Label, measured by `measurer` in the line's face: horizontal at the line's
 * middle (the curve's middle when bent, FS-KP5R3 R102), at its font size, never wrapped or shrunk,
 * each `\n` line centred on the middle and the block centred vertically on it. Pure, so the painter,
 * hit-testing and the Label editor agree.
 */
export function layoutLineLabel(text: string, line: LabelledLine, measurer: TextMeasurer): LineLabelLayout {
  const { fontSize } = line
  const measure = widthIn(measurer, line)
  const lineHeight = textLineHeight(fontSize)
  const { x: midX, y: midY } = curveMiddle(line)
  const hardLines = textLines(text)
  const top = midY - (hardLines.length * lineHeight) / 2
  const lines = hardLines.map((hardLine, i) => {
    const width = measure(hardLine, fontSize)
    return { text: hardLine, x: midX - width / 2, y: top + i * lineHeight, width }
  })
  const widest = lines.reduce((max, { width }) => Math.max(max, width), 0)
  const box = {
    x: midX - widest / 2 - LINE_LABEL_GAP,
    y: top - LINE_LABEL_GAP,
    width: widest + 2 * LINE_LABEL_GAP,
    height: lines.length * lineHeight + 2 * LINE_LABEL_GAP,
  }
  return { fontSize, lineHeight, lines, box }
}

/**
 * Where and how the Label editor shows text being typed: its box in canvas coordinates, the
 * font size and line height it types at, and whether it scrolls. Its text is centred in the box.
 */
export interface LabelEditorLayout {
  box: Box
  fontSize: number
  lineHeight: number
  /** True only when the text overflows even at the minimum size: the box is then the label area, scrolling vertically. */
  scroll: boolean
  /** Whether the text wraps to the box's width, as a box Label does; a line Label never wraps. */
  wrap: boolean
}

/** Room either side of a line Label editor's text, in px, so the caret at a line's end stays in the box. */
const CARET_ROOM = 1

/**
 * The Label editor's layout on `line`: the painted text box `layoutLineLabel` gives `text`,
 * so it is centred on the line's middle at its font size, unwrapped, and grows about the middle
 * as lines are added; widened by `CARET_ROOM` each side, so the caret fits even with no text.
 */
export function lineLabelEditorLayout(text: string, line: LabelledLine, measurer: TextMeasurer): LabelEditorLayout {
  const { fontSize, lineHeight, box } = layoutLineLabel(text, line, measurer)
  const inset = LINE_LABEL_GAP - CARET_ROOM
  return {
    box: { x: box.x + inset, y: box.y + LINE_LABEL_GAP, width: box.width - 2 * inset, height: box.height - 2 * LINE_LABEL_GAP },
    fontSize,
    lineHeight,
    scroll: false,
    wrap: false,
  }
}

/**
 * The Label editor's layout on `shape`: the label area's width and the painted block's
 * height and place, at the size `layoutBoxLabel` fits `text` at, so finishing never moves or
 * resizes the text. Text that overflows even at the minimum is not cut off: the editor fills the
 * label area at that size and scrolls. It never reaches outside the label area.
 */
export function boxLabelEditorLayout(text: string, shape: LabelledBox, measurer: TextMeasurer): LabelEditorLayout {
  const { area, size, lines, fitted } = fitBoxLabel(text, shape, widthIn(measurer, shape))
  const lineHeight = textLineHeight(size)
  const width = Math.max(0, area.width)
  if (!fitted) return { box: { x: area.x, y: area.y, width, height: Math.max(0, area.height) }, fontSize: size, lineHeight, scroll: true, wrap: true }
  const height = lines.length * lineHeight
  return { box: { x: area.x, y: area.y + (area.height - height) / 2, width, height }, fontSize: size, lineHeight, scroll: false, wrap: true }
}

/**
 * `text` wrapped at the largest size from the shape's own down to `MIN_LABEL_SIZE` at which it fits
 * the label area, or, when none does, at the minimum with words broken, uncut (`fitted` false).
 */
function fitBoxLabel(
  text: string,
  shape: LabelledBox,
  measurer: LineWidth,
): { area: Box; size: number; lines: string[]; fitted: boolean } {
  const area = boxLabelArea(shape)
  const minSize = Math.min(MIN_LABEL_SIZE, shape.fontSize)
  for (let size = shape.fontSize; size > minSize; size -= 1) {
    const lines = wrap(text, area.width, size, measurer)
    if (fits(lines, area, size, measurer)) return { area, size, lines, fitted: true }
  }
  const lines = wrap(text, area.width, minSize, measurer, true)
  return { area, size: minSize, lines, fitted: fits(lines, area, minSize, measurer) }
}

/**
 * Each `\n` line wrapped greedily at spaces to `width`; a wrapped line drops the space it broke at.
 * With `breakWords`, a word wider than `width` is broken at characters, as many per line as
 * fit and at least one.
 */
function wrap(text: string, width: number, size: number, measurer: LineWidth, breakWords = false): string[] {
  const fitsWidth = (line: string) => measurer(line, size) <= width
  return textLines(text).flatMap((hardLine) => {
    const lines: string[] = []
    let current: string | null = null
    for (const word of hardLine.split(' ')) {
      const candidate: string = current === null ? word : `${current} ${word}`
      if (current === null || fitsWidth(candidate)) current = candidate
      else {
        lines.push(current)
        current = word
      }
      if (breakWords && !fitsWidth(current)) {
        const pieces = breakAtCharacters(current, fitsWidth)
        current = pieces.pop() ?? ''
        lines.push(...pieces)
      }
    }
    lines.push(current ?? '')
    return lines
  })
}

/** `line` cut into pieces at character (code point) boundaries, each as long as fits, at least one character. */
function breakAtCharacters(line: string, fitsWidth: (line: string) => boolean): string[] {
  const pieces: string[] = []
  let piece = ''
  for (const char of line) {
    if (piece !== '' && !fitsWidth(piece + char)) {
      pieces.push(piece)
      piece = ''
    }
    piece += char
  }
  pieces.push(piece)
  return pieces
}

/**
 * At the minimum size: the lines that fit the area, in full height and width, the last one
 * trimmed from its end to fit with "…" when any were cut. No lines when not even one line with "…"
 * fits. A line can be wider than the area only when a single character is, so it is cut there too.
 */
function cutOff(lines: string[], area: Box, size: number, measurer: LineWidth): string[] {
  if (fits(lines, area, size, measurer)) return lines
  const fitsWidth = (line: string) => measurer(line, size) <= area.width
  const firstTooWide = lines.findIndex((line) => !fitsWidth(line))
  const tallest = Math.floor(area.height / textLineHeight(size))
  const count = Math.min(tallest, firstTooWide === -1 ? lines.length : firstTooWide + 1)
  if (count < 1 || !fitsWidth(ELLIPSIS)) return []
  const chars = Array.from(lines[count - 1])
  while (chars.length > 0 && !fitsWidth(chars.join('').trimEnd() + ELLIPSIS)) chars.pop()
  return [...lines.slice(0, count - 1), chars.join('').trimEnd() + ELLIPSIS]
}

function fits(lines: string[], area: Box, size: number, measurer: LineWidth): boolean {
  return (
    lines.length * textLineHeight(size) <= area.height &&
    lines.every((line) => measurer(line, size) <= area.width)
  )
}

/** Centres each line horizontally and the block vertically in `area`. */
function place(lines: string[], area: Box, size: number, measurer: LineWidth): BoxLabelLayout {
  const lineHeight = textLineHeight(size)
  const top = area.y + (area.height - lines.length * lineHeight) / 2
  return {
    fontSize: size,
    lineHeight,
    lines: lines.map((line, i) => {
      const width = measurer(line, size)
      return { text: line, x: area.x + (area.width - width) / 2, y: top + i * lineHeight, width }
    }),
  }
}
