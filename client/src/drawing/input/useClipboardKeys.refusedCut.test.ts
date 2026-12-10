import { describe, expect, it, vi } from 'vitest'
import { fireEvent, renderHook } from '@testing-library/react'
import { initialEditorState } from '../editor/editorState'
import type { BoxShape } from '../model/shape'
import { DEFAULT_STYLE } from '../model/style'
import { fakeClipboard } from '../test/fakeClipboard'
import { useClipboardKeys } from './useClipboardKeys'

// The classifier is forced to say "cut" in a state the reducer refuses a delete in, so this pins the
// hook's own guard rather than the classifier's: a cut that would not delete must not store either.
vi.mock('./clipboardKeys', () => ({ classifyClipboardKey: () => 'cut' }))

describe('useClipboardKeys cut the reducer would refuse', () => {
  const a: BoxShape = { id: 'a', type: 'rectangle', x: 10, y: 10, width: 100, height: 50, ...DEFAULT_STYLE }
  const canvas = () => ({ width: 800, height: 600 })

  it('should neither store nor dispatch while a gesture is in progress', () => {
    const state = {
      ...initialEditorState([a]),
      selectedIds: new Set(['a']),
      marquee: { press: { x: 0, y: 0 }, current: { x: 5, y: 5 }, shift: false, dragged: true },
    }
    const dispatch = vi.fn()
    const clipboard = fakeClipboard()
    renderHook(() => useClipboardKeys(state, dispatch, clipboard, canvas, true))

    fireEvent.keyDown(document.body, { key: 'x', ctrlKey: true })

    expect(clipboard.store).not.toHaveBeenCalled()
    expect(dispatch).not.toHaveBeenCalled()
  })
})
