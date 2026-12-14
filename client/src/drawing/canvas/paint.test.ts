import { describe, expect, expectTypeOf, it, vi } from 'vitest'
import { NO_ARROWS, type BoxShape, type LineShape, type PenShape, type Shape, type TextShape } from '../model/shape'
import { PLAIN_FAMILIES, textFont as faceFont, type FontFamilies } from '../model/text'
import { applyView, paintGrid, paintGround, paintScene as paintSceneIn, type Scene } from './paint'
import { toScreen, type View } from './view'
import { DEFAULT_STYLE } from '../model/style'
import { arrowheadLength } from '../model/arrowhead'
import type { Corners } from '../model/corners'
import { DARK_FALLBACK_LOOK, FALLBACK_LOOK, readFireLook, type FireLook } from './fireLook'
import { chosenLook } from './papers'
import { fakeTextMeasurer } from '../test/fakeTextMeasurer'
import { fakeGradient, rejectingInvalidColours } from '../test/fakeCanvasContext'
import { BROWSER_DARK_TOKENS, BROWSER_LIGHT_TOKENS, styleOf } from '../test/browserTokens'

// Every character half the font size wide: the measurer the painter lays Labels out with.
const measurer = fakeTextMeasurer()

/** A scene for the tests that aren't about faces: every face in the Plain stack, unless one says. */
const paintScene = (ctx: CanvasRenderingContext2D, scene: Omit<Scene, 'families'> & Partial<Pick<Scene, 'families'>>) =>
  paintSceneIn(ctx, { families: PLAIN_FAMILIES, ...scene })

/** The font string a Plain text or Label at `size` paints with where no family is resolved. */
const textFont = (size: number) => faceFont(size, 'plain', PLAIN_FAMILIES)

// A dark look whose paper halos too-dark ink. Arbitrary values: the tokens are fireLook.test.ts's.
// Its painted ink is the ink itself, so the ink is the too-dark ink the halo tests paint; the real
// dark look's off-white ink is under test in "the ink on the dark paper".
const look: FireLook = { paper: '#0b0d17', grid: '#e07a5f40', glow: '#ec9b5f33', accent: '#a78bfa', halo: '#cfd3e3', inkPainted: '#2B211C' }

// A solid stroke records nothing extra; a dashed one appends its dash pattern.
const dashed = (dash: number[]) => (dash.length ? [dash] : [])
// A call with no shadow records nothing extra; one with a shadow on appends ['halo', colour, blur].
const haloed = ({ shadowBlur, shadowColor }: { shadowBlur: number; shadowColor: string }) =>
  shadowBlur > 0 ? [['halo', shadowColor, shadowBlur]] : []

// Records the calls and the stroke style in force at each strokeRect. `fontBox` is what
// measureText reports as the font's ascent/descent; absent, it reports none (as jsdom would).
// A colour a canvas can't parse throws.
function recordingContext(fontBox?: { ascent: number; descent: number }, scale = 1) {
  const calls: unknown[][] = []
  const ctx = {
    lineWidth: 1,
    strokeStyle: '',
    fillStyle: '',
    dash: [] as number[],
    shadowColor: 'rgba(0, 0, 0, 0)',
    shadowBlur: 0,
    getTransform() {
      return { a: scale, b: 0, c: 0, d: scale, e: 0, f: 0 }
    },
    setLineDash(segments: number[]) {
      this.dash = segments
    },
    strokeRect(x: number, y: number, w: number, h: number) {
      calls.push(['strokeRect', x, y, w, h, this.lineWidth, this.strokeStyle, ...dashed(this.dash), ...haloed(this)])
    },
    beginPath() {
      calls.push(['beginPath'])
    },
    ellipse(cx: number, cy: number, rx: number, ry: number, rotation: number, start: number, end: number) {
      calls.push(['ellipse', cx, cy, rx, ry, rotation, start, end])
    },
    stroke() {
      calls.push(['stroke', this.lineWidth, this.strokeStyle, ...dashed(this.dash), ...haloed(this)])
    },
    fillRect(x: number, y: number, w: number, h: number) {
      calls.push(['fillRect', x, y, w, h, this.fillStyle])
    },
    fill() {
      calls.push(['fill', this.fillStyle, ...haloed(this)])
    },
    moveTo(x: number, y: number) {
      calls.push(['moveTo', x, y])
    },
    lineTo(x: number, y: number) {
      calls.push(['lineTo', x, y])
    },
    quadraticCurveTo(cx: number, cy: number, x: number, y: number) {
      calls.push(['quadraticCurveTo', cx, cy, x, y])
    },
    closePath() {
      calls.push(['closePath'])
    },
    save() {
      calls.push(['save'])
    },
    restore() {
      calls.push(['restore'])
    },
    rect(x: number, y: number, w: number, h: number) {
      calls.push(['rect', x, y, w, h])
    },
    roundRect(x: number, y: number, w: number, h: number, radius: number) {
      calls.push(['roundRect', x, y, w, h, radius])
    },
    clip(...fillRule: unknown[]) {
      calls.push(['clip', ...fillRule])
    },
    font: '',
    textBaseline: 'alphabetic',
    measureText(text: string) {
      return { width: text.length, fontBoundingBoxAscent: fontBox?.ascent, fontBoundingBoxDescent: fontBox?.descent }
    },
    lineJoin: 'miter',
    lineCap: 'butt',
    arc(x: number, y: number, radius: number, start: number, end: number) {
      calls.push(['arc', x, y, radius, start, end])
    },
    strokeText(text: string, x: number, y: number) {
      calls.push(['strokeText', text, x, y])
    },
    fillText(text: string, x: number, y: number) {
      calls.push(['fillText', text, x, y, this.font, this.textBaseline, this.fillStyle, ...haloed(this)])
    },
  }
  return { ctx: rejectingInvalidColours(ctx) as unknown as CanvasRenderingContext2D, calls }
}

// The ink at a stored 2px, given explicitly rather than through DEFAULT_STYLE (thin 1px, FS-KP5R3 R144):
// the recording context starts at lineWidth 1, so a 1px stroke would pass even if paint never set the width.
const INK_2PX = { ...DEFAULT_STYLE, strokeWidth: 2 }
const a: Shape = { id: 'a', type: 'rectangle', x: 1, y: 2, width: 10, height: 20, ...INK_2PX }
const b: Shape = { id: 'b', type: 'rectangle', x: 5, y: 6, width: 30, height: 40, ...INK_2PX }
// The default stroke, the ink, is too dark for the dark paper: it paints as stored on a soft halo, the
// ink itself painted three times with a blurred silver shadow, then once crisp on top.
const BLACK = DEFAULT_STYLE.stroke
const HALO = ['halo', '#cfd3e3', 6]
/** `call` three times with the halo on, then once without. */
const haloedThenCrisp = (call: unknown[]) => [[...call, HALO], [...call, HALO], [...call, HALO], call]
/** A rectangle's one rounded path (FS-KP5R3 R135): its box and corner radius. Fill and stroke follow it. */
const rounded = (x: number, y: number, w: number, h: number, radius: number) => [['beginPath'], ['roundRect', x, y, w, h, radius]]
/** A too-dark rectangle outline of width 2 on its rounded path: three halo passes of the ink, then the ink. */
const haloedRect = (x: number, y: number, w: number, h: number, radius: number) => [
  ...rounded(x, y, w, h, radius),
  ...haloedThenCrisp(['stroke', 2, BLACK]),
]
// The highlight and the Marquee are in the look's accent.
const ACCENT = look.accent
// The Marquee's fill is that accent at alpha 0x14 (≈ 0.08), as #rrggbbaa.
const MARQUEE_FILL = `${ACCENT}14`

describe('paintScene', () => {
  it('should stroke shapes in list order then the preview, 2px in the ink on its halo, unfilled', () => {
    const { ctx, calls } = recordingContext()

    paintScene(ctx, { measurer, look, shapes: [a, b], preview: { shape: { type: 'rectangle', box: { x: 7, y: 8, width: 9, height: 10 } }, style: INK_2PX }, selection: [] })

    expect(calls).toEqual([
      ...haloedRect(1, 2, 10, 20, 5),
      ...haloedRect(5, 6, 30, 40, 8),
      ...haloedRect(7, 8, 9, 10, 4.5),
    ])
  })

  it('should stroke ellipses inscribed in their box, in list order with rectangles, 2px in the ink on its halo, unfilled', () => {
    const { ctx, calls } = recordingContext()
    const e: Shape = { id: 'e', type: 'ellipse', x: 10, y: 20, width: 40, height: 60, ...INK_2PX }

    paintScene(ctx, { measurer, look, shapes: [a, e, b], preview: { shape: { type: 'ellipse', box: { x: 0, y: 0, width: 8, height: 4 } }, style: INK_2PX }, selection: [] })

    expect(calls).toEqual([
      ...haloedRect(1, 2, 10, 20, 5),
      ['beginPath'],
      ['ellipse', 30, 50, 20, 30, 0, 0, 2 * Math.PI],
      ...haloedThenCrisp(['stroke', 2, BLACK]),
      ...haloedRect(5, 6, 30, 40, 8),
      ['beginPath'],
      ['ellipse', 4, 2, 4, 2, 0, 0, 2 * Math.PI],
      ...haloedThenCrisp(['stroke', 2, BLACK]),
    ])
  })

  it("should paint each shape in its own style: fill under the stroke, stroke at its width and colour", () => {
    const { ctx, calls } = recordingContext()
    const filled: Shape = { ...a, stroke: '#E03131', fill: '#ffc9c9', strokeWidth: 3 }
    const ring: Shape = { id: 'e', type: 'ellipse', x: 10, y: 20, width: 40, height: 60, stroke: '#1971c2', fill: '#a5d8ff', strokeWidth: 0.5, fontSize: 24 }
    const plain: Shape = { ...b, stroke: '#2f9e44', strokeWidth: 4 }

    paintScene(ctx, { measurer, look, shapes: [filled, ring, plain], preview: null, selection: [] })

    expect(calls).toEqual([
      ...rounded(1, 2, 10, 20, 5),
      ['fill', '#ffc9c9'],
      ['stroke', 3, '#E03131'],
      ['beginPath'],
      ['ellipse', 30, 50, 20, 30, 0, 0, 2 * Math.PI],
      ['fill', '#a5d8ff'],
      ['stroke', 0.5, '#1971c2'],
      ...rounded(5, 6, 30, 40, 8),
      ['stroke', 4, '#2f9e44'],
    ])
  })

  it('should paint the preview in its own style (the Current style), fill then stroke, whatever the last shape was', () => {
    const { ctx, calls } = recordingContext()
    const heavy: Shape = { ...a, stroke: '#2f9e44', strokeWidth: 8 }
    const style = { stroke: '#e03131', fill: '#1971c2', strokeWidth: 4 }

    paintScene(ctx, { measurer, look, shapes: [heavy], preview: { shape: { type: 'rectangle', box: { x: 7, y: 8, width: 9, height: 10 } }, style }, selection: [] })

    expect(calls.slice(3)).toEqual([
      ...rounded(7, 8, 9, 10, 4.5),
      ['fill', '#1971c2'],
      ['stroke', 4, '#e03131'],
    ])
  })

  it.each<[string, Corners, number]>([
    ['Sharp', 'sharp', 0],
    ['Rounder', 'rounder', 20],
  ])('should paint a %s rectangle preview with its corners (FS-KP5R3 R133)', (_, corners, radius) => {
    const { ctx, calls } = recordingContext()
    const style = { stroke: '#e03131', fill: null, strokeWidth: 4 }

    paintScene(ctx, { measurer, look, shapes: [], preview: { shape: { type: 'rectangle', box: { x: 0, y: 0, width: 100, height: 60 }, corners }, style }, selection: [] })

    expect(calls).toEqual([...rounded(0, 0, 100, 60, radius), ['stroke', 4, '#e03131']])
  })

  it('should paint an ellipse preview with a fill in its own style, fill before stroke', () => {
    const { ctx, calls } = recordingContext()
    const style = { stroke: '#9c36b5', fill: '#f08c00', strokeWidth: 1 }

    paintScene(ctx, { measurer, look, shapes: [], preview: { shape: { type: 'ellipse', box: { x: 0, y: 0, width: 8, height: 4 } }, style }, selection: [] })

    expect(calls).toEqual([['beginPath'], ['ellipse', 4, 2, 4, 2, 0, 0, 2 * Math.PI], ['fill', '#f08c00'], ['stroke', 1, '#9c36b5']])
  })

  // Any stroke paints as stored; a too-dark one (#123456, ≈1.5:1) gets a halo under it.
  it('should paint a stroke not in the palette as stored, with a halo under it only when too dark', () => {
    const { ctx, calls } = recordingContext()

    paintScene(ctx, { measurer, look, shapes: [{ ...a, stroke: '#abcdef', strokeWidth: 3 }, { ...b, stroke: '#123456', strokeWidth: 3 }], preview: null, selection: [] })

    expect(calls).toEqual([
      ...rounded(1, 2, 10, 20, 5),
      ['stroke', 3, '#abcdef'],
      ...rounded(5, 6, 30, 40, 8),
      ...haloedThenCrisp(['stroke', 3, '#123456']),
    ])
  })

  describe('dark ink stands out as one line on the dark canvas', () => {
    it('should paint a black outline on a white fill: the fill, then the haloed black ink, then the crisp black ink', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look, shapes: [{ ...a, stroke: '#1e1e1e', fill: '#ffffff' }], preview: null, selection: [] })

      expect(calls).toEqual([...rounded(1, 2, 10, 20, 5), ['fill', '#ffffff'], ...haloedThenCrisp(['stroke', 2, '#1e1e1e'])])
    })

    it('should paint a black fill as stored, once, under a haloed black outline', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look, shapes: [{ ...a, stroke: '#1e1e1e', fill: '#1e1e1e' }], preview: null, selection: [] })

      expect(calls).toEqual([...rounded(1, 2, 10, 20, 5), ['fill', '#1e1e1e'], ...haloedThenCrisp(['stroke', 2, '#1e1e1e'])])
    })

    it("should halo a black arrow's shaft and head in every pass before painting either crisp", () => {
      const { ctx, calls } = recordingContext()
      const black: LineShape = {
        id: 'l', type: 'line', x1: 0, y1: 0, x2: 100, y2: 0, startArrow: false, endArrow: true, stroke: '#1E1E1E', strokeWidth: 2, fontSize: 24,
      }

      paintScene(ctx, { measurer, look, shapes: [black], preview: null, selection: [] })

      const pass = [['stroke', 2, '#1E1E1E', HALO], ['fill', '#1E1E1E', HALO]]
      expect(calls.filter(([name]) => name === 'stroke' || name === 'fill')).toEqual([
        ...pass,
        ...pass,
        ...pass,
        ['stroke', 2, '#1E1E1E'],
        ['fill', '#1E1E1E'],
      ])
    })

    it('should halo every line of a black text before filling any line crisp, with no glyph outline', () => {
      const { ctx, calls } = recordingContext()
      const black: TextShape = { id: 't', type: 'text', x: 0, y: 0, text: 'hi\nyo', fontSize: 20, width: 20, height: 50, stroke: '#1e1e1e' }

      paintScene(ctx, { measurer, look, shapes: [black], preview: null, selection: [] })

      const font = textFont(20)
      const hi = ['fillText', 'hi', 0, 2.5, font, 'top', '#1e1e1e']
      const yo = ['fillText', 'yo', 0, 27.5, font, 'top', '#1e1e1e']
      const pass = [[...hi, HALO], [...yo, HALO]]
      expect(calls).toEqual([...pass, ...pass, ...pass, hi, yo])
    })

    it('should blur the halo in CSS px, scaled by the context transform', () => {
      const { ctx, calls } = recordingContext(undefined, 2)

      paintScene(ctx, { measurer, look, shapes: [a], preview: null, selection: [] })

      expect(calls.slice(0, 3)).toEqual([...rounded(1, 2, 10, 20, 5), ['stroke', 2, BLACK, ['halo', '#cfd3e3', 12]]])
    })

    it('should turn the shadow off after a halo, so the next shape paints without one', () => {
      const { ctx, calls } = recordingContext()
      const arrow: LineShape = {
        id: 'l', type: 'line', x1: 0, y1: 0, x2: 100, y2: 0, startArrow: true, endArrow: true, stroke: '#1e1e1e', strokeWidth: 2, fontSize: 24,
      }

      paintScene(ctx, { measurer, look, shapes: [arrow, { ...b, stroke: '#e03131' }], preview: null, selection: [] })

      expect(calls.slice(-3)).toEqual([...rounded(5, 6, 30, 40, 8), ['stroke', 2, '#e03131']])
      expect(ctx.shadowBlur).toBe(0)
    })

    it.each(['#e03131', '#2f9e44', '#1971c2', '#f08c00', '#9c36b5', '#868e96', '#ffffff'])(
      'should paint readable %s once, with no halo',
      (stroke) => {
        const { ctx, calls } = recordingContext()
        const text: TextShape = { id: 't', type: 'text', x: 0, y: 0, text: 'hi', fontSize: 20, width: 20, height: 25, stroke }

        paintScene(ctx, { measurer, look, shapes: [{ ...a, stroke }, text], preview: null, selection: [] })

        expect(calls).toEqual([
          ...rounded(1, 2, 10, 20, 5),
          ['stroke', 2, stroke],
          ['fillText', 'hi', 0, 2.5, textFont(20), 'top', stroke],
        ])
      },
    )
  })

  it('should paint nothing for an empty drawing with no preview', () => {
    const { ctx, calls } = recordingContext()

    paintScene(ctx, { measurer, look, shapes: [], preview: null, selection: [] })

    expect(calls).toEqual([])
  })

  it('should paint the selection box last, dashed in the accent, then leave the stroke solid', () => {
    const { ctx, calls } = recordingContext()
    const e: Shape = { id: 'e', type: 'ellipse', x: 10, y: 20, width: 40, height: 60, ...INK_2PX }

    paintScene(ctx, { measurer, look, shapes: [a, e], preview: null, selection: [{ x: 6, y: 16, width: 48, height: 68 }] })
    paintScene(ctx, { measurer, look, shapes: [a], preview: null, selection: [] })

    expect(calls).toEqual([
      ...haloedRect(1, 2, 10, 20, 5),
      ['beginPath'],
      ['ellipse', 30, 50, 20, 30, 0, 0, 2 * Math.PI],
      ...haloedThenCrisp(['stroke', 2, BLACK]),
      ['strokeRect', 6, 16, 48, 68, 1, ACCENT, [4, 4]],
      ...haloedRect(1, 2, 10, 20, 5),
    ])
  })

  it('should keep the highlight, the handles and the Marquee their screen size at the view zoom', () => {
    const { ctx, calls } = recordingContext()

    paintScene(ctx, { measurer, look, zoom: 4,
      shapes: [],
      preview: null,
      selection: [{ x: 0, y: 0, width: 5, height: 5 }],
      handles: [{ x: 10, y: 20 }],
      marquee: { x: 10, y: 20, width: 30, height: 40 },
    })

    // 1 px, a 4-4 dash, an 8 px handle with a 1.5 px outline and a 1 px Marquee outline on screen,
    // each divided by 4 in drawing px.
    expect(calls).toEqual([
      ['strokeRect', 0, 0, 5, 5, 0.25, ACCENT, [1, 1]],
      ['beginPath'],
      ['rect', 9, 19, 2, 2],
      ['fill', look.paper],
      ['stroke', 0.375, ACCENT],
      ['fillRect', 10, 20, 30, 40, MARQUEE_FILL],
      ['strokeRect', 10, 20, 30, 40, 0.25, ACCENT],
    ])
  })

  describe('the Marquee', () => {
    it('should paint it last, a translucent accent fill under a thin solid accent outline, distinct from the dashed highlight', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look,
        shapes: [a],
        preview: null,
        selection: [{ x: 0, y: 0, width: 5, height: 5 }],
        marquee: { x: 10, y: 20, width: 30, height: 40 },
      })

      expect(calls).toEqual([
        ...haloedRect(1, 2, 10, 20, 5),
        ['strokeRect', 0, 0, 5, 5, 1, ACCENT, [4, 4]],
        ['fillRect', 10, 20, 30, 40, MARQUEE_FILL],
        ['strokeRect', 10, 20, 30, 40, 1, ACCENT],
      ])
    })

    it('should paint no Marquee when there is none', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look, shapes: [], preview: null, selection: [], marquee: null })

      expect(calls).toEqual([])
    })
  })

  describe('the look', () => {
    const scene = {
      measurer,
      shapes: [a, { ...b, stroke: '#e03131', fill: '#1e1e1e' }],
      preview: null,
      selection: [{ x: 0, y: 0, width: 5, height: 5 }],
      marquee: { x: 10, y: 20, width: 30, height: 40 },
    }
    const paintedIn = (painted: FireLook) => {
      const { ctx, calls } = recordingContext()
      paintScene(ctx, { ...scene, look: painted })
      return calls
    }

    it("should stroke the highlight and the Marquee in the look's accent", () => {
      const calls = paintedIn({ ...look, accent: '#d4573b' })

      expect(calls.slice(-3)).toEqual([
        ['strokeRect', 0, 0, 5, 5, 1, '#d4573b', [4, 4]],
        ['fillRect', 10, 20, 30, 40, '#d4573b14'],
        ['strokeRect', 10, 20, 30, 40, 1, '#d4573b'],
      ])
    })

    it('should paint the ink once, with no halo, on a paper that has none (the light paper)', () => {
      const calls = paintedIn({ ...look, paper: '#fbf7f0', halo: null })

      expect(calls.slice(0, 3)).toEqual([...rounded(1, 2, 10, 20, 5), ['stroke', 2, BLACK]])
    })

    it('should paint a look read from rgb() tokens, as a browser may report them, in colours a canvas takes', () => {
      const reported = readFireLook(styleOf({
        '--drawing-paper': 'rgb(34, 29, 25)',
        '--drawing-accent': 'rgb(247, 111, 83)',
        '--drawing-halo': 'rgb(234, 223, 207)',
      }))

      const calls = paintedIn(reported)

      // The ink is too dark for that paper, so it is haloed; the Marquee fill is the accent at 0x14.
      expect(calls.slice(0, 3)).toEqual([...rounded(1, 2, 10, 20, 5), ['stroke', 2, BLACK, ['halo', '#eadfcf', 6]]])
      expect(calls.slice(-2, -1)).toEqual([['fillRect', 10, 20, 30, 40, '#f76f5314']])
    })

    it('should paint every stored colour the same whatever the accent', () => {
      const shapeCalls = (accent: string) => paintedIn({ ...look, accent }).slice(0, -3)

      expect(shapeCalls('#d4573b')).toEqual(shapeCalls('#f76f53'))
    })
  })

  describe('lines', () => {
    const line = (x1: number, y1: number, x2: number, y2: number, style = {}): LineShape => ({
      id: 'l', type: 'line', x1, y1, x2, y2, startArrow: false, endArrow: false, stroke: '#1e1e1e', strokeWidth: 2, fontSize: 24, ...style,
    })

    it('should stroke a line once from start to end in its own colour and width, in list order', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look, shapes: [a, line(50, 60, 10, 20, { stroke: '#e03131', strokeWidth: 5 }), b], preview: null, selection: [] })

      expect(calls).toEqual([
        ...haloedRect(1, 2, 10, 20, 5),
        ['beginPath'],
        ['moveTo', 50, 60],
        ['lineTo', 10, 20],
        ['stroke', 5, '#e03131'],
        ...haloedRect(5, 6, 30, 40, 8),
      ])
    })

    it('should stroke a bent line as its curve, through the control point twice the bend out', () => {
      const { ctx, calls } = recordingContext()

      // Left to right along y = 0: the normal points down, so the control point is at (50, 40).
      paintScene(ctx, { measurer, look, shapes: [line(0, 0, 100, 0, { bend: 20, stroke: '#e03131' })], preview: null, selection: [] })

      expect(calls).toEqual([['beginPath'], ['moveTo', 0, 0], ['quadraticCurveTo', 50, 40, 100, 0], ['stroke', 2, '#e03131']])
    })

    it('should paint nothing for a zero-length line, without throwing', () => {
      const { ctx, calls } = recordingContext()

      expect(() => paintScene(ctx, { measurer, look, shapes: [line(5, 5, 5, 5)], preview: null, selection: [] })).not.toThrow()
      expect(calls).toEqual([])
    })

    it('should paint the line preview as a stroke in its own style', () => {
      const { ctx, calls } = recordingContext()
      const lineStyle = { stroke: '#1971c2', fill: '#e03131', strokeWidth: 4 }
      const heavy: Shape = { ...a, stroke: '#e03131', strokeWidth: 8 }

      paintScene(ctx, { measurer, look, shapes: [heavy], preview: { shape: { type: 'line', x1: 1, y1: 2, x2: 30, y2: 40, ...NO_ARROWS }, style: lineStyle }, selection: [] })

      expect(calls.slice(3)).toEqual([['beginPath'], ['moveTo', 1, 2], ['lineTo', 30, 40], ['stroke', 4, '#1971c2']])
    })

    it('should paint nothing for a zero-length line preview (a press with no movement)', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look, shapes: [], preview: { shape: { type: 'line', x1: 3, y1: 3, x2: 3, y2: 3, ...NO_ARROWS }, style: INK_2PX }, selection: [] })

      expect(calls).toEqual([])
    })
  })

  describe('Pen strokes (FS-KP5R3 R189)', () => {
    const pen = (points: number[], style: Partial<PenShape> = {}): PenShape => ({ id: 'p', type: 'pen', points, stroke: '#e03131', strokeWidth: 3, ...style })
    /** Records the cap and join in force at each stroke and fill, alongside the calls. */
    function capsContext() {
      const recorded = recordingContext()
      const ctx = recorded.ctx as unknown as { lineCap: string; lineJoin: string; stroke: () => void; fill: () => void }
      const caps: string[] = []
      for (const name of ['stroke', 'fill'] as const) {
        const paint = ctx[name].bind(ctx)
        ctx[name] = () => {
          caps.push(`${name} ${ctx.lineCap} ${ctx.lineJoin}`)
          paint()
        }
      }
      return { ...recorded, caps }
    }

    it('should stroke one smooth path, curving through each inner point to the midpoints, round-capped and joined, at its width', () => {
      const { ctx, calls, caps } = capsContext()

      paintScene(ctx, { measurer, look, shapes: [pen([0, 0, 10, 0, 20, 10, 30, 10])], preview: null, selection: [] })

      expect(calls).toEqual([
        ['save'],
        ['beginPath'],
        ['moveTo', 0, 0],
        ['quadraticCurveTo', 10, 0, 15, 5],
        ['quadraticCurveTo', 20, 10, 30, 10],
        ['stroke', 3, '#e03131'],
        ['restore'],
      ])
      // Saved and restored around it, so the round caps never reach the next shape's paint.
      expect(caps).toEqual(['stroke round round'])
    })

    it('should stroke two points as a straight segment', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look, shapes: [pen([5, 6, 25, 16])], preview: null, selection: [] })

      expect(calls).toEqual([['save'], ['beginPath'], ['moveTo', 5, 6], ['lineTo', 25, 16], ['stroke', 3, '#e03131'], ['restore']])
    })

    it('should fill a one-point dot as a circle the stroke width across, in the stroke colour', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look, shapes: [pen([7, 8], { strokeWidth: 4 })], preview: null, selection: [] })

      expect(calls).toEqual([['save'], ['beginPath'], ['arc', 7, 8, 2, 0, 2 * Math.PI], ['fill', '#e03131'], ['restore']])
    })

    it('should paint the preview the same way, in its own style', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look, shapes: [], preview: { shape: { type: 'pen', points: [0, 0, 10, 0, 20, 10] }, style: { stroke: '#1971c2', fill: null, strokeWidth: 2 } }, selection: [] })

      expect(calls).toEqual([
        ['save'],
        ['beginPath'],
        ['moveTo', 0, 0],
        ['quadraticCurveTo', 10, 0, 20, 10],
        ['stroke', 2, '#1971c2'],
        ['restore'],
      ])
    })

    it('should paint a too-dark stroke and dot on the halo, every pass before the crisp ink', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look, shapes: [pen([0, 0, 10, 10], { stroke: BLACK, strokeWidth: 2 }), pen([5, 5], { stroke: BLACK, strokeWidth: 2 })], preview: null, selection: [] })

      const inked = calls.filter(([name]) => name === 'stroke' || name === 'fill')
      expect(inked).toEqual([...haloedThenCrisp(['stroke', 2, BLACK]), ...haloedThenCrisp(['fill', BLACK])])
    })

    it('should paint the ink on the dark paper in its painted ink, off-white', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look: DARK_FALLBACK_LOOK, shapes: [pen([0, 0, 10, 10], { stroke: BLACK })], preview: null, selection: [] })

      expect(calls.filter(([name]) => name === 'stroke')).toEqual([['stroke', 3, DARK_FALLBACK_LOOK.inkPainted]])
    })
  })

  describe('arrowheads', () => {
    const arrow = (flags: Partial<LineShape>, x2 = 100, style = {}): LineShape => ({
      id: 'l', type: 'line', x1: 0, y1: 0, x2, y2: 0, startArrow: false, endArrow: false, stroke: '#1971c2', strokeWidth: 2, fontSize: 24,
      ...flags, ...style,
    })
    const near = (n: number) => expect.closeTo(n, 6)
    /** The calls that fill a head with its tip at (tipX, 0), pointing along +x (dir 1) or -x (dir -1). */
    const head = (tipX: number, dir: 1 | -1, strokeWidth: number, colour: string) => {
      const length = arrowheadLength(strokeWidth)
      const back = tipX - dir * length * Math.cos(Math.PI / 6)
      const side = length * Math.sin(Math.PI / 6)
      return [
        ['beginPath'],
        ['moveTo', tipX, 0],
        ['lineTo', near(back), near(-dir * side)],
        ['lineTo', near(back), near(dir * side)],
        ['closePath'],
        ['fill', colour],
      ]
    }
    const base = 10 * Math.cos(Math.PI / 6)

    describe('by font (§Change: Arrowheads by font)', () => {
      const names = (calls: unknown[][]) => calls.map(([name]) => name)
      const paintOne = (font: LineShape['font']) => {
        const { ctx, calls } = recordingContext()
        paintScene(ctx, { measurer, look, shapes: [arrow({ endArrow: true }, 100, font ? { font } : {})], preview: null, selection: [] })
        return calls
      }

      it('should fill a notched head for Fireplace, with the shaft stopping inside the fill', () => {
        const calls = paintOne('fireplace')

        expect(calls[2]).toEqual(['lineTo', near(100 - 0.45 * 10), 0])
        expect(names(calls).slice(4)).toEqual(['beginPath', 'moveTo', 'lineTo', 'lineTo', 'lineTo', 'closePath', 'fill'])
        // The notch: on the axis, behind the tip.
        expect(calls[7]).toEqual(['lineTo', near(100 - 0.62 * base), near(0)])
      })

      it('should stroke two bowed arms for Hand, the shaft running to the tip', () => {
        const calls = paintOne('hand')

        expect(calls[2]).toEqual(['lineTo', 100, 0])
        expect(names(calls).slice(4)).toEqual(['beginPath', 'save', 'moveTo', 'quadraticCurveTo', 'moveTo', 'quadraticCurveTo', 'stroke', 'restore'])
      })

      it('should stroke a chevron for Code, the shaft running to the tip', () => {
        const calls = paintOne('code')

        expect(calls[2]).toEqual(['lineTo', 100, 0])
        expect(names(calls).slice(4)).toEqual(['beginPath', 'save', 'moveTo', 'lineTo', 'lineTo', 'stroke', 'restore'])
        expect(calls[7]).toEqual(['lineTo', 100, 0])
      })

      it('should keep the solid triangle for Plain', () => {
        expect(paintOne(undefined).slice(4)).toEqual(head(100, 1, 2, '#1971c2'))
      })
    })

    it('should fill a head at the end in the stroke colour, and stop the shaft at its base', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look, shapes: [arrow({ endArrow: true })], preview: null, selection: [] })

      expect(calls).toEqual([
        ['beginPath'],
        ['moveTo', 0, 0],
        ['lineTo', near(100 - base), 0],
        ['stroke', 2, '#1971c2'],
        ...head(100, 1, 2, '#1971c2'),
      ])
    })

    it('should fill a head at the start only when only startArrow is set', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look, shapes: [arrow({ startArrow: true })], preview: null, selection: [] })

      expect(calls).toEqual([
        ['beginPath'],
        ['moveTo', near(base), 0],
        ['lineTo', 100, 0],
        ['stroke', 2, '#1971c2'],
        ...head(0, -1, 2, '#1971c2'),
      ])
    })

    it('should fill both heads, sized by the stroke width, when both flags are set (loaded data)', () => {
      const { ctx, calls } = recordingContext()
      const thickBase = 16 * Math.cos(Math.PI / 6)

      paintScene(ctx, { measurer, look, shapes: [arrow({ startArrow: true, endArrow: true }, 100, { strokeWidth: 4 })], preview: null, selection: [] })

      expect(calls).toEqual([
        ['beginPath'],
        ['moveTo', near(thickBase), 0],
        ['lineTo', near(100 - thickBase), 0],
        ['stroke', 4, '#1971c2'],
        ...head(0, -1, 4, '#1971c2'),
        ...head(100, 1, 4, '#1971c2'),
      ])
    })

    it('should stroke a bent arrow’s curve only between its heads, each head pointing along the curve at its end', () => {
      const { ctx, calls } = recordingContext()

      // Control point (50, 40): the end tangent runs from it to (100, 0), the start's from it to (0, 0).
      paintScene(ctx, { measurer, look, shapes: [arrow({ startArrow: true, endArrow: true, bend: 20 })], preview: null, selection: [] })

      const [, [, fromX, fromY], [, , , toX, toY]] = calls as number[][]
      expect(calls.slice(0, 4).map(([name]) => name)).toEqual(['beginPath', 'moveTo', 'quadraticCurveTo', 'stroke'])
      // Each end of the stroke sits a head's depth in from its tip, along the curve's tangent there.
      expect(Math.hypot(fromX, fromY)).toBeCloseTo(base, 0)
      expect(Math.hypot(100 - toX, toY)).toBeCloseTo(base, 0)
      const tips = calls.filter(([name], i) => name === 'moveTo' && i > 1)
      expect(tips).toEqual([['moveTo', 0, 0], ['moveTo', 100, 0]])
      // The end head's corners straddle the line from the control point through its tip.
      const end = calls.findLastIndex(([name]) => name === 'moveTo')
      const [[, lx, ly], [, rx, ry]] = calls.slice(end + 1, end + 3) as number[][]
      const across = (x: number, y: number) => (x - 100) * 40 - y * -50
      expect(Math.sign(across(lx, ly))).toBe(-Math.sign(across(rx, ry)))
      expect(Math.abs(across(lx, ly))).toBeCloseTo(Math.abs(across(rx, ry)))
    })

    it('should paint only the full-size head when the line is shorter than it', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look, shapes: [arrow({ endArrow: true }, 6)], preview: null, selection: [] })

      expect(calls).toEqual(head(6, 1, 2, '#1971c2'))
    })

    it('should paint nothing for a zero-length line with both flags, without throwing', () => {
      const { ctx, calls } = recordingContext()

      expect(() =>
        paintScene(ctx, { measurer, look, shapes: [arrow({ startArrow: true, endArrow: true }, 0)], preview: null, selection: [] }),
      ).not.toThrow()
      expect(calls).toEqual([])
    })

    it('should paint the preview head in its own style', () => {
      const { ctx, calls } = recordingContext()
      const lineStyle = { stroke: '#e03131', fill: null, strokeWidth: 2 }

      paintScene(ctx, { measurer, look,
        shapes: [],
        preview: { shape: { type: 'line', x1: 0, y1: 0, x2: 100, y2: 0, startArrow: false, endArrow: true }, style: lineStyle },
        selection: [],
      })

      expect(calls).toEqual([
        ['beginPath'],
        ['moveTo', 0, 0],
        ['lineTo', near(100 - base), 0],
        ['stroke', 2, '#e03131'],
        ...head(100, 1, 2, '#e03131'),
      ])
    })
  })

  describe('bound lines (FS-KP5R3 R173, R175)', () => {
    // A 100×100 box with a 2px stroke: its grown outline is 1px out. A thin 1px stroke for the ellipse.
    const square: BoxShape = { id: 'sq', type: 'rectangle', x: 0, y: 0, width: 100, height: 100, ...INK_2PX, stroke: '#e03131' }
    const oval: BoxShape = { id: 'ov', type: 'ellipse', x: 300, y: 0, width: 100, height: 60, ...INK_2PX, stroke: '#e03131' }
    const LINE_STROKE = '#1971c2'
    const bound = (fields: Partial<LineShape>): LineShape => ({
      id: 'l', type: 'line', x1: 50, y1: 50, x2: 350, y2: 30, startArrow: true, endArrow: true, startBind: 'sq', endBind: 'ov',
      stroke: LINE_STROKE, strokeWidth: 2, fontSize: 24, ...fields,
    })
    /**
     * The points the line's own calls go through, its shaft and head tips: from the path opened for
     * the first call in its stroke colour (the shaft's stroke) on, so no box's path is counted.
     */
    const linePoints = (calls: unknown[][]) => {
      const first = calls.findIndex((call) => call.includes(LINE_STROKE))
      expect(first).toBeGreaterThan(0)
      const start = calls.slice(0, first).map(([name]) => name).lastIndexOf('beginPath')
      return calls.slice(start).filter(([name]) => name === 'moveTo' || name === 'lineTo' || name === 'quadraticCurveTo')
    }
    const insideSquare = (x: number, y: number) => x > -1 + 1e-6 && x < 101 - 1e-6 && y > -1 + 1e-6 && y < 101 - 1e-6
    const insideOval = (x: number, y: number) => ((x - 350) / 51) ** 2 + ((y - 30) / 31) ** 2 < 1 - 1e-6

    it.each([
      { name: 'straight', bend: undefined },
      { name: 'bent', bend: 60 },
      { name: 'bent the other way', bend: -60 },
    ])('should paint a $name bound arrow’s tips on each box’s grown outline, nothing of it inside', ({ bend }) => {
      for (const corners of [undefined, 'rounder'] as const) {
        const { ctx, calls } = recordingContext()

        paintScene(ctx, { measurer, look, shapes: [{ ...square, corners }, oval, bound({ bend })], preview: null, selection: [] })

        const tips = calls.filter(([name], i) => name === 'moveTo' && calls[i + 3]?.[0] === 'closePath') as number[][]
        expect(tips).toHaveLength(2)
        const [[, sx, sy], [, ex, ey]] = tips
        const onSquare = Math.min(Math.abs(sx - 101), Math.abs(sy + 1), Math.abs(sy - 101), Math.abs(sx + 1))
        expect(onSquare).toBeLessThan(1e-6)
        expect(((ex - 350) / 51) ** 2 + ((ey - 30) / 31) ** 2).toBeCloseTo(1, 6)
        // Every point the line passes through, a curve's end included (its control point is off it).
        for (const [name, ...args] of linePoints(calls) as [string, ...number[]][]) {
          const [x, y] = name === 'quadraticCurveTo' ? args.slice(2) : args
          expect(insideSquare(x, y) || insideOval(x, y)).toBe(false)
        }
      }
    })

    it('should paint a line whose boxes overlap so the trims cross untrimmed, between its stored ends', () => {
      const { ctx, calls } = recordingContext()
      const big: BoxShape = { ...square, width: 400 }
      const over: BoxShape = { ...oval, x: 40, width: 400, height: 100, y: 0 }
      const line = bound({ x1: 200, y1: 50, x2: 240, y2: 50, startArrow: false, endArrow: false })

      paintScene(ctx, { measurer, look, shapes: [big, over, line], preview: null, selection: [] })

      expect(calls.slice(-4)).toEqual([['beginPath'], ['moveTo', 200, 50], ['lineTo', 240, 50], ['stroke', 2, '#1971c2']])
    })

    it('should paint a bound preview trimmed, as the line will be', () => {
      const { ctx, calls } = recordingContext()
      const preview = { type: 'line' as const, x1: 50, y1: 50, x2: 300, y2: 50, startArrow: false, endArrow: false, startBind: 'sq' }

      paintScene(ctx, { measurer, look, shapes: [square], preview: { shape: preview, style: INK_2PX }, selection: [] })

      expect(calls.slice(-4)).toEqual([['beginPath'], ['moveTo', expect.closeTo(101, 6), expect.closeTo(50, 6)], ['lineTo', 300, 50], ['stroke', 2, BLACK]])
    })

    it.each([
      { zoom: 1, gap: 4, width: 2 },
      { zoom: 2, gap: 2, width: 1 },
    ])('should outline the snap target solid in the accent, 2 screen px wide, 4 out, at zoom $zoom', ({ zoom, gap, width }) => {
      const rect = recordingContext()
      paintScene(rect.ctx, { measurer, look, shapes: [square], preview: null, selection: [], snap: square, zoom })
      expect(rect.calls.at(-1)).toEqual(['strokeRect', -gap, -gap, 100 + 2 * gap, 100 + 2 * gap, width, ACCENT])

      const round = recordingContext()
      paintScene(round.ctx, { measurer, look, shapes: [oval], preview: null, selection: [], snap: oval, zoom })
      expect(round.calls.slice(-3)).toEqual([['beginPath'], ['ellipse', 350, 30, 50 + gap, 30 + gap, 0, 0, 2 * Math.PI], ['stroke', width, ACCENT]])
    })
  })

  it('should paint one dashed highlight per box, after every shape', () => {
    const { ctx, calls } = recordingContext()

    paintScene(ctx, { measurer, look,
      shapes: [a],
      preview: null,
      selection: [
        { x: 0, y: 0, width: 5, height: 5 },
        { x: 10, y: 10, width: 6, height: 6 },
      ],
    })

    expect(calls).toEqual([
      ...haloedRect(1, 2, 10, 20, 5),
      ['strokeRect', 0, 0, 5, 5, 1, ACCENT, [4, 4]],
      ['strokeRect', 10, 10, 6, 6, 1, ACCENT, [4, 4]],
    ])
  })

  describe('rounded boxes (FS-KP5R3 R135)', () => {
    const big: Shape = { id: 'r', type: 'rectangle', x: 0, y: 0, width: 200, height: 100, ...INK_2PX, stroke: '#e03131', fill: '#ffffff' }
    const pathOf = (shape: Shape) => {
      const { ctx, calls } = recordingContext()
      paintScene(ctx, { measurer, look, shapes: [shape], preview: null, selection: [] })
      return calls
    }

    it.each<[string, Partial<BoxShape>, number]>([
      ['Sharp on a large box', { corners: 'sharp' }, 0],
      ['Round (no corners) on a large box', {}, 8],
      ['Rounder on a large box', { corners: 'rounder' }, 20],
      ['Rounder on a 24×100 box: half the shorter side', { corners: 'rounder', width: 24, height: 100 }, 12],
    ])('should fill then stroke one rounded path: %s', (_, change, radius) => {
      const shape = { ...big, ...change } as BoxShape

      expect(pathOf(shape)).toEqual([
        ['beginPath'],
        ['roundRect', 0, 0, shape.width, shape.height, radius],
        ['fill', '#ffffff'],
        ['stroke', 2, '#e03131'],
      ])
    })

    it("should keep the radius whatever the stroke width, and paint an ellipse's corners field as no change", () => {
      expect(pathOf({ ...big, strokeWidth: 8 })[1]).toEqual(['roundRect', 0, 0, 200, 100, 8])
      const ring: Shape = { ...big, type: 'ellipse' }
      expect(pathOf({ ...ring, corners: 'rounder' } as Shape)).toEqual(pathOf(ring))
    })
  })

  describe('box labels', () => {
    it('should fill the laid-out lines over the outline, in the stroke colour when it reads on the fill, clipped inside the stroke', () => {
      const { ctx, calls } = recordingContext()
      const boxed: Shape = {
        id: 'r', type: 'rectangle', x: 0, y: 0, width: 100, height: 60, ...INK_2PX, fontSize: 24, stroke: '#e03131', fill: '#ffffff', label: 'hello world',
      }

      paintScene(ctx, { measurer, look, shapes: [boxed], preview: null, selection: [] })

      // Fitted at 16px (line height 20): lines at y 10 and 30, x 30; top baseline + (20 − 16) / 2.
      const font = textFont(16)
      expect(calls).toEqual([
        ...rounded(0, 0, 100, 60, 8),
        ['fill', '#ffffff'],
        ['stroke', 2, '#e03131'],
        ['save'],
        ['beginPath'],
        ['rect', 1, 1, 98, 58],
        ['clip'],
        ['fillText', 'hello', 30, 12, font, 'top', '#e03131'],
        ['fillText', 'world', 30, 32, font, 'top', '#e03131'],
        ['restore'],
      ])
    })

    it("should paint a too-dark ellipse's label on its halo, inside the curve", () => {
      const { ctx, calls } = recordingContext()
      const ring: Shape = { id: 'e', type: 'ellipse', x: 0, y: 0, width: 200, height: 100, ...INK_2PX, fontSize: 24, label: 'hi' }

      paintScene(ctx, { measurer, look, shapes: [ring], preview: null, selection: [] })

      const clip = calls.slice(calls.findIndex(([name]) => name === 'save'))
      const hi = ['fillText', 'hi', 88, 38, textFont(24), 'top', BLACK]
      expect(clip).toEqual([
        ['save'],
        ['beginPath'],
        ['ellipse', 100, 50, 99, 49, 0, 0, 2 * Math.PI],
        ['clip'],
        ...haloedThenCrisp(hi),
        ['restore'],
      ])
    })

    describe('on a fill it does not read on', () => {
      const labelCalls = (stroke: string, fill: string | null, painted: FireLook = look) => {
        const { ctx, calls } = recordingContext()
        const box: Shape = { id: 'r', type: 'rectangle', x: 0, y: 0, width: 100, height: 60, ...INK_2PX, fontSize: 24, stroke, fill, label: 'hi' }
        paintScene(ctx, { measurer, look: painted, shapes: [box], preview: null, selection: [] })
        return calls
      }
      const fillTexts = (calls: unknown[][]) => calls.filter(([name]) => name === 'fillText')

      it.each([
        ['green on a green fill', '#2f9e44', '#2f9e44', '#000000'],
        ['orange on a white fill', '#f08c00', '#ffffff', '#000000'],
        ['black on a black fill', '#1e1e1e', '#1e1e1e', '#ffffff'],
      ])('should paint the Label of %s once, crisp, in black or white, the outline still as stored', (_, stroke, fill, ink) => {
        const calls = labelCalls(stroke, fill)

        expect(fillTexts(calls)).toEqual([['fillText', 'hi', 38, 18, textFont(24), 'top', ink]])
        expect(calls.slice(0, 3)).toEqual([...rounded(0, 0, 100, 60, 8), ['fill', fill]])
        expect(calls.filter(([name]) => name === 'stroke').every((call) => call[2] === stroke)).toBe(true)
      })

      it('should keep an unfilled green Label green on the canvas', () => {
        expect(fillTexts(labelCalls('#2f9e44', null))).toEqual([['fillText', 'hi', 38, 18, textFont(24), 'top', '#2f9e44']])
      })

      it('should paint a Label on a fill the same on either paper', () => {
        expect(labelCalls('#f08c00', '#ffffff')).toEqual(labelCalls('#f08c00', '#ffffff', { ...look, paper: '#fbf7f0', halo: null }))
      })
    })

    it('should paint only the outline when the label has no room at all', () => {
      const { ctx, calls } = recordingContext()
      const tiny: Shape = { ...a, label: 'hello' }

      paintScene(ctx, { measurer, look, shapes: [tiny], preview: null, selection: [] })

      expect(calls).toEqual(haloedRect(1, 2, 10, 20, 5))
    })
  })

  describe('line labels', () => {
    // 'hi' at 16px is 16 wide, one 20px line, centred on the midpoint (50, 40): its text box is
    // x 42..58, y 30..50, and its label box, 4px bigger on every side, x 38..62, y 26..54.
    const arrow: LineShape = {
      id: 'l', type: 'line', x1: 0, y1: 40, x2: 100, y2: 40, startArrow: false, endArrow: true, stroke: BLACK, strokeWidth: 2, fontSize: 16,
    }
    const font = textFont(16)
    const paintedCalls = (shape: Shape) => {
      const { ctx, calls } = recordingContext()
      paintScene(ctx, { measurer, look, shapes: [shape], preview: null, selection: [] })
      return calls
    }

    it('should paint the whole line, halo and head included, clipped out of the label box, then the label on its halo, unclipped', () => {
      const calls = paintedCalls({ ...arrow, label: 'hi' })

      const restore = calls.findIndex(([name]) => name === 'restore')
      expect(calls.slice(0, 5)).toEqual([
        ['save'],
        ['beginPath'],
        ['rect', expect.any(Number), expect.any(Number), expect.any(Number), expect.any(Number)],
        ['rect', 38, 26, 24, 28],
        ['clip', 'evenodd'],
      ])
      // Inside the clip, exactly what the same line paints unlabelled: no patch over the gap.
      expect(calls.slice(5, restore)).toEqual(paintedCalls(arrow))
      expect(calls.slice(restore)).toEqual([['restore'], ...haloedThenCrisp(['fillText', 'hi', 42, 32, font, 'top', BLACK])])
    })

    it('should clip a bent line’s Label gap at the curve’s middle and fill the Label there', () => {
      // Bent 20 px down: the middle is (50, 60), so the label box is x 38..62, y 46..74.
      const calls = paintedCalls({ ...arrow, bend: 20, label: 'hi' })

      expect(calls[3]).toEqual(['rect', 38, 46, 24, 28])
      expect(calls.filter(([name]) => name === 'fillText').at(-1)).toEqual(['fillText', 'hi', 42, 52, font, 'top', BLACK])
    })

    it("should clip with an outer region that holds all of the line's ink", () => {
      const [, , [, x, y, width, height]] = paintedCalls({ ...arrow, strokeWidth: 20, label: 'hi' }) as number[][]

      expect(x).toBeLessThan(-1000)
      expect(y).toBeLessThan(-1000)
      expect(x + width).toBeGreaterThan(1100)
      expect(y + height).toBeGreaterThan(1100)
    })

    it('should paint each line centred on the midpoint, in the stroke colour, past the ends of a zero-length line', () => {
      const calls = paintedCalls({ ...arrow, x1: 50, x2: 50, stroke: '#e03131', label: 'a\nlong one' })

      // Block 2 × 20 centred on y 40: tops 20 and 40; 'a' 8 wide, 'long one' 64 wide.
      expect(calls.filter(([name]) => name === 'fillText' || name === 'stroke' || name === 'fill')).toEqual([
        ['fillText', 'a', 46, 22, font, 'top', '#e03131'],
        ['fillText', 'long one', 18, 42, font, 'top', '#e03131'],
      ])
    })

    describe('while its Label is edited', () => {
      const editedCalls = (text: string) => {
        const { ctx, calls } = recordingContext()
        // The scene's line has no Label: the editor shows it instead (sceneShapes).
        paintScene(ctx, { measurer, look, shapes: [arrow], preview: null, selection: [], labelEdit: { id: 'l', text } })
        return calls
      }

      it("should clip the line out of the typed text's label box and fill no Label", () => {
        const calls = editedCalls('hi')

        expect(calls[3]).toEqual(['rect', 38, 26, 24, 28])
        expect(calls.slice(5, -1)).toEqual(paintedCalls(arrow))
        expect(calls.filter(([name]) => name === 'fillText')).toEqual([])
      })

      it('should paint the whole line, no gap, while the typed text is blank, as finishing it would', () => {
        expect(editedCalls(' \n')).toEqual(paintedCalls(arrow))
      })
    })
  })

  describe('text', () => {
    const text: TextShape = {
      id: 't', type: 'text', x: 10, y: 20, text: 'ab\n\ncd', fontSize: 20, width: 30, height: 75, stroke: '#ff0000',
    }

    it('should fall back to a top baseline and the em half-leading when the font box is unknown', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look, shapes: [text], preview: null, selection: [] })

      // Line height 25, half-leading (25 − 20) / 2 = 2.5.
      const font = textFont(20)
      expect(calls).toEqual([
        ['fillText', 'ab', 10, 22.5, font, 'top', '#ff0000'],
        ['fillText', '', 10, 47.5, font, 'top', '#ff0000'],
        ['fillText', 'cd', 10, 72.5, font, 'top', '#ff0000'],
      ])
    })

    it('should fill one line per \\n on its alphabetic baseline, where CSS places it in the overlay', () => {
      const { ctx, calls } = recordingContext({ ascent: 18, descent: 4 })

      paintScene(ctx, { measurer, look, shapes: [text], preview: null, selection: [] })

      // Line height 25; baseline = lineTop + (25 − (18 + 4)) / 2 + 18 = lineTop + 19.5.
      const font = textFont(20)
      expect(calls).toEqual([
        ['fillText', 'ab', 10, 39.5, font, 'alphabetic', '#ff0000'],
        ['fillText', '', 10, 64.5, font, 'alphabetic', '#ff0000'],
        ['fillText', 'cd', 10, 89.5, font, 'alphabetic', '#ff0000'],
      ])
    })

    it('should treat a zero font box as unknown', () => {
      const { ctx, calls } = recordingContext({ ascent: 0, descent: 0 })

      paintScene(ctx, { measurer, look, shapes: [{ ...text, text: 'ab' }], preview: null, selection: [] })

      expect(calls).toEqual([['fillText', 'ab', 10, 22.5, textFont(20), 'top', '#ff0000']])
    })

    it('should paint text in list order with the other shapes', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look, shapes: [a, { ...text, text: 'x' }, b], preview: null, selection: [] })

      // The crisp ink of each, past the halo passes under the black rectangles.
      const isHalo = (last: unknown) => Array.isArray(last) && last[0] === 'halo'
      const crisp = calls.filter((call) => !isHalo(call[call.length - 1]))
      expect(crisp.map(([name]) => name)).toEqual(['beginPath', 'roundRect', 'stroke', 'fillText', 'beginPath', 'roundRect', 'stroke'])
    })
  })
})

describe('paintScene: the ink on the dark paper (FS-KP5R3 R137–R140)', () => {
  const OFF_WHITE = DARK_FALLBACK_LOOK.inkPainted
  const isHalo = (part: unknown) => Array.isArray(part) && part[0] === 'halo'
  /** Each stroke, fill and fillText, as the colour it paints in, and whether any paints on a halo. */
  function painted(shapes: Shape[], painted: FireLook, preview: Scene['preview'] = null) {
    const { ctx, calls } = recordingContext()
    paintScene(ctx, { measurer, look: painted, shapes, preview, selection: [] })
    const inked = calls.filter(([name]) => name === 'stroke' || name === 'fill' || name === 'fillText')
    const colourOf = (call: unknown[]) => (call[0] === 'stroke' ? call[2] : call[0] === 'fill' ? call[1] : call[6])
    return { colours: inked.map(colourOf), haloed: calls.some((call) => call.some(isHalo)) }
  }
  const inkShapes = (ink: string): Shape[] => [
    { ...a, stroke: ink },
    { id: 'e', type: 'ellipse', x: 10, y: 20, width: 40, height: 60, ...INK_2PX, stroke: ink },
    { id: 'l', type: 'line', x1: 0, y1: 0, x2: 100, y2: 0, ...INK_2PX, stroke: ink, startArrow: true, endArrow: true },
    { id: 't', type: 'text', x: 0, y: 0, text: 'hi', fontSize: 20, width: 20, height: 25, stroke: ink },
  ]
  const preview: Scene['preview'] = { shape: { type: 'rectangle', box: { x: 7, y: 8, width: 9, height: 10 } }, style: INK_2PX }

  it.each(['#2B211C', '#2b211c'])('should paint an ink (%s) rectangle, ellipse, arrow, text and preview off-white, once, with no halo', (ink) => {
    // Rectangle, ellipse, the arrow's shaft and two heads, the text's line, the preview.
    expect(painted(inkShapes(ink), DARK_FALLBACK_LOOK, preview)).toEqual({ colours: Array(7).fill(OFF_WHITE), haloed: false })
  })

  it('should paint the same shapes in the stored ink, with no halo, on the light paper, as today', () => {
    expect(painted(inkShapes('#2B211C'), FALLBACK_LOOK, preview)).toEqual({ colours: Array(7).fill('#2B211C'), haloed: false })
  })

  it('should fill an ink fill off-white, and paint an unfilled ink Label off-white with no halo', () => {
    const filled: Shape = { ...a, width: 100, height: 60, fill: '#2B211C', label: 'hi', fontSize: 24 }
    const unfilled: Shape = { ...a, width: 100, height: 60, label: 'hi', fontSize: 24 }
    const line: Shape = { id: 'l', type: 'line', x1: 0, y1: 300, x2: 200, y2: 300, ...NO_ARROWS, ...INK_2PX, fontSize: 24, label: 'go' }

    // Fill, outline, then the Label: on the painted ink fill, the stroke does not read, so black.
    expect(painted([filled], DARK_FALLBACK_LOOK)).toEqual({ colours: [OFF_WHITE, OFF_WHITE, '#000000'], haloed: false })
    expect(painted([unfilled, line], DARK_FALLBACK_LOOK)).toEqual({ colours: Array(4).fill(OFF_WHITE), haloed: false })
  })

  it('should judge a coral Label on an ink fill against the painted fill, and still halo a stored black stroke', () => {
    const coralOnInk: Shape = { ...a, width: 100, height: 60, stroke: '#E07A5F', fill: '#2B211C', label: 'hi', fontSize: 24 }
    expect(painted([coralOnInk], DARK_FALLBACK_LOOK).colours).toEqual([OFF_WHITE, '#E07A5F', '#000000'])

    const black = painted([{ ...a, stroke: '#000000' }], DARK_FALLBACK_LOOK)
    expect(black).toEqual({ colours: Array(4).fill('#000000'), haloed: true })
  })
})

describe('paintGround', () => {
  function paperContext() {
    const gradient = fakeGradient()
    const fills: string[] = []
    const ctx = rejectingInvalidColours({
      fillStyle: '' as unknown,
      fillRect: vi.fn(function (this: { fillStyle: unknown }) {
        fills.push(this.fillStyle === gradient ? 'glow' : String(this.fillStyle))
      }),
      createLinearGradient: vi.fn(() => gradient),
      createRadialGradient: vi.fn(() => gradient),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(function (this: { fillStyle: unknown }) {
        fills.push(`dots ${String(this.fillStyle)}`)
      }),
    })
    return { ctx, gradient, fills }
  }

  it('should cover the canvas in the paper, then the glow, and no grid: the grid follows the view', () => {
    const { ctx, fills } = paperContext()

    paintGround(ctx as unknown as CanvasRenderingContext2D, { width: 96, height: 48 }, look)

    expect(fills).toEqual([look.paper, 'glow'])
    expect(ctx.fillRect.mock.calls).toEqual([[0, 0, 96, 48], [0, 0, 96, 48]])
    expect(ctx.arc).not.toHaveBeenCalled()
  })

  // R114: straight up the canvas (x fixed, so every column is the same), the token's alpha at the
  // bottom edge and 70% of it at the top, in the glow's own colour; linear between, so mid-height
  // lies between the two. No radial centre, so no hot spot, on any canvas shape.
  it.each([
    ['tall', 48, 400],
    ['very wide', 2000, 40],
  ])('should glow evenly up a %s canvas: one vertical linear gradient, bottom to top, and no radial one', (_, width, height) => {
    const { ctx, gradient } = paperContext()

    paintGround(ctx as unknown as CanvasRenderingContext2D, { width, height }, look)

    expect(ctx.createLinearGradient.mock.calls).toEqual([[0, height, 0, 0]])
    expect(ctx.createRadialGradient).not.toHaveBeenCalled()
    // 0x33 = 51; 70% is 35.7, so 36 = 0x24.
    expect(gradient.addColorStop.mock.calls).toEqual([[0, '#ec9b5f33'], [1, '#ec9b5f24']])
  })

  it.each([
    // 0x14 = 20 → 14 = 0x0e; 0x1a = 26 → 18.2, so 18 = 0x12.
    ['light', BROWSER_LIGHT_TOKENS, '#ec9b5f14', '#ec9b5f0e'],
    ['dark', BROWSER_DARK_TOKENS, '#e07a5f1a', '#e07a5f12'],
  ])('should paint the %s look the browser reports, the glow at 70%% of its alpha at the top', (_, tokens, bottom, top) => {
    const reported = readFireLook(styleOf(tokens))
    const { ctx, gradient, fills } = paperContext()

    paintGround(ctx as unknown as CanvasRenderingContext2D, { width: 96, height: 48 }, reported)

    expect(fills).toEqual([reported.paper, 'glow'])
    expect(gradient.addColorStop.mock.calls).toEqual([[0, bottom], [1, top]])
  })

  // FS-KP5R3 R157: every chosen paper but Warm is flat.
  it('should paint a look with no glow flat: the paper alone, no gradient created', () => {
    const { ctx, fills } = paperContext()

    paintGround(ctx as unknown as CanvasRenderingContext2D, { width: 96, height: 48 }, chosenLook('light', FALLBACK_LOOK, 'snow'))

    expect(fills).toEqual(['#f7f8fa'])
    expect(ctx.createLinearGradient).not.toHaveBeenCalled()
    expect(ctx.createRadialGradient).not.toHaveBeenCalled()
  })

  it('should take an opaque glow as full alpha, fading to 70% of it at the top', () => {
    const { ctx, gradient } = paperContext()

    paintGround(ctx as unknown as CanvasRenderingContext2D, { width: 96, height: 48 }, { ...look, glow: '#ec9b5f' })

    // 255 × 0.7 = 178.5, so 179 = 0xb3.
    expect(gradient.addColorStop.mock.calls).toEqual([[0, '#ec9b5f'], [1, '#ec9b5fb3']])
  })
})

describe('paintGrid', () => {
  function gridContext() {
    const dots: [number, number, number][] = []
    const ctx = rejectingInvalidColours({
      fillStyle: '' as unknown,
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      arc: vi.fn((x: number, y: number, r: number) => void dots.push([x, y, r])),
      fill: vi.fn(),
    })
    return { ctx, dots }
  }

  it('should dot the area at 100% every 24 px from 12 px in, 1 px in radius, as one fill in the grid colour', () => {
    const { ctx, dots } = gridContext()

    paintGrid(ctx as unknown as CanvasRenderingContext2D, { x: 0, y: 0, width: 96, height: 48 }, 1, look.grid)

    expect(dots).toHaveLength(8)
    expect(dots[0]).toEqual([12, 12, 1])
    expect(ctx.fill).toHaveBeenCalledTimes(1)
    expect(ctx.fillStyle).toBe(look.grid)
  })

  it('should anchor the dots to drawing space, so a panned area shows the same dots where they were', () => {
    const { ctx, dots } = gridContext()

    paintGrid(ctx as unknown as CanvasRenderingContext2D, { x: -50, y: 30, width: 48, height: 24 }, 1, look.grid)

    expect(dots.map(([x, y]) => [x, y])).toEqual([[-36, 36], [-12, 36]])
  })

  it('should keep dots 1 screen px and at least 12 screen px apart at 10%: 192 drawing px, radius 10', () => {
    const { ctx, dots } = gridContext()

    paintGrid(ctx as unknown as CanvasRenderingContext2D, { x: 0, y: 0, width: 8000, height: 6000 }, 0.1, look.grid)

    const xs = [...new Set(dots.map(([x]) => x))]
    expect(xs[1] - xs[0]).toBe(192)
    expect(dots[0][2]).toBe(10)
    // 8000 / 192 across by 6000 / 192 down: the paint stays bounded however far out the view is.
    expect(dots.length).toBeLessThanOrEqual(42 * 32)
  })
})

describe('applyView', () => {
  it('should set the context so a drawing point paints where the view shows it on screen', () => {
    const transform = vi.fn()
    const view: View = { x: -100, y: 50, zoom: 2 }

    applyView({ transform } as unknown as CanvasRenderingContext2D, view)

    const [a, b, c, d, e, f] = transform.mock.calls[0]
    const painted = (p: { x: number; y: number }) => ({ x: a * p.x + c * p.y + e, y: b * p.x + d * p.y + f })
    for (const point of [{ x: 0, y: 0 }, { x: 50, y: 150 }, { x: -300, y: 7 }]) expect(painted(point)).toEqual(toScreen(view, point))
  })
})

describe('paintScene faces (FS-KP5R3 R108)', () => {
  const families: FontFamilies = { fireplace: "'Lora', serif", plain: PLAIN_FAMILIES.plain, hand: "'Caveat', cursive", code: "'JetBrains Mono', monospace" }

  it('should paint a text, a box Label and a line Label each in its own face from the families', () => {
    const { ctx, calls } = recordingContext()
    const text: TextShape = { id: 't', type: 'text', x: 0, y: 0, text: 'hi', fontSize: 20, width: 16, height: 25, stroke: '#e03131', font: 'hand' }
    const box: Shape = { id: 'r', type: 'rectangle', x: 0, y: 100, width: 200, height: 60, ...INK_2PX, fontSize: 24, label: 'box', font: 'fireplace' }
    const line: LineShape = { id: 'l', type: 'line', x1: 0, y1: 300, x2: 200, y2: 300, ...NO_ARROWS, ...INK_2PX, fontSize: 24, label: 'go' }

    paintScene(ctx, { measurer, look, families, shapes: [text, box, line], preview: null, selection: [] })

    const fonts = calls.filter(([name, , , , , , , halo]) => name === 'fillText' && halo === undefined).map(([, text, , , font]) => [text, font])
    expect(fonts).toEqual([
      ['hi', faceFont(20, 'hand', families)],
      // The fake measurer's Fireplace is wider, so the Label fits at its own size, 24px.
      ['box', faceFont(24, 'fireplace', families)],
      ['go', faceFont(24, 'plain', families)],
    ])
  })

  it('should require the families, so no caller paints in a default its measurer does not measure in', () => {
    expectTypeOf<Scene['families']>().toEqualTypeOf<FontFamilies>()
  })
})
