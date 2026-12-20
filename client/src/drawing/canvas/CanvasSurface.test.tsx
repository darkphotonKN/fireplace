import '../test/pointerEvents'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { installFakeCanvasContext, type FakeCanvasContext } from '../test/fakeCanvasContext'
import { installFakeResizeObserver, setPixelRatio } from '../test/fakeResizeObserver'
import type { Tool } from '../editor/editorState'
import { CanvasSurface } from './CanvasSurface'
import { toDrawing, type View } from './view'

describe('CanvasSurface', () => {
  let ctx: FakeCanvasContext
  let container: ReturnType<typeof installFakeResizeObserver>

  beforeEach(() => {
    ctx = installFakeCanvasContext()
    container = installFakeResizeObserver(800, 600)
    setPixelRatio(2)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    setPixelRatio(1)
  })

  it("should size the backing store to its container's size x devicePixelRatio and the layout to CSS pixels", () => {
    const { container: root } = render(<CanvasSurface paint={() => {}} />)
    const canvas = root.querySelector('canvas')!

    expect(canvas.width).toBe(1600)
    expect(canvas.height).toBe(1200)
    expect(canvas.style.width).toBe('800px')
    expect(canvas.style.height).toBe('600px')
  })

  it('should scale the context by devicePixelRatio and call paint with it and the CSS size', () => {
    const paint = vi.fn()
    render(<CanvasSurface paint={paint} />)

    expect(ctx.setTransform).toHaveBeenLastCalledWith(2, 0, 0, 2, 0, 0)
    expect(paint).toHaveBeenCalledWith(ctx, { width: 800, height: 600 })
  })

  it('should follow its container as it resizes, report the size and repaint', () => {
    const paint = vi.fn()
    const onResize = vi.fn()
    const { container: root } = render(<CanvasSurface paint={paint} onResize={onResize} />)
    const canvas = root.querySelector('canvas')!
    paint.mockClear()

    container.resize(1024, 768)

    expect(canvas.width).toBe(2048)
    expect(canvas.style.width).toBe('1024px')
    expect(canvas.style.height).toBe('768px')
    expect(onResize.mock.calls).toEqual([[{ width: 800, height: 600 }], [{ width: 1024, height: 768 }]])
    expect(paint).toHaveBeenCalledWith(ctx, { width: 1024, height: 768 })
  })

  it('should neither reallocate nor repaint when an observation finds the size unchanged', () => {
    const paint = vi.fn()
    render(<CanvasSurface paint={paint} />)
    paint.mockClear()

    container.resize(800, 600)

    expect(paint).not.toHaveBeenCalled()
  })

  it('should follow a change of devicePixelRatio, as from a zoom, with the box unchanged', () => {
    const queries: { media: string; listeners: Set<() => void> }[] = []
    vi.stubGlobal('matchMedia', (media: string) => {
      const query = { media, listeners: new Set<() => void>() }
      queries.push(query)
      return {
        addEventListener: (_: string, listener: () => void) => query.listeners.add(listener),
        removeEventListener: (_: string, listener: () => void) => query.listeners.delete(listener),
      }
    })
    const { container: root } = render(<CanvasSurface paint={() => {}} />)
    expect(queries.map((q) => q.media)).toEqual(['(resolution: 2dppx)'])

    setPixelRatio(3)
    for (const listener of [...queries[0].listeners]) listener()

    expect(root.querySelector('canvas')!.width).toBe(2400)
    expect(ctx.setTransform).toHaveBeenLastCalledWith(3, 0, 0, 3, 0, 0)
    // The old query is dropped for one matching the new ratio.
    expect(queries[0].listeners.size).toBe(0)
    expect(queries[1].media).toBe('(resolution: 3dppx)')
    expect(queries[1].listeners.size).toBe(1)
  })

  it('should stop observing its container after unmount', () => {
    const { unmount } = render(<CanvasSurface paint={() => {}} />)
    expect(container.observing).toBe(1)

    unmount()

    expect(container.observing).toBe(0)
  })

  it('should repaint a cleared, scaled, transparent context when paint changes, and not otherwise', () => {
    const first = vi.fn()
    const second = vi.fn()
    const { rerender } = render(<CanvasSurface paint={first} tool="select" />)
    first.mockClear()

    rerender(<CanvasSurface paint={first} tool="rectangle" />)
    expect(first).not.toHaveBeenCalled()

    rerender(<CanvasSurface paint={second} tool="rectangle" />)
    expect(second).toHaveBeenCalledWith(ctx, { width: 800, height: 600 })
    expect(ctx.clearRect).toHaveBeenLastCalledWith(0, 0, 800, 600)
    // No background of its own: the paint decides what is under the shapes.
    expect(ctx.fillRect).not.toHaveBeenCalled()
  })

  it('should take keyboard focus only when focusable', () => {
    const { container: root, rerender } = render(<CanvasSurface />)
    expect(root.querySelector('canvas')!.hasAttribute('tabindex')).toBe(false)

    rerender(<CanvasSurface focusable />)

    expect(root.querySelector('canvas')!.tabIndex).toBe(0)
  })
})

describe('CanvasSurface pointer input', () => {
  let setPointerCapture: ReturnType<typeof vi.fn>

  beforeEach(() => {
    installFakeCanvasContext()
    installFakeResizeObserver(800, 600)
    setPointerCapture = vi.fn()
    HTMLCanvasElement.prototype.setPointerCapture = setPointerCapture as unknown as (id: number) => void
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  function setup(tool: 'select' | 'rectangle' | 'pen') {
    const dispatch = vi.fn()
    const { container } = render(
      <CanvasSurface paint={() => {}} tool={tool} dispatch={dispatch} newId={() => 'id-1'} />,
    )
    return { canvas: container.querySelector('canvas')!, dispatch }
  }

  const primary = { pointerId: 1, button: 0, isPrimary: true }

  it('should capture the pointer and dispatch the full draw gesture under a shape tool', () => {
    const { canvas, dispatch } = setup('rectangle')

    fireEvent.pointerDown(canvas, { ...primary, clientX: 10, clientY: 20 })
    fireEvent.pointerMove(canvas, { ...primary, clientX: 30, clientY: 40 })
    fireEvent.pointerUp(canvas, { ...primary, clientX: 50, clientY: 60 })

    expect(setPointerCapture).toHaveBeenCalledWith(1)
    expect(dispatch.mock.calls.map((c) => c[0])).toEqual([
      { type: 'drawStart', point: { x: 10, y: 20 }, shift: false },
      { type: 'drawMove', point: { x: 30, y: 40 }, shift: false },
      { type: 'drawEnd', point: { x: 50, y: 60 }, shift: false, id: 'id-1' },
    ])
  })

  it('should dispatch only textPress at the press point under Text, with a text cursor and no capture', () => {
    const dispatch = vi.fn()
    const { container } = render(<CanvasSurface tool="text" dispatch={dispatch} />)
    const canvas = container.querySelector('canvas')!

    fireEvent.pointerDown(canvas, { ...primary, clientX: 10, clientY: 20 })
    fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 30, clientY: 40 })
    fireEvent.pointerUp(canvas, { ...primary, clientX: 50, clientY: 60 })

    expect(canvas.style.cursor).toBe('text')
    expect(setPointerCapture).not.toHaveBeenCalled()
    expect(dispatch.mock.calls.map((c) => c[0])).toEqual([{ type: 'textPress', point: { x: 10, y: 20 } }])
  })

  it('should only finish the open edit on a press while editing, under any tool', () => {
    for (const tool of ['text', 'select'] as const) {
      const dispatch = vi.fn()
      const onFinishEdit = vi.fn()
      const { container, unmount } = render(<CanvasSurface tool={tool} dispatch={dispatch} onFinishEdit={onFinishEdit} />)
      const canvas = container.querySelector('canvas')!

      fireEvent.pointerDown(canvas, { ...primary, clientX: 10, clientY: 20 })
      fireEvent.pointerUp(canvas, { ...primary, clientX: 10, clientY: 20 })

      expect(onFinishEdit).toHaveBeenCalledTimes(1)
      expect(dispatch).not.toHaveBeenCalled()
      unmount()
    }
  })

  it('should dispatch doubleClickAt at the point of a primary double-click under Select', () => {
    const { canvas, dispatch } = setup('select')

    fireEvent.doubleClick(canvas, { button: 0, clientX: 10, clientY: 20 })
    fireEvent.doubleClick(canvas, { button: 2, clientX: 10, clientY: 20 })

    expect(dispatch.mock.calls.map((c) => c[0])).toEqual([{ type: 'doubleClickAt', point: { x: 10, y: 20 } }])
  })

  it('should ignore a double-click under a drawing tool, under Text, or while editing', () => {
    const cases = [
      { tool: 'rectangle', onFinishEdit: undefined },
      { tool: 'text', onFinishEdit: undefined },
      { tool: 'select', onFinishEdit: vi.fn() },
    ] as const
    for (const { tool, onFinishEdit } of cases) {
      const dispatch = vi.fn()
      const { container, unmount } = render(<CanvasSurface tool={tool} dispatch={dispatch} onFinishEdit={onFinishEdit} />)

      fireEvent.doubleClick(container.querySelector('canvas')!, { button: 0, clientX: 10, clientY: 20 })

      expect(dispatch).not.toHaveBeenCalled()
      unmount()
    }
  })

  it('should keep a Text press, or a press while editing, from moving focus (so the overlay stays focused)', () => {
    const cases = [
      { tool: 'text', onFinishEdit: undefined },
      { tool: 'select', onFinishEdit: vi.fn() },
    ] as const
    for (const { tool, onFinishEdit } of cases) {
      const { container, unmount } = render(<CanvasSurface tool={tool} onFinishEdit={onFinishEdit} />)

      expect(fireEvent.mouseDown(container.querySelector('canvas')!)).toBe(false)
      unmount()
    }
  })

  it('should leave other presses their default, so a focused toolbar button loses focus', () => {
    const cases = ['select', 'rectangle'] as const
    for (const tool of cases) {
      const { container, unmount } = render(<CanvasSurface tool={tool} />)

      expect(fireEvent.mouseDown(container.querySelector('canvas')!)).toBe(true)
      unmount()
    }
  })

  it('should pass each pointer event shiftKey, so Shift held before the press applies at once', () => {
    const { canvas, dispatch } = setup('rectangle')

    fireEvent.pointerDown(canvas, { ...primary, clientX: 10, clientY: 20, shiftKey: true })
    fireEvent.pointerMove(canvas, { ...primary, clientX: 30, clientY: 40, shiftKey: true })
    fireEvent.pointerUp(canvas, { ...primary, clientX: 50, clientY: 60, shiftKey: true })

    expect(dispatch.mock.calls.map((c) => c[0].shift)).toEqual([true, true, true])
  })

  it('should dispatch setShift when Shift is pressed or released mid-draw', () => {
    const { canvas, dispatch } = setup('rectangle')
    fireEvent.pointerDown(canvas, { ...primary, clientX: 10, clientY: 20 })
    dispatch.mockClear()

    fireEvent.keyDown(window, { key: 'Shift', shiftKey: true })
    fireEvent.keyUp(window, { key: 'Shift', shiftKey: false })

    expect(dispatch.mock.calls.map((c) => c[0])).toEqual([
      { type: 'setShift', shift: true },
      { type: 'setShift', shift: false },
    ])
  })

  it('should ignore Shift and other keys with no draw in progress, and non-Shift keys during one', () => {
    const { canvas, dispatch } = setup('rectangle')

    fireEvent.keyDown(window, { key: 'Shift', shiftKey: true })
    fireEvent.keyUp(window, { key: 'Shift' })
    fireEvent.pointerDown(canvas, { ...primary, clientX: 10, clientY: 20 })
    fireEvent.pointerUp(canvas, { ...primary, clientX: 50, clientY: 60 })
    fireEvent.keyDown(window, { key: 'Shift', shiftKey: true })
    fireEvent.pointerDown(canvas, { ...primary, clientX: 10, clientY: 20 })
    dispatch.mockClear()
    fireEvent.keyDown(window, { key: 'a' })

    expect(dispatch).not.toHaveBeenCalled()
  })

  it('should stop listening for Shift after unmount', () => {
    const { canvas, dispatch } = setup('rectangle')
    fireEvent.pointerDown(canvas, { ...primary, clientX: 10, clientY: 20 })
    cleanup()
    dispatch.mockClear()

    fireEvent.keyDown(window, { key: 'Shift', shiftKey: true })

    expect(dispatch).not.toHaveBeenCalled()
  })

  it('should dispatch drawLost on pointercancel', () => {
    const { canvas, dispatch } = setup('rectangle')

    fireEvent.pointerDown(canvas, { ...primary, clientX: 10, clientY: 20 })
    fireEvent.pointerCancel(canvas, primary)

    expect(dispatch).toHaveBeenLastCalledWith({ type: 'drawLost', id: 'id-1' })
  })

  const ignoredPresses: { name: string; init: Record<string, unknown> }[] = [
    { name: 'the middle button', init: { ...primary, button: 1 } },
    { name: 'the secondary button', init: { ...primary, button: 2 } },
    { name: 'a non-primary pointer', init: { ...primary, pointerId: 2, isPrimary: false } },
  ]

  for (const tc of ignoredPresses) {
    it(`should not start a draw with ${tc.name}`, () => {
      const { canvas, dispatch } = setup('rectangle')

      fireEvent.pointerDown(canvas, tc.init)
      fireEvent.pointerUp(canvas, tc.init)

      expect(dispatch).not.toHaveBeenCalled()
      expect(setPointerCapture).not.toHaveBeenCalled()
    })
  }

  it('should ignore hover moves and releases with no draw in progress', () => {
    const { canvas, dispatch } = setup('rectangle')

    fireEvent.pointerMove(canvas, primary)
    fireEvent.pointerUp(canvas, primary)

    expect(dispatch).not.toHaveBeenCalled()
  })

  it('should capture the pointer under Select and dispatch select, move and end, drawing nothing', () => {
    const { canvas, dispatch } = setup('select')

    fireEvent.pointerDown(canvas, { ...primary, clientX: 15, clientY: 25 })
    fireEvent.pointerMove(canvas, { ...primary, clientX: 30, clientY: 40 })
    fireEvent.pointerUp(canvas, { ...primary, clientX: 35, clientY: 45 })

    expect(setPointerCapture).toHaveBeenCalledWith(1)
    expect(dispatch.mock.calls.map((c) => c[0])).toEqual([
      { type: 'pressAt', shift: false, point: { x: 15, y: 25 } },
      { type: 'moveUpdate', point: { x: 30, y: 40 }, shift: false },
      { type: 'moveEnd', shift: false, point: { x: 35, y: 45 } },
    ])
    expect(canvas.style.cursor).toBe('default')
  })

  it('should pass the press event shiftKey to pressAt under Select', () => {
    const { canvas, dispatch } = setup('select')

    fireEvent.pointerDown(canvas, { ...primary, clientX: 15, clientY: 25, shiftKey: true })

    expect(dispatch).toHaveBeenCalledWith({ type: 'pressAt', shift: true, point: { x: 15, y: 25 } })
  })

  it('should pass the release event shiftKey to moveEnd under Select, so a Shift Marquee adds', () => {
    const { canvas, dispatch } = setup('select')

    fireEvent.pointerDown(canvas, { ...primary, clientX: 15, clientY: 25 })
    fireEvent.pointerUp(canvas, { ...primary, clientX: 95, clientY: 85, shiftKey: true })

    expect(dispatch).toHaveBeenLastCalledWith({
      type: 'moveEnd', shift: true, point: { x: 95, y: 85 },
    })
  })

  it('should dispatch moveCancel on pointercancel under Select, and nothing after it', () => {
    const { canvas, dispatch } = setup('select')
    fireEvent.pointerDown(canvas, { ...primary, clientX: 15, clientY: 25 })

    fireEvent.pointerCancel(canvas, primary)
    fireEvent.pointerUp(canvas, primary)

    expect(dispatch).toHaveBeenLastCalledWith({ type: 'moveCancel' })
  })

  it('should ignore moves from a pointer that does not own the move', () => {
    const { canvas, dispatch } = setup('select')
    fireEvent.pointerDown(canvas, { ...primary, clientX: 15, clientY: 25 })
    dispatch.mockClear()

    fireEvent.pointerMove(canvas, { ...primary, pointerId: 2, isPrimary: false })
    fireEvent.pointerUp(canvas, { ...primary, pointerId: 2, isPrimary: false })

    expect(dispatch).not.toHaveBeenCalled()
  })

  it('should not dispatch setShift during a move', () => {
    const { canvas, dispatch } = setup('select')
    fireEvent.pointerDown(canvas, { ...primary, clientX: 15, clientY: 25 })
    dispatch.mockClear()

    fireEvent.keyDown(window, { key: 'Shift', shiftKey: true })

    expect(dispatch).not.toHaveBeenCalled()
  })

  for (const tc of ignoredPresses) {
    it(`should not select with ${tc.name} under Select`, () => {
      const { canvas, dispatch } = setup('select')

      fireEvent.pointerDown(canvas, tc.init)

      expect(dispatch).not.toHaveBeenCalled()
    })
  }

  describe('a lost release', () => {
    const mouse = { ...primary, pointerType: 'mouse' }
    const tools: { tool: 'select' | 'rectangle'; cancel: string }[] = [
      { tool: 'rectangle', cancel: 'drawLost' },
      { tool: 'select', cancel: 'moveCancel' },
    ]

    for (const tc of tools) {
      it(`should treat lostpointercapture of the owning pointer as ${tc.cancel}, then ignore hover`, () => {
        const { canvas, dispatch } = setup(tc.tool)
        fireEvent.pointerDown(canvas, { ...mouse, buttons: 1, clientX: 15, clientY: 25 })
        dispatch.mockClear()

        fireEvent.lostPointerCapture(canvas, mouse)
        fireEvent.pointerMove(canvas, { ...mouse, buttons: 0, clientX: 30, clientY: 40 })
        fireEvent.keyDown(window, { key: 'Shift', shiftKey: true })
        fireEvent.pointerUp(canvas, { ...mouse, clientX: 30, clientY: 40 })

        expect(dispatch.mock.calls.map((c) => c[0])).toEqual([tc.cancel === 'drawLost' ? { type: tc.cancel, id: 'id-1' } : { type: tc.cancel }])
      })

      it(`should treat a buttonless move of the owning mouse as ${tc.cancel}`, () => {
        const { canvas, dispatch } = setup(tc.tool)
        fireEvent.pointerDown(canvas, { ...mouse, buttons: 1, clientX: 15, clientY: 25 })
        dispatch.mockClear()

        fireEvent.pointerMove(canvas, { ...mouse, buttons: 0, clientX: 30, clientY: 40 })
        fireEvent.pointerMove(canvas, { ...mouse, buttons: 0, clientX: 35, clientY: 45 })
        fireEvent.keyDown(window, { key: 'Shift', shiftKey: true })

        expect(dispatch.mock.calls.map((c) => c[0])).toEqual([tc.cancel === 'drawLost' ? { type: tc.cancel, id: 'id-1' } : { type: tc.cancel }])
      })

      it(`should ignore the lostpointercapture that follows a normal release under ${tc.tool}`, () => {
        const { canvas, dispatch } = setup(tc.tool)
        fireEvent.pointerDown(canvas, { ...mouse, buttons: 1, clientX: 15, clientY: 25 })
        fireEvent.pointerMove(canvas, { ...mouse, buttons: 1, clientX: 60, clientY: 80 })
        fireEvent.pointerUp(canvas, { ...mouse, clientX: 60, clientY: 80 })
        dispatch.mockClear()

        fireEvent.lostPointerCapture(canvas, mouse)

        expect(dispatch).not.toHaveBeenCalled()
      })

      it(`should ignore lostpointercapture of a pointer that does not own the gesture under ${tc.tool}`, () => {
        const { canvas, dispatch } = setup(tc.tool)
        fireEvent.pointerDown(canvas, { ...mouse, buttons: 1, clientX: 15, clientY: 25 })
        dispatch.mockClear()

        fireEvent.lostPointerCapture(canvas, { ...mouse, pointerId: 2, isPrimary: false })

        expect(dispatch).not.toHaveBeenCalled()
      })
    }

    it('should end a draw whose release never arrived as a lost one when the next press starts a draw', () => {
      const { canvas, dispatch } = setup('rectangle')
      fireEvent.pointerDown(canvas, { ...mouse, buttons: 1, clientX: 15, clientY: 25 })

      fireEvent.pointerDown(canvas, { ...mouse, buttons: 1, clientX: 60, clientY: 80 })
      fireEvent.pointerDown(canvas, { ...mouse, pointerId: 2, isPrimary: false, buttons: 1, clientX: 90, clientY: 90 })

      expect(dispatch.mock.calls.map((c) => c[0])).toEqual([
        { type: 'drawStart', point: { x: 15, y: 25 }, shift: false },
        { type: 'drawLost', id: 'id-1' },
        { type: 'drawStart', point: { x: 60, y: 80 }, shift: false },
      ])
    })

    // isPrimary is per kind of pointer: a palm's touch is a primary press while the pen still draws.
    it('should keep a live Pen stroke drawing through a touch press and its moves, making no touch stroke', () => {
      const { canvas, dispatch } = setup('pen')
      const pencil = { ...primary, pointerType: 'pen' }
      const palm = { pointerId: 2, button: 0, isPrimary: true, pointerType: 'touch' }
      fireEvent.pointerDown(canvas, { ...pencil, buttons: 1, clientX: 10, clientY: 20 })

      fireEvent.pointerDown(canvas, { ...palm, buttons: 1, clientX: 90, clientY: 90 })
      fireEvent.pointerMove(canvas, { ...palm, buttons: 1, clientX: 95, clientY: 95 })
      fireEvent.pointerMove(canvas, { ...pencil, buttons: 1, clientX: 30, clientY: 40 })
      fireEvent.pointerCancel(canvas, palm)
      fireEvent.pointerMove(canvas, { ...pencil, buttons: 1, clientX: 40, clientY: 50 })
      fireEvent.pointerUp(canvas, { ...pencil, buttons: 0, clientX: 40, clientY: 50 })

      expect(dispatch.mock.calls.map((c) => c[0])).toEqual([
        { type: 'drawStart', point: { x: 10, y: 20 }, shift: false },
        { type: 'drawMove', point: { x: 30, y: 40 }, shift: false },
        { type: 'drawMove', point: { x: 40, y: 50 }, shift: false },
        { type: 'drawEnd', point: { x: 40, y: 50 }, shift: false, id: 'id-1' },
      ])
    })

    it('should keep drafting on a move that still reports the button held', () => {
      const { canvas, dispatch } = setup('rectangle')
      fireEvent.pointerDown(canvas, { ...mouse, buttons: 1, clientX: 15, clientY: 25 })

      fireEvent.pointerMove(canvas, { ...mouse, buttons: 1, clientX: 30, clientY: 40 })

      expect(dispatch).toHaveBeenLastCalledWith({ type: 'drawMove', point: { x: 30, y: 40 }, shift: false })
    })

    // Only a hovering pointer (mouse, pen) can report no button mid-gesture; touch moves only in contact.
    const touch = { ...primary, pointerType: 'touch' }
    const touchMoves: { tool: 'select' | 'rectangle'; move: string }[] = [
      { tool: 'rectangle', move: 'drawMove' },
      { tool: 'select', move: 'moveUpdate' },
    ]
    for (const tc of touchMoves) {
      it(`should not cancel on a buttonless touch move of the owning pointer under ${tc.tool}`, () => {
        const { canvas, dispatch } = setup(tc.tool)
        fireEvent.pointerDown(canvas, { ...touch, buttons: 1, clientX: 15, clientY: 25 })
        dispatch.mockClear()

        fireEvent.pointerMove(canvas, { ...touch, buttons: 0, clientX: 30, clientY: 40 })

        expect(dispatch.mock.calls.map((c) => c[0].type)).toEqual([tc.move])
      })
    }
  })

  it('should show a crosshair under a shape tool', () => {
    const { canvas } = setup('rectangle')

    expect(canvas.style.cursor).toBe('crosshair')
  })
})

describe('CanvasSurface view', () => {
  beforeEach(() => {
    installFakeCanvasContext()
    installFakeResizeObserver(800, 600)
    HTMLCanvasElement.prototype.setPointerCapture = () => {}
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  const primary = { pointerId: 1, button: 0, isPrimary: true, pointerType: 'mouse' }
  // Drawing (-100, 50) at the canvas's top-left, at 200%: screen (300, 200) is drawing (50, 150).
  const view: View = { x: -100, y: 50, zoom: 2 }

  /**
   * A surface showing `view`; `onViewChange` applies each update to `views`, as a state setter would.
   * `show` renders another view, `hold` Space held or released for a pan.
   */
  function setup(
    tool: Tool,
    { start = view, wheel = true, onFinishEdit }: { start?: View; wheel?: boolean; onFinishEdit?: () => void } = {},
  ) {
    const dispatch = vi.fn()
    const views: View[] = [start]
    const onViewChange = vi.fn((update: (was: View) => View) => void views.push(update(views[views.length - 1])))
    const cursorAt = vi.fn(() => null)
    const props = { tool, dispatch, cursorAt, onFinishEdit, newId: () => 'id-1', onViewChange: wheel ? onViewChange : undefined }
    let shown = { view: start, panKeyHeld: false }
    const { container, rerender } = render(<CanvasSurface {...props} {...shown} />)
    const update = (next: Partial<typeof shown>) => {
      shown = { ...shown, ...next }
      rerender(<CanvasSurface {...props} {...shown} />)
    }
    const show = (next: View) => update({ view: next })
    const hold = (panKeyHeld: boolean) => update({ panKeyHeld })
    return { canvas: container.querySelector('canvas')!, dispatch, views, onViewChange, cursorAt, show, hold }
  }

  it('should turn every pointer point into drawing space before dispatching it, the hover cursor’s too', () => {
    const select = setup('select')
    fireEvent.pointerDown(select.canvas, { ...primary, buttons: 1, clientX: 300, clientY: 200 })
    fireEvent.pointerMove(select.canvas, { ...primary, buttons: 1, clientX: 310, clientY: 220 })
    fireEvent.pointerUp(select.canvas, { ...primary, clientX: 320, clientY: 240 })
    fireEvent.doubleClick(select.canvas, { button: 0, clientX: 0, clientY: 0 })
    fireEvent.pointerMove(select.canvas, { ...primary, buttons: 0, clientX: 2, clientY: 4 })
    cleanup()
    const draw = setup('rectangle')
    fireEvent.pointerDown(draw.canvas, { ...primary, buttons: 1, clientX: 300, clientY: 200 })
    fireEvent.pointerUp(draw.canvas, { ...primary, clientX: 0, clientY: 0 })
    cleanup()
    const text = setup('text')
    fireEvent.pointerDown(text.canvas, { ...primary, clientX: 300, clientY: 200 })

    expect(select.dispatch.mock.calls.map(([action]) => action.point)).toEqual([
      { x: 50, y: 150 },
      { x: 55, y: 160 },
      { x: 60, y: 170 },
      { x: -100, y: 50 },
    ])
    expect(select.cursorAt).toHaveBeenLastCalledWith({ x: -99, y: 52 })
    expect(draw.dispatch.mock.calls.map(([action]) => action.point)).toEqual([{ x: 50, y: 150 }, { x: -100, y: 50 }])
    expect(text.dispatch).toHaveBeenCalledWith({ type: 'textPress', point: { x: 50, y: 150 } })
  })

  describe('Pen (FS-KP5R3 R184, R187)', () => {
    /** A move to screen (`clientX`, `clientY`) whose browser coalesced these screen positions into it. */
    const coalescedMove = (clientX: number, clientY: number, positions: { clientX: number; clientY: number }[] | null) => {
      const event = new PointerEvent('pointermove', { ...primary, buttons: 1, clientX, clientY, bubbles: true })
      if (positions) Object.defineProperty(event, 'getCoalescedEvents', { value: () => positions })
      return event
    }

    it('should show a crosshair', () => {
      expect(setup('pen').canvas.style.cursor).toBe('crosshair')
    })

    it("should pass every coalesced position of a move, in order and in drawing space, ending at the move's own", () => {
      const { canvas, dispatch } = setup('pen')
      fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 300, clientY: 200 })

      fireEvent(canvas, coalescedMove(320, 240, [{ clientX: 304, clientY: 202 }, { clientX: 310, clientY: 220 }, { clientX: 320, clientY: 240 }]))
      fireEvent(canvas, coalescedMove(330, 250, null))

      expect(dispatch.mock.calls.slice(1).map(([action]) => action)).toEqual([
        { type: 'drawMove', point: { x: 60, y: 170 }, points: [{ x: 52, y: 151 }, { x: 55, y: 160 }, { x: 60, y: 170 }], shift: false },
        { type: 'drawMove', point: { x: 65, y: 175 }, shift: false },
      ])
    })
  })

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['⌘', { metaKey: true }],
  ])('should zoom about the pointer on a %s+wheel, keeping the drawing point under it, and keep it from the page', (_, keys) => {
    const { canvas, views } = setup('select')

    const notPrevented = fireEvent.wheel(canvas, { ...keys, deltaY: -100, clientX: 300, clientY: 200 })

    expect(notPrevented).toBe(false)
    const zoomed = views[1]
    expect(zoomed.zoom).toBeCloseTo(2.2, 2)
    const under = toDrawing(zoomed, { x: 300, y: 200 })
    expect(under.x).toBeCloseTo(50)
    expect(under.y).toBeCloseTo(150)
  })

  it('should pan on a plain wheel, sideways with Shift, lines at 16 px, never scrolling the page', () => {
    const { canvas, views } = setup('select')

    const plain = fireEvent.wheel(canvas, { deltaX: 10, deltaY: 40, clientX: 5, clientY: 5 })
    fireEvent.wheel(canvas, { deltaY: 40, shiftKey: true })
    fireEvent.wheel(canvas, { deltaY: 3, deltaMode: 1 })

    expect(plain).toBe(false)
    // At 200% a screen px is half a drawing px.
    expect(views.slice(1)).toEqual([
      { x: -95, y: 70, zoom: 2 },
      { x: -75, y: 70, zoom: 2 },
      { x: -75, y: 94, zoom: 2 },
    ])
  })

  it('should leave the wheel and a pinch to the page when it may not change the view, as the read-only viewer', () => {
    const { canvas } = setup('select', { wheel: false })

    expect(fireEvent.wheel(canvas, { deltaY: 40, ctrlKey: true })).toBe(true)
    expect(gesture(canvas, 'gesturestart', { scale: 1, clientX: 300, clientY: 200 })).toBe(true)
    expect(gesture(canvas, 'gesturechange', { scale: 2, clientX: 300, clientY: 200 })).toBe(true)
    // A middle press keeps its default (autoscroll) and drags nothing.
    expect(fireEvent.mouseDown(canvas, { button: 1 })).toBe(true)
    fireEvent.pointerDown(canvas, { ...middle, buttons: 4, clientX: 300, clientY: 200 })
    fireEvent.pointerMove(canvas, { ...middle, buttons: 4, clientX: 320, clientY: 200 })
    expect(canvas.style.cursor).toBe('default')
    // Nor does it handle the right button: the browser's menu still opens.
    expect(fireEvent.mouseDown(canvas, { button: 2 })).toBe(true)
    expect(fireEvent.contextMenu(canvas, { button: 2 })).toBe(true)
  })

  const middle = { pointerId: 1, button: 1, isPrimary: true, pointerType: 'mouse' }

  it('should pan with a middle-button drag, the drawing following the pointer under a grabbing cursor, and dispatch nothing', () => {
    const { canvas, dispatch, views, show } = setup('rectangle')

    const notPrevented = fireEvent.mouseDown(canvas, { button: 1 })
    fireEvent.pointerDown(canvas, { ...middle, buttons: 4, clientX: 300, clientY: 200 })
    fireEvent.pointerMove(canvas, { ...middle, buttons: 4, clientX: 320, clientY: 240 })
    show(views[views.length - 1])
    const dragging = canvas.style.cursor
    fireEvent.pointerMove(canvas, { ...middle, buttons: 4, clientX: 330, clientY: 240 })
    fireEvent.pointerUp(canvas, { ...middle, buttons: 0, clientX: 330, clientY: 240 })
    fireEvent.pointerMove(canvas, { ...middle, buttons: 0, clientX: 400, clientY: 400 })

    // No autoscroll, and focus stays where it is.
    expect(notPrevented).toBe(false)
    // At 200% a screen px is half a drawing px; the view moves against the pointer.
    expect(views.slice(1)).toEqual([
      { x: -110, y: 30, zoom: 2 },
      { x: -115, y: 30, zoom: 2 },
    ])
    expect(dragging).toBe('grabbing')
    expect(canvas.style.cursor).toBe('crosshair')
    expect(dispatch).not.toHaveBeenCalled()
  })

  it('should pan with a primary drag while Space is held, grab then grabbing, and stop when Space is released mid-pan', () => {
    const { canvas, dispatch, views, hold } = setup('select')

    hold(true)
    const held = canvas.style.cursor
    fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 300, clientY: 200 })
    const dragging = canvas.style.cursor
    fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 310, clientY: 200 })
    hold(false)
    fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 400, clientY: 300 })
    fireEvent.pointerUp(canvas, { ...primary, buttons: 0, clientX: 400, clientY: 300 })
    // Space held through a double-click: both presses pan, and nothing opens.
    hold(true)
    fireEvent.doubleClick(canvas, { button: 0, clientX: 300, clientY: 200 })

    expect([held, dragging]).toEqual(['grab', 'grabbing'])
    expect(views.slice(1)).toEqual([{ x: -105, y: 50, zoom: 2 }])
    expect(dispatch).not.toHaveBeenCalled()
  })

  const right = { pointerId: 1, button: 2, isPrimary: true, pointerType: 'mouse' }

  describe('a right-button drag', () => {
    it.each(['select', 'rectangle', 'line', 'arrow', 'text', 'pen'] as const)(
      'should pan under %s as a middle drag does, under a grabbing cursor, and dispatch nothing',
      (tool) => {
        const { canvas, dispatch, views, show } = setup(tool)

        const notPrevented = fireEvent.mouseDown(canvas, { button: 2 })
        fireEvent.pointerDown(canvas, { ...right, buttons: 2, clientX: 300, clientY: 200 })
        fireEvent.pointerMove(canvas, { ...right, buttons: 2, clientX: 320, clientY: 240 })
        show(views[views.length - 1])
        const dragging = canvas.style.cursor
        fireEvent.pointerUp(canvas, { ...right, buttons: 0, clientX: 320, clientY: 240 })
        fireEvent.pointerMove(canvas, { ...right, button: -1, buttons: 0, clientX: 400, clientY: 400 })

        expect(notPrevented).toBe(false)
        expect(views.slice(1)).toEqual([{ x: -110, y: 30, zoom: 2 }])
        expect(dragging).toBe('grabbing')
        expect(dispatch).not.toHaveBeenCalled()
      },
    )

    it('should keep panning a right-drag pressed with Space held once Space is released: Space ends only its own pan', () => {
      const { canvas, dispatch, views, hold } = setup('rectangle')

      hold(true)
      fireEvent.pointerDown(canvas, { ...right, buttons: 2, clientX: 300, clientY: 200 })
      hold(false)
      fireEvent.pointerMove(canvas, { ...right, buttons: 2, clientX: 320, clientY: 240 })

      expect(views.slice(1)).toEqual([{ x: -110, y: 30, zoom: 2 }])
      expect(canvas.style.cursor).toBe('grabbing')
      expect(dispatch).not.toHaveBeenCalled()
    })

    it('should end a pan whose release was lost when its pointer presses again with its button up, taking that press afresh', () => {
      const { canvas, dispatch, views } = setup('rectangle')
      fireEvent.pointerDown(canvas, { ...right, buttons: 2, clientX: 300, clientY: 200 })
      fireEvent.pointerMove(canvas, { ...right, buttons: 2, clientX: 310, clientY: 200 })

      // The right release never arrived; the same mouse now presses the left alone.
      fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 300, clientY: 200 })
      fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 320, clientY: 220 })

      expect(views.slice(1)).toEqual([{ x: -105, y: 50, zoom: 2 }])
      expect(dispatch.mock.calls.map(([action]) => action.type)).toEqual(['drawStart', 'drawMove'])
      expect(canvas.style.cursor).toBe('crosshair')
    })

    it('should end a draw whose release was lost when its pointer presses the right button alone, and pan', () => {
      const { canvas, dispatch, views } = setup('pen')
      fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 300, clientY: 200 })

      // The left release never arrived; the same mouse now presses the right alone.
      fireEvent.pointerDown(canvas, { ...right, buttons: 2, clientX: 300, clientY: 200 })
      fireEvent.pointerMove(canvas, { ...right, buttons: 2, clientX: 320, clientY: 240 })

      expect(dispatch.mock.calls.map(([action]) => action.type)).toEqual(['drawStart', 'drawLost'])
      expect(views.slice(1)).toEqual([{ x: -110, y: 30, zoom: 2 }])
    })

    it('should do nothing on a press without movement, and open no context menu, nor from the menu key', () => {
      const { canvas, dispatch, views } = setup('rectangle')

      fireEvent.mouseDown(canvas, { button: 2 })
      fireEvent.pointerDown(canvas, { ...right, buttons: 2, clientX: 300, clientY: 200 })
      fireEvent.pointerUp(canvas, { ...right, buttons: 0, clientX: 300, clientY: 200 })
      const onRelease = fireEvent.contextMenu(canvas, { button: 2, clientX: 300, clientY: 200 })
      const fromKey = fireEvent.contextMenu(canvas, { button: 0 })

      expect([onRelease, fromKey]).toEqual([false, false])
      expect(views).toHaveLength(1)
      expect(dispatch).not.toHaveBeenCalled()
      expect(canvas.style.cursor).toBe('crosshair')
    })
  })

  it.each([
    ['middle', { ...middle, buttons: 4 }],
    ['right', { ...right, buttons: 2 }],
  ])('should pan on a %s press while an edit is open, leaving the edit open and focused', (_, button) => {
    const onFinishEdit = vi.fn()
    const { canvas, views } = setup('select', { onFinishEdit })

    // Its mousedown default prevented, focus stays in the editor.
    const notPrevented = fireEvent.mouseDown(canvas, { button: button.button })
    fireEvent.pointerDown(canvas, { ...button, clientX: 300, clientY: 200 })
    fireEvent.pointerMove(canvas, { ...button, clientX: 290, clientY: 200 })

    expect(notPrevented).toBe(false)
    expect(onFinishEdit).not.toHaveBeenCalled()
    expect(views.slice(1)).toEqual([{ x: -95, y: 50, zoom: 2 }])
  })

  describe('one button at a time', () => {
    it('should ignore a left press mid right-drag, the pan following the pointer until the right is released', () => {
      const { canvas, dispatch, views } = setup('rectangle')

      fireEvent.pointerDown(canvas, { ...right, buttons: 2, clientX: 300, clientY: 200 })
      // A chorded press arrives as a move; a press reported as a pointerdown is ignored too.
      fireEvent.pointerMove(canvas, { ...right, button: 0, buttons: 3, clientX: 310, clientY: 200 })
      fireEvent.pointerDown(canvas, { ...primary, buttons: 3, clientX: 310, clientY: 200 })
      fireEvent.pointerMove(canvas, { ...right, button: -1, buttons: 3, clientX: 320, clientY: 200 })
      fireEvent.pointerMove(canvas, { ...right, button: 0, buttons: 2, clientX: 330, clientY: 200 })
      fireEvent.pointerUp(canvas, { ...right, buttons: 0, clientX: 330, clientY: 200 })
      fireEvent.pointerMove(canvas, { ...right, button: -1, buttons: 0, clientX: 400, clientY: 200 })

      expect(views.slice(1)).toEqual([
        { x: -105, y: 50, zoom: 2 },
        { x: -110, y: 50, zoom: 2 },
        { x: -115, y: 50, zoom: 2 },
      ])
      expect(dispatch).not.toHaveBeenCalled()
      expect(canvas.style.cursor).toBe('crosshair')
    })

    it.each([
      ['a draw', 'rectangle', 'drawMove', { type: 'drawEnd', point: { x: 60, y: 160 }, shift: false, id: 'id-1' }],
      ['a Select gesture (move, resize or Marquee)', 'select', 'moveUpdate', { type: 'moveEnd', point: { x: 60, y: 160 }, shift: false }],
    ] as const)(
      'should ignore a right press during %s, ending it where the left is released with the right still held',
      (_, tool, follow, end) => {
        const { canvas, dispatch, views } = setup(tool)

        fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 300, clientY: 200 })
        const notPrevented = fireEvent.mouseDown(canvas, { button: 2 })
        fireEvent.pointerMove(canvas, { ...primary, button: 2, buttons: 3, clientX: 310, clientY: 200 })
        const menu = fireEvent.contextMenu(canvas, { button: 2, clientX: 310, clientY: 200 })
        fireEvent.pointerMove(canvas, { ...primary, button: 0, buttons: 2, clientX: 320, clientY: 220 })
        fireEvent.pointerMove(canvas, { ...primary, button: -1, buttons: 2, clientX: 400, clientY: 300 })
        fireEvent.pointerUp(canvas, { ...primary, button: 2, buttons: 0, clientX: 400, clientY: 300 })

        expect([notPrevented, menu]).toEqual([false, false])
        expect(views).toHaveLength(1)
        expect(dispatch.mock.calls.map(([action]) => action.type).slice(1)).toEqual([follow, end.type])
        expect(dispatch).toHaveBeenLastCalledWith(end)
      },
    )
  })

  /** Safari's trackpad pinch: a non-standard event, its `scale` relative to the gesture's start. */
  function gesture(canvas: HTMLCanvasElement, type: string, init: { scale?: number; clientX?: number; clientY?: number }) {
    return canvas.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), init))
  }

  it('should zoom on a Safari pinch about its point, by its scale since it began, stopping at 400%, and keep it from the page', () => {
    const { canvas, views } = setup('select')
    const at = { clientX: 300, clientY: 200 }

    const prevented = [
      gesture(canvas, 'gesturestart', { scale: 1, ...at }),
      gesture(canvas, 'gesturechange', { scale: 1.5, ...at }),
      gesture(canvas, 'gesturechange', { scale: 3, ...at }),
      // An event without a scale, wherever one may arise, leaves the view alone.
      gesture(canvas, 'gesturechange', at),
      gesture(canvas, 'gestureend', { scale: 3, ...at }),
    ].map((notPrevented) => !notPrevented)

    expect(prevented).toEqual([true, true, true, true, true])
    expect(views.slice(1).map((v) => v.zoom)).toEqual([3, 4])
    for (const zoomed of views.slice(1)) {
      const under = toDrawing(zoomed, { x: 300, y: 200 })
      expect(under.x).toBeCloseTo(50)
      expect(under.y).toBeCloseTo(150)
    }
  })

  it('should zoom a Safari pinch that carries no point about the last pointer over the canvas, else its centre', () => {
    const { canvas, views, show } = setup('select', { start: { x: 0, y: 0, zoom: 1 } })
    const pinch = (scale: number) => {
      gesture(canvas, 'gesturestart', { scale: 1 })
      gesture(canvas, 'gesturechange', { scale })
      gesture(canvas, 'gestureend', { scale })
      show(views[views.length - 1])
    }

    // No pointer seen yet: about the canvas's centre (it is 800 x 600).
    pinch(2)
    fireEvent.pointerMove(canvas, { ...primary, buttons: 0, clientX: 100, clientY: 50 })
    pinch(2)
    // Once the pointer has left, the centre again.
    fireEvent.pointerLeave(canvas, { ...primary, clientX: 900, clientY: 50 })
    pinch(0.5)

    expect(views.slice(1)).toEqual([
      { x: 200, y: 150, zoom: 2 },
      { x: 225, y: 162.5, zoom: 4 },
      { x: 125, y: 87.5, zoom: 2 },
    ])
  })

  it('should zoom a pinch once though Safari also reports it as a Ctrl+wheel, and zoom on that wheel again after it', () => {
    const { canvas, views } = setup('select')
    const at = { clientX: 300, clientY: 200 }

    gesture(canvas, 'gesturestart', { scale: 1, ...at })
    gesture(canvas, 'gesturechange', { scale: 1.5, ...at })
    const duringPinch = fireEvent.wheel(canvas, { ctrlKey: true, deltaY: -10, ...at })
    gesture(canvas, 'gestureend', { scale: 1.5, ...at })
    fireEvent.wheel(canvas, { ctrlKey: true, deltaY: -100, ...at })

    expect(duringPinch).toBe(false)
    expect(views.slice(1).map((v) => v.zoom.toFixed(2))).toEqual(['3.00', '3.30'])
  })

  it('should carry a gesture on with the view: a pan mid-move re-dispatches the pointer where it now is in drawing space', () => {
    const { canvas, dispatch, views, show } = setup('select')
    fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 300, clientY: 200 })
    fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 310, clientY: 200, shiftKey: true })
    dispatch.mockClear()

    fireEvent.wheel(canvas, { deltaY: 40, clientX: 310, clientY: 200 })
    show(views[1])

    expect(dispatch.mock.calls.map(([action]) => action)).toEqual([{ type: 'moveUpdate', point: { x: 55, y: 170 }, shift: true }])
  })

  it('should carry a draw on with the view: a pan mid-draw re-dispatches the pointer where it now is in drawing space', () => {
    const { canvas, dispatch, views, show } = setup('rectangle')
    fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 300, clientY: 200 })
    fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 310, clientY: 200, shiftKey: true })
    dispatch.mockClear()

    fireEvent.wheel(canvas, { deltaY: 40, clientX: 310, clientY: 200 })
    show(views[1])

    expect(dispatch.mock.calls.map(([action]) => action)).toEqual([{ type: 'drawMove', point: { x: 55, y: 170 }, shift: true }])
  })

  it.each([
    ['draw', 'rectangle', 'drawMove'],
    ['move', 'select', 'moveUpdate'],
  ] as const)('should carry the live Shift into a %s re-dispatched on a view change, though the pointer never moved', (_, tool, type) => {
    const { canvas, dispatch, views, show } = setup(tool)
    fireEvent.pointerDown(canvas, { ...primary, buttons: 1, clientX: 300, clientY: 200 })
    fireEvent.pointerMove(canvas, { ...primary, buttons: 1, clientX: 310, clientY: 200 })

    fireEvent.keyDown(window, { key: 'Shift', shiftKey: true })
    fireEvent.wheel(canvas, { deltaY: 40, shiftKey: true, clientX: 310, clientY: 200 })
    show(views[1])
    fireEvent.keyUp(window, { key: 'Shift', shiftKey: false })
    fireEvent.wheel(canvas, { deltaY: 40, clientX: 310, clientY: 200 })
    show(views[2])

    const redispatched = dispatch.mock.calls.map(([action]) => action).filter((action) => action.type === type).slice(-2)
    expect(redispatched.map((action) => action.shift)).toEqual([true, false])
  })

  it('should not dispatch on a view change with no gesture under way', () => {
    const { dispatch, show } = setup('rectangle')

    show({ x: 0, y: 0, zoom: 3 })

    expect(dispatch).not.toHaveBeenCalled()
  })
})
