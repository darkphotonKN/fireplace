import { useCallback, useEffect, useRef, useState } from 'react'
import { countStuck, NOT_STUCK, stuckPress, type StuckKey, type StuckPress } from './finishKey'

/** How long a showing stays fully visible, and how long it then fades (FS-KP5R3 R148). */
const FINISH_HINT_SHOWN_MS = 2500
const FINISH_HINT_FADE_MS = 500

/** The hint fully visible, fading out, or gone (`null`). */
export type FinishHintPhase = 'shown' | 'fading' | null

export interface FinishHintState {
  phase: FinishHintPhase
  /** Every keydown the editor's textarea sees, before anything else handles it. Never prevents or stops it. */
  keyDown: (key: StuckKey) => void
  /** Every change to the text. */
  changed: () => void
  /** A paste, a cut or a composition starting: the plain Enters start again. */
  interrupted: () => void
}

/** The browser's record that an account has seen the hint (R149); one shared key when no user is known. */
function recordKey(userId: string | undefined): string {
  return userId ? `drawingFinishHintSeen:${userId}` : 'drawingFinishHintSeen'
}

function unseen(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === null
  } catch {
    return false
  }
}

function remember(key: string): boolean {
  try {
    window.localStorage.setItem(key, '1')
    return true
  } catch {
    return false
  }
}

function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true
}

/**
 * When an open text or Label editor shows its finish hint (FS-KP5R3 R148–R151): on the account's
 * first edit in this browser, remembered at once, and again whenever the user seems stuck (three
 * plain Enters in a row, or two ⌘, Ctrl or Alt combinations that left the text unchanged). Each
 * showing is fully visible for 2.5 s, then fades for 0.5 s (none under reduced motion). One hook per
 * edit: its counts start at zero with each editor that mounts. Storage that can't be read or
 * written means no showing on open.
 */
export function useFinishHint(userId?: string): FinishHintState {
  // Decided once, before the first render, so a record that can't be written never shows the hint
  // even for one commit. React keeps an initializer's first result (StrictMode's second call is
  // discarded), so the write here can't turn the first edit's showing into none.
  const [opened] = useState(() => {
    const key = recordKey(userId)
    return unseen(key) && remember(key)
  })
  const [phase, setPhase] = useState<FinishHintPhase>(opened ? 'shown' : null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const count = useRef(NOT_STUCK)
  // A combination waiting to learn whether it changed the text.
  const combo = useRef<ReturnType<typeof setTimeout> | null>(null)

  const show = useCallback(() => {
    timers.current.forEach(clearTimeout)
    setPhase('shown')
    const fades = !reducedMotion()
    timers.current = [setTimeout(() => setPhase(fades ? 'fading' : null), FINISH_HINT_SHOWN_MS)]
    if (fades) timers.current.push(setTimeout(() => setPhase(null), FINISH_HINT_SHOWN_MS + FINISH_HINT_FADE_MS))
  }, [])

  const counted = useCallback(
    (press: StuckPress) => {
      const next = countStuck(count.current, press)
      count.current = next.count
      if (next.stuck) show()
    },
    [show],
  )

  // The pending combination, if any, counted as `press`.
  const settle = useCallback(
    (press: StuckPress) => {
      if (combo.current === null) return
      clearTimeout(combo.current)
      combo.current = null
      counted(press)
    },
    [counted],
  )

  // The first edit's showing starts its 2.5 s once mounted.
  useEffect(() => {
    if (opened) show()
  }, [opened, show])

  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout)
      if (combo.current !== null) clearTimeout(combo.current)
    },
    [],
  )

  const keyDown = useCallback(
    (key: StuckKey) => {
      settle('combo')
      const press = stuckPress(key)
      if (press !== 'combo') return counted(press)
      // The text is unchanged after the key if no change arrives before the next task.
      combo.current = setTimeout(() => settle('combo'), 0)
    },
    [counted, settle],
  )

  const changed = useCallback(() => settle('other'), [settle])
  const interrupted = useCallback(() => counted('other'), [counted])

  return { phase, keyDown, changed, interrupted }
}
