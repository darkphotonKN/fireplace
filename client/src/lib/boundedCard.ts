/**
 * A bounded milestone card (FS-FSFEC §Change: bounded milestone card): the
 * grid draws a milestone as a summary of itself. Its done steps fold into one
 * line, at most five open rows show, and the rest is one link away on the
 * milestone's page.
 *
 * The rule lives here, pure, so the card only renders what it is handed.
 */

/**
 * Whether milestone cards are bounded at all (R49). Off, every card renders
 * exactly as it did before the change: a code constant, kept one flip away.
 */
export const BOUNDED_MILESTONE_CARDS = true;

/** How many open rows a bounded card's window holds (R51). */
export const BOUNDED_CARD_OPEN_ROWS = 5;

/** The fields a row is judged by; any step shape that has them will do. */
export interface BoundedRow {
  id: string;
  done: boolean;
  type?: string;
}

export interface BoundedCard<T> {
  /** The rows the card draws: the window plus kept rows, in plan order (R55). */
  drawn: T[];
  /** Done task steps the card does not draw: the "✓ N done" line (R53). */
  doneCount: number;
  /** Open rows the card does not draw: the "+N more" link (R54). */
  moreCount: number;
}

/** An open row is a task step not done, or any note step (R50). */
const isOpen = (row: BoundedRow) => (row.type ?? 'task') === 'note' || !row.done;

/**
 * A card's rows, in plan order, bounded: the window is the first open rows up
 * to the cap, never re-sorted (R51), and a kept row is drawn wherever it sits
 * and counted by neither line (R53, R54, R56).
 *
 * A kept row takes no window slot, open or done: keeping a row only ever adds
 * it, so a tick lets the next open row in and nothing already drawn leaves the
 * card until the grid does (R57). Untick a kept step, or duplicate one into
 * the window, and every row on the card stays.
 */
export function boundCard<T extends BoundedRow>(
  rows: readonly T[],
  kept: ReadonlySet<string>
): BoundedCard<T> {
  const drawn: T[] = [];
  let open = 0;
  let doneCount = 0;
  let moreCount = 0;
  for (const row of rows) {
    if (kept.has(row.id)) drawn.push(row);
    else if (!isOpen(row)) doneCount++;
    else if (open++ < BOUNDED_CARD_OPEN_ROWS) drawn.push(row);
    else moreCount++;
  }
  return { drawn, doneCount, moreCount };
}
