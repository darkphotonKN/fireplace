import { describe, expect, it, vi } from 'vitest'
import { fireEvent, renderHook } from '@testing-library/react'
import { useDocumentKeyDown } from './useDocumentKeyDown'

describe('useDocumentKeyDown', () => {
  it('should hand every document keydown to the latest handler while enabled', () => {
    const first = vi.fn()
    const second = vi.fn()
    const { rerender } = renderHook(({ handler }) => useDocumentKeyDown(true, handler), { initialProps: { handler: first } })

    fireEvent.keyDown(document.body, { key: 'Delete' })
    rerender({ handler: second })
    fireEvent.keyDown(document.body, { key: 'Escape' })

    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
    expect(second.mock.calls[0][0].key).toBe('Escape')
  })

  it('should not listen while disabled, so the page keeps every key (FS-KP5R3 R3)', () => {
    const handler = vi.fn((event: KeyboardEvent) => event.preventDefault())
    renderHook(() => useDocumentKeyDown(false, handler))

    const prevented = !fireEvent.keyDown(document.body, { key: 'Backspace' })

    expect(handler).not.toHaveBeenCalled()
    expect(prevented).toBe(false)
  })

  it('should start and stop listening as enabled flips, and stop on unmount', () => {
    const handler = vi.fn()
    const { rerender, unmount } = renderHook(({ enabled }) => useDocumentKeyDown(enabled, handler), {
      initialProps: { enabled: false },
    })

    fireEvent.keyDown(document.body, { key: 'a' })
    rerender({ enabled: true })
    fireEvent.keyDown(document.body, { key: 'b' })
    rerender({ enabled: false })
    fireEvent.keyDown(document.body, { key: 'c' })
    rerender({ enabled: true })
    unmount()
    fireEvent.keyDown(document.body, { key: 'd' })

    expect(handler.mock.calls.map(([event]) => event.key)).toEqual(['b'])
  })
})
