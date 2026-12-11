import { afterEach, describe, expect, it, vi } from 'vitest'
import { lineArrowheads } from './model/arrowhead'
import { shapeBounds } from './model/bounds'
import type { Box } from './model/geometry'
import type { BoxShape, LineShape, PenShape, Shape } from './model/shape'
import { FALLBACK_LOOK } from './canvas/fireLook'
import { fakeCanvasContext, type FakeCanvasContext } from './test/fakeCanvasContext'
import { fakeTextMeasurer } from './test/fakeTextMeasurer'
import {
  fitToFrame,
  makeThumbnail,
  THUMB_HEIGHT,
  THUMB_MAX_BYTES,
  THUMB_PADDING,
  ThumbnailError,
  THUMB_TARGET_BYTES,
  THUMB_WIDTH,
  type ThumbnailCanvas,
} from './thumbnail'

const WEBP_HEAD = [...'RIFF'].map((c) => c.charCodeAt(0)).concat([0, 0, 0, 0], [...'WEBP'].map((c) => c.charCodeAt(0)))
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** `size` bytes that open with the signature of `type`. */
function image(type: 'image/webp' | 'image/png', size: number): Uint8Array {
  const bytes = new Uint8Array(size)
  bytes.set(type === 'image/webp' ? WEBP_HEAD : PNG_HEAD)
  return bytes
}

/** How big an encode comes out, given the canvas's width, the type asked for and the quality. */
type Encoder = (width: number, type: string, quality?: number) => Uint8Array | null

/** Canvases over the fake 2D context that encode with `encoder`; `made` holds each one's size, context and fills. */
function fakeCanvases(encoder: Encoder) {
  const made: { width: number; height: number; context: FakeCanvasContext; paperFills: string[] }[] = []
  const createCanvas = (width: number, height: number): ThumbnailCanvas => {
    const context = fakeCanvasContext()
    // The fill style in force at each fillRect: the paper is the first.
    const paperFills: string[] = []
    context.fillRect.mockImplementation(() => void paperFills.push(context.fillStyle))
    made.push({ width, height, context, paperFills })
    return {
      context: context as unknown as CanvasRenderingContext2D,
      encode: async (type, quality) => encoder(width, type, quality),
    }
  }
  return { createCanvas, made }
}

/** The decoded bytes of a thumbnail's base64. */
const decoded = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))

const rect = (x: number, y: number, width: number, height: number): BoxShape => ({
  id: `r${x},${y}`,
  type: 'rectangle',
  x,
  y,
  width,
  height,
  stroke: '#2B211C',
  fill: null,
  strokeWidth: 2,
  fontSize: 24,
})

const line = (x1: number, y1: number, x2: number, y2: number, extra: Partial<LineShape> = {}): LineShape => ({
  id: `l${x1},${y1}`,
  type: 'line',
  x1,
  y1,
  x2,
  y2,
  startArrow: false,
  endArrow: false,
  stroke: '#2B211C',
  strokeWidth: 2,
  fontSize: 24,
  ...extra,
})

/** Expects `painted`, a box in drawing coordinates, to land inside the frame within the padding. */
function expectInFrame({ scale, x, y }: { scale: number; x: number; y: number }, painted: Box) {
  expect(painted.x * scale + x).toBeGreaterThanOrEqual(THUMB_PADDING - 1e-9)
  expect(painted.y * scale + y).toBeGreaterThanOrEqual(THUMB_PADDING - 1e-9)
  expect((painted.x + painted.width) * scale + x).toBeLessThanOrEqual(THUMB_WIDTH - THUMB_PADDING + 1e-9)
  expect((painted.y + painted.height) * scale + y).toBeLessThanOrEqual(THUMB_HEIGHT - THUMB_PADDING + 1e-9)
}

describe('fitToFrame', () => {
  it('should bring shapes anywhere in drawing space inside the frame, negative coordinates included, within the padding', () => {
    for (const shapes of [
      [rect(5000, 4000, 200, 100)],
      [rect(-3000, -800, 60, 60), rect(9000, 2500, 400, 300)],
      [rect(100, 100, 40, 40)],
    ]) {
      const fit = fitToFrame(shapes, fakeTextMeasurer())
      for (const shape of shapes) expectInFrame(fit, shapeBounds(shape))
    }
  })

  // Each drawing just fits the frame by its shapes' boxes, so ink painted past them would be clipped.
  it.each([
    [
      // The fake measurer makes the 17-character Label 17 × 24 × 0.5 = 204 px wide, centred on x = 410.
      "a short line's Label, wider than the line, at the drawing's edge",
      [rect(0, 0, 400, 200), line(400, 100, 420, 100, { label: 'a long label here' })],
      { x: 0, y: 0, width: 512, height: 200 },
    ],
    [
      // A head is 4 × 8 = 32 px long; its base corners sit 32 × sin 30° = 16 px either side of the line.
      'an arrowhead at the bottom edge',
      [rect(0, 0, 400, 268), line(0, 268, 100, 268, { strokeWidth: 8, endArrow: true })],
      { x: 0, y: 0, width: 400, height: 284 },
    ],
    [
      // Half of a 10 px stroke paints outside the rectangle's box on every side.
      "a wide stroke on the drawing's outline",
      [{ ...rect(0, 0, 448, 268), strokeWidth: 10 }],
      { x: -5, y: -5, width: 458, height: 278 },
    ],
    [
      // Half of a 10 px Pen stroke paints outside its points' box (FS-KP5R3 R189).
      'a Pen stroke at its points and half its width',
      [{ id: 'p', type: 'pen', points: [0, 0, 200, 268, 448, 100], stroke: '#2B211C', strokeWidth: 10 } satisfies PenShape],
      { x: -5, y: -5, width: 458, height: 278 },
    ],
  ])('should fit the painted ink inside the frame, not just the shapes: %s', (_, shapes, painted) => {
    expectInFrame(fitToFrame(shapes, fakeTextMeasurer()), painted)
  })
})

describe('fitToFrame on a deep bent arrow', () => {
  // (0, 0) → (100, 0) bent 400 down: control (50, 800), its bulge at y = 400. The end head points
  // almost straight up along the curve, a corner reaching right of the line's end.
  const arrow = line(0, 0, 100, 0, { bend: 400, strokeWidth: 8, endArrow: true })

  it('should fit its bulge and its heads along the curve, not along the chord', () => {
    const fit = fitToFrame([arrow], fakeTextMeasurer())
    const corners = lineArrowheads(arrow)[0]
    const right = Math.max(...corners.map(({ x }) => x))
    expect(right).toBeGreaterThan(104)
    // Tall: the stroked curve, y −4 to 404, spans the padded frame exactly, so no head's corner
    // pokes above the line's ends; across, the frame centres on x −4 to the head's corner.
    expect(-4 * fit.scale + fit.y).toBeCloseTo(THUMB_PADDING)
    expect(404 * fit.scale + fit.y).toBeCloseTo(THUMB_HEIGHT - THUMB_PADDING)
    expect((THUMB_WIDTH / 2 - fit.x) / fit.scale).toBeCloseTo((-4 + right) / 2)
  })
})

describe('makeThumbnail', () => {
  it('should step the WebP quality down until it fits the target, and stop at the first that does', async () => {
    const sizes: Record<number, number> = { 0.8: 50_000, 0.6: 29_000, 0.4: 12_000 }
    const { createCanvas } = fakeCanvases((_, type, quality) => image('image/webp', sizes[quality ?? 0] ?? 999_999))

    const thumb = await makeThumbnail([rect(0, 0, 100, 100)], { createCanvas })

    expect(thumb.type).toBe('image/webp')
    expect(thumb.bytes).toBe(29_000)
    expect(thumb.bytes).toBeLessThanOrEqual(THUMB_TARGET_BYTES)
    const bytes = decoded(thumb.base64)
    expect(bytes.length).toBe(29_000)
    expect([...bytes.slice(0, 4), ...bytes.slice(8, 12)]).toEqual([...WEBP_HEAD.slice(0, 4), ...WEBP_HEAD.slice(8, 12)])
  })

  it('should fall back to PNG when the browser answers a WebP request with PNG, identified by its signature', async () => {
    // A browser that can't encode WebP ignores the type and the quality and gives PNG.
    const { createCanvas } = fakeCanvases(() => image('image/png', 64_000))

    const thumb = await makeThumbnail([rect(0, 0, 100, 100)], { createCanvas })

    expect(thumb.type).toBe('image/png')
    expect(thumb.bytes).toBe(64_000)
    expect([...decoded(thumb.base64).slice(0, 8)]).toEqual(PNG_HEAD)
  })

  describe('the 100 KiB ceiling', () => {
    it('should keep the smallest WebP when none reaches the target but it is within the cap', async () => {
      const sizes: Record<number, number> = { 0.8: 90_000, 0.6: 70_000, 0.4: 55_000 }
      const { createCanvas, made } = fakeCanvases((_, __, quality) => image('image/webp', sizes[quality ?? 0] ?? 999_999))

      const thumb = await makeThumbnail([rect(0, 0, 100, 100)], { createCanvas })

      expect(thumb.bytes).toBe(55_000)
      expect(made.map(({ width, height }) => [width, height])).toEqual([[THUMB_WIDTH, THUMB_HEIGHT]])
    })

    it('should render at half size and retry once when even the lowest quality is over the cap', async () => {
      const { createCanvas, made } = fakeCanvases((width, type) =>
        image(type === 'image/png' ? 'image/png' : 'image/webp', width === THUMB_WIDTH ? THUMB_MAX_BYTES + 1 : 40_000),
      )

      const thumb = await makeThumbnail([rect(0, 0, 100, 100)], { createCanvas })

      expect(thumb.bytes).toBe(40_000)
      expect(made.map(({ width, height }) => [width, height])).toEqual([
        [THUMB_WIDTH, THUMB_HEIGHT],
        [THUMB_WIDTH / 2, THUMB_HEIGHT / 2],
      ])
    })

    it.each([
      ['WebP', 'image/webp' as const],
      ['PNG', 'image/png' as const],
    ])('should fail with a ThumbnailError when %s is over the cap at half size too', async (_, type) => {
      const { createCanvas } = fakeCanvases(() => image(type, THUMB_MAX_BYTES + 1))

      await expect(makeThumbnail([rect(0, 0, 100, 100)], { createCanvas })).rejects.toBeInstanceOf(ThumbnailError)
    })

    it('should take exactly the cap', async () => {
      const { createCanvas } = fakeCanvases(() => image('image/png', THUMB_MAX_BYTES))

      expect((await makeThumbnail([], { createCanvas })).bytes).toBe(THUMB_MAX_BYTES)
    })
  })

  it('should fail with a ThumbnailError when the browser encodes nothing it can send', async () => {
    for (const encoder of [() => null, () => new Uint8Array(500)]) {
      const { createCanvas } = fakeCanvases(encoder)
      await expect(makeThumbnail([], { createCanvas })).rejects.toBeInstanceOf(ThumbnailError)
    }
  })

  describe('on the browser canvas', () => {
    afterEach(() => vi.restoreAllMocks())

    it('should fail with a ThumbnailError when the browser gives no 2D context', async () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)

      await expect(makeThumbnail([])).rejects.toBeInstanceOf(ThumbnailError)
    })

    it('should fail with a ThumbnailError when the encoded image cannot be read', async () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fakeCanvasContext() as unknown as CanvasRenderingContext2D)
      const unreadable = { arrayBuffer: () => Promise.reject(new Error('read failed')) } as unknown as Blob
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(unreadable))

      await expect(makeThumbnail([])).rejects.toBeInstanceOf(ThumbnailError)
    })
  })

  describe('the look', () => {
    afterEach(() => {
      document.documentElement.classList.remove('dark')
      document.documentElement.removeAttribute('style')
    })

    it('should paint the light paper under the light glow and the stored ink with no halo, even while the dark theme is shown', async () => {
      document.documentElement.classList.add('dark')
      document.documentElement.style.setProperty('--drawing-paper', '#1A1411')
      document.documentElement.style.setProperty('--drawing-halo', '#F2E6DA')
      // The dark theme paints the ink off-white (FS-KP5R3 R137); a thumbnail keeps it dark (R143).
      document.documentElement.style.setProperty('--drawing-ink-painted', '#EADFCF')
      const { createCanvas, made } = fakeCanvases(() => image('image/webp', 10_000))
      const text: Shape = { id: 't', type: 'text', x: 0, y: 0, text: 'hi', width: 24, height: 30, fontSize: 24, stroke: '#2B211C' }

      await makeThumbnail([text, rect(0, 40, 60, 60)], { createCanvas })

      const [{ context, paperFills }] = made
      const glow = context.createLinearGradient.mock.results[0].value
      expect(paperFills.slice(0, 2)).toEqual(['#fbf8f3', glow])
      expect(glow.addColorStop.mock.calls[0]).toEqual([0, '#ec9b5f14'])
      // One fill of the stored ink and no halo pass under it: the dark theme would halo it.
      expect(context.fillText.mock.results.map((result) => result.value)).toEqual(['#2B211C'])
      expect(context.stroke.mock.results.map((result) => result.value)).toEqual(['#2B211C'])
    })

    // FS-KP5R3 R162: the chosen paper is the editor's; a thumbnail is always light Warm.
    it.each([
      ['Midnight in dark', 'dark', 'midnight'],
      ['Stone in light', 'light', 'stone'],
    ])('should paint the light Warm paper under its glow when made on %s', async (_, theme, paper) => {
      document.documentElement.classList.toggle('dark', theme === 'dark')
      window.localStorage.setItem(`drawingPaper:${theme}:u1`, paper)
      window.localStorage.setItem(`drawingPaper:${theme}`, paper)
      const { createCanvas, made } = fakeCanvases(() => image('image/webp', 10_000))
      try {
        await makeThumbnail([rect(0, 0, 60, 60)], { createCanvas })
      } finally {
        window.localStorage.clear()
      }

      const [{ context, paperFills }] = made
      const glow = context.createLinearGradient.mock.results[0].value
      expect(paperFills.slice(0, 2)).toEqual(['#fbf8f3', glow])
      expect(glow.addColorStop.mock.calls[0]).toEqual([0, '#ec9b5f14'])
    })

    it('should paint the dot grid through its own fit, so a far-flung drawing gets spaced-out dots 1 frame px wide', async () => {
      const shapes = [rect(-3000, -800, 60, 60), rect(9000, 2500, 400, 300)]
      const { scale } = fitToFrame(shapes, fakeTextMeasurer())
      const { createCanvas, made } = fakeCanvases(() => image('image/webp', 10_000))

      await makeThumbnail(shapes, { createCanvas })

      const [{ context }] = made
      const [x0, y0, radius] = context.arc.mock.calls[0]
      const [x1] = context.arc.mock.calls[1]
      expect(radius).toBeCloseTo(1 / scale)
      expect((x1 - x0) * scale).toBeGreaterThanOrEqual(12)
      // Painted under the fit's transform, after the paper's.
      expect(context.setTransform).toHaveBeenLastCalledWith(scale, 0, 0, scale, expect.any(Number), expect.any(Number))
      expect(y0).toBeLessThan(-800)
    })

    it('should give an empty drawing the blank paper', async () => {
      const { createCanvas, made } = fakeCanvases(() => image('image/webp', 4_000))

      const thumb = await makeThumbnail([], { createCanvas })

      expect(thumb).toMatchObject({ type: 'image/webp', bytes: 4_000 })
      const [{ context, paperFills }] = made
      expect(paperFills[0]).toBe(FALLBACK_LOOK.paper)
      expect(context.strokeRect).not.toHaveBeenCalled()
      expect(context.roundRect).not.toHaveBeenCalled()
      expect(context.fillText).not.toHaveBeenCalled()
    })
  })

  it('should paint rectangles with their corners, existing ones Round (FS-KP5R3 R135)', async () => {
    const shapes: Shape[] = [rect(0, 0, 200, 100), { ...rect(300, 0, 200, 100), corners: 'sharp' }, { ...rect(600, 0, 24, 100), corners: 'rounder' }]
    const { createCanvas, made } = fakeCanvases(() => image('image/webp', 10_000))

    await makeThumbnail(shapes, { createCanvas })

    const [{ context }] = made
    expect(context.roundRect.mock.calls).toEqual([
      [0, 0, 200, 100, 8],
      [300, 0, 200, 100, 0],
      [600, 0, 24, 100, 12],
    ])
  })
})

describe('makeThumbnail of Pen strokes (FS-KP5R3 R189)', () => {
  it('should paint a stroke smoothed and a dot as a filled circle, through the same painter', async () => {
    const shapes: Shape[] = [
      { id: 'p', type: 'pen', points: [0, 0, 100, 50, 200, 0], stroke: '#2B211C', strokeWidth: 2 },
      { id: 'd', type: 'pen', points: [300, 20], stroke: '#2B211C', strokeWidth: 4 },
    ]
    const { createCanvas, made } = fakeCanvases(() => image('image/webp', 10_000))

    await makeThumbnail(shapes, { createCanvas })

    const [{ context }] = made
    expect(context.quadraticCurveTo).toHaveBeenCalledWith(100, 50, 200, 0)
    expect(context.arc).toHaveBeenCalledWith(300, 20, 2, 0, 2 * Math.PI)
  })
})

describe('makeThumbnail of a bound arrow (FS-KP5R3 R173)', () => {
  it('should paint the arrow trimmed at its box, through the same painter', async () => {
    const box = { ...rect(0, 0, 100, 100), id: 'box' }
    const arrow = line(50, 50, 300, 50, { endArrow: true, startBind: 'box' })
    const { createCanvas, made } = fakeCanvases(() => image('image/webp', 10_000))

    await makeThumbnail([box, arrow], { createCanvas })

    const [{ context }] = made
    // The shaft (the move just before the first line drawn) starts on the box's outline grown by
    // half its 2 px stroke, not at its centre; the grid's dots move too, so they are skipped.
    const firstLine = context.lineTo.mock.invocationCallOrder[0]
    const shaftStart = context.moveTo.mock.invocationCallOrder.filter((order) => order < firstLine).length - 1
    const [x, y] = context.moveTo.mock.calls[shaftStart]
    expect(x).toBeCloseTo(101, 6)
    expect(y).toBeCloseTo(50, 6)
  })
})
