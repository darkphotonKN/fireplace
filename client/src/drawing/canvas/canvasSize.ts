export interface Size {
  width: number
  height: number
}

export interface CanvasSize {
  /** Layout size in CSS pixels; all painting coordinates use this space. */
  css: Size
  /** Backing-store size in device pixels (the canvas `width`/`height` attributes). */
  backing: Size
  /** Factor to scale the 2D context by so painting happens in CSS pixels. */
  scale: number
}

/**
 * Maps a CSS layout size and a device pixel ratio to the canvas backing-store size.
 * A non-positive or non-finite ratio is treated as 1.
 */
export function canvasSize(css: Size, devicePixelRatio: number): CanvasSize {
  const scale =
    Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
  return {
    css: { width: css.width, height: css.height },
    backing: {
      width: Math.round(css.width * scale),
      height: Math.round(css.height * scale),
    },
    scale,
  }
}
