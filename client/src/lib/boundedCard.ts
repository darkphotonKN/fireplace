/**
 * A fit-first milestone card (FS-FSFEC §Change: fit-first milestone card): the
 * grid draws a milestone whole while it fits, folds its done steps into a chip
 * only when that is what makes it fit, and counts whatever still doesn't.
 *
 * The rule lives here, pure, so the card only renders what it is handed.
 */

import { isTask } from './milestones';

/**
 * Whether milestone cards are bounded at all (R49). Off, every card renders
 * exactly as it did before bounding: a code constant, kept one flip away.
 */
export const BOUNDED_MILESTONE_CARDS = true;

/** The most step-area lines a bounded card draws, chip and overflow included (R64). */
export const CARD_ROW_BUDGET = 7;

/** Open rows drawn under the chip when the card still overflows (R67). */
const OPEN_ROWS_UNDER_CHIP = CARD_ROW_BUDGET - 2;

/** Folding one done step saves nothing: its chip takes the same line (R66). */
const FOLD_FROM = 2;

/** The fields a row is judged by; any step shape that has them will do. */
export interface BoundedRow {
  id: string;
  done: boolean;
  type?: string;
}

export interface CardFit<T> {
  /** The rows the card draws, in plan order. */
  drawn: T[];
  /** Done steps folded into the chip; 0 means the card has no chip (R66, R69). */
  doneCount: number;
  /** Rows not drawn: the "N more" line; 0 means none (R67, R68). */
  moreCount: number;
  /** The last drawn row, faded above the overflow line; null without one (R68). */
  fadedId: string | null;
}

/** A done row is a task step marked done; a note is never done (R64). */
const isDone = (row: BoundedRow) => isTask(row) && row.done;

/**
 * A card's rows, in plan order, fitted to the budget.
 *
 * At most `CARD_ROW_BUDGET` rows draw whole, done ones crossed out where they
 * sit (R65). Past it, two or more done steps fold into the chip, and the open
 * rows follow (R66); if those still overflow, the first five show and the rest
 * are counted (R67). With one done step or none there is nothing worth
 * folding, so the first six rows show and the rest are counted. `shown` is the
 * card's Show toggle: every row, chip on top, no overflow (R72). It only means
 * something on a card that has a chip.
 */
export function fitCard<T extends BoundedRow>(rows: readonly T[], shown: boolean): CardFit<T> {
  if (rows.length <= CARD_ROW_BUDGET) return settle(rows.slice(), 0, 0);

  const doneCount = rows.filter(isDone).length;
  if (doneCount < FOLD_FROM) {
    const fits = CARD_ROW_BUDGET - 1;
    return settle(rows.slice(0, fits), 0, rows.length - fits);
  }
  if (shown) return settle(rows.slice(), doneCount, 0);

  const open = rows.filter((row) => !isDone(row));
  if (open.length <= CARD_ROW_BUDGET - 1) return settle(open, doneCount, 0);
  return settle(open.slice(0, OPEN_ROWS_UNDER_CHIP), doneCount, open.length - OPEN_ROWS_UNDER_CHIP);
}

function settle<T extends BoundedRow>(drawn: T[], doneCount: number, moreCount: number): CardFit<T> {
  const fadedId = moreCount > 0 ? (drawn[drawn.length - 1]?.id ?? null) : null;
  return { drawn, doneCount, moreCount, fadedId };
}
