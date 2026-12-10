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

/** A top-level item with its children, as the list and the grid group them. */
export interface SearchGroup<T> {
  item: T;
  children: T[];
}

export interface GroupSearch<T> {
  /** The groups to show, exact-tier then fuzzy-tier, plan order within each (R9, R10). */
  groups: SearchGroup<T>[];
  /** Every item, top-level or child, that matched (R11). */
  matchedIds: ReadonlySet<string>;
}

/**
 * The groups a query leaves (R9, R10): a group shows, whole, when its item or
 * any child matches; a group holding an exact match comes before one holding
 * only fuzzy ones. No query hands the groups back as they came.
 */
export function searchGroups<T extends { id: string }>(
  groups: SearchGroup<T>[],
  query: string,
  nameOf: (item: T) => string
): GroupSearch<T> {
  const matchedIds = new Set<string>();
  const q = normaliseQuery(query);
  if (!q) return { groups, matchedIds };
  const exact: SearchGroup<T>[] = [];
  const fuzzy: SearchGroup<T>[] = [];
  for (const g of groups) {
    let best: MatchKind | null = null;
    for (const it of [g.item, ...g.children]) {
      const kind = matchNormalised(q, nameOf(it));
      if (!kind) continue;
      matchedIds.add(it.id);
      if (kind === 'exact' || !best) best = kind;
    }
    if (best === 'exact') exact.push(g);
    else if (best === 'fuzzy') fuzzy.push(g);
  }
  return { groups: [...exact, ...fuzzy], matchedIds };
}
