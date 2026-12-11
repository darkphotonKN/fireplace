import { gestureInProgress, type EditorState, type Tool } from '../editor/editorState'
import { eventTargetKind } from './deleteKey'
import { classifyToolKey } from './toolKeys'
import { useDocumentKeyDown } from './useDocumentKeyDown'

/** The editor state a digit press reads. */
export type ToolKeyState = Pick<EditorState, 'draft' | 'move' | 'marquee' | 'resize'>

/**
 * Keys 1–7 choose the Tools in toolbar order through `chooseTool`, the same call a toolbar click
 * makes; never inside a text input, never with Ctrl, ⌘ or Alt, never mid-gesture. Listens only
 * while `enabled` (FS-KP5R3 R3, R117, R118).
 */
export function useToolKeys(state: ToolKeyState, chooseTool: (tool: Tool) => void, enabled: boolean): void {
  useDocumentKeyDown(enabled, (event) => {
    const outcome = classifyToolKey({
      key: event.key,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      targetKind: eventTargetKind(event.target, document.activeElement),
      gestureInProgress: gestureInProgress(state),
    })
    if (outcome === 'ignore') return
    event.preventDefault()
    chooseTool(outcome.tool)
  })
}
