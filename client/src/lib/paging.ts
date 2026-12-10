// Page maths for the checklist (FS-0008 R2–R4, R10). The page unit is the
// top-level group, never the row, so a parent and its children always land on
// the same page whatever their number — and a collapsed parent still counts as
// one. Pure: pass the already-filtered rows, get the pages back.

/** Top-level items per page (R3, R25). Twenty, so paging starts at roughly
 *  twice the board it used to (ten), not while the list is still short. */
export const PAGE_SIZE = 20;

/**
 * Rows cut into pages of `size` counted rows (FS-KP5R3 G27). A row that doesn't count rides on
 * the page of the counted row before it, or on page 1 when none is before it, so a drawing never
 * splits from its neighbour. Always one page at least, so an empty list is page 1 of 1, not of 0.
 */
export function pagesOf<R>(
  rows: readonly R[],
  size: number = PAGE_SIZE,
  counts: (row: R) => boolean = () => true
): R[][] {
  const pages: R[][] = [[]];
  let counted = 0;
  for (const row of rows) {
    if (counts(row)) {
      if (counted > 0 && counted % size === 0) pages.push([]);
      counted += 1;
    }
    pages[pages.length - 1].push(row);
  }
  return pages;
}
