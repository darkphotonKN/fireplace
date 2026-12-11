import { useEffect, useState } from 'react'
import { gestureInProgress, type EditorState } from '../editor/editorState'
import { eventTargetKind } from './deleteKey'
import { classifySpaceKey } from './spaceKey'
import { useDocumentKeyDown } from './useDocumentKeyDown'

/** The editor state a Space press reads. */
export type SpaceKeyState = Pick<EditorState, 'draft' | 'move' | 'marquee' | 'resize'>

/**
 * Whether Space is held for a pan (FS-KP5R3 R80, R81): pressed while the editor has the keys
 * (`enabled`, R3), outside a text input and with no gesture under way, and not yet released. A
 * handled Space is prevented, so the page never scrolls; mid-gesture it does nothing else, and its
 * key repeat holds the pan once the gesture ends. It never changes the tool.
 */
export function useSpaceKey(state: SpaceKeyState, enabled: boolean): boolean {
  const [held, setHeld] = useState(false)

  useDocumentKeyDown(enabled, (event) => {
    const outcome = classifySpaceKey({
      key: event.key,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      targetKind: eventTargetKind(event.target, document.activeElement),
      gestureInProgress: gestureInProgress(state),
    })
    if (outcome === 'ignore') return
    event.preventDefault()
    if (outcome === 'pan') setHeld(true)
  })

  // Released wherever focus went by then; a window losing focus never hears the release, so that
  // lets go too.
  useEffect(() => {
    if (!held) return
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== ' ') return
      // So a focused button doesn't take the release as a click.
      event.preventDefault()
      setHeld(false)
    }
    const onBlur = () => setHeld(false)
    document.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      document.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [held])

  return enabled && held
}
