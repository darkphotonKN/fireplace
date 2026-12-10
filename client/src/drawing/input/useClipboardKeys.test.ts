import { describe, expect, it, vi } from 'vitest'
import { fireEvent, renderHook } from '@testing-library/react'
import { initialEditorState } from '../editor/editorState'
import type { BoxShape } from '../model/shape'
import { DEFAULT_STYLE } from '../model/style'
import { fakeClipboard } from '../test/fakeClipboard'
import { useClipboardKeys } from './useClipboardKeys'

describe('useClipboardKeys cut', () => {
  const a: BoxShape = { id: 'a', type: 'rectangle', x: 10, y: 10, width: 100, height: 50, ...DEFAULT_STYLE }
  const canvas = () => ({ width: 800, height: 600 })

  function renderWithSelection(ids: string[]) {
    const state = { ...initialEditorState([a]), selectedIds: new Set(ids) }
    const dispatch = vi.fn()
    const clipboard = fakeClipboard()
    renderHook(() => useClipboardKeys(state, dispatch, clipboard, canvas, true))
    return { dispatch, clipboard }
  }

  it('should clear an all-stale Selection as delete does, leaving the Clipboard alone, prevented', () => {
    const { dispatch, clipboard } = renderWithSelection(['gone', 'also-gone'])

    const prevented = !fireEvent.keyDown(document.body, { key: 'x', ctrlKey: true })

    expect(prevented).toBe(true)
    expect(clipboard.store).not.toHaveBeenCalled()
    expect(dispatch).toHaveBeenCalledTimes(1)
    expect(dispatch).toHaveBeenCalledWith({ type: 'deleteShapes', ids: new Set(['gone', 'also-gone']) })
  })

  it('should store only the live shapes of a mixed Selection, then delete it in one action', () => {
    const { dispatch, clipboard } = renderWithSelection(['gone', 'a'])

    fireEvent.keyDown(document.body, { key: 'x', metaKey: true })

    expect(clipboard.store).toHaveBeenCalledWith([a])
    expect(dispatch).toHaveBeenCalledTimes(1)
    expect(dispatch).toHaveBeenCalledWith({ type: 'deleteShapes', ids: new Set(['gone', 'a']) })
  })
})

describe('useClipboardKeys duplicate', () => {
  const a: BoxShape = { id: 'a', type: 'rectangle', x: 10, y: 10, width: 100, height: 50, ...DEFAULT_STYLE }
  const canvas = () => ({ width: 800, height: 600 })

  function renderWithSelection(ids: string[]) {
    const state = { ...initialEditorState([a]), selectedIds: new Set(ids) }
    const dispatch = vi.fn()
    const clipboard = fakeClipboard()
    renderHook(() => useClipboardKeys(state, dispatch, clipboard, canvas, true))
    return { dispatch, clipboard }
  }

  it('should dispatch nothing for an all-stale Selection, prevented, the Clipboard untouched', () => {
    const { dispatch, clipboard } = renderWithSelection(['gone', 'also-gone'])

    const prevented = !fireEvent.keyDown(document.body, { key: 'd', ctrlKey: true })

    expect(prevented).toBe(true)
    expect(dispatch).not.toHaveBeenCalled()
    expect(clipboard.store).not.toHaveBeenCalled()
    expect(clipboard.nextPaste).not.toHaveBeenCalled()
  })

  it('should mint one id per live selected shape and pass the canvas extent, in one action', () => {
    const { dispatch, clipboard } = renderWithSelection(['gone', 'a'])

    fireEvent.keyDown(document.body, { key: 'd', metaKey: true })

    expect(dispatch).toHaveBeenCalledTimes(1)
    expect(dispatch).toHaveBeenCalledWith({ type: 'duplicate', ids: [expect.any(String)], canvas: { width: 800, height: 600 } })
    expect(clipboard.store).not.toHaveBeenCalled()
    expect(clipboard.nextPaste).not.toHaveBeenCalled()
  })
})

describe('useClipboardKeys disabled (FS-KP5R3 R3)', () => {
  const a: BoxShape = { id: 'a', type: 'rectangle', x: 10, y: 10, width: 100, height: 50, ...DEFAULT_STYLE }
  const canvas = () => ({ width: 800, height: 600 })

  it.each(['c', 'x', 'v', 'd'])('should leave Ctrl+%s to the page while the editor is not the active surface', (key) => {
    const state = { ...initialEditorState([a]), selectedIds: new Set(['a']) }
    const dispatch = vi.fn()
    const clipboard = fakeClipboard()
    clipboard.store([a])
    clipboard.store.mockClear()
    renderHook(() => useClipboardKeys(state, dispatch, clipboard, canvas, false))

    const prevented = !fireEvent.keyDown(document.body, { key, ctrlKey: true })

    expect(prevented).toBe(false)
    expect(dispatch).not.toHaveBeenCalled()
    expect(clipboard.store).not.toHaveBeenCalled()
    expect(clipboard.nextPaste).not.toHaveBeenCalled()
  })
})
