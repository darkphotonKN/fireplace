import type { MoveDirection } from '@/lib/planLayout';
import { DragGrip } from './LayoutDragArea';

const ARROWS: { direction: MoveDirection; glyph: string }[] = [
  { direction: 'up', glyph: '↑' },
  { direction: 'down', glyph: '↓' },
  { direction: 'left', glyph: '←' },
  { direction: 'right', glyph: '→' },
];

/**
 * A section's or widget's handle in edit mode (FS-QMRB1 R25): ↑ ↓ ← → buttons,
 * each named for its effect and target ("Move Schedule up") and disabled where
 * it would change nothing. The arrows are the keyboard and touch path (D5).
 * The group takes focus when the arrow just pressed turns disabled. A
 * hideable block (R2) also gets **Hide** ("Hide Recommended videos", R28),
 * and every block a grip for the mouse (R33).
 *
 * `data-handle` is half of a DOM focus contract: `PlanLayoutView` and
 * `EditBar` find a block's handle by it to put focus back after a change.
 */
export default function BlockHandle({
  id,
  name,
  canMove,
  onMove,
  onHide,
}: {
  /** The section or widget id, for finding the handle again after a move. */
  id: string;
  /** Its name on screen: "Schedule", "Pomodoro". */
  name: string;
  canMove: (direction: MoveDirection) => boolean;
  onMove: (direction: MoveDirection) => void;
  /** Present only for a hideable block: Day plan, Items and Schedule are always on. */
  onHide?: () => void;
}) {
  return (
    <div
      role="group"
      aria-label={`Arrange ${name}`}
      data-handle={id}
      tabIndex={-1}
      className="mb-2 flex items-center gap-1 rounded-lg bg-card/80 p-1 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {ARROWS.map(({ direction, glyph }) => (
        <button
          key={direction}
          type="button"
          aria-label={`Move ${name} ${direction}`}
          data-direction={direction}
          disabled={!canMove(direction)}
          onClick={() => onMove(direction)}
          className={`h-7 w-7 ${BUTTON} disabled:pointer-events-none disabled:opacity-30`}
        >
          <span aria-hidden="true">{glyph}</span>
        </button>
      ))}
      {onHide && (
        <button type="button" aria-label={`Hide ${name}`} onClick={onHide} className={`ml-1 h-7 px-2 ${BUTTON}`}>
          Hide
        </button>
      )}
      <DragGrip id={id} name={name} />
    </div>
  );
}

const BUTTON =
  'rounded-md text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
