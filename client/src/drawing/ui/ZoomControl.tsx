import { Minus, Plus, Scan, type LucideIcon } from 'lucide-react'
import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { nextStop } from '../canvas/view'
import { TOOLBAR_BUTTON } from './Toolbar'

export interface ZoomControlProps {
  /** The view's zoom, shown as a whole percent. */
  zoom: number
  /** Asks for this zoom, about the view's centre. */
  onZoom: (zoom: number) => void
  /** Asks for the view that fits the drawing (R83). */
  onFit: () => void
}

/** A button named by `label`, which is also its tooltip; it shows `children`, or `Icon` alone. */
function ZoomButton({
  label,
  Icon,
  children,
  className,
  ...props
}: { label: string; Icon?: LucideIcon; children?: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" title={label} aria-label={label} className={cn(TOOLBAR_BUTTON, className)} {...props}>
      {Icon ? <Icon className="h-5 w-5" aria-hidden="true" /> : children}
    </button>
  )
}

/**
 * A press keeps focus where it was, on the canvas or an open text or Label editor: the editor keeps
 * its keys (R3) and a zoom never finishes an edit (R86). Tab still reaches every button.
 */
const keepFocus = (event: MouseEvent) => event.preventDefault()

/**
 * The zoom control (FS-KP5R3 R82): −, the zoom as a whole percent, +, Fit. − and + step along
 * the stops, each disabled at its end stop; the percent resets to 100%. A column on a narrow
 * screen, so it clears the style panel at 375px; a row from `sm` up. What a zoom is about, and what
 * Fit fits, is the editor's.
 */
export function ZoomControl({ zoom, onZoom, onFit }: ZoomControlProps) {
  const out = nextStop(zoom, 'down')
  const into = nextStop(zoom, 'up')
  return (
    <div
      className="flex flex-col items-center gap-0.5 rounded-tile border border-border bg-card/95 p-1 shadow-tile backdrop-blur-sm sm:flex-row"
      role="group"
      aria-label="Zoom"
      onMouseDown={keepFocus}
    >
      <ZoomButton label="Zoom out" Icon={Minus} disabled={out === null} onClick={() => out !== null && onZoom(out)} />
      <ZoomButton label="Reset zoom to 100%" className="w-12 text-xs tabular-nums" onClick={() => onZoom(1)}>
        {Math.round(zoom * 100)}%
      </ZoomButton>
      <ZoomButton label="Zoom in" Icon={Plus} disabled={into === null} onClick={() => into !== null && onZoom(into)} />
      <ZoomButton label="Fit to drawing" Icon={Scan} onClick={onFit} />
    </div>
  )
}
