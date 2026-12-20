import { useCallback, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import type { EditorAction, Tool } from '../editor/editorState'
import type { Point } from '../model/geometry'
import { canvasSize, type CanvasSize, type Size } from './canvasSize'
import { screenPointIn, screenPointOf } from './screenPoint'
import { PRIMARY_HELD, useViewPan } from './useViewPan'
import { useViewWheel } from './useViewWheel'
import { START_VIEW, toDrawing, type View } from './view'

/** The editor actions this surface emits. */
export type CanvasAction = Extract<
  EditorAction,
  {
    type:
      | 'drawStart'
      | 'drawMove'
      | 'drawEnd'
      | 'drawLost'
      | 'setShift'
      | 'pressAt'
      | 'moveUpdate'
      | 'moveEnd'
      | 'moveCancel'
      | 'textPress'
      | 'doubleClickAt'
  }
>

export interface CanvasSurfaceProps {
  /**
   * Paints the scene over `extent`, the canvas's CSS size; the context arrives scaled to CSS pixels
   * (screen space) and cleared. Painting through the view is the caller's.
   */
  paint?: (ctx: CanvasRenderingContext2D, extent: Size) => void
  /** Told the canvas's CSS size at mount and at every change of it. */
  onResize?: (extent: Size) => void
  /** Whether the canvas takes keyboard focus, so a host can tell when its keys are the editor's. */
  focusable?: boolean
  /** The active tool: a shape tool draws and shows a crosshair; Select selects on press. */
  tool?: Tool
  dispatch?: (action: CanvasAction) => void
  /** Id for a newly drawn shape. */
  newId?: () => string
  /**
   * Called instead of anything else when the canvas is pressed while a text or Label edit is open:
   * that press only finishes the edit. Absent means no edit is open.
   */
  onFinishEdit?: () => void
  /**
   * The cursor to show while a hovering pointer is at a point, or null for the tool's own: a
   * resize cursor over a handle. Absent, the tool's cursor always shows.
   */
  cursorAt?: (point: Point) => string | null
  /**
   * The view the scene is shown through (FS-KP5R3 R78): every pointer point is turned into drawing
   * space through it before it is dispatched or asked about. Absent, 100% from (0, 0).
   */
  view?: View
  /**
   * Changes the view, given how to change the one in force (a state setter's updater, so wheel
   * events between renders all count). Present, the wheel over the canvas zooms and pans and never
   * reaches the page (R79, R80), and the browser's context menu is kept off the canvas (R166);
   * absent, the wheel and the menu are left to the page (R88).
   */
  onViewChange?: (update: (view: View) => View) => void
  /**
   * Space is held for a pan (R80, R81): a primary drag pans the view instead of drawing, selecting
   * or finishing an edit, under a `grab` cursor. A middle- or right-button drag pans whatever this
   * says (R165). All only where the view may change (`onViewChange`).
   */
  panKeyHeld?: boolean
}

const noPaint = () => {}
const noDispatch = () => {}
const randomId = () => crypto.randomUUID()
const preventDefault = (event: MouseEvent) => event.preventDefault()
/** Pointer types that move while no button is pressed (touch only moves in contact). */
const HOVERING_POINTERS = new Set(['mouse', 'pen'])
/** Default under Select, a crosshair for drawing tools, the text cursor for Text. */
const CURSORS: Readonly<Record<Tool, string>> = {
  select: 'default',
  rectangle: 'crosshair',
  ellipse: 'crosshair',
  line: 'crosshair',
  arrow: 'crosshair',
  text: 'text',
  pen: 'crosshair',
}

/**
 * A canvas that fills its positioned container, its backing store tracking the container's CSS size
 * x devicePixelRatio. It repaints only when `paint` changes or the size or ratio does: there is no
 * animation loop.
 */
export function CanvasSurface({
  paint = noPaint,
  onResize,
  focusable = false,
  tool = 'select',
  dispatch = noDispatch,
  newId = randomId,
  onFinishEdit,
  cursorAt,
  view = START_VIEW,
  onViewChange,
  panKeyHeld = false,
}: CanvasSurfaceProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const onResizeRef = useRef(onResize)
  // The cursor a hovering pointer asked for; null shows the tool's.
  const [hoverCursor, setHoverCursor] = useState<string | null>(null)
  const sizeRef = useRef<CanvasSize | null>(null)
  const paintRef = useRef(paint)
  // The pointer that owns the in-progress draft, if any, and its kind (mouse, pen, touch).
  const draftPointer = useRef<{ id: number; type: string } | null>(null)
  // The pointer that owns the Select press-and-move gesture, if any.
  const movingPointer = useRef<number | null>(null)
  // Where, on screen, the gesture's pointer last was, and whether Shift is held (kept current by the
  // Shift key too): a view change mid-gesture re-reads it in drawing space.
  const lastPointer = useRef<{ screen: Point; shift: boolean } | null>(null)
  const shownView = useRef(view)

  const repaint = useCallback(() => {
    const canvas = canvasRef.current
    const size = sizeRef.current
    const ctx = canvas?.getContext('2d')
    if (!size || !ctx) return
    ctx.setTransform(size.scale, 0, 0, size.scale, 0, 0)
    ctx.clearRect(0, 0, size.css.width, size.css.height)
    paintRef.current(ctx, size.css)
  }, [])

  useLayoutEffect(() => {
    onResizeRef.current = onResize
  }, [onResize])

  useLayoutEffect(() => {
    const box = boxRef.current
    const canvas = canvasRef.current
    if (!box || !canvas) return

    const resize = () => {
      const size = canvasSize({ width: box.clientWidth, height: box.clientHeight }, window.devicePixelRatio)
      const was = sizeRef.current
      if (was && was.scale === size.scale && was.css.width === size.css.width && was.css.height === size.css.height) return
      // Assigning width/height resets the backing store and the context state.
      canvas.width = size.backing.width
      canvas.height = size.backing.height
      canvas.style.width = `${size.css.width}px`
      canvas.style.height = `${size.css.height}px`
      sizeRef.current = size
      onResizeRef.current?.(size.css)
      repaint()
    }

    // A zoom, or a move to a screen of another density, changes the ratio and not the box: the
    // query matching the ratio in force stops matching, and is replaced by one for the new ratio.
    let ratioQuery: MediaQueryList | null = null
    const onRatioChange = () => {
      resize()
      watchRatio()
    }
    const watchRatio = () => {
      ratioQuery?.removeEventListener('change', onRatioChange)
      ratioQuery = window.matchMedia?.(`(resolution: ${window.devicePixelRatio}dppx)`) ?? null
      ratioQuery?.addEventListener('change', onRatioChange)
    }

    resize()
    watchRatio()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize)
    observer?.observe(box)
    return () => {
      observer?.disconnect()
      ratioQuery?.removeEventListener('change', onRatioChange)
    }
  }, [repaint])

  // A new scene repaints without reallocating the backing store.
  useLayoutEffect(() => {
    paintRef.current = paint
    repaint()
  }, [paint, repaint])

  // Shift pressed or released mid-draw re-derives the preview without pointer movement. Mid-gesture
  // it is also the pointer's Shift from now on, so a view change re-dispatches it as it is held.
  useLayoutEffect(() => {
    const onShift = (event: KeyboardEvent) => {
      if (event.key !== 'Shift') return
      const shift = event.type === 'keydown'
      if (lastPointer.current) lastPointer.current = { ...lastPointer.current, shift }
      if (draftPointer.current === null) return
      dispatch({ type: 'setShift', shift })
    }
    window.addEventListener('keydown', onShift)
    window.addEventListener('keyup', onShift)
    return () => {
      window.removeEventListener('keydown', onShift)
      window.removeEventListener('keyup', onShift)
    }
  }, [dispatch])

  useViewWheel(canvasRef, view, onViewChange)
  // A pan has the pointer first; it never starts while a shape gesture owns one.
  const pan = useViewPan(onViewChange, panKeyHeld)

  // A pan or zoom mid-gesture carries the gesture on: the pointer, where it is on screen, is now
  // over another drawing point, so the draw or move follows it there (R78).
  useLayoutEffect(() => {
    if (shownView.current === view) return
    shownView.current = view
    const last = lastPointer.current
    if (!last) return
    const point = toDrawing(view, last.screen)
    if (movingPointer.current !== null) dispatch({ type: 'moveUpdate', point, shift: last.shift })
    else if (draftPointer.current !== null) dispatch({ type: 'drawMove', point, shift: last.shift })
  }, [view, dispatch])

  /** The drawing point under the event's pointer, through the view; the model never sees screen space. */
  const pointOf = (event: MouseEvent<HTMLCanvasElement>): Point => toDrawing(view, screenPointOf(event, event.currentTarget))

  /**
   * Notes where the gesture's pointer is on screen, then gives its drawing point; `rect`, the
   * canvas's box, is read here unless the caller already has it.
   */
  const trackedPointOf = (event: PointerEvent<HTMLCanvasElement>, rect = event.currentTarget.getBoundingClientRect()): Point => {
    const screen = screenPointIn(event, rect)
    lastPointer.current = { screen, shift: event.shiftKey }
    return toDrawing(view, screen)
  }

  const isDrafting = (event: PointerEvent<HTMLCanvasElement>) => draftPointer.current?.id === event.pointerId
  const isMoving = (event: PointerEvent<HTMLCanvasElement>) => movingPointer.current === event.pointerId

  /**
   * Whether this press means the open draw's release never arrived. isPrimary is per kind of pointer:
   * a primary press of the draw's own kind says no other pointer of that kind is down, the draw's
   * included (a mouse or pen presses again, a first finger lands). A press of another kind, such as a
   * palm's touch while the pen draws, says nothing about the draw. The draw's own pointer pressing
   * another button with the primary still held is a chord, not a fresh press (R167).
   */
  const releasesLostDraft = (event: PointerEvent<HTMLCanvasElement>) => {
    const draft = draftPointer.current
    if (!draft || !event.isPrimary || event.pointerType !== draft.type) return false
    const chord = event.pointerId === draft.id && event.button !== 0 && (event.buttons & PRIMARY_HELD) !== 0
    return !chord
  }

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    // A draw whose release never arrived ends here, as a lost one does (a Pen stroke is kept, R207),
    // and the press is taken afresh: it may pan, or start the next draw.
    if (releasesLostDraft(event)) loseDraft()
    // While a draw is live, a press of any other pointer neither ends it nor starts anything: a palm
    // resting under the pen leaves the stroke drawing.
    if (draftPointer.current !== null) return
    if (movingPointer.current === null && pan.onPointerDown(event)) return
    if (event.button !== 0 || !event.isPrimary) return
    if (onFinishEdit) {
      onFinishEdit()
      return
    }
    if (tool === 'text') {
      // A click places text at the press point; the rest of the gesture does nothing.
      dispatch({ type: 'textPress', point: pointOf(event) })
      return
    }
    const point = trackedPointOf(event)
    event.currentTarget.setPointerCapture(event.pointerId)
    if (tool === 'select') {
      // Press selects and starts moving the pressed shape in the same gesture;
      // a Shift-press only toggles, so the move updates that follow are no-ops. On
      // empty canvas the same updates drive a click or Marquee, captured like a move.
      movingPointer.current = event.pointerId
      dispatch({ type: 'pressAt', shift: event.shiftKey, point })
      return
    }
    draftPointer.current = { id: event.pointerId, type: event.pointerType }
    // Shift held before the press applies from the first preview frame.
    dispatch({ type: 'drawStart', point, shift: event.shiftKey })
  }

  /**
   * Ends the owning pointer's gesture with no release: a move reverts, and a draw ends as one with no
   * release, which keeps a Pen stroke as drawn and discards any other draft (FS-KP5R3 R207, R210).
   * Clearing ownership first makes any later event a no-op.
   */
  const cancelGesture = (event: PointerEvent<HTMLCanvasElement>) => {
    if (pan.onPointerEnd(event)) return
    if (isMoving(event)) {
      movingPointer.current = null
      lastPointer.current = null
      dispatch({ type: 'moveCancel' })
      return
    }
    if (isDrafting(event)) loseDraft()
  }

  /** The open draw ends with no release. */
  const loseDraft = () => {
    draftPointer.current = null
    lastPointer.current = null
    dispatch({ type: 'drawLost', id: newId() })
  }

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (pan.onPointerMove(event)) return
    // A hovering pointer reporting no button means its release never arrived: the gesture ends as a
    // lost one, a Pen stroke kept as drawn up to here. Touch only moves while in contact.
    if (event.buttons === 0 && HOVERING_POINTERS.has(event.pointerType)) {
      cancelGesture(event)
      const wanted = cursorAt?.(pointOf(event)) ?? null
      if (wanted !== hoverCursor) setHoverCursor(wanted)
      return
    }
    // The primary went up with another button still held: browsers report that release as a move,
    // and it is the gesture's own release all the same (R167).
    if (event.buttons !== 0 && (event.buttons & PRIMARY_HELD) === 0) {
      endGesture(event)
      return
    }
    if (isMoving(event)) {
      // Shift squares a resized corner or snaps a dragged line end.
      dispatch({ type: 'moveUpdate', point: trackedPointOf(event), shift: event.shiftKey })
      return
    }
    if (!isDrafting(event)) return
    // The canvas's box is read once for the whole move, not once per coalesced position.
    const rect = event.currentTarget.getBoundingClientRect()
    const point = trackedPointOf(event, rect)
    // Under Pen, every position the browser coalesced into this move, in order, so a fast stroke
    // loses no corner (FS-KP5R3 R187); where it gives none, the move's own point is the only one.
    const coalesced = (tool === 'pen' && event.nativeEvent.getCoalescedEvents?.()) || []
    const points = coalesced.length > 0 ? coalesced.map((e) => toDrawing(view, screenPointIn(e, rect))) : undefined
    dispatch({ type: 'drawMove', point, ...(points && { points }), shift: event.shiftKey })
  }

  const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    if (pan.onPointerEnd(event)) return
    endGesture(event)
  }

  /** The owning pointer's draw or move ends where it is: a draft commits, a move drops. */
  const endGesture = (event: PointerEvent<HTMLCanvasElement>) => {
    if (isMoving(event)) {
      movingPointer.current = null
      lastPointer.current = null
      // The Shift state at release decides whether a Marquee adds.
      dispatch({ type: 'moveEnd', point: pointOf(event), shift: event.shiftKey })
      return
    }
    if (!isDrafting(event)) return
    draftPointer.current = null
    lastPointer.current = null
    // The Shift state at release decides the shape.
    dispatch({ type: 'drawEnd', point: pointOf(event), shift: event.shiftKey, id: newId() })
  }

  // The double-click's presses have already selected (and maybe moved) under Select; the dblclick
  // that follows opens the editor on what it hits (a text, or a box's or line's Label), or new
  // text on empty space (R120). While editing, presses only finish it; with Space held, they panned.
  const onDoubleClick = (event: MouseEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 || tool !== 'select' || onFinishEdit || pan.primaryPans) return
    dispatch({ type: 'doubleClickAt', point: pointOf(event) })
  }

  return (
    <div ref={boxRef} className="absolute inset-0 overflow-hidden">
      <canvas
        ref={canvasRef}
        tabIndex={focusable ? 0 : undefined}
        aria-label={focusable ? 'Canvas' : undefined}
        className="focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        style={{ display: 'block', touchAction: 'none', cursor: pan.cursor ?? (cursorAt && hoverCursor) ?? CURSORS[tool] }}
        onPointerDown={onPointerDown}
        // A Text press's mousedown would move focus to the page, stealing it from the text overlay
        // that press just opened; while editing, a press only finishes the edit. A middle or right
        // press pans (and leaves an open edit focused). Any other press keeps its default, so a
        // focused toolbar or style-panel button loses focus.
        onMouseDown={(event) => {
          pan.onMouseDown(event)
          if (tool === 'text' || onFinishEdit) event.preventDefault()
        }}
        // Where the view can change, a right press pans, so the canvas opens no browser menu: not on
        // the press, not on a right-drag's release, not from the menu key (R166). The read-only
        // viewer keeps it.
        onContextMenu={onViewChange ? preventDefault : undefined}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={cancelGesture}
        onDoubleClick={onDoubleClick}
        // Capture lost with no release, e.g. the browser dropped it: ended as a cancel is. After a
        // normal pointer-up ownership is already cleared, so the lostpointercapture that follows is a no-op.
        onLostPointerCapture={cancelGesture}
      />
    </div>
  )
}
