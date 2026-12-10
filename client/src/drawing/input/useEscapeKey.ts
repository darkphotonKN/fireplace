import { gestureInProgress, type EditorAction, type EditorState } from '../editor/editorState'
import { eventTargetKind } from './deleteKey'
import { classifyEscapeKey } from './escapeKey'
import { useDocumentKeyDown } from './useDocumentKeyDown'

type EscapeAction = Extract<EditorAction, { type: 'clearSelection' }>

/** The editor state an Escape press reads. */
export type EscapeKeyState = Pick<EditorState, 'selectedIds' | 'draft' | 'move' | 'marquee' | 'resize'>

/**
 * Escape clears the Selection, never inside a text input. Listens only while `enabled`
 * (FS-KP5R3 R3).
 */
export function useEscapeKey(state: EscapeKeyState, dispatch: (action: EscapeAction) => void, enabled: boolean): void {
  useDocumentKeyDown(enabled, (event) => {
    const outcome = classifyEscapeKey({
      key: event.key,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      targetKind: eventTargetKind(event.target, document.activeElement),
      gestureInProgress: gestureInProgress(state),
      selectedIds: state.selectedIds,
    })
    if (outcome === 'ignore') return
    event.preventDefault()
    if (outcome === 'clearSelection') dispatch({ type: 'clearSelection' })
  })
}
