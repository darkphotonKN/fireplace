import { editOpen, gestureInProgress, type EditorAction, type EditorState } from '../editor/editorState'
import { canRedo, canUndo } from '../editor/history'
import { eventTargetKind } from './deleteKey'
import { classifyUndoRedoKey } from './undoRedoKey'
import { useDocumentKeyDown } from './useDocumentKeyDown'

type UndoRedoAction = Extract<EditorAction, { type: 'undo' | 'redo' }>

/** The editor state an undo or redo press reads. */
export type UndoRedoKeyState = Pick<EditorState, 'history' | 'editing' | 'labelEdit' | 'draft' | 'move' | 'marquee' | 'resize'>

/**
 * Ctrl/Cmd+Z undoes the last change; Ctrl/Cmd+Shift+Z and Ctrl+Y redo it, never inside a text
 * input or an open edit. Listens only while `enabled` (FS-KP5R3 R3).
 */
export function useUndoRedoKey(state: UndoRedoKeyState, dispatch: (action: UndoRedoAction) => void, enabled: boolean): void {
  useDocumentKeyDown(enabled, (event) => {
    const outcome = classifyUndoRedoKey({
      key: event.key,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      shiftKey: event.shiftKey,
      targetKind: eventTargetKind(event.target, document.activeElement),
      editOpen: editOpen(state),
      gestureInProgress: gestureInProgress(state),
      canUndo: canUndo(state.history),
      canRedo: canRedo(state.history),
    })
    if (outcome === 'ignore') return
    event.preventDefault()
    if (outcome !== 'suppress') dispatch({ type: outcome })
  })
}
