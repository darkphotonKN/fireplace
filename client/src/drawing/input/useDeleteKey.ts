import { gestureInProgress, type EditorAction, type EditorState } from '../editor/editorState'
import { classifyDeleteKey, eventTargetKind } from './deleteKey'
import { useDocumentKeyDown } from './useDocumentKeyDown'

type DeleteAction = Extract<EditorAction, { type: 'deleteShapes' | 'clearSelection' }>

/** The editor state a delete-key press reads. */
export type DeleteKeyState = Pick<EditorState, 'shapes' | 'selectedIds' | 'draft' | 'move' | 'marquee' | 'resize'>

/**
 * Delete/Backspace removes every selected shape, never inside a text input. Listens only while
 * `enabled` (FS-KP5R3 R3).
 */
export function useDeleteKey(state: DeleteKeyState, dispatch: (action: DeleteAction) => void, enabled: boolean): void {
  useDocumentKeyDown(enabled, (event) => {
    const { shapes, selectedIds } = state
    const outcome = classifyDeleteKey({
      key: event.key,
      shiftKey: event.shiftKey,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      targetKind: eventTargetKind(event.target, document.activeElement),
      gestureInProgress: gestureInProgress(state),
      selectedIds,
      shapeIds: new Set(shapes.map((shape) => shape.id)),
    })
    if (outcome === 'ignore') return
    event.preventDefault()
    if (outcome === 'clearSelection') dispatch({ type: 'clearSelection' })
    else if (outcome !== 'suppress') dispatch({ type: 'deleteShapes', ids: outcome.delete })
  })
}
