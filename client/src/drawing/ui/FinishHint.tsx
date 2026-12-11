import { finishHint } from './finishKey'

export interface FinishHintProps {
  /** The editor's textarea names this as its `aria-describedby`. */
  id: string
  /** Screen px in the editor, where the hint's top edge starts: the editor box's bottom. */
  top: number
  /** Screen px: the hint's left edge, or its centre when `centred`. */
  left: number
  centred?: boolean
}

/**
 * The small "⌘↵ to finish" (Alt↵ off a Mac) under an open text or Label editor (FS-KP5R3 R130): a
 * fixed size whatever the zoom, muted, and never in the way of a pointer.
 */
export function FinishHint({ id, top, left, centred = false }: FinishHintProps) {
  return (
    <span
      id={id}
      className="pointer-events-none absolute mt-1 whitespace-nowrap text-xs text-muted-foreground"
      style={{ left, top, transform: centred ? 'translateX(-50%)' : undefined }}
    >
      {finishHint(navigator.platform)}
    </span>
  )
}
