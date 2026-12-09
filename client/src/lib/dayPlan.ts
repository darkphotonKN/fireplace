/**
 * A day plan, resolved against the plan as it stands now (FS-02JBZ R66, R67;
 * DF4ZB R59 parity). Grown from Today's moves' resolver, which it replaces (A5).
 *
 * A day plan is drawn when the user presses Plan my day and kept for the day,
 * so by the time it is shown the plan may have moved on: an item archived or
 * deleted, a parent closed, an item finished somewhere else. Entries are
 * therefore never shown as stored; each one is read against the plan's live
 * long-term items on every render, and only what still makes sense is kept.
 *
 * The milestone an entry belongs to is its top-level ancestor (R66). The
 * server calls the anchor a *parent item*; this is where the client
 * translates.
 *
 * Kept free of React and of the API module: the section and its tests share
 * one set of rules.
 */
import type { MilestoneSourceItem } from './milestones';

/** The fields an entry needs. Structural, so the generated API type fits. */
export interface DayPlanEntrySource {
  id: string;
  kind: 'existing_item' | 'new_step';
  itemId?: string;
  parentItemId?: string;
  text: string;
  reason: string;
  minutes?: number;
  /** The day tick for the day plan's date. Absent reads as not ticked. */
  ticked?: boolean;
  /** The revision N the server stamped when the plan was drawn (R10, R45). */
  revision?: number;
  /** The item's "revise" switch: only on learning plans' existing items (R49). */
  revisionsEnabled?: boolean;
}

export interface DayPlanGroupSource {
  label: string;
  entries: readonly DayPlanEntrySource[];
}

export interface ResolvedEntry {
  id: string;
  kind: DayPlanEntrySource['kind'];
  /**
   * The top-level ancestor's title, or null when the entry's item is itself
   * top level: its text already names it.
   */
  milestoneTitle: string | null;
  /** The live item's description for an existing item; the proposal otherwise. */
  text: string;
  reason: string;
  minutes?: number;
  /** Present iff kind is `existing_item`. */
  itemId?: string;
  /** Present iff kind is `new_step`: where Add puts the new child. */
  parentItemId?: string;
  /** The item's own `done`, read live. Always false for a new step. */
  done: boolean;
  /** The day tick ("done for today"). Never the item's `done` (R28). */
  ticked: boolean;
  /**
   * Only on a `new_step` entry: the child already added from it, found by
   * `findAddedStep`. Present means the entry is tickable with this id (R76).
   */
  addedItemId?: string;
  /**
   * The revision this entry is, shown as "Revision N" (R81). Absent when not
   * stamped, and when revisions were switched off after the draw: that
   * cancelled the open revision (R47), so the stamp no longer names one.
   */
  revision?: number;
  /**
   * The item's revisions switch, present only where the server sends it:
   * learning plans' existing items (R49, R80). Absent means no switch.
   */
  revisionsEnabled?: boolean;
}

export interface ResolvedGroup {
  label: string;
  entries: ResolvedEntry[];
}

/**
 * The groups and entries still worth showing, in the order drawn. A group
 * whose entries are all hidden is dropped. Pass the plan's whole long-term
 * list, not a page or a filtered set.
 */
export function resolveDayPlan(
  groups: readonly DayPlanGroupSource[],
  items: readonly MilestoneSourceItem[]
): ResolvedGroup[] {
  const byId = new Map(items.map((i) => [i.id, i]));

  // Walks up parentId to the top. A missing link stops the walk where it
  // breaks; the seen set guards against a cycle in bad data.
  const topOf = (start: MilestoneSourceItem): MilestoneSourceItem => {
    let node = start;
    const seen = new Set([node.id]);
    while (node.parentId) {
      const parent = byId.get(node.parentId);
      if (!parent || seen.has(parent.id)) break;
      seen.add(parent.id);
      node = parent;
    }
    return node;
  };

  const resolveEntry = (entry: DayPlanEntrySource): ResolvedEntry | null => {
    const base = {
      id: entry.id,
      kind: entry.kind,
      reason: entry.reason,
      ...(entry.minutes !== undefined ? { minutes: entry.minutes } : {}),
      ticked: entry.ticked ?? false,
      ...(entry.revision !== undefined && entry.revisionsEnabled !== false
        ? { revision: entry.revision }
        : {}),
      ...(entry.revisionsEnabled !== undefined
        ? { revisionsEnabled: entry.revisionsEnabled }
        : {}),
    };

    if (entry.kind === 'existing_item') {
      const live = entry.itemId ? byId.get(entry.itemId) : undefined;
      if (!live || live.archived) return null;
      const top = topOf(live);
      return {
        ...base,
        milestoneTitle: top.id === live.id ? null : top.description,
        text: live.description,
        itemId: live.id,
        done: live.done,
      };
    }

    // A new step needs a parent that can still take a child.
    const parent = entry.parentItemId ? byId.get(entry.parentItemId) : undefined;
    if (!parent || parent.archived || parent.done) return null;
    const addedItemId = findAddedStep(parent.id, entry.text, items);
    return {
      ...base,
      milestoneTitle: topOf(parent).description,
      text: entry.text,
      parentItemId: parent.id,
      done: false,
      ...(addedItemId ? { addedItemId } : {}),
    };
  };

  const resolved: ResolvedGroup[] = [];
  for (const group of groups) {
    const entries = group.entries
      .map(resolveEntry)
      .filter((e): e is ResolvedEntry => e !== null);
    if (entries.length > 0) resolved.push({ label: group.label, entries });
  }
  return resolved;
}

/**
 * My day's entries, in order (FS-QVWTD R30, §Change: My day keeps its own
 * state). A My day entry is a snapshot of a to-do with its own state: it reads
 * the plan only to know the to-do still exists, so an archived or deleted
 * to-do's entry is hidden and the milestone label comes from the live tree.
 * Everything else is the entry's own: the text it was added with, never a
 * later edit, and its day tick. The to-do's `done` never marks a My day row.
 */
export function resolveMyDay(
  entries: readonly DayPlanEntrySource[],
  items: readonly MilestoneSourceItem[]
): ResolvedEntry[] {
  const added = new Map(entries.map((e) => [e.id, e.text]));
  return resolveDayPlan([{ label: '', entries }], items)
    .flatMap((g) => g.entries)
    .map((e) => ({ ...e, text: added.get(e.id) ?? e.text, done: false }));
}

/** Case-folded with runs of whitespace collapsed: "  Book a DEMO " = "book a demo". */
const normalize = (text: string): string =>
  text.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * The step a `new_step` entry was already added as, if any (R76): a live task
 * child of `parentId` whose description matches `text`, ignoring case and
 * whitespace. This is how an added entry is recognised after a reload, when
 * the id Add returned is gone. Only a live task qualifies, since that is what
 * the server accepts on a tick (R25). Edited text no longer matches, so the
 * entry offers Add again (accepted, rare).
 */
export function findAddedStep(
  parentId: string | undefined,
  text: string,
  items: readonly MilestoneSourceItem[]
): string | undefined {
  if (!parentId) return undefined;
  const wanted = normalize(text);
  return items.find(
    (i) =>
      i.parentId === parentId &&
      !i.archived &&
      (i.type ?? 'task') === 'task' &&
      normalize(i.description) === wanted
  )?.id;
}

/**
 * A daily time in words, as hours with halves (FS-02JBZ R115): 30 →
 * "30 minutes", 60 → "1 hour", 90 → "1½ hours", 720 → "12 hours". Takes the
 * stored values, whole minutes in 30-minute steps (R94).
 */
export function hoursInWords(minutes: number): string {
  if (minutes < 60) return `${minutes} minutes`;
  const whole = Math.floor(minutes / 60);
  const half = minutes % 60 >= 30 ? '½' : '';
  return whole === 1 && !half ? '1 hour' : `${whole}${half} hours`;
}

/**
 * The two plans the Day plan card holds (FS-QVWTD R23): FireIntelligence's,
 * the generated one, and My day, the one the user builds.
 */
export type DayPlanView = 'fireIntelligence' | 'myDay';

/**
 * Which plan the card shows, or null for the unplanned card (FS-QVWTD R25,
 * R26, R28, S9). The plan that exists wins; with both, the last choice stored
 * on this browser, else FireIntelligence. A choice made on the switch this
 * visit wins over either. With neither, the card is unplanned unless Build it
 * myself was pressed, which opens My day before anything is stored.
 */
export function dayPlanView({
  generated,
  custom,
  picked,
  stored,
  building,
}: {
  /** FireIntelligence's plan exists for the date. */
  generated: boolean;
  /** My day exists for the date (its first add happened). */
  custom: boolean;
  /** Chosen on the switch this visit. */
  picked: DayPlanView | null;
  /** The last choice stored on this browser. */
  stored: DayPlanView | null;
  building: boolean;
}): DayPlanView | null {
  if (!generated && !custom) return building ? 'myDay' : null;
  if (picked) return picked;
  if (generated && custom) return stored ?? 'fireIntelligence';
  return generated ? 'fireIntelligence' : 'myDay';
}

/** The fields a picker row needs. Structural, so the generated API type fits. */
export interface CandidateSource {
  itemId: string;
  text: string;
  parentItemId?: string;
  parentText?: string;
}

/** One milestone's rows in the picker, headed by the milestone's text. */
export interface CandidateGroup {
  /** The milestone's item id. */
  id: string;
  heading: string;
  rows: CandidateSource[];
}

/**
 * The picker's list (FS-QVWTD R33, R34): the candidates whose text or parent's
 * text contains `query` (case- and whitespace-insensitive; blank keeps all),
 * grouped by milestone in the order they came. A milestone that is itself
 * pickable is its group's first row; a step whose milestone is not pickable
 * still sits under its milestone's heading.
 */
export function groupCandidates(
  candidates: readonly CandidateSource[],
  query: string
): CandidateGroup[] {
  const wanted = normalize(query);
  const groups = new Map<string, CandidateGroup>();
  for (const c of candidates) {
    const matches =
      !wanted ||
      normalize(c.text).includes(wanted) ||
      (c.parentText !== undefined && normalize(c.parentText).includes(wanted));
    if (!matches) continue;
    const id = c.parentItemId ?? c.itemId;
    let group = groups.get(id);
    if (!group) {
      group = { id, heading: c.parentText ?? c.text, rows: [] };
      groups.set(id, group);
    }
    if (c.itemId === id) group.rows.unshift(c);
    else group.rows.push(c);
  }
  return [...groups.values()];
}

/** My day's cap (FS-QVWTD D4): the 21st add is refused. */
export const MY_DAY_MAX = 20;

/** `ids` with `id` added (`on`) or removed. */
export function toggled(
  ids: ReadonlySet<string>,
  id: string,
  on: boolean
): ReadonlySet<string> {
  const next = new Set(ids);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}

/**
 * My day's entries once an add's response lands (FS-QVWTD R35). The response
 * was read on the server when the add got there, so anything this tab did to
 * My day since is newer: an entry already on screen keeps its own copy (a
 * tick confirmed meanwhile stays ticked), and an entry removed here never
 * comes back. What the response adds goes in its place in the server's order;
 * an entry on screen it doesn't know of (an add that landed first) stays, at
 * the end.
 */
export function mergeAddedEntries<E extends { id: string }>(
  onScreen: readonly E[],
  added: readonly E[],
  removed: ReadonlySet<string>
): E[] {
  const mine = new Map(onScreen.map((e) => [e.id, e]));
  const merged = added
    .filter((e) => !removed.has(e.id))
    .map((e) => mine.get(e.id) ?? e);
  const seen = new Set(merged.map((e) => e.id));
  return [...merged, ...onScreen.filter((e) => !seen.has(e.id))];
}

/**
 * `entries` with `entry` back where it stood (FS-QVWTD R31): after the last
 * of the entries that stood before it (`before`, in order) that is still
 * there, or first when none is. Entries added since come later in My day's
 * order, so they stay after it.
 */
export function restoreEntry<E extends { id: string }>(
  entries: readonly E[],
  entry: E,
  before: readonly string[]
): E[] {
  if (entries.some((e) => e.id === entry.id)) return [...entries];
  const earlier = new Set(before);
  let at = 0;
  entries.forEach((e, i) => {
    if (earlier.has(e.id)) at = i + 1;
  });
  return [...entries.slice(0, at), entry, ...entries.slice(at)];
}
