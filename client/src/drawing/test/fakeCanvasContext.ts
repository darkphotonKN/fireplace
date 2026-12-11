import { vi, type Mock } from 'vitest'

/**
 * Whether a real canvas would take `value` as a colour. A real canvas parses it as a CSS colour:
 * `addColorStop` throws on one it can't parse, and assigning one to `fillStyle`, `strokeStyle` or
 * `shadowColor` is silently dropped. jsdom's CSS parser stands in for the canvas's.
 */
export function isCanvasColour(value: string): boolean {
  const probe = document.createElement('div').style
  probe.color = value
  return probe.color !== ''
}

function assertCanvasColour(value: unknown, sink: string): void {
  if (typeof value === 'string' && !isCanvasColour(value)) {
    throw new SyntaxError(`${sink}: a canvas can't parse ${JSON.stringify(value)} as a colour`)
  }
}

/**
 * Makes `ctx`'s `fillStyle`, `strokeStyle` and `shadowColor` throw on a string a canvas can't parse
 * as a colour, keeping their current values. Stricter than a real canvas, which drops such a value
 * silently and paints on in the previous colour: here the test fails instead. A gradient passes.
 */
export function rejectingInvalidColours<T extends object>(ctx: T): T {
  for (const name of ['fillStyle', 'strokeStyle', 'shadowColor'] as const) {
    if (!(name in ctx)) continue
    let current = (ctx as Record<string, unknown>)[name]
    Object.defineProperty(ctx, name, {
      enumerable: true,
      get: () => current,
      set: (value: unknown) => {
        assertCanvasColour(value, name)
        current = value
      },
    })
  }
  return ctx
}

/** A gradient whose `addColorStop` throws on a colour a canvas can't parse, as a real one does. */
export function fakeGradient() {
  return {
    addColorStop: vi.fn((_offset: number, colour: string) => assertCanvasColour(colour, 'addColorStop')),
  }
}

/** What a painting spy returns for a call made with a shadow on: a halo pass, not the ink itself. */
export const HALO_PASS = 'halo pass'

/**
 * jsdom has no canvas, so tests stand in this 2D context: a spy for every method the app's
 * canvas code calls, rejecting a colour a canvas can't parse (see `rejectingInvalidColours`). When `paint.ts`, `CanvasSurface.tsx` or `DrawingEditor.tsx` starts calling a
 * new method, add it here.
 */
export function fakeCanvasContext() {
  const state = rejectingInvalidColours({
    font: '',
    textBaseline: 'alphabetic',
    lineWidth: 1,
    strokeStyle: '',
    fillStyle: '',
    lineJoin: 'miter',
    lineCap: 'butt',
    shadowColor: 'rgba(0, 0, 0, 0)',
    shadowBlur: 0,
  })
  // Each painting spy returns the style in force at the call, or HALO_PASS while a shadow is on,
  // so `inkCalls` can tell the halo passes under too-dark ink from the ink on top of them.
  const strokeNow = (): string => (state.shadowBlur > 0 ? HALO_PASS : state.strokeStyle)
  const fillNow = (): string => (state.shadowBlur > 0 ? HALO_PASS : state.fillStyle)
  return Object.assign(state, {
    setTransform: vi.fn(),
    transform: vi.fn(),
    getTransform: vi.fn(() => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })),
    clearRect: vi.fn(),
    strokeRect: vi.fn<(x: number, y: number, width: number, height: number) => string>(strokeNow),
    setLineDash: vi.fn(),
    beginPath: vi.fn(),
    ellipse: vi.fn(),
    arc: vi.fn(),
    createLinearGradient: vi.fn(fakeGradient),
    stroke: vi.fn<() => string>(strokeNow),
    fillRect: vi.fn(),
    fill: vi.fn<() => string>(fillNow),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    closePath: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    rect: vi.fn(),
    roundRect: vi.fn<(x: number, y: number, width: number, height: number, radius: number) => void>(),
    clip: vi.fn(),
    fillText: vi.fn<(text: string, x: number, y: number) => string>(fillNow),
    // No font box, as jsdom has none: the painter falls back to its em-based placement.
    measureText: vi.fn((text: string) => ({ width: text.length })),
  })
}

export type FakeCanvasContext = ReturnType<typeof fakeCanvasContext>

/** Makes every canvas's `getContext` return a fresh fake, and returns it. Undo with `vi.restoreAllMocks()`. */
export function installFakeCanvasContext(): FakeCanvasContext {
  const ctx = fakeCanvasContext()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
  return ctx
}

/**
 * The calls of a painting spy that painted ink, leaving out the halo passes painted under too-dark
 * ink, for tests about geometry rather than ink.
 */
export function inkCalls<T extends unknown[]>(spy: Mock<(...args: T) => string>): T[] {
  return spy.mock.calls.filter((_, i) => spy.mock.results[i]?.value !== HALO_PASS)
}
