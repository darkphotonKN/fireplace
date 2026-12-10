import type { Clipboard } from '../clipboard/clipboard'
import { canDeleteShapes, editOpen, gestureInProgress, type EditorAction, type EditorState } from '../editor/editorState'
import type { CanvasExtent } from '../model/geometry'
import { copiedShapes } from '../model/paste'
import { classifyClipboardKey } from './clipboardKeys'
import { eventTargetKind } from './deleteKey'
import { useDocumentKeyDown } from './useDocumentKeyDown'

type ClipboardAction = Extract<EditorAction, { type: 'paste' | 'deleteShapes' | 'duplicate' }>

/** The editor state a copy, cut, paste or duplicate press reads. */
export type ClipboardKeyState = Pick<EditorState, 'shapes' | 'selectedIds' | 'editing' | 'labelEdit' | 'draft' | 'move' | 'marquee' | 'resize'>

/**
 * Ctrl/Cmd+C copies the Selection into `clipboard`; Ctrl/Cmd+X cuts it; Ctrl/Cmd+V pastes it as new
 * shapes; Ctrl/Cmd+D duplicates the Selection without touching `clipboard`, never inside a text
 * input or an open edit. A copy never dispatches, so it never saves; a cut is one `deleteShapes`,
 * a paste one `paste` and a duplicate one `duplicate` action, so each is one save and one undo
 * step. `canvasExtent` is read at each paste or duplicate, so the group is clamped to the canvas as
 * it is then. Listens only while `enabled` (FS-KP5R3 R3).
 */
export function useClipboardKeys(
  state: ClipboardKeyState,
  dispatch: (action: ClipboardAction) => void,
  clipboard: Clipboard,
  canvasExtent: () => CanvasExtent,
  enabled: boolean,
): void {
  useDocumentKeyDown(enabled, (event) => {
    const outcome = classifyClipboardKey({
      key: event.key,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      shiftKey: event.shiftKey,
      targetKind: eventTargetKind(event.target, document.activeElement),
      editOpen: editOpen(state),
      gestureInProgress: gestureInProgress(state),
    })
    if (outcome === 'ignore') return
    event.preventDefault()
    switch (outcome) {
      case 'suppress':
        // Prevented, and nothing else happens: Clipboard, paste count and Drawing untouched.
        return
      case 'copy':
      case 'cut': {
        // A cut the reducer would refuse neither stores nor dispatches: it stores only if it deletes.
        if (outcome === 'cut' && !canDeleteShapes(state)) return
        const shapes = copiedShapes(state.shapes, state.selectedIds)
        // Nothing to copy or cut leaves the Clipboard as it was.
        if (shapes.length > 0) clipboard.store(shapes)
        // One action for the whole Selection: one save, one undo step. An all-stale Selection
        // keeps `shapes` identity, so it is only cleared, with no save.
        if (outcome === 'cut' && state.selectedIds.size > 0) {
          dispatch({ type: 'deleteShapes', ids: state.selectedIds })
        }
        return
      }
      case 'paste': {
        const next = clipboard.nextPaste()
        if (!next) return
        // Ids and the extent are supplied here so the reducer stays pure.
        dispatch({
          type: 'paste',
          shapes: next.shapes,
          ids: next.shapes.map(() => crypto.randomUUID()),
          count: next.count,
          canvas: canvasExtent(),
        })
        return
      }
      case 'duplicate': {
        // The Clipboard is never read or written. One id per live selected shape; with
        // none there is nothing to dispatch, so nothing changes and nothing saves.
        const live = copiedShapes(state.shapes, state.selectedIds)
        if (live.length === 0) return
        // One action for the whole Selection: one save, one undo step.
        dispatch({ type: 'duplicate', ids: live.map(() => crypto.randomUUID()), canvas: canvasExtent() })
        return
      }
    }
  })
}
