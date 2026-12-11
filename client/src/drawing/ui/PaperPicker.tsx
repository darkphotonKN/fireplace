import { Palette } from 'lucide-react'
import { useEffect, useId, useRef, useState, type MouseEvent } from 'react'
import { cn } from '@/lib/utils'
import type { Paper } from '../canvas/papers'
import { TOOLBAR_BUTTON } from './Toolbar'

export interface PaperPickerProps {
  /** The shown theme's six papers, in order. */
  papers: readonly Paper[]
  /** The id of the paper painted now. */
  current: string
  /** Asks for the paper with this id. */
  onPick: (id: string) => void
}

/**
 * A press keeps focus where it was, on the canvas or an open text or Label editor, as the zoom
 * control's does (R86): picking a paper never finishes an edit. Tab still reaches every button.
 */
const keepFocus = (event: MouseEvent) => event.preventDefault()

/**
 * The paper picker (FS-KP5R3 R161): a Paper button in its own tile that opens a popover of the
 * shown theme's papers, three to a row, each a round swatch in its colour, the current one ringed
 * in the accent. A pick closes it; Escape, a second press of Paper or a press outside close it
 * with no pick. What a pick does is the editor's.
 */
export function PaperPicker({ papers, current, onPick }: PaperPickerProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const popoverId = useId()

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    // Escape closes the popover and nothing else: an open edit or the Selection is left as it was.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

  return (
    <div
      ref={rootRef}
      className="relative rounded-tile border border-border bg-card/95 p-1 shadow-tile backdrop-blur-sm"
      onMouseDown={keepFocus}
    >
      <button
        type="button"
        title="Paper"
        aria-label="Paper"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        className={TOOLBAR_BUTTON}
        onClick={() => setOpen((shown) => !shown)}
      >
        <Palette className="h-5 w-5" aria-hidden="true" />
      </button>
      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label="Papers"
          className="absolute right-full top-0 mr-2 grid w-max grid-cols-[repeat(3,1.75rem)] gap-1.5 rounded-tile border border-border bg-card/95 p-2 shadow-tile backdrop-blur-sm"
        >
          {papers.map(({ id, name, value }) => (
            <button
              key={id}
              type="button"
              title={name}
              aria-label={name}
              aria-pressed={id === current}
              className={cn(
                'h-7 w-7 rounded-full border border-foreground/30 transition-shadow focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                id === current && 'ring-2 ring-[color:var(--drawing-accent)] ring-offset-1 ring-offset-card',
              )}
              style={{ backgroundColor: value }}
              onClick={() => {
                onPick(id)
                setOpen(false)
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}
