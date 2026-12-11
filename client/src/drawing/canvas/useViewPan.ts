import { useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { panBy, type View } from './view'

/** The middle button, as `PointerEvent.button` reports a press. */
const MIDDLE = 1
/** `PointerEvent.buttons` bits: the primary and the middle button. */
const PRIMARY_HELD = 1
const MIDDLE_HELD = 4

/** A pan by dragging, while one is under way. */
interface Pan {
  pointerId: number
  /** The `buttons` bit of the button dragging it: the pan ends once that button is up. */
  held: number
  /** Started by a primary press with Space held, so releasing Space ends it. */
  byKey: boolean
  /** The pointer's last client position. */
  clientX: number
  clientY: number
}

/** The canvas's handlers for a pan; each says whether the event was the pan's, and so is done with. */
export interface ViewPan {
  /** `grabbing` while dragging, `grab` while Space is held, else null: the surface's own cursor. */
  cursor: string | null
  /** A primary press now pans (Space is held), so it is nothing else: not a click, not a double-click. */
  primaryPans: boolean
  /** A middle press, or a primary press with Space held, starts a pan. */
  onPointerDown: (event: PointerEvent<HTMLCanvasElement>) => boolean
  onPointerMove: (event: PointerEvent<HTMLCanvasElement>) => boolean
  /** A release, a cancel or a lost capture of the pan's pointer ends it. */
  onPointerEnd: (event: PointerEvent<HTMLCanvasElement>) => boolean
  /** A middle press keeps its default from the page: no autoscroll, and focus stays put. */
  onMouseDown: (event: MouseEvent<HTMLCanvasElement>) => void
}

/**
 * Dragging the view (FS-KP5R3 R80, R81, R86): a middle-button drag, or a primary drag while Space is
 * held (`panKeyHeld`), pans the view with the pointer. A pan touches nothing but the view: it never
 * starts, ends or cancels a shape gesture, nor finishes an open edit. Releasing Space ends a pan it
 * started. Only while `onViewChange` is present: absent, as in the read-only viewer, nothing pans.
 */
export function useViewPan(
  onViewChange: ((update: (view: View) => View) => void) | undefined,
  panKeyHeld: boolean,
): ViewPan {
  const pan = useRef<Pan | null>(null)
  const [panning, setPanning] = useState(false)

  const stop = () => {
    pan.current = null
    setPanning(false)
  }

  // Space released mid-pan ends the pan it started; the drag goes on doing nothing.
  useLayoutEffect(() => {
    if (panKeyHeld || !pan.current?.byKey) return
    pan.current = null
    setPanning(false)
  }, [panKeyHeld])

  const owns = (event: PointerEvent<HTMLCanvasElement>) => pan.current?.pointerId === event.pointerId
  const canPan = onViewChange !== undefined
  const primaryPans = canPan && panKeyHeld

  return {
    cursor: panning ? 'grabbing' : primaryPans ? 'grab' : null,
    primaryPans,
    onPointerDown: (event) => {
      if (!canPan || !event.isPrimary) return false
      const byKey = event.button === 0 && primaryPans
      if (event.button !== MIDDLE && !byKey) return false
      event.currentTarget.setPointerCapture(event.pointerId)
      const { pointerId, clientX, clientY } = event
      pan.current = { pointerId, held: byKey ? PRIMARY_HELD : MIDDLE_HELD, byKey, clientX, clientY }
      setPanning(true)
      return true
    },
    onPointerMove: (event) => {
      const was = pan.current
      if (!was || !owns(event)) return false
      // Its button is up though no release arrived: the pan is over.
      if ((event.buttons & was.held) === 0) {
        stop()
        return true
      }
      const dx = event.clientX - was.clientX
      const dy = event.clientY - was.clientY
      pan.current = { ...was, clientX: event.clientX, clientY: event.clientY }
      // The drawing follows the pointer: the view moves the other way.
      onViewChange?.((view) => panBy(view, -dx, -dy))
      return true
    },
    onPointerEnd: (event) => {
      if (!owns(event)) return false
      stop()
      return true
    },
    onMouseDown: (event) => {
      if (canPan && event.button === MIDDLE) event.preventDefault()
    },
  }
}
