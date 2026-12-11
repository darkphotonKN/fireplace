import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { Point } from '../model/geometry'
import { screenPointOf } from './screenPoint'
import { wheelView, zoomAbout, type View } from './view'

/** Safari's non-standard trackpad pinch events. */
const PINCH_EVENTS = ['gesturestart', 'gesturechange', 'gestureend'] as const

/**
 * The wheel and a trackpad pinch over `canvas` zoom or pan the view, never the page (FS-KP5R3 R79,
 * R80): listened to non-passively so their default can be prevented. Only while `onViewChange` is
 * present: absent, as in the read-only viewer, they are left to the page (R88).
 */
export function useViewWheel(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  view: View,
  onViewChange: ((update: (view: View) => View) => void) | undefined,
): void {
  // The view in force, read when a pinch begins.
  const viewRef = useRef(view)
  useLayoutEffect(() => {
    viewRef.current = view
  }, [view])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !onViewChange) return
    // The zoom a Safari pinch began at, while one is under way.
    let pinchFrom: number | null = null
    // Where a pointer over the canvas last was, in screen space: a pinch's point when its event
    // carries none.
    let pointer: Point | null = null
    const onPointerMove = (event: PointerEvent) => {
      pointer = screenPointOf(event, canvas)
    }
    const onPointerLeave = () => {
      pointer = null
    }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      // Safari may report a pinch as a Ctrl+wheel as well as its gesture events: it zooms once.
      if (pinchFrom !== null && (event.ctrlKey || event.metaKey)) return
      const at = screenPointOf(event, canvas)
      const { deltaX, deltaY, deltaMode, ctrlKey, metaKey, shiftKey } = event
      onViewChange((was) => wheelView(was, { deltaX, deltaY, deltaMode, ctrlKey, metaKey, shiftKey, at }))
    }
    // Safari reports a trackpad pinch as its own gesture events, not a Ctrl+wheel, and zooms the page
    // on them. Each carries its scale since the pinch began: the view zooms to the zoom it began at
    // times that, about the pinch's point. Elsewhere they never fire; one lacking a scale is ignored.
    // Safari's GestureEvent may carry no point: then it zooms about the pointer, last seen over the
    // canvas, or failing that the canvas's centre.
    const onPinch = (event: Event) => {
      event.preventDefault()
      if (event.type === 'gesturestart') pinchFrom = viewRef.current.zoom
      else if (event.type === 'gestureend') pinchFrom = null
      else {
        const { scale, clientX, clientY } = event as Event & Partial<Record<'scale' | 'clientX' | 'clientY', unknown>>
        if (pinchFrom === null || !isPositive(scale)) return
        const zoom = pinchFrom * scale
        const at =
          typeof clientX === 'number' && typeof clientY === 'number'
            ? screenPointOf({ clientX, clientY }, canvas)
            : (pointer ?? { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 })
        onViewChange((was) => zoomAbout(was, at, zoom))
      }
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    for (const type of PINCH_EVENTS) canvas.addEventListener(type, onPinch, { passive: false })
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerleave', onPointerLeave)
    return () => {
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      for (const type of PINCH_EVENTS) canvas.removeEventListener(type, onPinch)
    }
  }, [canvasRef, onViewChange])
}

function isPositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}
