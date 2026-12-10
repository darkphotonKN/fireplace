import { editOpen, gestureInProgress, type EditorAction, type EditorState } from '../editor/editorState'
import { classifyEnterKey, focusKind } from './enterKey'
import { useDocumentKeyDown } from './useDocumentKeyDown'

type EnterAction = Extract<EditorAction, { type: 'editSelected' }>

/** The editor state an Enter press reads. */
export type EnterKeyState = Pick<EditorState, 'selectedIds' | 'draft' | 'move' | 'marquee' | 'resize' | 'editing' | 'labelEdit'>

/**
 * Enter opens the editor on the one selected shape, never inside a text input or a control.
 * Listens only while `enabled` (FS-KP5R3 R3).
 */
export function useEnterKey(state: EnterKeyState, dispatch: (action: EnterAction) => void, enabled: boolean): void {
  useDocumentKeyDown(enabled, (event) => {
    const outcome = classifyEnterKey({
      key: event.key,
      shiftKey: event.shiftKey,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      composing: event.isComposing || event.keyCode === 229,
      focus: focusKind(event.target, document.activeElement),
      gestureInProgress: gestureInProgress(state),
      editOpen: editOpen(state),
      selectedCount: state.selectedIds.size,
    })
    if (outcome === 'ignore') return
    // So no newline reaches the editor this opens and focuses.
    event.preventDefault()
    dispatch({ type: 'editSelected' })
  })
}
