/**
 * Item search (FS-MKX8V R3–R10): one phrase matched against an item's name,
 * exactly when the name holds it, fuzzily when it holds the phrase's letters
 * in order and close enough together. Pure: no React, no DOM.
 */

/** Queries shorter than this match exactly or not at all (R7). Tunable. */
export const FUZZY_MIN_QUERY = 3;
/**
 * The lowest fuzzy score that counts as a match (R7). A score is the match's
 * weight over a perfect run's, so 1 is the query standing as one unbroken run.
 * Tunable.
 */
export const FUZZY_THRESHOLD = 0.5;
/** What each matched character is worth. Tunable. */
export const MATCH_WEIGHT = 1;
/** The bonus for a matched character sitting right after the one before it. Tunable. */
export const ADJACENT_WEIGHT = 1;
/** The penalty for each character skipped between two matched ones. Tunable. */
export const GAP_WEIGHT = 0.5;

/**
 * The match wash's colour (FS-MKX8V R11): a low coral fill from the token, on
 * each matched row in the list and the grid. Each drawing adds its own fit
 * around it. Tunable.
 */
export const MATCH_WASH = 'bg-primary/20';

export type MatchKind = 'exact' | 'fuzzy';

/** The query as matched: trimmed and lower-cased. Empty means no query (R4). */
function normaliseQuery(query: string): string {
  return query.trim().toLowerCase();
}

/**
 * The best score of `q` as an in-order subsequence of `name` (both already
 * lower-cased), or -Infinity when it isn't one. Each place the first letter
 * occurs is tried as a start, the rest taken greedily from there, so a later,
 * tighter run wins over an early scattered one.
 */
function fuzzyScore(q: string, name: string): number {
  const perfect = MATCH_WEIGHT * q.length + ADJACENT_WEIGHT * (q.length - 1);
  let best = -Infinity;
  for (let start = name.indexOf(q[0]); start !== -1; start = name.indexOf(q[0], start + 1)) {
    let at = start;
    let adjacent = 0;
    let gaps = 0;
    let found = true;
    for (let i = 1; i < q.length; i++) {
      const next = name.indexOf(q[i], at + 1);
      if (next === -1) {
        found = false;
        break;
      }
      if (next === at + 1) adjacent += 1;
      else gaps += next - at - 1;
      at = next;
    }
    if (!found) break; // a later start finds no more of the query than this one did
    const score =
      (MATCH_WEIGHT * q.length + ADJACENT_WEIGHT * adjacent - GAP_WEIGHT * gaps) / perfect;
    if (score > best) best = score;
  }
  return best;
}

/** matchName over a query already normalised. */
function matchNormalised(q: string, name: string): MatchKind | null {
  const n = name.toLowerCase();
  if (!q || !n) return null;
  if (n.includes(q)) return 'exact';
  if (q.length < FUZZY_MIN_QUERY) return null;
  return fuzzyScore(q, n) >= FUZZY_THRESHOLD ? 'fuzzy' : null;
}

/** How a name matches the query: exact, fuzzy, or not at all (R4–R7). */
export function matchName(query: string, name: string): MatchKind | null {
  return matchNormalised(normaliseQuery(query), name);
}

/**
 * The rows a query leaves (R9, R10), over whatever a row holds: a row shows
 * whole when any of its items matches, a row holding an exact match before one
 * holding only fuzzy ones, plan order within each, and only the matching items
 * are washed (R11). No query hands the rows back as they came. A row is a
 * top-level item with its children, or under the margin reading that and the
 * drawings beside it (FS-KP5R3 G30).
 */
export function searchRows<R, T extends { id: string }>(
  rows: R[],
  query: string,
  itemsOf: (row: R) => readonly T[],
  nameOf: (item: T) => string
): { rows: R[]; matchedIds: ReadonlySet<string> } {
  const matchedIds = new Set<string>();
  const q = normaliseQuery(query);
  if (!q) return { rows, matchedIds };
  const exact: R[] = [];
  const fuzzy: R[] = [];
  for (const row of rows) {
    let best: MatchKind | null = null;
    for (const it of itemsOf(row)) {
      const kind = matchNormalised(q, nameOf(it));
      if (!kind) continue;
      matchedIds.add(it.id);
      if (kind === 'exact' || !best) best = kind;
    }
    if (best === 'exact') exact.push(row);
    else if (best === 'fuzzy') fuzzy.push(row);
  }
  return { rows: [...exact, ...fuzzy], matchedIds };
}
