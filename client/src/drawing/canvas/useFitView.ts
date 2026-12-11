import { useCallback, useLayoutEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { paintedBounds } from '../model/paintedBounds'
import type { Drawing } from '../model/shape'
import type { TextMeasurer } from '../model/text'
import type { Size } from './canvasSize'
import { fitView, zoomAbout, type View } from './view'

export interface FitViewHandle {
  /** For `CanvasSurface onResize`: fits once, at the canvas's first size; a later size keeps the view (R84). */
  onResize: (size: Size) => void
  /** Fits the view to `shapes` as they are now (R83's Fit); nothing until the canvas has a size. */
  fit: () => void
  /** Sets `zoom` about the canvas's centre, as the zoom control's −, + and percent do (R82). */
  zoomTo: (zoom: number) => void
}

/**
 * Opening fitted (FS-KP5R3 R83, R84, R88): the view isn't saved, so a mount fits the painted extent
 * of `shapes` into the canvas as soon as the canvas has a size, through `setView`. A remount fits
 * again. Resizing never refits: the view's top-left drawing point and zoom stay where they are.
 * Knowing the canvas's size, it also zooms about its centre.
 */
export function useFitView(shapes: Drawing, measurer: TextMeasurer, setView: Dispatch<SetStateAction<View>>): FitViewHandle {
  const size = useRef<Size | null>(null)
  const current = useRef(shapes)
  useLayoutEffect(() => {
    current.current = shapes
  }, [shapes])

  const fit = useCallback(() => {
    if (size.current) setView(fitView(paintedBounds(current.current, measurer), size.current))
  }, [measurer, setView])

  const onResize = useCallback(
    (next: Size) => {
      if (next.width <= 0 || next.height <= 0) return
      const first = size.current === null
      size.current = next
      if (first) fit()
    },
    [fit],
  )

  const zoomTo = useCallback(
    (zoom: number) => {
      const centre = size.current ? { x: size.current.width / 2, y: size.current.height / 2 } : { x: 0, y: 0 }
      setView((view) => zoomAbout(view, centre, zoom))
    },
    [setView],
  )

  return { onResize, fit, zoomTo }
}
