import type { Box, Point } from '../model/geometry'
import type { Size } from './canvasSize'

/**
 * The view (FS-KP5R3 R78): what part of drawing space the canvas shows, and how large. `x`, `y` is
 * the drawing point at the canvas's top-left and `zoom` the screen px per drawing px, so a screen
 * point is `(drawing − (x, y)) × zoom`. Drawing space is what shapes are stored in (CSS px at 100%);
 * screen space is the canvas's CSS px. Pure: the editor holds the view, this only computes with it.
 * A view is never a change to the drawing (R90).
 */
export interface View {
  x: number
  y: number
  zoom: number
}

/** The zoom's stops (R78): 10% and 400%. */
export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 4

/** 100%, drawing (0, 0) at the canvas's top-left, as before views: an empty drawing's fit, and the view until a fit. */
export const START_VIEW: View = { x: 0, y: 0, zoom: 1 }

/** The drawing point under `screen`. */
export function toDrawing({ x, y, zoom }: View, screen: Point): Point {
  return { x: x + screen.x / zoom, y: y + screen.y / zoom }
}

/** Where on the canvas `drawing` shows. */
export function toScreen({ x, y, zoom }: View, drawing: Point): Point {
  return { x: (drawing.x - x) * zoom, y: (drawing.y - y) * zoom }
}

/** `zoom` held between the stops. */
export function clampZoom(zoom: number): number {
  return Math.min(Math.max(zoom, MIN_ZOOM), MAX_ZOOM)
}

/**
 * `view` at `zoom` (held between the stops), the drawing point under `screen` kept under it.
 * A zoom that changes nothing gives `view` itself.
 */
export function zoomAbout(view: View, screen: Point, zoom: number): View {
  const next = clampZoom(zoom)
  if (next === view.zoom) return view
  const under = toDrawing(view, screen)
  return { x: under.x - screen.x / next, y: under.y - screen.y / next, zoom: next }
}

/** `view` panned by a screen delta: the drawing slides the other way under the canvas. */
export function panBy(view: View, dx: number, dy: number): View {
  if (dx === 0 && dy === 0) return view
  return { x: view.x + dx / view.zoom, y: view.y + dy / view.zoom, zoom: view.zoom }
}

/** The zoom control's stops (R82), from `MIN_ZOOM` to `MAX_ZOOM`: round numbers that read cleanly. */
const ZOOM_STOPS: readonly number[] = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]

/** How near a stop a zoom counts as on it: a wheel's arithmetic lands a hair off. */
const STOP_TOLERANCE = 1e-9

/**
 * The stop − (`down`) or + (`up`) goes to from `zoom` (R82): the nearest stop that way, never the
 * one `zoom` is on. Null past the end stop, where that button is disabled.
 */
export function nextStop(zoom: number, direction: 'up' | 'down'): number | null {
  const stop =
    direction === 'up'
      ? ZOOM_STOPS.find((s) => s > zoom + STOP_TOLERANCE)
      : ZOOM_STOPS.findLast((s) => s < zoom - STOP_TOLERANCE)
  return stop ?? null
}

/** The clear screen margin, in px, a fit leaves around the painted extent (R83). */
export const FIT_MARGIN = 32

/**
 * The view that fits `extent`, a drawing-space box, on a canvas of `size` (R83): centred, at the
 * largest zoom that shows all of it within `FIT_MARGIN`, never above 100% nor below 10% (where a
 * larger extent runs past the edges). No extent, as for an empty drawing: the start view.
 */
export function fitView(extent: Box | null, { width, height }: Size): View {
  if (!extent) return START_VIEW
  const room = (screen: number, drawing: number) => (drawing > 0 ? (screen - 2 * FIT_MARGIN) / drawing : Infinity)
  const zoom = clampZoom(Math.min(1, room(width, extent.width), room(height, extent.height)))
  return {
    x: extent.x + extent.width / 2 - width / 2 / zoom,
    y: extent.y + extent.height / 2 - height / 2 / zoom,
    zoom,
  }
}

/** The drawing area a canvas of `size` shows through `view`. */
export function visibleArea({ x, y, zoom }: View, { width, height }: Size): Box {
  return { x, y, width: width / zoom, height: height / zoom }
}

/** A wheel event, as the canvas reads it; `at` is the pointer in screen space. */
export interface Wheel {
  deltaX: number
  deltaY: number
  /** 0 pixels, 1 lines, 2 pages: `WheelEvent.deltaMode`. */
  deltaMode: number
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  at: Point
}

/** Screen px per wheel line (R80): Firefox reports a mouse wheel in lines. */
export const WHEEL_LINE = 16

/** Screen px per wheel page: a page-mode delta is rare, and counted as this many px. */
const WHEEL_PAGE = 800

/**
 * How fast a ⌘ wheel zooms, per px of delta (R79, a tunable): the zoom is multiplied by
 * `exp(−delta × rate)`, so a 100 px mouse notch is about 10%.
 */
export const WHEEL_ZOOM_RATE = Math.log(1.1) / 100

/**
 * How fast a Ctrl wheel, which is how a browser reports a trackpad pinch, zooms per px of delta
 * (R79, a tunable): a 100 px pinch doubles the zoom. Chrome sends a pinch as about
 * `−100 × ln(scale)` px, so this follows the fingers at about 70%, where the notch rate gave 10%.
 */
export const PINCH_ZOOM_RATE = Math.log(2) / 100

/**
 * The most one Ctrl wheel event zooms, as a factor: one mouse notch. A pinch event is a few px and
 * never reaches it; Ctrl on a mouse wheel sends 100 px a notch, and stays about 10% a notch.
 */
const CTRL_ZOOM_MAX_STEP = 1.1

/** The zoom factor one Ctrl or ⌘ wheel event of vertical delta `dy` px applies (R79). */
function wheelZoomFactor(dy: number, pinch: boolean): number {
  if (!pinch) return Math.exp(-dy * WHEEL_ZOOM_RATE)
  const cap = Math.log(CTRL_ZOOM_MAX_STEP)
  return Math.exp(Math.max(-cap, Math.min(cap, -dy * PINCH_ZOOM_RATE)))
}

/**
 * The view after `wheel` (R79, R80): Ctrl or ⌘ zooms about the pointer, a wheel up zooming in, Ctrl
 * alone (a trackpad pinch arrives so) at the pinch rate; otherwise the wheel pans by its delta,
 * Shift sideways whichever axis the browser reports it on. Line deltas count `WHEEL_LINE` px a line.
 */
export function wheelView(view: View, wheel: Wheel): View {
  const unit = wheel.deltaMode === 1 ? WHEEL_LINE : wheel.deltaMode === 2 ? WHEEL_PAGE : 1
  const dx = wheel.deltaX * unit
  const dy = wheel.deltaY * unit
  if (wheel.ctrlKey || wheel.metaKey) {
    return zoomAbout(view, wheel.at, view.zoom * wheelZoomFactor(dy, !wheel.metaKey))
  }
  if (wheel.shiftKey) return panBy(view, dx !== 0 ? dx : dy, 0)
  return panBy(view, dx, dy)
}

/** The dot grid's spacing at 100%, in drawing px (a tunable). */
export const GRID_SPACING = 24

/** The closest, in screen px, neighbouring grid dots may come (R87). */
export const GRID_MIN_GAP = 12

/**
 * The dot grid's spacing at `zoom`, in drawing px (R87): `GRID_SPACING`, doubled until dots are at
 * least `GRID_MIN_GAP` screen px apart, so the grid stays legible and its paint bounded at 10%.
 */
export function gridSpacing(zoom: number): number {
  let spacing = GRID_SPACING
  while (spacing * zoom < GRID_MIN_GAP) spacing *= 2
  return spacing
}
