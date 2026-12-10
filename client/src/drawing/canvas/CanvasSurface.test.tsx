import '../test/pointerEvents'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { installFakeCanvasContext, type FakeCanvasContext } from '../test/fakeCanvasContext'
import { installFakeResizeObserver, setPixelRatio } from '../test/fakeResizeObserver'
import { CanvasSurface } from './CanvasSurface'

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
  let container: ReturnType<typeof installFakeResizeObserver>

  beforeEach(() => {
    installFakeCanvasContext()
    container = installFakeResizeObserver(800, 600)
    setPointerCapture = vi.fn()
    HTMLCanvasElement.prototype.setPointerCapture = setPointerCapture as unknown as (id: number) => void
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  function setup(tool: 'select' | 'rectangle') {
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

  it('should dispatch drawCancel on pointercancel', () => {
    const { canvas, dispatch } = setup('rectangle')

    fireEvent.pointerDown(canvas, { ...primary, clientX: 10, clientY: 20 })
    fireEvent.pointerCancel(canvas, primary)

    expect(dispatch).toHaveBeenLastCalledWith({ type: 'drawCancel' })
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
      { type: 'moveUpdate', point: { x: 30, y: 40 }, canvas: { width: 800, height: 600 }, shift: false },
      { type: 'moveEnd', shift: false, point: { x: 35, y: 45 }, canvas: { width: 800, height: 600 } },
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
      type: 'moveEnd', shift: true, point: { x: 95, y: 85 }, canvas: { width: 800, height: 600 },
    })
  })

  it('should pass the canvas size current at each pointer-move, as its container resizes', () => {
    const { canvas, dispatch } = setup('select')
    fireEvent.pointerDown(canvas, { ...primary, clientX: 15, clientY: 25 })

    container.resize(300, 200)
    fireEvent.pointerMove(canvas, { ...primary, clientX: 30, clientY: 40 })

    expect(dispatch).toHaveBeenLastCalledWith({
      type: 'moveUpdate',
      point: { x: 30, y: 40 },
      canvas: { width: 300, height: 200 },
      shift: false,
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
      { tool: 'rectangle', cancel: 'drawCancel' },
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

        expect(dispatch.mock.calls.map((c) => c[0])).toEqual([{ type: tc.cancel }])
      })

      it(`should treat a buttonless move of the owning mouse as ${tc.cancel}`, () => {
        const { canvas, dispatch } = setup(tc.tool)
        fireEvent.pointerDown(canvas, { ...mouse, buttons: 1, clientX: 15, clientY: 25 })
        dispatch.mockClear()

        fireEvent.pointerMove(canvas, { ...mouse, buttons: 0, clientX: 30, clientY: 40 })
        fireEvent.pointerMove(canvas, { ...mouse, buttons: 0, clientX: 35, clientY: 45 })
        fireEvent.keyDown(window, { key: 'Shift', shiftKey: true })

        expect(dispatch.mock.calls.map((c) => c[0])).toEqual([{ type: tc.cancel }])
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
