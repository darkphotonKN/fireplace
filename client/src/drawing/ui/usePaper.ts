import { useCallback, useLayoutEffect, useMemo, useState } from 'react'
import { paperOf, type Theme } from '../canvas/papers'

export interface PaperChoice {
  /** The shown theme, which the papers on offer and the record follow. */
  theme: Theme
  /** The chosen paper's id in the shown theme: Warm unless one is remembered or picked. */
  paper: string
  /** Applies a paper at once and remembers it for this account and theme. */
  pick: (id: string) => void
}

/** The browser's record of an account's paper in a theme (R159); one shared key per theme when no user is known. */
function recordKey(theme: Theme, userId: string | undefined): string {
  return userId ? `drawingPaper:${theme}:${userId}` : `drawingPaper:${theme}`
}

function readRecord(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeRecord(key: string, id: string): void {
  try {
    window.localStorage.setItem(key, id)
  } catch {
    // Not remembered: the pick still applies in the open editor (R160).
  }
}

const shownTheme = (root: HTMLElement): Theme => (root.classList.contains('dark') ? 'dark' : 'light')

/**
 * The paper the editor paints on (FS-KP5R3 R159, R160): a per-account browser preference, one per
 * theme, never part of the drawing. It follows the shown theme (the `.dark` class the toggle sets on
 * `<html>`, as `useFireLook` reads it), reading that theme's record as it is shown. A record that is
 * missing, unknown, from the other theme or unreadable means Warm. A pick applies at once and is
 * written at once; one that can't be written lasts until the editor closes. Other tabs aren't
 * followed live.
 */
export function usePaper(userId?: string): PaperChoice {
  const [theme, setTheme] = useState<Theme>(() =>
    typeof document === 'undefined' ? 'light' : shownTheme(document.documentElement),
  )
  useLayoutEffect(() => {
    const root = document.documentElement
    const read = () => setTheme(shownTheme(root))
    read()
    const observer = new MutationObserver(read)
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])

  const key = recordKey(theme, userId)
  const remembered = useMemo(() => paperOf(theme, readRecord(key)), [theme, key])
  // This editor's picks by record key, so one that couldn't be written still shows.
  const [picked, setPicked] = useState<Readonly<Record<string, string>>>({})

  const pick = useCallback(
    (id: string) => {
      setPicked((current) => ({ ...current, [key]: id }))
      writeRecord(key, id)
    },
    [key],
  )

  return { theme, paper: picked[key] ?? remembered, pick }
}
