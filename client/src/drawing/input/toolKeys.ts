import type { Tool } from '../editor/editorState'
import type { TargetKind } from './deleteKey'

/**
 * The Tools in toolbar order. The toolbar lays its buttons out from this list and a tool's key is
 * its place in it, so the numbers and the buttons can never drift apart (FS-KP5R3 R117).
 */
export const TOOL_ORDER: readonly Tool[] = ['select', 'rectangle', 'ellipse', 'line', 'arrow', 'text', 'pen']

/** The digit that chooses `tool`: "1" for Select through "7" for Pen. */
export function toolKey(tool: Tool): string {
  return String(TOOL_ORDER.indexOf(tool) + 1)
}

/** What the tool-key handler knows about one keydown. */
export interface ToolKeyInput {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  /** `text-input` if the event target or the focused element is a text input. */
  targetKind: TargetKind
  /** A pointer gesture is between pointer-down and pointer-up/cancel. */
  gestureInProgress: boolean
}

/**
 * - `ignore`: not ours; the browser keeps the key (no `preventDefault`).
 * - `{ tool }`: `preventDefault` and choose that tool, as clicking its button does.
 */
export type ToolKeyOutcome = 'ignore' | { tool: Tool }

/** Classifies a keydown for the tool keys 1–7 (FS-KP5R3 R117, R118, R184). */
export function classifyToolKey(input: ToolKeyInput): ToolKeyOutcome {
  // The typed character, top row or numpad, whatever Shift took to type it.
  const tool = TOOL_ORDER.find((t) => toolKey(t) === input.key)
  if (!tool) return 'ignore'
  // Ctrl, ⌘ and Alt digits belong to the browser and the OS (⌘1 switches tabs).
  if (input.ctrlKey || input.metaKey || input.altKey) return 'ignore'
  // A text field, the text editor or the Label editor types the digit.
  if (input.targetKind === 'text-input') return 'ignore'
  // A gesture is never cut short.
  if (input.gestureInProgress) return 'ignore'
  return { tool }
}
