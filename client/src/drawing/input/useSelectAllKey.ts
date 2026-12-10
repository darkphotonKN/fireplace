import { gestureInProgress, type EditorAction, type EditorState } from '../editor/editorState'
import { eventTargetKind } from './deleteKey'
import { classifySelectAllKey } from './selectAllKey'
import { useDocumentKeyDown } from './useDocumentKeyDown'

type SelectAllAction = Extract<EditorAction, { type: 'selectAll' }>

/** The editor state a Ctrl/Cmd+A press reads. */
export type SelectAllKeyState = Pick<EditorState, 'shapes' | 'draft' | 'move' | 'marquee' | 'resize'>

/**
 * Ctrl/Cmd+A selects every shape, never inside a text input. Listens only while `enabled`
 * (FS-KP5R3 R3).
 */
export function useSelectAllKey(state: SelectAllKeyState, dispatch: (action: SelectAllAction) => void, enabled: boolean): void {
  useDocumentKeyDown(enabled, (event) => {
    const outcome = classifySelectAllKey({
      key: event.key,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      targetKind: eventTargetKind(event.target, document.activeElement),
      gestureInProgress: gestureInProgress(state),
      shapeCount: state.shapes.length,
    })
    if (outcome === 'ignore') return
    event.preventDefault()
    if (outcome === 'selectAll') dispatch({ type: 'selectAll' })
  })
}
