import './test/pointerEvents'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DrawingEditor } from './DrawingEditor'
import { DEFAULT_STYLE } from './model/style'
import type { BoxShape, Drawing } from './model/shape'
import { installFakeCanvasContext, type FakeCanvasContext } from './test/fakeCanvasContext'
import { installFakeResizeObserver } from './test/fakeResizeObserver'

const primary = { pointerId: 1, button: 0, isPrimary: true, pointerType: 'mouse' }

const box: BoxShape = { id: 'b', type: 'rectangle', x: 300, y: 300, width: 80, height: 40, ...DEFAULT_STYLE }

describe('DrawingEditor', () => {
  let ctx: FakeCanvasContext

  beforeEach(() => {
    ctx = installFakeCanvasContext()
    installFakeResizeObserver(800, 600)
    HTMLCanvasElement.prototype.setPointerCapture = () => {}
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  function renderEditor(initial: Drawing = [], props: { readOnly?: boolean } = {}) {
    const onChange = vi.fn<(next: Drawing) => void>()
    render(
      <>
        <input aria-label="Outer" />
        <div style={{ position: 'relative', width: 800, height: 600 }}>
          <DrawingEditor initial={initial} onChange={onChange} {...props} />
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
    expect(ctx.strokeRect).toHaveBeenCalledWith(300, 300, 80, 40)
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
    fireEvent.keyDown(label, { key: 'Enter' })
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

  describe('shortcuts', () => {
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

      expect(onChange).not.toHaveBeenCalled()
    })
  })

  it('should paste inside the canvas as it is sized now, from the clipboard copy filled', () => {
    const { canvas, last } = renderEditor([{ ...box, x: 700, y: 540 }])
    act(() => canvas.focus())
    fireEvent.keyDown(canvas, { key: 'a', ctrlKey: true })
    fireEvent.keyDown(canvas, { key: 'c', ctrlKey: true })

    fireEvent.keyDown(canvas, { key: 'v', ctrlKey: true })

    const pasted = last()![1] as BoxShape
    expect(pasted.x + pasted.width).toBeLessThanOrEqual(800)
    expect(pasted.y + pasted.height).toBeLessThanOrEqual(600)
  })

  describe('read-only', () => {
    it('should show the drawing with no tools, no style panel, and nothing a press or key changes', () => {
      const { onChange, canvas } = renderEditor([box], { readOnly: true })

      expect(screen.queryByRole('toolbar')).toBeNull()
      expect(ctx.strokeRect).toHaveBeenCalledWith(300, 300, 80, 40)
      drag(canvas, [310, 310], [400, 400])
      fireEvent.doubleClick(canvas, { button: 0, clientX: 310, clientY: 310 })
      act(() => canvas.focus())
      fireEvent.keyDown(canvas, { key: 'Delete' })

      expect(onChange).not.toHaveBeenCalled()
      expect(screen.queryByRole('textbox', { name: 'Label' })).toBeNull()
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
