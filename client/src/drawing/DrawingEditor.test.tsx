import './test/pointerEvents'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { DrawingEditor } from './DrawingEditor'
import { cssFontFamily } from './canvas/fonts'
import { WHEEL_ZOOM_RATE } from './canvas/view'
import { DEFAULT_CURRENT_STYLE, DEFAULT_STYLE } from './model/style'
import type { BoxShape, Drawing, LineShape, PenShape, TextShape } from './model/shape'
import { installFakeCanvasContext, type FakeCanvasContext } from './test/fakeCanvasContext'
import { installFakeResizeObserver } from './test/fakeResizeObserver'

const primary = { pointerId: 1, button: 0, isPrimary: true, pointerType: 'mouse' }

// Centred on the 800 × 600 canvas, so the editor opens fitted at 100% with (0, 0) top-left (R83).
const box: BoxShape = { id: 'b', type: 'rectangle', x: 360, y: 280, width: 80, height: 40, ...DEFAULT_STYLE }

describe('DrawingEditor', () => {
  let ctx: FakeCanvasContext
  let container: ReturnType<typeof installFakeResizeObserver>

  beforeEach(() => {
    ctx = installFakeCanvasContext()
    container = installFakeResizeObserver(800, 600)
    HTMLCanvasElement.prototype.setPointerCapture = () => {}
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    // A font pick is remembered for the account; no test's pick reaches the next.
    window.localStorage.clear()
  })

  it('should open every drawing, a new one included, in the font last picked (§Change: The font follows you)', () => {
    const fontButton = (name: string) => within(screen.getByRole('group', { name: 'Font' })).getByRole('button', { name })
    renderEditor([], { userId: 'u1' })

    fireEvent.click(fontButton('Font Code'))
    cleanup()
    renderEditor([], { userId: 'u1' })

    expect(fontButton('Font Code')).toHaveAttribute('aria-pressed', 'true')
    cleanup()
    // Another account keeps its own default.
    renderEditor([], { userId: 'u2' })
    expect(fontButton('Font Plain')).toHaveAttribute('aria-pressed', 'true')
  })

  function renderEditor(initial: Drawing = [], props: { readOnly?: boolean; userId?: string } = {}, Editor: typeof DrawingEditor = DrawingEditor) {
    const onChange = vi.fn<(next: Drawing) => void>()
    render(
      <>
        <input aria-label="Outer" />
        <div style={{ position: 'relative', width: 800, height: 600 }}>
          <Editor initial={initial} onChange={onChange} {...props} />
        </div>
      </>,
    )
    const canvas = document.querySelector('canvas')!
    return { onChange, canvas, last: () => onChange.mock.lastCall?.[0] }
  }

  /** A press, a move and a release on the canvas, from one point to another. */
  function drag(canvas: HTMLCanvasElement, from: [number, number], to: [number, number]) {
    fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: from[0], clientY: from[1] })
    fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: to[0], clientY: to[1] })
    fireEvent.pointerUp(canvas, { ...primary, clientX: to[0], clientY: to[1] })
  }

  it('should report a rectangle drawn with the Rectangle tool through onChange, once', () => {
    const { onChange, canvas } = renderEditor()

    fireEvent.click(screen.getByRole('button', { name: 'Rectangle' }))
    drag(canvas, [10, 20], [110, 70])

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0][0]).toEqual([
      expect.objectContaining({ type: 'rectangle', x: 10, y: 20, width: 100, height: 50, ...DEFAULT_STYLE }),
    ])
  })

  it('should open on the initial drawing and report nothing until it changes', () => {
    const { onChange } = renderEditor([box])

    expect(onChange).not.toHaveBeenCalled()
    expect(ctx.roundRect).toHaveBeenCalledWith(360, 280, 80, 40, 8)
  })

  it('should restyle a labelled rectangle to Fireplace and open its Label editor in that face (FS-KP5R3 R108)', () => {
    const { onChange, canvas, last } = renderEditor([{ ...box, label: 'Plan' }])

    drag(canvas, [400, 300], [400, 300])
    fireEvent.click(screen.getByRole('button', { name: 'Font Fire' }))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(last()).toEqual([{ ...box, label: 'Plan', font: 'fireplace' }])
    act(() => canvas.focus())
    fireEvent.keyDown(canvas, { key: 'Enter' })

    expect(screen.getByRole('textbox', { name: 'Label' }).style.fontFamily).toBe(cssFontFamily('fireplace'))
  })

  it('should re-measure a Hand text when Caveat arrives with no save and no undo step, saving the box with the next change (R109)', async () => {
    // Saved before Caveat had loaded: its box measured in the fallback.
    const hand: TextShape = { id: 'h', type: 'text', x: 40, y: 50, text: 'hi', fontSize: 16, width: 999, height: 20, stroke: '#1971c2', font: 'hand' }
    let caveatLoads: (faces: FontFace[]) => void = () => {}
    document.documentElement.style.setProperty('--font-caveat', 'Caveat')
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { load: (font: string) => new Promise<FontFace[]>((resolve) => font.includes('Caveat') && (caveatLoads = resolve)) },
    })
    try {
      const { onChange, canvas, last } = renderEditor([hand])

      await act(async () => caveatLoads([{} as FontFace]))

      expect(onChange).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Undo' })).toHaveProperty('disabled', true)

      fireEvent.click(screen.getByRole('button', { name: 'Rectangle' }))
      drag(canvas, [300, 300], [400, 350])

      expect(onChange).toHaveBeenCalledTimes(1)
      // The fake canvas measures a character 1px wide in every face.
      expect(last()?.[0]).toEqual({ ...hand, width: 2 })
    } finally {
      Reflect.deleteProperty(document, 'fonts')
      document.documentElement.style.removeProperty('--font-caveat')
    }
  })

  it('should not save when Caveat and Lora arrive in separate renders, re-measuring both texts (R109)', async () => {
    // Both saved before their faces had loaded.
    const hand: TextShape = { id: 'h', type: 'text', x: 40, y: 50, text: 'hi', fontSize: 16, width: 999, height: 20, stroke: '#1971c2', font: 'hand' }
    const lora: TextShape = { ...hand, id: 'f', y: 150, text: 'hey', font: 'fireplace' }
    const loads: Record<string, (faces: FontFace[]) => void> = {}
    document.documentElement.style.setProperty('--font-caveat', 'Caveat')
    document.documentElement.style.setProperty('--font-lora', 'Lora')
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { load: (font: string) => new Promise<FontFace[]>((resolve) => (loads[font.includes('Caveat') ? 'hand' : font.includes('Lora') ? 'fireplace' : 'other'] = resolve)) },
    })
    try {
      const { onChange, canvas, last } = renderEditor([hand, lora])

      await act(async () => loads.hand([{} as FontFace]))
      await act(async () => loads.fireplace([{} as FontFace]))

      expect(onChange).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Rectangle' }))
      drag(canvas, [300, 300], [400, 350])
      // The fake canvas measures a character 1px wide in every face.
      expect(last()?.slice(0, 2)).toEqual([
        { ...hand, width: 2 },
        { ...lora, width: 3 },
      ])
    } finally {
      Reflect.deleteProperty(document, 'fonts')
      document.documentElement.style.removeProperty('--font-caveat')
      document.documentElement.style.removeProperty('--font-lora')
    }
  })

  it('should save a pick of Hand made before Caveat loads once, and re-measure the text when Caveat arrives without a second save (R109)', async () => {
    // Centred on the 800 × 600 canvas, so the editor opens fitted at 100% with (0, 0) top-left (R83).
    const plain: TextShape = { id: 'p', type: 'text', x: 397.5, y: 290, text: 'hello', fontSize: 16, width: 5, height: 20, stroke: '#1971c2' }
    let caveatLoads: (faces: FontFace[]) => void = () => {}
    let caveatHere = false
    // Caveat measures twice the fallback's width, but only once it has loaded.
    ctx.measureText.mockImplementation((text: string) => ({ width: caveatHere && ctx.font.includes('Caveat') ? 2 * text.length : text.length }))
    document.documentElement.style.setProperty('--font-caveat', 'Caveat')
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { load: (font: string) => new Promise<FontFace[]>((resolve) => font.includes('Caveat') && (caveatLoads = resolve)) },
    })
    try {
      // A fresh editor module, so its measurer measures on this test's canvas context.
      vi.resetModules()
      const { DrawingEditor: Fresh } = await import('./DrawingEditor')
      const { onChange, canvas, last } = renderEditor([plain], {}, Fresh)

      drag(canvas, [400, 300], [400, 300])
      fireEvent.click(screen.getByRole('button', { name: 'Font Hand' }))
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(last()).toEqual([{ ...plain, font: 'hand' }])

      caveatHere = true
      await act(async () => caveatLoads([{} as FontFace]))

      expect(onChange).toHaveBeenCalledTimes(1)
      fireEvent.click(screen.getByRole('button', { name: 'Rectangle' }))
      drag(canvas, [300, 300], [400, 350])
      expect(onChange).toHaveBeenCalledTimes(2)
      expect(last()?.[0]).toEqual({ ...plain, font: 'hand', width: 10 })
    } finally {
      Reflect.deleteProperty(document, 'fonts')
      document.documentElement.style.removeProperty('--font-caveat')
    }
  })

  it('should draw, label, restyle and undo, reporting each committed change', () => {
    const { onChange, canvas, last } = renderEditor()

    fireEvent.click(screen.getByRole('button', { name: 'Rectangle' }))
    drag(canvas, [10, 20], [210, 120])
    const [drawn] = last()!
    // The new rectangle is selected; Enter opens its Label, with the canvas focused.
    act(() => canvas.focus())
    fireEvent.keyDown(canvas, { key: 'Enter' })
    const label = screen.getByRole('textbox', { name: 'Label' })
    fireEvent.change(label, { target: { value: 'Plan' } })
    expect(onChange).toHaveBeenCalledTimes(1)
    // Plain Enter is a new line; ⌘↵ finishes (R127, R128).
    fireEvent.keyDown(label, { key: 'Enter', metaKey: true })
    // Finished with focus nowhere, so it goes back to the canvas and the keys go on working.
    expect(document.activeElement).toBe(canvas)
    fireEvent.click(screen.getByRole('button', { name: 'Stroke coral' }))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))

    expect(onChange.mock.calls.map(([next]) => next)).toEqual([
      [drawn],
      [{ ...drawn, label: 'Plan' }],
      [{ ...drawn, label: 'Plan', stroke: '#E07A5F' }],
      [{ ...drawn, label: 'Plan' }],
    ])
  })

  it('should draw the next arrow with the picked arrowheads, show a selected line\'s heads and restyle them in one save', () => {
    const { onChange, canvas, last } = renderEditor([box])
    const pressed = () =>
      screen.queryAllByRole('button', { pressed: true }).map((b) => b.getAttribute('aria-label')).filter((n) => n?.startsWith('Arrowheads'))
    expect(pressed()).toEqual(['Arrowheads one end'])

    fireEvent.click(screen.getByRole('button', { name: 'Arrowheads both' }))
    fireEvent.click(screen.getByRole('button', { name: 'Arrow' }))
    drag(canvas, [10, 20], [210, 20])
    const [, arrow] = last()!
    expect(arrow).toMatchObject({ type: 'line', startArrow: true, endArrow: true })
    // The new arrow is selected: the group reads its heads.
    expect(pressed()).toEqual(['Arrowheads both'])

    fireEvent.click(screen.getByRole('button', { name: 'Arrowheads none' }))
    expect(last()).toEqual([box, { ...arrow, startArrow: false, endArrow: false }])
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(last()).toEqual([box, arrow])
    expect(onChange).toHaveBeenCalledTimes(3)

    // A box alone hides the group.
    fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 400, clientY: 300 })
    fireEvent.pointerUp(canvas, { ...primary, clientX: 400, clientY: 300 })
    expect(screen.queryByRole('group', { name: 'Arrowheads' })).toBeNull()
  })

  it('should start on Round, draw the next rectangle with the picked corners, show a selection\'s corners and round its rectangles in one save (FS-KP5R3 R131–R133)', () => {
    const { onChange, canvas, last } = renderEditor([box])
    const pressed = () =>
      screen.queryAllByRole('button', { pressed: true }).map((b) => b.getAttribute('aria-label')).filter((n) => n?.startsWith('Corners'))
    expect(pressed()).toEqual(['Corners round'])

    // With nothing selected the pick only sets the Current corners.
    fireEvent.click(screen.getByRole('button', { name: 'Corners sharp' }))
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Rectangle' }))
    fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 10, clientY: 20 })
    fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 110, clientY: 70 })
    // The preview, painted last, is Sharp.
    expect(ctx.roundRect).toHaveBeenLastCalledWith(10, 20, 100, 50, 0)
    fireEvent.pointerUp(canvas, { ...primary, clientX: 110, clientY: 70 })
    const [, drawn] = last()!
    expect(drawn).toMatchObject({ type: 'rectangle', corners: 'sharp' })
    // The new rectangle is selected: the group reads its corners.
    expect(pressed()).toEqual(['Corners sharp'])

    // An ellipse alone hides the group.
    fireEvent.click(screen.getByRole('button', { name: 'Ellipse' }))
    drag(canvas, [10, 100], [110, 150])
    const [, , oval] = last()!
    expect(screen.queryByRole('group', { name: 'Corners' })).toBeNull()

    // A Round and a Sharp rectangle (and the ellipse) press none.
    act(() => canvas.focus())
    fireEvent.keyDown(canvas, { key: 'a', ctrlKey: true })
    expect(pressed()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Corners rounder' }))
    expect(last()).toEqual([{ ...box, corners: 'rounder' }, { ...drawn, corners: 'rounder' }, oval])
    expect(last()![2]).toBe(oval)
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(last()).toEqual([box, drawn, oval])
    expect(onChange).toHaveBeenCalledTimes(4)
  })

  describe('shortcuts', () => {
    it('should take focus on opening, so the first key is the editor’s without a click first', () => {
      const { canvas, last } = renderEditor([box])

      expect(document.activeElement).toBe(canvas)
      fireEvent.keyDown(canvas, { key: 'a', ctrlKey: true })
      fireEvent.keyDown(canvas, { key: 'Delete' })

      expect(last()).toEqual([])
    })

    it('should leave focus where it is when the page already put it somewhere on opening', () => {
      const onChange = vi.fn<(next: Drawing) => void>()
      render(
        <>
          <input aria-label="Outer" autoFocus />
          <div style={{ position: 'relative', width: 800, height: 600 }}>
            <DrawingEditor initial={[box]} onChange={onChange} />
          </div>
        </>,
      )

      expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Outer' }))
    })

    it('should act while the canvas has focus', () => {
      const { canvas, last } = renderEditor([box])

      act(() => canvas.focus())
      fireEvent.keyDown(canvas, { key: 'a', ctrlKey: true })
      fireEvent.keyDown(canvas, { key: 'Delete' })

      expect(last()).toEqual([])
    })

    it('should not act while focus is outside the editor, on an outer input or on the page', () => {
      const { onChange, canvas } = renderEditor([box])
      act(() => canvas.focus())
      fireEvent.keyDown(canvas, { key: 'a', ctrlKey: true })

      const outer = screen.getByRole('textbox', { name: 'Outer' })
      act(() => outer.focus())
      fireEvent.keyDown(outer, { key: 'Delete' })
      act(() => outer.blur())
      fireEvent.keyDown(document.body, { key: 'Delete' })
      fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })

      expect(onChange).not.toHaveBeenCalled()
    })

    it('should not act while the Label editor has focus: its keys are its own', () => {
      const { onChange, canvas } = renderEditor([box])
      act(() => canvas.focus())
      fireEvent.keyDown(canvas, { key: 'a', ctrlKey: true })
      fireEvent.keyDown(canvas, { key: 'Enter' })
      const label = screen.getByRole('textbox', { name: 'Label' })

      fireEvent.keyDown(label, { key: 'Delete' })
      fireEvent.keyDown(label, { key: 'Backspace' })
      fireEvent.keyDown(label, { key: 'a', ctrlKey: true })

      expect(onChange).not.toHaveBeenCalled()
      expect(screen.getByRole('textbox', { name: 'Label' })).toBe(label)
    })

    it('should not act while the text editor has focus', () => {
      const { onChange, canvas } = renderEditor([box])
      fireEvent.click(screen.getByRole('button', { name: 'Text' }))
      fireEvent.pointerDown(canvas, { ...primary, clientX: 20, clientY: 20 })
      const text = screen.getByRole('textbox', { name: 'Text' })
      expect(document.activeElement).toBe(text)

      fireEvent.keyDown(text, { key: 'a', ctrlKey: true })
      fireEvent.keyDown(text, { key: 'Delete' })
      fireEvent.keyDown(text, { key: '2' })

      expect(onChange).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Text' }).getAttribute('aria-pressed')).toBe('true')
    })
  })

  describe('number keys for tools', () => {
    const pressed = () => screen.getByRole('toolbar', { name: 'Tools' }).querySelector('[aria-pressed="true"]')!

    it('should choose the tools 1–7 in toolbar order from the canvas or a toolbar button, preventing only those digits', () => {
      const { canvas } = renderEditor()
      act(() => canvas.focus())

      const chosen = ['1', '2', '3', '4', '5', '6', '7'].map((key) => {
        const prevented = !fireEvent.keyDown(canvas, { key })
        return [pressed().getAttribute('aria-keyshortcuts'), prevented]
      })
      expect(chosen).toEqual(['1', '2', '3', '4', '5', '6', '7'].map((key) => [key, true]))

      // From a focused toolbar button too; 8 and ⌘2 are left alone.
      const select = screen.getByRole('button', { name: 'Select' })
      act(() => select.focus())
      fireEvent.keyDown(select, { key: '2' })
      expect(screen.getByRole('button', { name: 'Rectangle' }).getAttribute('aria-pressed')).toBe('true')
      expect(fireEvent.keyDown(select, { key: '8' })).toBe(true)
      expect(fireEvent.keyDown(select, { key: '3', metaKey: true })).toBe(true)
      expect(screen.getByRole('button', { name: 'Rectangle' }).getAttribute('aria-pressed')).toBe('true')
    })

    it('should ignore a digit mid-draw: the tool stays and the shape is drawn as without it', () => {
      const { canvas, last } = renderEditor()
      fireEvent.click(screen.getByRole('button', { name: 'Rectangle' }))
      act(() => canvas.focus())

      fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 10, clientY: 20 })
      fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 60, clientY: 40 })
      fireEvent.keyDown(canvas, { key: '3' })
      expect(screen.getByRole('button', { name: 'Rectangle' }).getAttribute('aria-pressed')).toBe('true')
      fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 110, clientY: 70 })
      fireEvent.pointerUp(canvas, { ...primary, clientX: 110, clientY: 70 })

      expect(last()).toEqual([expect.objectContaining({ type: 'rectangle', x: 10, y: 20, width: 100, height: 50 })])
    })

    it('should ignore a digit mid-bend: the tool stays and the line bends as without it', () => {
      // Centred on the 800 × 600 canvas, so the editor opens fitted at 100% with (0, 0) top-left (R83).
      const straight: LineShape = { id: 'l', type: 'line', x1: 300, y1: 300, x2: 500, y2: 300, startArrow: false, endArrow: false, ...DEFAULT_STYLE }
      const { canvas, last } = renderEditor([straight])
      act(() => canvas.focus())
      // Select the line, then grab the bend handle at its middle.
      fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 350, clientY: 300 })
      fireEvent.pointerUp(canvas, { ...primary, clientX: 350, clientY: 300 })

      fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 400, clientY: 300 })
      fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 400, clientY: 330 })
      fireEvent.keyDown(canvas, { key: '3' })
      expect(screen.getByRole('button', { name: 'Select' }).getAttribute('aria-pressed')).toBe('true')
      fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 420, clientY: 340 })
      fireEvent.pointerUp(canvas, { ...primary, clientX: 420, clientY: 340 })

      expect(last()).toEqual([{ ...straight, bend: 40 }])
    })
  })

  it('should draw Pen strokes in the Current style, staying on Pen, with only Stroke and Width in the panel (FS-KP5R3 R185, R186)', () => {
    const { onChange, canvas, last } = renderEditor()
    const groups = () => within(screen.getByRole('toolbar', { name: 'Style' })).getAllByRole('group').map((group) => group.getAttribute('aria-label'))
    const pressedIn = (name: string) => screen.getByRole('group', { name }).querySelector('[aria-pressed="true"]')?.getAttribute('aria-label')
    act(() => canvas.focus())
    fireEvent.keyDown(canvas, { key: '7' })

    expect(groups()).toEqual(['Stroke', 'Stroke width'])
    expect(pressedIn('Stroke width')).toBe('Stroke width thin')
    fireEvent.click(screen.getByRole('button', { name: 'Stroke width thick' }))
    drag(canvas, [100, 100], [200, 150])
    drag(canvas, [300, 300], [300, 300])

    expect(onChange).toHaveBeenCalledTimes(2)
    expect(last()).toEqual([
      { id: expect.any(String), type: 'pen', points: [100, 100, 200, 150], stroke: DEFAULT_CURRENT_STYLE.stroke, strokeWidth: 4 },
      { id: expect.any(String), type: 'pen', points: [300, 300], stroke: DEFAULT_CURRENT_STYLE.stroke, strokeWidth: 4 },
    ])
    expect(screen.getByRole('button', { name: 'Pen' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Line' }))
    expect(pressedIn('Stroke width')).toBe('Stroke width thick')
    expect(groups()).toContain('Arrowheads')
  })

  describe('a fast Pen stroke is never dropped', () => {
    const ink = { stroke: DEFAULT_CURRENT_STYLE.stroke, strokeWidth: DEFAULT_CURRENT_STYLE.strokeWidth }

    /** The editor on Pen, at 100% with (0, 0) top-left. */
    function onPen() {
      const editor = renderEditor()
      act(() => editor.canvas.focus())
      fireEvent.keyDown(editor.canvas, { key: '7' })
      return editor
    }

    const strokes = (drawing: Drawing | undefined) => (drawing ?? []).filter((shape) => shape.type === 'pen').map((shape) => (shape as PenShape).points)

    /** A move whose browser coalesced these screen positions into it, as a fast move does. */
    const coalescedMove = (canvas: HTMLCanvasElement, positions: [number, number][], init: Record<string, unknown> = primary) => {
      const [clientX, clientY] = positions[positions.length - 1]
      const event = new PointerEvent('pointermove', { ...init, buttons: 1, clientX, clientY, bubbles: true })
      Object.defineProperty(event, 'getCoalescedEvents', { value: () => positions.map(([x, y]) => ({ clientX: x, clientY: y })) })
      fireEvent(canvas, event)
    }

    it('should keep a press, one move and a release in the same frame', () => {
      const { canvas, last } = onPen()
      drag(canvas, [100, 100], [180, 140])
      expect(strokes(last())).toEqual([[100, 100, 180, 140]])
    })

    it('should keep a press and a release far from it with no move between (the release came before the frame)', () => {
      const { canvas, last } = onPen()
      fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 100, clientY: 100 })
      fireEvent.pointerUp(canvas, { ...primary, clientX: 250, clientY: 120 })
      expect(strokes(last())).toEqual([[100, 100, 250, 120]])
    })

    it('should keep every coalesced position of one fast move', () => {
      const { canvas, last } = onPen()
      fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 100, clientY: 100 })
      coalescedMove(canvas, [[120, 140], [160, 100], [200, 140]])
      fireEvent.pointerUp(canvas, { ...primary, clientX: 200, clientY: 140 })
      expect(strokes(last())).toEqual([[100, 100, 120, 140, 160, 100, 200, 140]])
    })

    it('should keep a stroke released outside the canvas (the capture delivers the release)', () => {
      const { canvas, last } = onPen()
      fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 700, clientY: 300 })
      fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 780, clientY: 340 })
      fireEvent.pointerUp(canvas, { ...primary, clientX: 900, clientY: 300 })
      expect(strokes(last())).toEqual([[700, 300, 780, 340, 900, 300]])
    })

    it.each(['mouse', 'pen'])(
      'should keep, as drawn, a stroke whose release a %s reports only as a buttonless move',
      (pointerType) => {
        const { canvas, onChange, last } = onPen()
        const pointer = { ...primary, pointerType }
        fireEvent.pointerDown(canvas, { ...pointer, buttons: 1, clientX: 100, clientY: 100 })
        fireEvent.pointerMove(canvas, { ...pointer, buttons: 1, clientX: 200, clientY: 150 })
        fireEvent.pointerMove(canvas, { ...pointer, buttons: 0, clientX: 260, clientY: 170 })
        fireEvent.pointerUp(canvas, { ...pointer, clientX: 260, clientY: 170 })
        fireEvent.lostPointerCapture(canvas, pointer)

        expect(onChange).toHaveBeenCalledTimes(1)
        expect(last()).toEqual([{ id: expect.any(String), type: 'pen', points: [100, 100, 200, 150], ...ink }])
      },
    )

    it('should keep, as drawn, a stroke whose capture is lost before its release', () => {
      const { canvas, onChange, last } = onPen()
      fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 100, clientY: 100 })
      fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 200, clientY: 150 })
      fireEvent.lostPointerCapture(canvas, primary)
      fireEvent.pointerUp(canvas, { ...primary, clientX: 260, clientY: 170 })

      expect(onChange).toHaveBeenCalledTimes(1)
      expect(strokes(last())).toEqual([[100, 100, 200, 150]])
    })

    it('should keep, as drawn, a stroke the browser cancels', () => {
      const { canvas, onChange, last } = onPen()
      const touch = { ...primary, pointerType: 'touch' }
      fireEvent.pointerDown(canvas, { ...touch, buttons: 1, clientX: 100, clientY: 100 })
      fireEvent.pointerMove(canvas, { ...touch, buttons: 1, clientX: 200, clientY: 150 })
      fireEvent.pointerCancel(canvas, touch)

      expect(onChange).toHaveBeenCalledTimes(1)
      expect(strokes(last())).toEqual([[100, 100, 200, 150]])
    })

    it('should keep a stroke whose release never arrived when the next stroke starts', () => {
      const { canvas, last } = onPen()
      fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 100, clientY: 100 })
      fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 200, clientY: 150 })
      // The same pointer presses again: its release never arrived.
      drag(canvas, [300, 300], [350, 320])

      expect(strokes(last())).toEqual([
        [100, 100, 200, 150],
        [300, 300, 350, 320],
      ])
    })

    it('should not end a stroke on a press of a second, non-primary pointer', () => {
      const { canvas, onChange, last } = onPen()
      const touch = { ...primary, pointerType: 'touch' }
      fireEvent.pointerDown(canvas, { ...touch, buttons: 1, clientX: 100, clientY: 100 })
      fireEvent.pointerDown(canvas, { ...touch, pointerId: 2, isPrimary: false, buttons: 1, clientX: 500, clientY: 500 })
      fireEvent.pointerMove(canvas, { ...touch, buttons: 1, clientX: 200, clientY: 150 })
      fireEvent.pointerUp(canvas, { ...touch, clientX: 200, clientY: 150 })

      expect(onChange).toHaveBeenCalledTimes(1)
      expect(strokes(last())).toEqual([[100, 100, 200, 150]])
    })

    it('should keep each of many quick strokes in a row, one change and one undo step each', () => {
      const { canvas, onChange, last } = onPen()
      for (let i = 0; i < 20; i++) drag(canvas, [100 + i * 10, 100], [105 + i * 10, 160])

      expect(onChange).toHaveBeenCalledTimes(20)
      expect(strokes(last())).toHaveLength(20)
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(strokes(last())).toHaveLength(19)
    })
  })

  it('should select a Pen stroke by a press near its path, scale it by a corner handle, open nothing on a double-click, and delete it (FS-KP5R3 R191–R193)', () => {
    // Centred on the 800 × 600 canvas, so the editor opens fitted at 100% with (0, 0) top-left (R83).
    const stroke: PenShape = { id: 'p', type: 'pen', points: [350, 250, 400, 300, 450, 350], stroke: '#2B211C', strokeWidth: 1 }
    const { onChange, canvas, last } = renderEditor([stroke])
    act(() => canvas.focus())

    // 4 px off the path selects it; its south-east handle sits on the highlight, 4 px out.
    fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 404, clientY: 300 })
    fireEvent.pointerUp(canvas, { ...primary, clientX: 404, clientY: 300 })
    drag(canvas, [454, 354], [554, 454])

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(last()).toEqual([{ ...stroke, points: [350, 250, 450, 350, 550, 450] }])
    for (let i = 0; i < 2; i++) {
      fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 450, clientY: 350 })
      fireEvent.pointerUp(canvas, { ...primary, clientX: 450, clientY: 350 })
    }
    fireEvent.doubleClick(canvas, { button: 0, clientX: 450, clientY: 350 })
    expect(screen.queryByRole('textbox', { name: 'Text' })).toBeNull()
    expect(screen.queryByRole('textbox', { name: 'Label' })).toBeNull()
    expect(onChange).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(canvas, { key: 'Delete' })
    expect(last()).toEqual([])
  })

  it('should paste at the copy plus the offset, unclamped, even past the canvas edge', () => {
    const { canvas, last } = renderEditor([{ ...box, x: 790, y: 590 }])
    act(() => canvas.focus())
    fireEvent.keyDown(canvas, { key: 'a', ctrlKey: true })
    fireEvent.keyDown(canvas, { key: 'c', ctrlKey: true })

    fireEvent.keyDown(canvas, { key: 'v', ctrlKey: true })

    expect(last()![1]).toMatchObject({ x: 806, y: 606 })
  })

  it('should drop a shape dragged past the canvas edge where it was released, at negative coordinates', () => {
    const { canvas, last } = renderEditor([box])

    drag(canvas, [370, 290], [-90, -40])

    expect(last()).toEqual([{ ...box, x: -100, y: -50 }])
  })

  describe('the view', () => {
    const cmdWheel = (canvas: HTMLCanvasElement, deltaY: number, at: [number, number]) =>
      fireEvent.wheel(canvas, { metaKey: true, deltaY, clientX: at[0], clientY: at[1] })

    it('should zoom and pan with the wheel, painting through the view, and never report a change or add an undo step', () => {
      const { onChange, canvas } = renderEditor([box])

      cmdWheel(canvas, -Math.log(2) / WHEEL_ZOOM_RATE, [0, 0])
      expect(ctx.transform).toHaveBeenLastCalledWith(expect.closeTo(2), 0, 0, expect.closeTo(2), expect.closeTo(0), expect.closeTo(0))
      fireEvent.wheel(canvas, { deltaX: 20, deltaY: 40 })

      expect(ctx.transform).toHaveBeenLastCalledWith(expect.closeTo(2), 0, 0, expect.closeTo(2), expect.closeTo(-20), expect.closeTo(-40))
      // The shape still paints at its drawing coordinates, under the view's transform.
      expect(ctx.roundRect).toHaveBeenLastCalledWith(360, 280, 80, 40, 8)
      expect(onChange).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Undo' })).toHaveProperty('disabled', true)
    })

    it('should press and hit through the view: a drag at 200% moves a shape half as far in the drawing', () => {
      const { canvas, last } = renderEditor([box])
      cmdWheel(canvas, -Math.log(2) / WHEEL_ZOOM_RATE, [0, 0])

      drag(canvas, [740, 580], [840, 580])

      expect(last()![0]).toMatchObject({ x: expect.closeTo(410), y: expect.closeTo(280) })
    })

    it('should snap a drawn arrow’s ends to box centres within 24 screen px of their outlines at 200%, outlining the target while it snaps (FS-KP5R3 R171, R175, R182)', () => {
      // Centres (250, 300) and (550, 300); the left box spans x 200 to 300, the right 500 to 600.
      // The pair is centred, so the editor opens at 100%.
      const left: BoxShape = { ...box, id: 'left', x: 200, y: 260, width: 100, height: 80 }
      const right: BoxShape = { ...box, id: 'right', x: 500, y: 260, width: 100, height: 80 }
      const { onChange, canvas, last } = renderEditor([left, right])
      // 200% about the canvas centre: a drawing point d shows at (d − 400) × 2 + 400.
      cmdWheel(canvas, -Math.log(2) / WHEEL_ZOOM_RATE, [400, 300])
      fireEvent.click(screen.getByRole('button', { name: 'Arrow' }))

      // 26 screen px (13 drawing px) right of the left box's outline: out of reach at 200%, so free.
      fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 226, clientY: 300 })
      // 20 screen px (10 drawing px) left of the right box's outline: it snaps, and the right box is
      // outlined 2 drawing px (4 screen px) out.
      fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 580, clientY: 300 })
      expect(ctx.strokeRect).toHaveBeenLastCalledWith(498, 258, 104, 84)
      fireEvent.pointerUp(canvas, { ...primary, clientX: 580, clientY: 300 })

      expect(onChange).toHaveBeenCalledTimes(1)
      const arrow = last()![2] as LineShape
      expect(arrow).toMatchObject({ type: 'line', x1: expect.closeTo(313), y1: expect.closeTo(300), x2: 550, y2: 300, endBind: 'right' })
      expect('startBind' in arrow).toBe(false)
      // Released, the outline is gone: the last outline painted is the new arrow's highlight.
      expect(ctx.strokeRect).not.toHaveBeenLastCalledWith(498, 258, 104, 84)
    })

    it('should open the text overlay over its text at 200% at twice its size, and keep it open and focused through a pan', () => {
      const { onChange, canvas } = renderEditor()
      cmdWheel(canvas, -Math.log(2) / WHEEL_ZOOM_RATE, [0, 0])
      fireEvent.click(screen.getByRole('button', { name: 'Text' }))
      fireEvent.pointerDown(canvas, { ...primary, clientX: 100, clientY: 60 })
      const text = screen.getByRole('textbox', { name: 'Text' }) as HTMLTextAreaElement
      const size = parseFloat(text.style.fontSize)

      fireEvent.wheel(canvas, { deltaY: 30 })

      expect(parseFloat(text.style.left)).toBeCloseTo(100)
      expect(parseFloat(text.style.top)).toBeCloseTo(30)
      expect(size).toBeCloseTo(2 * DEFAULT_CURRENT_STYLE.fontSize)
      expect(screen.getByRole('textbox', { name: 'Text' })).toBe(text)
      expect(document.activeElement).toBe(text)
      expect(onChange).not.toHaveBeenCalled()
    })

    describe('double-click to type (R120–R122)', () => {
      /** Two presses, then the dblclick, as a browser sends a double-click. */
      function doubleClick(canvas: HTMLCanvasElement, at: [number, number]) {
        for (let i = 0; i < 2; i++) {
          fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: at[0], clientY: at[1] })
          fireEvent.pointerUp(canvas, { ...primary, clientX: at[0], clientY: at[1] })
        }
        fireEvent.doubleClick(canvas, { button: 0, clientX: at[0], clientY: at[1] })
      }

      it('should open new text at the drawing point under the double-click at 200% after a pan, and save it once on a click away', () => {
        const { onChange, canvas, last } = renderEditor([box])
        cmdWheel(canvas, -Math.log(2) / WHEEL_ZOOM_RATE, [0, 0])
        fireEvent.wheel(canvas, { deltaX: 20, deltaY: 40 })

        doubleClick(canvas, [100, 60])
        const text = screen.getByRole('textbox', { name: 'Text' }) as HTMLTextAreaElement
        expect(parseFloat(text.style.left)).toBeCloseTo(100)
        expect(parseFloat(text.style.top)).toBeCloseTo(60)
        expect(screen.getByRole('button', { name: 'Select' }).getAttribute('aria-pressed')).toBe('true')
        fireEvent.change(text, { target: { value: 'hi' } })
        fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 300, clientY: 300 })

        expect(onChange).toHaveBeenCalledTimes(1)
        // Screen (100, 60) through scale 2 and the (-20, -40) pan.
        expect(last()).toEqual([box, expect.objectContaining({ type: 'text', text: 'hi', x: expect.closeTo(60), y: expect.closeTo(50) })])
        expect(screen.queryByRole('textbox', { name: 'Text' })).toBeNull()
      })

      it('should finish an open text edit on a double-click on empty space, saving it once, and open a new empty one there, Select still pressed', () => {
        const { onChange, canvas, last } = renderEditor()
        doubleClick(canvas, [100, 100])
        fireEvent.change(screen.getByRole('textbox', { name: 'Text' }), { target: { value: 'a' } })

        doubleClick(canvas, [400, 300])

        expect(onChange).toHaveBeenCalledTimes(1)
        expect(last()).toEqual([expect.objectContaining({ type: 'text', text: 'a' })])
        expect((screen.getByRole('textbox', { name: 'Text' }) as HTMLTextAreaElement).value).toBe('')
        expect(screen.getByRole('button', { name: 'Select' }).getAttribute('aria-pressed')).toBe('true')
      })

      it('should pan and open nothing on a double-click with Space held', () => {
        const { onChange, canvas } = renderEditor([box])
        act(() => canvas.focus())

        fireEvent.keyDown(canvas, { key: ' ' })
        doubleClick(canvas, [100, 60])

        expect(screen.queryByRole('textbox', { name: 'Text' })).toBeNull()
        expect(onChange).not.toHaveBeenCalled()
      })
    })

    it('should pan with Space+drag while the editor has the keys, preventing Space and keeping the tool, never a change or an undo step', () => {
      const { onChange, canvas } = renderEditor([box])
      fireEvent.click(screen.getByRole('button', { name: 'Rectangle' }))
      act(() => canvas.focus())

      const prevented = !fireEvent.keyDown(canvas, { key: ' ' })
      drag(canvas, [100, 100], [130, 140])
      fireEvent.keyUp(canvas, { key: ' ' })

      expect(prevented).toBe(true)
      expect(ctx.transform).toHaveBeenLastCalledWith(1, 0, 0, 1, 30, 40)
      expect(screen.getByRole('button', { name: 'Rectangle' }).getAttribute('aria-pressed')).toBe('true')
      expect(canvas.style.cursor).toBe('crosshair')
      expect(onChange).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Undo' })).toHaveProperty('disabled', true)
    })

    it('should leave Space to a page field and to the text editor, which type it', () => {
      const { canvas } = renderEditor()
      const outer = screen.getByRole('textbox', { name: 'Outer' })
      act(() => outer.focus())
      expect(fireEvent.keyDown(outer, { key: ' ' })).toBe(true)

      fireEvent.click(screen.getByRole('button', { name: 'Text' }))
      fireEvent.pointerDown(canvas, { ...primary, clientX: 20, clientY: 20 })
      const text = screen.getByRole('textbox', { name: 'Text' })
      expect(fireEvent.keyDown(text, { key: ' ' })).toBe(true)
      expect(canvas.style.cursor).toBe('text')
    })

    it('should do nothing with Space pressed mid-draw until the draw ends: the shape is drawn as without it', () => {
      const { canvas, last } = renderEditor()
      fireEvent.click(screen.getByRole('button', { name: 'Rectangle' }))
      act(() => canvas.focus())

      fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 10, clientY: 20 })
      fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 60, clientY: 40 })
      const prevented = !fireEvent.keyDown(canvas, { key: ' ' })
      fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 110, clientY: 70 })
      fireEvent.pointerUp(canvas, { ...primary, clientX: 110, clientY: 70 })

      expect(prevented).toBe(true)
      expect(last()).toEqual([expect.objectContaining({ type: 'rectangle', x: 10, y: 20, width: 100, height: 50 })])
      // The view never moved.
      expect(ctx.transform).toHaveBeenLastCalledWith(1, 0, 0, 1, expect.closeTo(0), expect.closeTo(0))
      // Held on after the draw, its repeat holds the pan.
      fireEvent.keyDown(canvas, { key: ' ', repeat: true })
      expect(canvas.style.cursor).toBe('grab')
    })

    it('should pan on a middle-button drag with a text edit open, keeping the edit open and focused', () => {
      const { onChange, canvas } = renderEditor()
      fireEvent.click(screen.getByRole('button', { name: 'Text' }))
      fireEvent.pointerDown(canvas, { ...primary, clientX: 100, clientY: 60 })
      const text = screen.getByRole('textbox', { name: 'Text' }) as HTMLTextAreaElement
      const middle = { ...primary, button: 1 }

      const notPrevented = fireEvent.mouseDown(canvas, { button: 1 })
      fireEvent.pointerDown(canvas, { ...middle, buttons: 4, clientX: 300, clientY: 300 })
      fireEvent.pointerMove(canvas, { ...middle, buttons: 4, clientX: 320, clientY: 330 })
      fireEvent.pointerUp(canvas, { ...middle, buttons: 0, clientX: 320, clientY: 330 })

      expect(notPrevented).toBe(false)
      expect(parseFloat(text.style.left)).toBeCloseTo(120)
      expect(parseFloat(text.style.top)).toBeCloseTo(90)
      expect(screen.getByRole('textbox', { name: 'Text' })).toBe(text)
      expect(document.activeElement).toBe(text)
      expect(onChange).not.toHaveBeenCalled()
    })

    it.each([
      [
        'text',
        (canvas: HTMLCanvasElement) => {
          fireEvent.click(screen.getByRole('button', { name: 'Text' }))
          fireEvent.pointerDown(canvas, { ...primary, clientX: 100, clientY: 60 })
          return screen.getByRole('textbox', { name: 'Text' })
        },
      ],
      [
        'Label',
        (canvas: HTMLCanvasElement) => {
          drag(canvas, [400, 300], [400, 300])
          act(() => canvas.focus())
          fireEvent.keyDown(canvas, { key: 'Enter' })
          return screen.getByRole('textbox', { name: 'Label' })
        },
      ],
    ])('should pan on a right-button drag with a %s edit open, keeping it open and focused, never a change or an undo step (FS-KP5R3 R165)', (_, openEdit) => {
      const { onChange, canvas } = renderEditor([box])
      const overlay = openEdit(canvas)
      expect(document.activeElement).toBe(overlay)
      const right = { ...primary, button: 2 }

      const notPrevented = fireEvent.mouseDown(canvas, { button: 2 })
      fireEvent.pointerDown(canvas, { ...right, buttons: 2, clientX: 300, clientY: 300 })
      fireEvent.pointerMove(canvas, { ...right, buttons: 2, clientX: 320, clientY: 330 })
      fireEvent.pointerUp(canvas, { ...right, buttons: 0, clientX: 320, clientY: 330 })

      expect(notPrevented).toBe(false)
      expect(ctx.transform).toHaveBeenLastCalledWith(1, 0, 0, 1, 20, 30)
      expect(document.activeElement).toBe(overlay)
      expect(onChange).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Undo' })).toHaveProperty('disabled', true)
    })
  })

  describe('the zoom control (R82)', () => {
    // At zoom z about the 800 × 600 canvas's centre, from 110% at (0, 0): the drawing point under
    // the centre, (400 / 1.1, 300 / 1.1), stays there.
    const aboutCentre = (zoom: number) =>
      [zoom, 0, 0, zoom, expect.closeTo(400 - (400 / 1.1) * zoom), expect.closeTo(300 - (300 / 1.1) * zoom)] as const

    it('should follow the wheel, step about the centre, reset to 100% and fit, never a change or an undo step', () => {
      const { onChange, canvas } = renderEditor([box])
      const percent = screen.getByRole('button', { name: 'Reset zoom to 100%' })
      expect(percent.textContent).toBe('100%')

      fireEvent.wheel(canvas, { ctrlKey: true, deltaY: -Math.log(1.1) / WHEEL_ZOOM_RATE, clientX: 0, clientY: 0 })
      expect(percent.textContent).toBe('110%')
      fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }))
      expect(ctx.transform).toHaveBeenLastCalledWith(...aboutCentre(1))
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
      expect(ctx.transform).toHaveBeenLastCalledWith(...aboutCentre(1.25))
      expect(percent.textContent).toBe('125%')
      fireEvent.click(percent)
      expect(ctx.transform).toHaveBeenLastCalledWith(...aboutCentre(1))
      fireEvent.click(screen.getByRole('button', { name: 'Fit to drawing' }))

      // The box is centred on the canvas, so its fit is 100% with (0, 0) top-left.
      expect(ctx.transform).toHaveBeenLastCalledWith(1, 0, 0, 1, expect.closeTo(0), expect.closeTo(0))
      expect(onChange).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Undo' })).toHaveProperty('disabled', true)
    })

    it('should fit the shapes as they are now', () => {
      const { canvas } = renderEditor([box])
      // The box, centred at (400, 300), dropped centred at (-60, -30).
      drag(canvas, [370, 290], [-90, -40])

      fireEvent.click(screen.getByRole('button', { name: 'Fit to drawing' }))

      expect(ctx.transform).toHaveBeenLastCalledWith(1, 0, 0, 1, expect.closeTo(460), expect.closeTo(330))
    })

    it('should leave an open text edit open and focused, and keep the keys while a zoom button has focus', () => {
      const { onChange, canvas } = renderEditor()
      fireEvent.click(screen.getByRole('button', { name: 'Text' }))
      fireEvent.pointerDown(canvas, { ...primary, clientX: 100, clientY: 60 })
      const text = screen.getByRole('textbox', { name: 'Text' })
      fireEvent.change(text, { target: { value: 'Hi' } })

      const zoomIn = screen.getByRole('button', { name: 'Zoom in' })
      expect(fireEvent.mouseDown(zoomIn)).toBe(false)
      fireEvent.click(zoomIn)
      expect(screen.getByRole('textbox', { name: 'Text' })).toBe(text)
      expect(document.activeElement).toBe(text)
      expect(onChange).not.toHaveBeenCalled()

      act(() => zoomIn.focus())
      fireEvent.keyDown(zoomIn, { key: '2' })
      expect(screen.getByRole('button', { name: 'Rectangle' }).getAttribute('aria-pressed')).toBe('true')
    })
  })

  describe('opening fitted', () => {
    const dot = (id: string, x: number, y: number): TextShape => ({ id, type: 'text', x, y, text: '.', width: 10, height: 10, stroke: '#2B211C', fontSize: 24 })
    // Painted extent (-500, 200) to (2500, 2200): 3000 × 2000.
    const spread = [dot('a', -500, 200), dot('b', 2490, 2190)]
    // On 1200 × 800 the height is the tighter, (800 − 64) / 2000 = 0.368, and the extent's top-left
    // lands 48 px in (centred across) and 32 px down.
    const fittedTransform = [expect.closeTo(0.368), 0, 0, expect.closeTo(0.368), expect.closeTo(48 + 500 * 0.368), expect.closeTo(32 - 200 * 0.368)]

    it('should fit a canvas with no size yet once it gets one, then keep the zoom and top-left through a resize', () => {
      container.resize(0, 0)
      renderEditor(spread)

      container.resize(1200, 800)
      expect(ctx.transform).toHaveBeenLastCalledWith(...fittedTransform)
      container.resize(1000, 700)

      expect(ctx.transform).toHaveBeenLastCalledWith(...fittedTransform)
    })

    it('should fit again on a remount, as Load theirs remounts the editor with the stored shapes', () => {
      container.resize(1200, 800)
      const { rerender } = render(<DrawingEditor key="mine" initial={[]} onChange={() => {}} />)
      expect(ctx.transform).toHaveBeenLastCalledWith(1, 0, 0, 1, expect.closeTo(0), expect.closeTo(0))

      rerender(<DrawingEditor key="theirs" initial={spread} onChange={() => {}} />)

      expect(ctx.transform).toHaveBeenLastCalledWith(...fittedTransform)
    })

    it('should fit Pen strokes by their points grown by half their width (FS-KP5R3 R189)', () => {
      container.resize(1200, 800)
      renderEditor([{ id: 'p', type: 'pen', points: [-498, 202, 1000, 900, 2498, 2198], stroke: '#2B211C', strokeWidth: 4 }], { readOnly: true })

      expect(ctx.transform).toHaveBeenLastCalledWith(...fittedTransform)
    })

    it('should open the read-only viewer fitted, shapes at negative coordinates included', () => {
      container.resize(1200, 800)
      renderEditor(
        spread.map((shape) => ({ ...shape, x: shape.x - 3000, y: shape.y - 3000 })),
        { readOnly: true },
      )

      expect(ctx.transform).toHaveBeenLastCalledWith(
        expect.closeTo(0.368), 0, 0, expect.closeTo(0.368), expect.closeTo(48 + 3500 * 0.368), expect.closeTo(32 + 2800 * 0.368),
      )
    })
  })

  describe('the finish hint (FS-KP5R3 R149, R151)', () => {
    it("should spend the user's first showing on a first Label edit, so a later text edit opens with none", () => {
      const { canvas } = renderEditor([box], { userId: 'u1' })
      fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 400, clientY: 300 })
      fireEvent.pointerUp(canvas, { ...primary, clientX: 400, clientY: 300 })
      act(() => canvas.focus())
      fireEvent.keyDown(canvas, { key: 'Enter' })

      expect(screen.getByRole('textbox', { name: 'Label' })).toHaveAccessibleDescription(/↵ to finish$/)
      expect(window.localStorage.getItem('drawingFinishHintSeen:u1')).not.toBeNull()
      fireEvent.keyDown(screen.getByRole('textbox', { name: 'Label' }), { key: 'Escape' })

      fireEvent.click(screen.getByRole('button', { name: 'Text' }))
      fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 100, clientY: 100 })
      fireEvent.pointerUp(canvas, { ...primary, clientX: 100, clientY: 100 })
      expect(screen.getByRole('textbox', { name: 'Text' })).not.toHaveAttribute('aria-describedby')
      expect(screen.queryByText(/↵ to finish$/)).toBeNull()
    })
  })

  describe('read-only', () => {
    it('should show the drawing with no tools, no style panel, no zoom control, and nothing a press or key changes', () => {
      const { onChange, canvas } = renderEditor([box], { readOnly: true })

      expect(screen.queryByRole('toolbar')).toBeNull()
      expect(screen.queryByRole('group', { name: 'Zoom' })).toBeNull()
      expect(ctx.roundRect).toHaveBeenCalledWith(360, 280, 80, 40, 8)
      drag(canvas, [370, 290], [400, 400])
      fireEvent.doubleClick(canvas, { button: 0, clientX: 370, clientY: 290 })
      act(() => canvas.focus())
      fireEvent.keyDown(canvas, { key: 'Delete' })

      expect(onChange).not.toHaveBeenCalled()
      expect(screen.queryByRole('textbox', { name: 'Label' })).toBeNull()
      // No view to change: a wheel over it scrolls the page as before.
      expect(fireEvent.wheel(canvas, { deltaY: 40, ctrlKey: true })).toBe(true)
    })
  })

  describe('the paper (FS-KP5R3 R155–R163)', () => {
    // What each paint's ground fills with, in order: the paper is the first fill of a paint.
    let fills: unknown[]

    beforeEach(() => {
      window.localStorage.clear()
      fills = []
      ctx.fillRect.mockImplementation(() => void fills.push(ctx.fillStyle))
    })

    afterEach(() => {
      cleanup()
      document.documentElement.classList.remove('dark')
      window.localStorage.clear()
    })

    /** Opens the Paper popover and picks `name` as a mouse would: focus stays where it was. */
    function pickPaper(name: string) {
      const paper = screen.getByRole('button', { name: 'Paper' })
      expect(fireEvent.mouseDown(paper)).toBe(false)
      fireEvent.click(paper)
      const swatch = screen.getByRole('button', { name })
      expect(fireEvent.mouseDown(swatch)).toBe(false)
      fireEvent.click(swatch)
    }

    it('should paint a picked paper flat with the grid and handles in it, keep the accent, remember it, and change nothing in the drawing', () => {
      const { onChange, canvas } = renderEditor([box], { userId: 'u1' })
      drag(canvas, [400, 300], [400, 300])
      expect(fills[0]).toBe('#fbf8f3')
      fills.length = 0
      ctx.createLinearGradient.mockClear()
      ctx.arc.mockClear()
      ctx.fill.mockClear()
      ctx.stroke.mockClear()

      pickPaper('Snow')

      expect(fills[0]).toBe('#f7f8fa')
      expect(ctx.createLinearGradient).not.toHaveBeenCalled()
      expect(ctx.arc).toHaveBeenCalled()
      // The handles' fill is the paper; their outline and the selection keep the theme's accent.
      expect(ctx.fill.mock.results.map((result) => result.value)).toContain('#f7f8fa')
      expect(ctx.stroke.mock.results.map((result) => result.value)).toContain('#d4573b')
      expect(window.localStorage.getItem('drawingPaper:light:u1')).toBe('snow')
      expect(screen.queryByRole('dialog', { name: 'Papers' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Paper' }))
      expect(screen.getByRole('button', { name: 'Snow' }).getAttribute('aria-pressed')).toBe('true')
      expect(onChange).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Undo' })).toHaveProperty('disabled', true)
    })

    it("should repaint in each theme's own paper as the theme switches, Warm with its glow", async () => {
      document.documentElement.classList.add('dark')
      renderEditor([], { userId: 'u1' })
      expect(fills[0]).toBe('#1b1714')
      fills.length = 0
      pickPaper('Midnight')
      expect(fills[0]).toBe('#121a2b')
      fills.length = 0
      ctx.createLinearGradient.mockClear()

      await act(async () => document.documentElement.classList.remove('dark'))
      expect(fills[0]).toBe('#fbf8f3')
      expect(ctx.createLinearGradient).toHaveBeenCalled()
      fills.length = 0

      await act(async () => document.documentElement.classList.add('dark'))
      expect(fills[0]).toBe('#121a2b')
    })

    it("should keep an open Label edit open and focused through a pick, its overlay deciding the halo on the chosen paper", () => {
      document.documentElement.classList.add('dark')
      // A grey with 2.6:1 on the dark Warm paper, so haloed there, and 3.0:1 on Black, so not.
      const { onChange, canvas } = renderEditor([{ ...box, stroke: '#5a5a5a' }])
      drag(canvas, [400, 300], [400, 300])
      act(() => canvas.focus())
      fireEvent.keyDown(canvas, { key: 'Enter' })
      const label = screen.getByRole('textbox', { name: 'Label' })
      expect(label.style.textShadow).not.toBe('')

      pickPaper('Black')

      expect(screen.getByRole('textbox', { name: 'Label' })).toBe(label)
      expect(document.activeElement).toBe(label)
      expect(label.style.textShadow).toBe('')
      expect(window.localStorage.getItem('drawingPaper:dark')).toBe('black')
      expect(onChange).not.toHaveBeenCalled()
    })

    it('should sit the Paper tile after the zoom control, in the same column (R161)', () => {
      renderEditor([box])
      const paperTile = screen.getByRole('button', { name: 'Paper' }).parentElement!
      const column = paperTile.parentElement!
      const zoomTile = [...column.children].find((tile) => tile.contains(screen.getByRole('button', { name: 'Zoom in' })))

      expect(zoomTile).toBeDefined()
      expect(zoomTile).not.toBe(paperTile)
      expect(zoomTile!.compareDocumentPosition(paperTile) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('should keep an open text edit open and focused through a pick, its overlay deciding the halo on the chosen paper', () => {
      document.documentElement.classList.add('dark')
      // The grey with 2.6:1 on the dark Warm paper, so haloed there, and 3.0:1 on Black, so not.
      const grey: TextShape = { id: 't', type: 'text', x: 380, y: 290, text: 'hi', fontSize: 16, width: 40, height: 20, stroke: '#5a5a5a' }
      const { onChange, canvas } = renderEditor([grey])
      drag(canvas, [390, 300], [390, 300])
      act(() => canvas.focus())
      fireEvent.keyDown(canvas, { key: 'Enter' })
      const text = screen.getByRole('textbox', { name: 'Text' })
      expect(text.style.color).toBe('rgb(90, 90, 90)')
      expect(text.style.textShadow).not.toBe('')

      pickPaper('Black')

      expect(screen.getByRole('textbox', { name: 'Text' })).toBe(text)
      expect(document.activeElement).toBe(text)
      expect(text.style.color).toBe('rgb(90, 90, 90)')
      expect(text.style.textShadow).toBe('')
      expect(onChange).not.toHaveBeenCalled()
    })

    it('should close the popover on Escape during a Label edit, leaving the edit open and focused', () => {
      const { onChange, canvas } = renderEditor([{ ...box, label: 'Plan' }])
      drag(canvas, [400, 300], [400, 300])
      act(() => canvas.focus())
      fireEvent.keyDown(canvas, { key: 'Enter' })
      const label = screen.getByRole('textbox', { name: 'Label' })
      fireEvent.change(label, { target: { value: 'Plans' } })
      const paper = screen.getByRole('button', { name: 'Paper' })
      expect(fireEvent.mouseDown(paper)).toBe(false)
      fireEvent.click(paper)
      expect(screen.getByRole('dialog', { name: 'Papers' })).toBeTruthy()

      fireEvent.keyDown(label, { key: 'Escape' })

      expect(screen.queryByRole('dialog', { name: 'Papers' })).toBeNull()
      expect(screen.getByRole('textbox', { name: 'Label' })).toBe(label)
      expect(document.activeElement).toBe(label)
      expect((label as HTMLTextAreaElement).value).toBe('Plans')
      expect(onChange).not.toHaveBeenCalled()
    })

    it('should paint the read-only view on the chosen paper, with no picker', () => {
      window.localStorage.setItem('drawingPaper:light:u1', 'stone')
      ctx.createLinearGradient.mockClear()

      renderEditor([box], { readOnly: true, userId: 'u1' })

      expect(fills[0]).toBe('#e3e3e1')
      expect(ctx.createLinearGradient).not.toHaveBeenCalled()
      expect(screen.queryByRole('button', { name: 'Paper' })).toBeNull()
    })
  })

  describe('the fire look', () => {
    let sheet: HTMLStyleElement

    afterEach(() => {
      cleanup()
      sheet.remove()
      document.documentElement.classList.remove('dark')
    })

    it('should paint the paper from the tokens, and repaint in the other theme when it switches', async () => {
      sheet = document.createElement('style')
      sheet.textContent = ':root { --drawing-paper: #fbf7f0; } .dark { --drawing-paper: #221d19; }'
      document.head.appendChild(sheet)
      const papers: unknown[] = []
      ctx.fillRect.mockImplementation(() => void papers.push(ctx.fillStyle))
      renderEditor()
      expect(papers[0]).toBe('#fbf7f0')
      papers.length = 0

      await act(async () => document.documentElement.classList.add('dark'))

      expect(papers[0]).toBe('#221d19')
    })
  })
})
