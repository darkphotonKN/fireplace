import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StrictMode } from 'react'
import { act, renderHook } from '@testing-library/react'
import { mockMatchMedia } from '@/test/motion'
import { useFinishHint } from './useFinishHint'

describe('useFinishHint (FS-KP5R3 R147–R151)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    window.localStorage.clear()
    mockMatchMedia({ reducedMotion: false })
  })

  afterEach(() => {
    vi.useRealTimers()
    window.localStorage.clear()
  })

  const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))

  describe('on open', () => {
    it("should show on an account's first edit, write its record at once, fade at 2.5 s and be gone at 3 s", () => {
      const { result } = renderHook(() => useFinishHint('u1'))

      expect(result.current.phase).toBe('shown')
      expect(window.localStorage.getItem('drawingFinishHintSeen:u1')).not.toBeNull()
      advance(2499)
      expect(result.current.phase).toBe('shown')
      advance(1)
      expect(result.current.phase).toBe('fading')
      advance(500)
      expect(result.current.phase).toBeNull()
    })

    it('should be gone at 2.5 s with no fade under reduced motion', () => {
      mockMatchMedia({ reducedMotion: true })
      const { result } = renderHook(() => useFinishHint('u1'))

      advance(2500)
      expect(result.current.phase).toBeNull()
    })

    it('should not show once the account has a record, and each account has its own', () => {
      renderHook(() => useFinishHint('u1')).unmount()

      expect(renderHook(() => useFinishHint('u1')).result.current.phase).toBeNull()
      expect(renderHook(() => useFinishHint('u2')).result.current.phase).toBe('shown')
    })

    it('should keep one shared record when no user is known', () => {
      renderHook(() => useFinishHint(undefined)).unmount()

      expect(window.localStorage.getItem('drawingFinishHintSeen')).not.toBeNull()
      expect(renderHook(() => useFinishHint(undefined)).result.current.phase).toBeNull()
    })

    it.each(['getItem', 'setItem'] as const)('should not show when storage throws on %s', (method) => {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error('blocked')
      })

      expect(renderHook(() => useFinishHint('u1')).result.current.phase).toBeNull()
    })

    it('should never render it, not even for one commit, when the record can be read but not written', () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota')
      })
      const phases: (string | null)[] = []
      renderHook(() => {
        const hint = useFinishHint('u1')
        phases.push(hint.phase)
        return hint
      })

      expect(phases).not.toContain('shown')
    })

    it("should show on an account's first edit under StrictMode's double render", () => {
      const { result } = renderHook(() => useFinishHint('u1'), { wrapper: StrictMode })

      expect(result.current.phase).toBe('shown')
      expect(window.localStorage.getItem('drawingFinishHintSeen:u1')).not.toBeNull()
    })
  })

  describe('when stuck (R150)', () => {
    const key = { key: 'Enter', code: 'Enter', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false, keyCode: 13, repeat: false }
    const enter = key
    const cmdS = { ...key, key: 's', code: 'KeyS', keyCode: 83, metaKey: true }
    const letter = { ...key, key: 'a', code: 'KeyA', keyCode: 65 }

    /** An account that has seen the hint, its edit open with the hint gone. */
    function seen() {
      window.localStorage.setItem('drawingFinishHintSeen:u1', '1')
      return renderHook(() => useFinishHint('u1')).result
    }

    function press(result: ReturnType<typeof seen>, ...keys: (typeof key)[]) {
      for (const k of keys) act(() => result.current.keyDown(k))
    }

    it('should show again at three plain Enters in a row, and not when anything else came between', () => {
      const result = seen()
      press(result, enter, letter, enter, enter)
      expect(result.current.phase).toBeNull()

      press(result, enter)
      expect(result.current.phase).toBe('shown')
    })

    it('should count a held Enter once', () => {
      const result = seen()
      press(result, enter, { ...enter, repeat: true }, { ...enter, repeat: true })

      expect(result.current.phase).toBeNull()
    })

    it('should start the Enters again on a paste, a cut or a composition', () => {
      const result = seen()
      press(result, enter, enter)
      act(() => result.current.interrupted())
      press(result, enter)

      expect(result.current.phase).toBeNull()
    })

    it('should not start the Enters again on the new line each Enter types', () => {
      const result = seen()
      for (let i = 0; i < 3; i++) {
        press(result, enter)
        act(() => result.current.changed())
      }

      expect(result.current.phase).toBe('shown')
    })

    it('should show again at the second combination that left the text unchanged, once it is known to have', () => {
      const result = seen()
      press(result, cmdS)
      advance(0)
      press(result, cmdS)
      expect(result.current.phase).toBeNull()

      advance(0)
      expect(result.current.phase).toBe('shown')
    })

    it('should not count a combination that changed the text, as Option typing a character does', () => {
      const result = seen()
      press(result, cmdS)
      advance(0)
      press(result, { ...key, key: 'ß', code: 'KeyS', altKey: true })
      act(() => result.current.changed())
      advance(0)

      expect(result.current.phase).toBeNull()
    })

    it('should restart the 2.5 s when a trigger fires while showing, and count from zero after it', () => {
      const result = seen()
      press(result, enter, enter, enter)
      advance(2000)
      press(result, cmdS)
      advance(0)
      press(result, cmdS)
      advance(0)

      advance(2499)
      expect(result.current.phase).toBe('shown')
      advance(501)
      expect(result.current.phase).toBeNull()

      // One more combination and two more Enters are not enough.
      press(result, cmdS)
      advance(0)
      press(result, enter, enter)
      expect(result.current.phase).toBeNull()
    })

    it('should still show when stuck with storage blocked', () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked')
      })
      const { result } = renderHook(() => useFinishHint('u1'))
      press(result, enter, enter, enter)

      expect(result.current.phase).toBe('shown')
    })
  })
})
