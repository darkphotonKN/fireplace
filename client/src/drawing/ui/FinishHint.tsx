import { cn } from '@/lib/utils'
import { finishHint } from './finishKey'

export interface FinishHintProps {
  /** The editor's textarea names this as its `aria-describedby`. */
  id: string
  /** Screen px in the editor, where the hint's top edge starts: the editor box's bottom. */
  top: number
  /** Screen px: the hint's left edge, or its centre when `centred`. */
  left: number
  centred?: boolean
  /** Fading out, over the 0.5 s before it goes (R148); back to `false`, it is at once fully visible. */
  fading?: boolean
}

/**
 * The small "⌘↵ to finish" (Alt↵ off a Mac) under an open text or Label editor (FS-KP5R3 R130,
 * R147): 11px whatever the zoom, muted, and never in the way of a pointer. When it shows is
 * `useFinishHint`'s; this only draws it, fading when told to.
 */
export function FinishHint({ id, top, left, centred = false, fading = false }: FinishHintProps) {
  return (
    <span
      id={id}
      className={cn(
        'pointer-events-none absolute mt-1 whitespace-nowrap text-[0.6875rem] text-muted-foreground',
        // Transition only while fading, so a showing again during the fade is at once fully visible (R150).
        fading && 'opacity-0 transition-opacity duration-500',
      )}
      style={{ left, top, transform: centred ? 'translateX(-50%)' : undefined }}
    >
      {finishHint(navigator.platform)}
    </span>
  )
}
