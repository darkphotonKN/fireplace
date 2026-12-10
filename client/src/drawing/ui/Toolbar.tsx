import { Circle, Minus, MousePointer2, MoveRight, Redo2, Square, Type, Undo2, type LucideIcon } from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'
import type { Tool } from '../editor/editorState'

export interface ToolbarProps {
  tool: Tool
  onChoose: (tool: Tool) => void
  /** False exactly when there is nothing to undo; the Undo button is then disabled. */
  canUndo: boolean
  /** False exactly when there is nothing to redo; the Redo button is then disabled. */
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
}

const TOOLS: { tool: Tool; label: string; Icon: LucideIcon }[] = [
  { tool: 'select', label: 'Select', Icon: MousePointer2 },
  { tool: 'rectangle', label: 'Rectangle', Icon: Square },
  { tool: 'ellipse', label: 'Ellipse', Icon: Circle },
  { tool: 'line', label: 'Line', Icon: Minus },
  { tool: 'arrow', label: 'Arrow', Icon: MoveRight },
  { tool: 'text', label: 'Text', Icon: Type },
]

const BUTTON =
  'inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 aria-pressed:bg-primary/15 aria-pressed:text-foreground'

/** An icon button named by its label, which is also its tooltip and its (visually hidden) text. */
function ToolButton({ label, Icon, ...props }: { label: string; Icon: LucideIcon } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" title={label} className={BUTTON} {...props}>
      <Icon className="h-5 w-5" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </button>
  )
}

/**
 * Tool picker, the "Tools" toolbar; the active tool is marked with aria-pressed. Then Undo and
 * Redo in their own "History" group: actions rather than Tools, so they carry no aria-pressed. One
 * bar, icons only, narrow enough for a 375px screen. Click only.
 */
export function Toolbar({ tool, onChoose, canUndo, canRedo, onUndo, onRedo }: ToolbarProps) {
  return (
    <div className="flex items-center gap-1 rounded-tile border border-border bg-card/95 p-1 shadow-tile backdrop-blur-sm">
      <div className="flex items-center gap-0.5" role="toolbar" aria-label="Tools">
        {TOOLS.map(({ tool: t, label, Icon }) => (
          <ToolButton key={t} label={label} Icon={Icon} aria-pressed={t === tool} onClick={() => onChoose(t)} />
        ))}
      </div>
      <span className="mx-0.5 h-6 w-px bg-border" aria-hidden="true" />
      <div className="flex items-center gap-0.5" role="group" aria-label="History">
        <ToolButton label="Undo" Icon={Undo2} disabled={!canUndo} onClick={onUndo} />
        <ToolButton label="Redo" Icon={Redo2} disabled={!canRedo} onClick={onRedo} />
      </div>
    </div>
  )
}
