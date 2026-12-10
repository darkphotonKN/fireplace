import { useCallback, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import type { EditorAction, Tool } from '../editor/editorState'
import type { CanvasExtent, Point } from '../model/geometry'
import { canvasSize, type CanvasSize } from './canvasSize'

/** The editor actions this surface emits. */
export type CanvasAction = Extract<
  EditorAction,
  {
    type:
      | 'drawStart'
      | 'drawMove'
      | 'drawEnd'
      | 'drawCancel'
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
  /** Paints the scene in CSS pixels over `extent`; the context arrives scaled and cleared. */
  paint?: (ctx: CanvasRenderingContext2D, extent: CanvasExtent) => void
  /** Told the canvas's CSS size at mount and at every change of it. */
  onResize?: (extent: CanvasExtent) => void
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
}

const noPaint = () => {}
const noDispatch = () => {}
const randomId = () => crypto.randomUUID()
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
}: CanvasSurfaceProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const onResizeRef = useRef(onResize)
  // The cursor a hovering pointer asked for; null shows the tool's.
  const [hoverCursor, setHoverCursor] = useState<string | null>(null)
  const sizeRef = useRef<CanvasSize | null>(null)
  const paintRef = useRef(paint)
  // The pointer that owns the in-progress draft, if any.
  const draftPointer = useRef<number | null>(null)
  // The pointer that owns the Select press-and-move gesture, if any.
  const movingPointer = useRef<number | null>(null)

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

  // Shift pressed or released mid-draw re-derives the preview without pointer movement.
  useLayoutEffect(() => {
    const onShift = (event: KeyboardEvent) => {
      if (event.key !== 'Shift' || draftPointer.current === null) return
      dispatch({ type: 'setShift', shift: event.type === 'keydown' })
    }
    window.addEventListener('keydown', onShift)
    window.addEventListener('keyup', onShift)
    return () => {
      window.removeEventListener('keydown', onShift)
      window.removeEventListener('keyup', onShift)
    }
  }, [dispatch])

  const pointOf = (event: MouseEvent<HTMLCanvasElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  const isDrafting = (event: PointerEvent<HTMLCanvasElement>) => draftPointer.current === event.pointerId
  const isMoving = (event: PointerEvent<HTMLCanvasElement>) => movingPointer.current === event.pointerId

  // The canvas's CSS size right now, which a move clamps the pointer to.
  const extent = (): CanvasExtent => sizeRef.current?.css ?? { width: 0, height: 0 }

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 || !event.isPrimary) return
    if (onFinishEdit) {
      onFinishEdit()
      return
    }
    const point = pointOf(event)
    if (tool === 'text') {
      // A click places text at the press point; the rest of the gesture does nothing.
      dispatch({ type: 'textPress', point })
      return
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    if (tool === 'select') {
      // Press selects and starts moving the pressed shape in the same gesture;
      // a Shift-press only toggles, so the move updates that follow are no-ops. On
      // empty canvas the same updates drive a click or Marquee, captured like a move.
      movingPointer.current = event.pointerId
      dispatch({ type: 'pressAt', shift: event.shiftKey, point })
      return
    }
    draftPointer.current = event.pointerId
    // Shift held before the press applies from the first preview frame.
    dispatch({ type: 'drawStart', point, shift: event.shiftKey })
  }

  /**
   * Ends the owning pointer's gesture without committing: a draft is discarded
   * and a move reverts. Clearing ownership first makes any later event a no-op.
   */
  const cancelGesture = (event: PointerEvent<HTMLCanvasElement>) => {
    if (isMoving(event)) {
      movingPointer.current = null
      dispatch({ type: 'moveCancel' })
      return
    }
    if (!isDrafting(event)) return
    draftPointer.current = null
    dispatch({ type: 'drawCancel' })
  }

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    // A hovering pointer reporting no button means its release never arrived: the gesture is lost
    // and keeps nothing. Touch only moves while in contact.
    if (event.buttons === 0 && HOVERING_POINTERS.has(event.pointerType)) {
      cancelGesture(event)
      const wanted = cursorAt?.(pointOf(event)) ?? null
      if (wanted !== hoverCursor) setHoverCursor(wanted)
      return
    }
    if (isMoving(event)) {
      // Shift squares a resized corner or snaps a dragged line end.
      dispatch({ type: 'moveUpdate', point: pointOf(event), canvas: extent(), shift: event.shiftKey })
      return
    }
    if (!isDrafting(event)) return
    dispatch({ type: 'drawMove', point: pointOf(event), shift: event.shiftKey })
  }

  const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    if (isMoving(event)) {
      movingPointer.current = null
      // The Shift state at release decides whether a Marquee adds.
      dispatch({ type: 'moveEnd', point: pointOf(event), canvas: extent(), shift: event.shiftKey })
      return
    }
    if (!isDrafting(event)) return
    draftPointer.current = null
    // The Shift state at release decides the shape.
    dispatch({ type: 'drawEnd', point: pointOf(event), shift: event.shiftKey, id: newId() })
  }

  // The double-click's presses have already selected (and maybe moved) under Select; the dblclick
  // that follows opens the editor on a text or a box's Label. While
  // editing, presses only finish it.
  const onDoubleClick = (event: MouseEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 || tool !== 'select' || onFinishEdit) return
    dispatch({ type: 'doubleClickAt', point: pointOf(event) })
  }

  return (
    <div ref={boxRef} className="absolute inset-0 overflow-hidden">
      <canvas
        ref={canvasRef}
        tabIndex={focusable ? 0 : undefined}
        aria-label={focusable ? 'Canvas' : undefined}
        className="focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        style={{ display: 'block', touchAction: 'none', cursor: (cursorAt && hoverCursor) ?? CURSORS[tool] }}
        onPointerDown={onPointerDown}
        // A Text press's mousedown would move focus to the page, stealing it from the text overlay
        // that press just opened; while editing, a press only finishes the edit. Any
        // other press keeps its default, so a focused toolbar or style-panel button loses focus.
        onMouseDown={(event) => {
          if (tool === 'text' || onFinishEdit) event.preventDefault()
        }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={cancelGesture}
        onDoubleClick={onDoubleClick}
        // Capture lost with no release, e.g. the browser dropped it. After a normal pointer-up
        // ownership is already cleared, so the lostpointercapture that follows is a no-op.
        onLostPointerCapture={cancelGesture}
      />
    </div>
  )
}
