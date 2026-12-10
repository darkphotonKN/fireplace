import { useEffect, useLayoutEffect, useRef } from 'react'

/**
 * Listens for keydown on `document` while `enabled`, handing each event to the latest `onKeyDown`.
 * The editor's key hooks all listen here, so a page that hosts the editor beside other inputs
 * (a plan page's checklist) switches every editor shortcut off by passing `enabled: false` while
 * the editor is not the active surface (FS-KP5R3 R3). Disabled, no listener exists, so nothing is
 * read and no key is prevented. The listener is removed on unmount.
 */
export function useDocumentKeyDown(enabled: boolean, onKeyDown: (event: KeyboardEvent) => void): void {
  // Registered once per enable; it calls the latest handler through this ref, so the handler
  // always sees the current editor state without re-registering on every render.
  const handlerRef = useRef(onKeyDown)
  useLayoutEffect(() => {
    handlerRef.current = onKeyDown
  })

  useEffect(() => {
    if (!enabled) return
    const listener = (event: KeyboardEvent) => handlerRef.current(event)
    document.addEventListener('keydown', listener)
    return () => document.removeEventListener('keydown', listener)
  }, [enabled])
}
