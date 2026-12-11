import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { usePaper } from './usePaper'

describe('usePaper (FS-KP5R3 R159, R160)', () => {
  beforeEach(() => window.localStorage.clear())

  afterEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
    document.documentElement.classList.remove('dark')
  })

  it('should open on Warm in the shown theme with no record', () => {
    const { result } = renderHook(() => usePaper('u1'))

    expect(result.current).toMatchObject({ theme: 'light', paper: 'warm' })
  })

  it("should apply a pick at once and write its id under the theme's key for the account", () => {
    const { result } = renderHook(() => usePaper('u1'))

    act(() => result.current.pick('snow'))

    expect(result.current.paper).toBe('snow')
    expect(window.localStorage.getItem('drawingPaper:light:u1')).toBe('snow')
    act(() => result.current.pick('warm'))
    expect(window.localStorage.getItem('drawingPaper:light:u1')).toBe('warm')
  })

  it('should follow the shown theme, each with its own record, without a remount', async () => {
    document.documentElement.classList.add('dark')
    const { result } = renderHook(() => usePaper('u1'))
    act(() => result.current.pick('midnight'))

    await act(async () => document.documentElement.classList.remove('dark'))
    expect(result.current).toMatchObject({ theme: 'light', paper: 'warm' })

    await act(async () => document.documentElement.classList.add('dark'))
    expect(result.current).toMatchObject({ theme: 'dark', paper: 'midnight' })
    expect(window.localStorage.getItem('drawingPaper:dark:u1')).toBe('midnight')
    expect(window.localStorage.getItem('drawingPaper:light:u1')).toBeNull()
  })

  it('should open on a remembered pick, keep one shared record per theme with no user, and start another account on Warm', () => {
    const { result } = renderHook(() => usePaper(undefined))
    act(() => result.current.pick('ivory'))

    expect(window.localStorage.getItem('drawingPaper:light')).toBe('ivory')
    expect(renderHook(() => usePaper(undefined)).result.current.paper).toBe('ivory')
    expect(renderHook(() => usePaper('u2')).result.current.paper).toBe('warm')
  })

  it.each(['slate', 'nonsense'])('should read a light record of %s as Warm', (record) => {
    window.localStorage.setItem('drawingPaper:light:u1', record)

    expect(renderHook(() => usePaper('u1')).result.current.paper).toBe('warm')
  })

  it('should read Warm when storage throws on read, and still apply a pick', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const { result } = renderHook(() => usePaper('u1'))
    expect(result.current.paper).toBe('warm')

    act(() => result.current.pick('mist'))

    expect(result.current.paper).toBe('mist')
  })

  it('should keep a pick it cannot write for the open editor only', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    const { result, unmount } = renderHook(() => usePaper('u1'))

    act(() => result.current.pick('stone'))
    expect(result.current.paper).toBe('stone')
    unmount()

    expect(renderHook(() => usePaper('u1')).result.current.paper).toBe('warm')
  })
})
