import { describe, expect, it } from 'vitest'
import { fitView, gridSpacing, MAX_ZOOM, MIN_ZOOM, nextStop, panBy, START_VIEW, toDrawing, toScreen, visibleArea, wheelView, zoomAbout, type View } from './view'

describe('view', () => {
  const view: View = { x: -100, y: 50, zoom: 2 }

  it('should map screen to drawing and back: the drawing point at the top-left, then zoom', () => {
    expect(toDrawing(view, { x: 0, y: 0 })).toEqual({ x: -100, y: 50 })
    expect(toDrawing(view, { x: 300, y: 200 })).toEqual({ x: 50, y: 150 })
    expect(toScreen(view, { x: 50, y: 150 })).toEqual({ x: 300, y: 200 })
    // Opens as today: 100%, drawing (0, 0) at the top-left.
    expect(toDrawing(START_VIEW, { x: 12, y: 34 })).toEqual({ x: 12, y: 34 })
  })

  it('should zoom about a screen point, keeping the drawing point under it', () => {
    const under = toDrawing(START_VIEW, { x: 300, y: 200 })

    const zoomed = zoomAbout(START_VIEW, { x: 300, y: 200 }, 2)

    expect(zoomed.zoom).toBe(2)
    expect(toDrawing(zoomed, { x: 300, y: 200 })).toEqual(under)
  })

  it.each([
    ['below 10%', 0.01, MIN_ZOOM],
    ['above 400%', 9, MAX_ZOOM],
  ])('should stop the zoom %s, still about the point', (_, wanted, stop) => {
    const zoomed = zoomAbout(view, { x: 300, y: 200 }, wanted)

    expect(zoomed.zoom).toBe(stop)
    const back = toDrawing(zoomed, { x: 300, y: 200 })
    expect(back.x).toBeCloseTo(50)
    expect(back.y).toBeCloseTo(150)
  })

  it('should keep the very same view when a zoom at a stop changes nothing', () => {
    const atMax = { ...view, zoom: MAX_ZOOM }

    expect(zoomAbout(atMax, { x: 10, y: 10 }, 5)).toBe(atMax)
  })

  it('should pan by a screen delta: the drawing moves the other way, by the delta over the zoom', () => {
    expect(panBy(view, 40, -20)).toEqual({ x: -80, y: 40, zoom: 2 })
  })

  it('should give the drawing area the canvas shows', () => {
    expect(visibleArea(view, { width: 800, height: 600 })).toEqual({ x: -100, y: 50, width: 400, height: 300 })
  })

  describe('fitView', () => {
    const canvas = { width: 1200, height: 800 }

    it.each([
      // (1200 − 64) / 3000 and (800 − 64) / 2000: the height is the tighter, so 32 px above and below.
      ['larger than the canvas: shrunk to show all of it within the margin', { x: -500, y: 200, width: 3000, height: 2000 }, 0.368, [48, 32]],
      ['smaller than the canvas: never enlarged past 100%', { x: 100, y: 50, width: 200, height: 100 }, 1, [500, 350]],
      ['larger than 10% shows: centred at 10%, running past the edges', { x: 0, y: 0, width: 50_000, height: 10_000 }, MIN_ZOOM, [-1900, -100]],
      ['a single point', { x: 10, y: 20, width: 0, height: 0 }, 1, [600, 400]],
    ])('should centre an extent %s', (_, extent, zoom, [left, top]) => {
      const fitted = fitView(extent, canvas)

      expect(fitted.zoom).toBeCloseTo(zoom)
      const corner = toScreen(fitted, extent)
      expect(corner.x).toBeCloseTo(left)
      expect(corner.y).toBeCloseTo(top)
    })

    it('should open nothing at 100% with drawing (0, 0) at the top-left', () => {
      expect(fitView(null, canvas)).toEqual(START_VIEW)
    })
  })

  describe('wheelView', () => {
    const wheel = { deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, shiftKey: false, at: { x: 300, y: 200 } }

    it('should pan by a plain wheel delta on both axes', () => {
      expect(wheelView(view, { ...wheel, deltaX: 10, deltaY: 100 })).toEqual(panBy(view, 10, 100))
    })

    it('should pan sideways with Shift, whichever axis the browser reports the wheel on', () => {
      expect(wheelView(view, { ...wheel, deltaY: 100, shiftKey: true })).toEqual(panBy(view, 100, 0))
      expect(wheelView(view, { ...wheel, deltaX: 100, shiftKey: true })).toEqual(panBy(view, 100, 0))
    })

    it('should count a line-mode delta as 16 px a line', () => {
      expect(wheelView(view, { ...wheel, deltaY: 3, deltaMode: 1 })).toEqual(panBy(view, 0, 48))
    })

    it.each([
      ['Ctrl (and a pinch)', { ctrlKey: true }],
      ['⌘', { metaKey: true }],
    ])('should zoom with %s about the pointer: about 10%% a mouse notch, in on a wheel up', (_, keys) => {
      const zoomedIn = wheelView(START_VIEW, { ...wheel, ...keys, deltaY: -100 })
      const zoomedOut = wheelView(START_VIEW, { ...wheel, ...keys, deltaY: 100 })

      expect(zoomedIn.zoom).toBeCloseTo(1.1, 2)
      expect(zoomedOut.zoom).toBeCloseTo(1 / 1.1, 2)
      const under = toDrawing(zoomedIn, wheel.at)
      expect(under.x).toBeCloseTo(300)
      expect(under.y).toBeCloseTo(200)
    })

    it('should zoom a trackpad pinch in proportion to its delta, a 100 px pinch doubling', () => {
      const pinchIn = (deltaY: number) => wheelView(START_VIEW, { ...wheel, ctrlKey: true, deltaY })

      expect(pinchIn(-10).zoom).toBeCloseTo(2 ** 0.1, 5)
      expect(pinchIn(10).zoom).toBeCloseTo(2 ** -0.1, 5)
      const steps = Array.from({ length: 10 }).reduce<View>(
        (v) => wheelView(v, { ...wheel, ctrlKey: true, deltaY: -10 }),
        START_VIEW,
      )
      expect(steps.zoom).toBeCloseTo(2, 5)
    })

    it('should keep ⌘ on a mouse wheel at the slower notch rate, a pinch being Ctrl alone', () => {
      expect(wheelView(START_VIEW, { ...wheel, metaKey: true, deltaY: -10 }).zoom).toBeLessThan(1.02)
      expect(wheelView(START_VIEW, { ...wheel, ctrlKey: true, metaKey: true, deltaY: -10 }).zoom).toBeLessThan(1.02)
    })

    it('should cap a Ctrl step at one notch, so Ctrl on a mouse wheel stays about 10% a notch', () => {
      expect(wheelView(START_VIEW, { ...wheel, ctrlKey: true, deltaY: -300 }).zoom).toBeCloseTo(1.1, 5)
      expect(wheelView(START_VIEW, { ...wheel, ctrlKey: true, deltaY: 3, deltaMode: 1 }).zoom).toBeCloseTo(1 / 1.1, 5)
    })

    it('should stop a long pinch at 10% and 400%', () => {
      const pinch = (deltaY: number) =>
        Array.from({ length: 100 }).reduce<View>((v) => wheelView(v, { ...wheel, ctrlKey: true, deltaY }), START_VIEW)

      expect(pinch(10).zoom).toBe(MIN_ZOOM)
      expect(pinch(-10).zoom).toBe(MAX_ZOOM)
      expect(wheelView(START_VIEW, { ...wheel, metaKey: true, deltaY: 100_000 }).zoom).toBe(MIN_ZOOM)
      expect(wheelView(START_VIEW, { ...wheel, metaKey: true, deltaY: -100_000 }).zoom).toBe(MAX_ZOOM)
    })
  })

  describe('nextStop', () => {
    it.each([
      // Between stops, as after a wheel: the nearest stop each way.
      [1.1, 'down', 1],
      [1.1, 'up', 1.25],
      // On a stop: the next one, never the stop itself.
      [1, 'up', 1.25],
      [1, 'down', 0.75],
      [2, 'up', 3],
      [0.25, 'down', 0.1],
      // A wheel's zoom a hair off a stop counts as on it.
      [1 - 1e-12, 'up', 1.25],
      [0.1 + 1e-12, 'down', null],
      // The end stops: nothing further.
      [4, 'up', null],
      [0.1, 'down', null],
      // Past the last stop below or above, towards the other end.
      [0.37, 'down', 0.25],
      [3.5, 'up', 4],
    ] as const)('from %s× %s gives %s', (zoom, direction, stop) => {
      expect(nextStop(zoom, direction)).toBe(stop)
    })
  })

  describe('gridSpacing', () => {
    it.each([
      [4, 24],
      [1, 24],
      [0.5, 24],
      [0.4, 48],
      [0.25, 48],
      [0.1, 192],
    ])('at %s× spaces dots %s drawing px: 24 doubled until at least 12 screen px', (zoom, spacing) => {
      expect(gridSpacing(zoom)).toBe(spacing)
      expect(spacing * zoom).toBeGreaterThanOrEqual(12)
    })
  })
})
