import { Circle, Minus, MousePointer2, MoveRight, Pencil, Redo2, Square, Type, Undo2, type LucideIcon } from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'
import type { Tool } from '../editor/editorState'
import { TOOL_ORDER, toolKey } from '../input/toolKeys'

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

const TOOL_FACES: Record<Tool, { label: string; Icon: LucideIcon }> = {
  select: { label: 'Select', Icon: MousePointer2 },
  rectangle: { label: 'Rectangle', Icon: Square },
  ellipse: { label: 'Ellipse', Icon: Circle },
  line: { label: 'Line', Icon: Minus },
  arrow: { label: 'Arrow', Icon: MoveRight },
  text: { label: 'Text', Icon: Type },
  pen: { label: 'Pen', Icon: Pencil },
}

/** The Tools in the order their keys 1–7 follow, so a button and its number never drift apart. */
const TOOLS = TOOL_ORDER.map((tool) => ({ tool, shortcut: toolKey(tool), ...TOOL_FACES[tool] }))

/** A toolbar button's look; the zoom control's buttons share it (R82). */
export const TOOLBAR_BUTTON =
  'relative inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 aria-pressed:bg-primary/15 aria-pressed:text-foreground'

/**
 * An icon button named by its label, which is also its tooltip and its (visually hidden) text. A
 * `shortcut` key shows small in the corner and in the tooltip, "Rectangle (2)", hidden from
 * assistive tech, which reads it from `aria-keyshortcuts` instead, so the name stays the label.
 */
function ToolButton({
  label,
  Icon,
  shortcut,
  ...props
}: { label: string; Icon: LucideIcon; shortcut?: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" title={shortcut ? `${label} (${shortcut})` : label} aria-keyshortcuts={shortcut} className={TOOLBAR_BUTTON} {...props}>
      <Icon className="h-5 w-5" aria-hidden="true" />
      <span className="sr-only">{label}</span>
      {shortcut && (
        <span className="pointer-events-none absolute bottom-0.5 right-1 text-[0.6875rem] leading-none text-muted-foreground" aria-hidden="true">
          {shortcut}
        </span>
      )}
    </button>
  )
}

/**
 * Tool picker, the "Tools" toolbar; the active tool is marked with aria-pressed. Then Undo and
 * Redo in their own "History" group: actions rather than Tools, so they carry no aria-pressed and no
 * number. One bar, icons only, narrow enough for a 375px screen: nine 36px buttons sit 1px apart
 * within their groups, 354px in all against the 359px the editor leaves it (FS-KP5R3 R184), so the
 * spacing tightens before a button ever shrinks. Keys 1–7 choose the Tools too
 * (`input/useToolKeys`); each button shows its number.
 */
export function Toolbar({ tool, onChoose, canUndo, canRedo, onUndo, onRedo }: ToolbarProps) {
  return (
    <div className="flex items-center gap-1 rounded-tile border border-border bg-card/95 p-1 shadow-tile backdrop-blur-sm">
      <div className="flex items-center gap-px" role="toolbar" aria-label="Tools">
        {TOOLS.map(({ tool: t, label, Icon, shortcut }) => (
          <ToolButton key={t} label={label} Icon={Icon} shortcut={shortcut} aria-pressed={t === tool} onClick={() => onChoose(t)} />
        ))}
      </div>
      <span className="mx-0.5 h-6 w-px bg-border" aria-hidden="true" />
      <div className="flex items-center gap-px" role="group" aria-label="History">
        <ToolButton label="Undo" Icon={Undo2} disabled={!canUndo} onClick={onUndo} />
        <ToolButton label="Redo" Icon={Redo2} disabled={!canRedo} onClick={onRedo} />
      </div>
    </div>
  )
}
