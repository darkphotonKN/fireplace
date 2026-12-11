import { canvasTextMeasurer } from './canvas/canvasTextMeasurer'
import { documentFontFamilies } from './canvas/fonts'
import { FALLBACK_LOOK } from './canvas/fireLook'
import { paintGrid, paintGround, paintScene } from './canvas/paint'
import { paintedBounds } from './model/paintedBounds'
import type { Drawing } from './model/shape'
import type { TextMeasurer } from './model/text'

/**
 * The thumbnail a plan drawing save sends (FS-KP5R3 R49, R50, G6, G21): the drawing's shapes fitted
 * into a 480×300 frame on the light paper with the stored ink, whatever theme is shown, so every
 * viewer sees the same preview. WebP, PNG only where the browser can't encode WebP.
 */

/** The thumbnail's frame, in px (FS-KP5R3 G21). */
export const THUMB_WIDTH = 480
export const THUMB_HEIGHT = 300

/** The clear margin, in frame px, between the frame's edge and the fitted shapes' ink (tunable). */
export const THUMB_PADDING = 16

/** What a WebP thumbnail aims to fit in, if a quality step gets there. */
export const THUMB_TARGET_BYTES = 30_000

/** The hard cap on a thumbnail (100 KiB), the same the servers enforce (R42). */
export const THUMB_MAX_BYTES = 102_400

/**
 * Where the shapes go in the frame: a frame point is `shape point × scale + (x, y)`. The box the
 * shapes paint in (strokes, arrowheads and Labels too) is centred and shrunk to fit inside the
 * padding; never enlarged, so a small drawing keeps its strokes and text at the size they were drawn.
 */
export interface Fit {
  scale: number
  x: number
  y: number
}

/** Fits what `shapes` paint, their Labels measured by `measurer`, into the frame (see `Fit`). No shapes: the identity. */
export function fitToFrame(shapes: Drawing, measurer: TextMeasurer): Fit {
  const bounds = paintedBounds(shapes, measurer)
  if (!bounds) return { scale: 1, x: 0, y: 0 }
  const room = (frame: number, extent: number) => (extent > 0 ? (frame - 2 * THUMB_PADDING) / extent : Infinity)
  const scale = Math.min(1, room(THUMB_WIDTH, bounds.width), room(THUMB_HEIGHT, bounds.height))
  return {
    scale,
    x: THUMB_WIDTH / 2 - (bounds.x + bounds.width / 2) * scale,
    y: THUMB_HEIGHT / 2 - (bounds.y + bounds.height / 2) * scale,
  }
}

export type ThumbnailType = 'image/webp' | 'image/png'

export interface Thumbnail {
  /** The encoded image, base64, as the save body carries it (R50). */
  base64: string
  type: ThumbnailType
  /** The decoded size. */
  bytes: number
}

/**
 * The seam to the browser's canvas: a 2D context to paint on and its encoder. `encode` answers the
 * encoded bytes, in whatever format the browser produced, or `null` when it produced nothing.
 */
export interface ThumbnailCanvas {
  context: CanvasRenderingContext2D
  encode(type: ThumbnailType, quality?: number): Promise<Uint8Array | null>
}

export interface ThumbnailOptions {
  /** Makes a canvas of `width`×`height` device px. Defaults to an offscreen DOM canvas. */
  createCanvas?: (width: number, height: number) => ThumbnailCanvas
}

/** An HTML canvas the thumbnail is painted on and encoded from with `toBlob`. */
function domCanvas(width: number, height: number): ThumbnailCanvas {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new ThumbnailError('not-encoded')
  return {
    context,
    encode: (type, quality) =>
      new Promise((resolve, reject) =>
        canvas.toBlob(
          (blob) => (blob ? blob.arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer)), reject) : resolve(null)),
          type,
          quality,
        ),
      ),
  }
}

/**
 * Paints the frame at `size` (1 = full) onto a fresh canvas: the light paper and glow over the frame,
 * then the dot grid and the shapes through the fit, the grid anchored to the drawing as the editor
 * paints it through its view (FS-KP5R3 R87).
 */
function render(shapes: Drawing, size: number, createCanvas: NonNullable<ThumbnailOptions['createCanvas']>): ThumbnailCanvas {
  const canvas = createCanvas(Math.round(THUMB_WIDTH * size), Math.round(THUMB_HEIGHT * size))
  const ctx = canvas.context
  ctx.setTransform(size, 0, 0, size, 0, 0)
  paintGround(ctx, { width: THUMB_WIDTH, height: THUMB_HEIGHT }, FALLBACK_LOOK)
  // The faces as they are now: one not loaded yet paints in its fallback until the next save (R110).
  const families = documentFontFamilies()
  const measurer = canvasTextMeasurer(() => ctx, () => families)
  const fit = fitToFrame(shapes, measurer)
  ctx.setTransform(size * fit.scale, 0, 0, size * fit.scale, size * fit.x, size * fit.y)
  const framed = { x: -fit.x / fit.scale, y: -fit.y / fit.scale, width: THUMB_WIDTH / fit.scale, height: THUMB_HEIGHT / fit.scale }
  paintGrid(ctx, framed, fit.scale, FALLBACK_LOOK.grid)
  paintScene(ctx, { shapes, preview: null, selection: [], measurer, families, look: FALLBACK_LOOK })
  return canvas
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  return btoa(binary)
}

const startsWith = (bytes: Uint8Array, at: number, signature: readonly number[]) =>
  signature.every((byte, i) => bytes[at + i] === byte)
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0))
const RIFF = ascii('RIFF')
const WEBP = ascii('WEBP')
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** The format `bytes` are in, by their leading bytes (R42), or `null` for neither WebP nor PNG. */
function sniff(bytes: Uint8Array): ThumbnailType | null {
  if (startsWith(bytes, 0, RIFF) && startsWith(bytes, 8, WEBP)) return 'image/webp'
  if (startsWith(bytes, 0, PNG)) return 'image/png'
  return null
}

/** The WebP qualities tried, best first (tunable). */
const WEBP_QUALITIES = [0.8, 0.6, 0.4] as const

interface Encoded {
  bytes: Uint8Array
  type: ThumbnailType
}

/**
 * The smallest encoding of `canvas` the WebP steps give, stopping at the first within the target. A
 * browser that can't encode WebP answers PNG, whatever the quality: that PNG is the answer (G6).
 */
async function encode(canvas: ThumbnailCanvas): Promise<Encoded | null> {
  let best: Encoded | null = null
  for (const quality of WEBP_QUALITIES) {
    const bytes = await canvas.encode('image/webp', quality)
    const type = bytes && sniff(bytes)
    if (!bytes || !type) continue
    if (type === 'image/png') return { bytes, type }
    if (!best || bytes.length < best.bytes.length) best = { bytes, type }
    if (bytes.length <= THUMB_TARGET_BYTES) break
  }
  return best
}

/** Why no thumbnail could be made: the caller shows "Couldn't save" for either. */
export type ThumbnailFailure = 'too-large' | 'not-encoded'

/**
 * The save can't send a thumbnail (R49): even half size is over the cap, or the browser encoded none
 * (no 2D context, no WebP or PNG, or an encoding it couldn't read back, kept as the `cause`).
 */
export class ThumbnailError extends Error {
  constructor(readonly reason: ThumbnailFailure, options?: ErrorOptions) {
    super(reason === 'too-large' ? 'thumbnail over 100 KiB even at half size' : 'the browser encoded no WebP or PNG', options)
    this.name = 'ThumbnailError'
  }
}

/** Full size, then once at half size when full size is over the cap. */
const RENDER_SIZES = [1, 0.5] as const

/**
 * Makes the thumbnail of `shapes` (see `Thumbnail`). An empty drawing gives the blank paper. Fails
 * with a ThumbnailError, never with an image over THUMB_MAX_BYTES or in another format.
 */
export async function makeThumbnail(shapes: Drawing, options: ThumbnailOptions = {}): Promise<Thumbnail> {
  try {
    return await tryMakeThumbnail(shapes, options)
  } catch (error) {
    throw error instanceof ThumbnailError ? error : new ThumbnailError('not-encoded', { cause: error })
  }
}

async function tryMakeThumbnail(shapes: Drawing, { createCanvas = domCanvas }: ThumbnailOptions): Promise<Thumbnail> {
  let encodedAny = false
  for (const size of RENDER_SIZES) {
    const encoded = await encode(render(shapes, size, createCanvas))
    if (!encoded) continue
    encodedAny = true
    if (encoded.bytes.length <= THUMB_MAX_BYTES) {
      return { base64: toBase64(encoded.bytes), type: encoded.type, bytes: encoded.bytes.length }
    }
  }
  throw new ThumbnailError(encodedAny ? 'too-large' : 'not-encoded')
}
