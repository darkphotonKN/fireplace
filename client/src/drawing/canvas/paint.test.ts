import { describe, expect, it, vi } from 'vitest'
import { NO_ARROWS, type LineShape, type Shape, type TextShape } from '../model/shape'
import { textFont } from '../model/text'
import { paintPaper, paintScene } from './paint'
import { DEFAULT_STYLE } from '../model/style'
import { arrowheadLength } from '../model/arrowhead'
import { readFireLook, type FireLook } from './fireLook'
import { fakeTextMeasurer } from '../test/fakeTextMeasurer'
import { fakeGradient, rejectingInvalidColours } from '../test/fakeCanvasContext'
import { BROWSER_DARK_TOKENS, BROWSER_LIGHT_TOKENS, styleOf } from '../test/browserTokens'

// Every character half the font size wide: the measurer the painter lays Labels out with.
const measurer = fakeTextMeasurer()

// A dark look whose paper halos too-dark ink. Arbitrary values: the tokens are fireLook.test.ts's.
const look: FireLook = { paper: '#0b0d17', grid: '#e07a5f40', glow: '#ec9b5f33', accent: '#a78bfa', halo: '#cfd3e3' }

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
    clip(...fillRule: unknown[]) {
      calls.push(['clip', ...fillRule])
    },
    font: '',
    textBaseline: 'alphabetic',
    measureText(text: string) {
      return { width: text.length, fontBoundingBoxAscent: fontBox?.ascent, fontBoundingBoxDescent: fontBox?.descent }
    },
    lineJoin: 'miter',
    strokeText(text: string, x: number, y: number) {
      calls.push(['strokeText', text, x, y])
    },
    fillText(text: string, x: number, y: number) {
      calls.push(['fillText', text, x, y, this.font, this.textBaseline, this.fillStyle, ...haloed(this)])
    },
  }
  return { ctx: rejectingInvalidColours(ctx) as unknown as CanvasRenderingContext2D, calls }
}

const a: Shape = { id: 'a', type: 'rectangle', x: 1, y: 2, width: 10, height: 20, ...DEFAULT_STYLE }
const b: Shape = { id: 'b', type: 'rectangle', x: 5, y: 6, width: 30, height: 40, ...DEFAULT_STYLE }
// The default stroke, the ink, is too dark for the dark paper: it paints as stored on a soft halo, the
// ink itself painted three times with a blurred silver shadow, then once crisp on top.
const BLACK = DEFAULT_STYLE.stroke
const HALO = ['halo', '#cfd3e3', 6]
/** `call` three times with the halo on, then once without. */
const haloedThenCrisp = (call: unknown[]) => [[...call, HALO], [...call, HALO], [...call, HALO], call]
/** A too-dark rectangle outline of width 2: three halo passes of the ink, then the ink. */
const haloedRect = (x: number, y: number, w: number, h: number) => haloedThenCrisp(['strokeRect', x, y, w, h, 2, BLACK])
// The highlight and the Marquee are in the look's accent.
const ACCENT = look.accent
// The Marquee's fill is that accent at alpha 0x14 (≈ 0.08), as #rrggbbaa.
const MARQUEE_FILL = `${ACCENT}14`

describe('paintScene', () => {
  it('should stroke shapes in list order then the preview, 2px in the default ink on its halo, unfilled', () => {
    const { ctx, calls } = recordingContext()

    paintScene(ctx, { measurer, look, shapes: [a, b], preview: { shape: { type: 'rectangle', box: { x: 7, y: 8, width: 9, height: 10 } }, style: DEFAULT_STYLE }, selection: [] })

    expect(calls).toEqual([
      ...haloedRect(1, 2, 10, 20),
      ...haloedRect(5, 6, 30, 40),
      ...haloedRect(7, 8, 9, 10),
    ])
  })

  it('should stroke ellipses inscribed in their box, in list order with rectangles, 2px in the default ink on its halo, unfilled', () => {
    const { ctx, calls } = recordingContext()
    const e: Shape = { id: 'e', type: 'ellipse', x: 10, y: 20, width: 40, height: 60, ...DEFAULT_STYLE }

    paintScene(ctx, { measurer, look, shapes: [a, e, b], preview: { shape: { type: 'ellipse', box: { x: 0, y: 0, width: 8, height: 4 } }, style: DEFAULT_STYLE }, selection: [] })

    expect(calls).toEqual([
      ...haloedRect(1, 2, 10, 20),
      ['beginPath'],
      ['ellipse', 30, 50, 20, 30, 0, 0, 2 * Math.PI],
      ...haloedThenCrisp(['stroke', 2, BLACK]),
      ...haloedRect(5, 6, 30, 40),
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
      ['fillRect', 1, 2, 10, 20, '#ffc9c9'],
      ['strokeRect', 1, 2, 10, 20, 3, '#E03131'],
      ['beginPath'],
      ['ellipse', 30, 50, 20, 30, 0, 0, 2 * Math.PI],
      ['fill', '#a5d8ff'],
      ['stroke', 0.5, '#1971c2'],
      ['strokeRect', 5, 6, 30, 40, 4, '#2f9e44'],
    ])
  })

  it('should paint the preview in its own style (the Current style), fill then stroke, whatever the last shape was', () => {
    const { ctx, calls } = recordingContext()
    const heavy: Shape = { ...a, stroke: '#2f9e44', strokeWidth: 8 }
    const style = { stroke: '#e03131', fill: '#1971c2', strokeWidth: 4 }

    paintScene(ctx, { measurer, look, shapes: [heavy], preview: { shape: { type: 'rectangle', box: { x: 7, y: 8, width: 9, height: 10 } }, style }, selection: [] })

    expect(calls.slice(1)).toEqual([
      ['fillRect', 7, 8, 9, 10, '#1971c2'],
      ['strokeRect', 7, 8, 9, 10, 4, '#e03131'],
    ])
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
      ['strokeRect', 1, 2, 10, 20, 3, '#abcdef'],
      ...haloedThenCrisp(['strokeRect', 5, 6, 30, 40, 3, '#123456']),
    ])
  })

  describe('dark ink stands out as one line on the dark canvas', () => {
    it('should paint a black outline on a white fill: the fill, then the haloed black ink, then the crisp black ink', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look, shapes: [{ ...a, stroke: '#1e1e1e', fill: '#ffffff' }], preview: null, selection: [] })

      expect(calls).toEqual([['fillRect', 1, 2, 10, 20, '#ffffff'], ...haloedThenCrisp(['strokeRect', 1, 2, 10, 20, 2, '#1e1e1e'])])
    })

    it('should paint a black fill as stored, once, under a haloed black outline', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look, shapes: [{ ...a, stroke: '#1e1e1e', fill: '#1e1e1e' }], preview: null, selection: [] })

      expect(calls).toEqual([['fillRect', 1, 2, 10, 20, '#1e1e1e'], ...haloedThenCrisp(['strokeRect', 1, 2, 10, 20, 2, '#1e1e1e'])])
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

      expect(calls[0]).toEqual(['strokeRect', 1, 2, 10, 20, 2, BLACK, ['halo', '#cfd3e3', 12]])
    })

    it('should turn the shadow off after a halo, so the next shape paints without one', () => {
      const { ctx, calls } = recordingContext()
      const arrow: LineShape = {
        id: 'l', type: 'line', x1: 0, y1: 0, x2: 100, y2: 0, startArrow: true, endArrow: true, stroke: '#1e1e1e', strokeWidth: 2, fontSize: 24,
      }

      paintScene(ctx, { measurer, look, shapes: [arrow, { ...b, stroke: '#e03131' }], preview: null, selection: [] })

      expect(calls[calls.length - 1]).toEqual(['strokeRect', 5, 6, 30, 40, 2, '#e03131'])
      expect(ctx.shadowBlur).toBe(0)
    })

    it.each(['#e03131', '#2f9e44', '#1971c2', '#f08c00', '#9c36b5', '#868e96', '#ffffff'])(
      'should paint readable %s once, with no halo',
      (stroke) => {
        const { ctx, calls } = recordingContext()
        const text: TextShape = { id: 't', type: 'text', x: 0, y: 0, text: 'hi', fontSize: 20, width: 20, height: 25, stroke }

        paintScene(ctx, { measurer, look, shapes: [{ ...a, stroke }, text], preview: null, selection: [] })

        expect(calls).toEqual([
          ['strokeRect', 1, 2, 10, 20, 2, stroke],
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
    const e: Shape = { id: 'e', type: 'ellipse', x: 10, y: 20, width: 40, height: 60, ...DEFAULT_STYLE }

    paintScene(ctx, { measurer, look, shapes: [a, e], preview: null, selection: [{ x: 6, y: 16, width: 48, height: 68 }] })
    paintScene(ctx, { measurer, look, shapes: [a], preview: null, selection: [] })

    expect(calls).toEqual([
      ...haloedRect(1, 2, 10, 20),
      ['beginPath'],
      ['ellipse', 30, 50, 20, 30, 0, 0, 2 * Math.PI],
      ...haloedThenCrisp(['stroke', 2, BLACK]),
      ['strokeRect', 6, 16, 48, 68, 1, ACCENT, [4, 4]],
      ...haloedRect(1, 2, 10, 20),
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
        ...haloedRect(1, 2, 10, 20),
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

      expect(calls.slice(0, 1)).toEqual([['strokeRect', 1, 2, 10, 20, 2, BLACK]])
    })

    it('should paint a look read from rgb() tokens, as a browser may report them, in colours a canvas takes', () => {
      const reported = readFireLook(styleOf({
        '--drawing-paper': 'rgb(34, 29, 25)',
        '--drawing-accent': 'rgb(247, 111, 83)',
        '--drawing-halo': 'rgb(234, 223, 207)',
      }))

      const calls = paintedIn(reported)

      // The ink is too dark for that paper, so it is haloed; the Marquee fill is the accent at 0x14.
      expect(calls[0]).toEqual(['strokeRect', 1, 2, 10, 20, 2, BLACK, ['halo', '#eadfcf', 6]])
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
        ...haloedRect(1, 2, 10, 20),
        ['beginPath'],
        ['moveTo', 50, 60],
        ['lineTo', 10, 20],
        ['stroke', 5, '#e03131'],
        ...haloedRect(5, 6, 30, 40),
      ])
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

      expect(calls.slice(1)).toEqual([['beginPath'], ['moveTo', 1, 2], ['lineTo', 30, 40], ['stroke', 4, '#1971c2']])
    })

    it('should paint nothing for a zero-length line preview (a press with no movement)', () => {
      const { ctx, calls } = recordingContext()

      paintScene(ctx, { measurer, look, shapes: [], preview: { shape: { type: 'line', x1: 3, y1: 3, x2: 3, y2: 3, ...NO_ARROWS }, style: DEFAULT_STYLE }, selection: [] })

      expect(calls).toEqual([])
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
      ...haloedRect(1, 2, 10, 20),
      ['strokeRect', 0, 0, 5, 5, 1, ACCENT, [4, 4]],
      ['strokeRect', 10, 10, 6, 6, 1, ACCENT, [4, 4]],
    ])
  })

  describe('box labels', () => {
    it('should fill the laid-out lines over the outline, in the stroke colour when it reads on the fill, clipped inside the stroke', () => {
      const { ctx, calls } = recordingContext()
      const boxed: Shape = {
        id: 'r', type: 'rectangle', x: 0, y: 0, width: 100, height: 60, ...DEFAULT_STYLE, stroke: '#e03131', fill: '#ffffff', label: 'hello world',
      }

      paintScene(ctx, { measurer, look, shapes: [boxed], preview: null, selection: [] })

      // Fitted at 16px (line height 20): lines at y 10 and 30, x 30; top baseline + (20 − 16) / 2.
      const font = textFont(16)
      expect(calls).toEqual([
        ['fillRect', 0, 0, 100, 60, '#ffffff'],
        ['strokeRect', 0, 0, 100, 60, 2, '#e03131'],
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
      const ring: Shape = { id: 'e', type: 'ellipse', x: 0, y: 0, width: 200, height: 100, ...DEFAULT_STYLE, label: 'hi' }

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
        const box: Shape = { id: 'r', type: 'rectangle', x: 0, y: 0, width: 100, height: 60, ...DEFAULT_STYLE, stroke, fill, label: 'hi' }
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
        expect(calls[0]).toEqual(['fillRect', 0, 0, 100, 60, fill])
        expect(calls.filter(([name]) => name === 'strokeRect').every((call) => call[6] === stroke)).toBe(true)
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

      expect(calls).toEqual(haloedRect(1, 2, 10, 20))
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
      expect(crisp.map(([name]) => name)).toEqual(['strokeRect', 'fillText', 'strokeRect'])
    })
  })
})

describe('paintPaper', () => {
  function paperContext() {
    const gradient = fakeGradient()
    const fills: string[] = []
    const ctx = rejectingInvalidColours({
      fillStyle: '' as unknown,
      fillRect: vi.fn(function (this: { fillStyle: unknown }) {
        fills.push(this.fillStyle === gradient ? 'glow' : String(this.fillStyle))
      }),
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

  it('should cover the canvas in the paper, then the glow fading to nothing, then the grid as one fill', () => {
    const { ctx, gradient, fills } = paperContext()

    paintPaper(ctx as unknown as CanvasRenderingContext2D, { width: 96, height: 48 }, look)

    expect(fills).toEqual([look.paper, 'glow', `dots ${look.grid}`])
    expect(gradient.addColorStop.mock.calls).toEqual([[0, look.glow], [1, '#ec9b5f00']])
    // A dot every 24px, from 12px in: 4 across, 2 down.
    expect(ctx.arc).toHaveBeenCalledTimes(8)
    expect(ctx.arc).toHaveBeenCalledWith(12, 12, 1, 0, 2 * Math.PI)
  })

  it.each([
    ['light', BROWSER_LIGHT_TOKENS, '#ec9b5f00'],
    ['dark', BROWSER_DARK_TOKENS, '#e07a5f00'],
  ])('should paint the %s look the browser reports, fading the glow to its own colour at no alpha', (_, tokens, clear) => {
    const reported = readFireLook(styleOf(tokens))
    const { ctx, gradient, fills } = paperContext()

    paintPaper(ctx as unknown as CanvasRenderingContext2D, { width: 96, height: 48 }, reported)

    expect(fills).toEqual([reported.paper, 'glow', `dots ${reported.grid}`])
    expect(gradient.addColorStop.mock.calls).toEqual([[0, reported.glow], [1, clear]])
  })
})
