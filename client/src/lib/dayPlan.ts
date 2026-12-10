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
  /** When the entry was last skipped for now (FS-BQ6GA R17). Absent: never. */
  skippedAt?: string;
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
  /** When the entry was last skipped for now (FS-BQ6GA R17). Absent: never. */
  skippedAt?: string;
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
      ...(entry.skippedAt !== undefined ? { skippedAt: entry.skippedAt } : {}),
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
 * The daily reset (FS-KK5FT R33): when the card's day starts. On at `hour`
 * (0 = 12am … 12 = 12pm), the day turns over at that local hour; off, at
 * local midnight, and the server carries the last plans forward. One per
 * plan, shared by both plans the card holds (D1).
 *
 * `keep` is Keep to-dos (§Change: Keep the same to-dos, R46, R62): with the
 * reset on, a new day starts with the last day's to-dos, unticked. It never
 * moves the plan date, so the day's rules take a `ResetDay` (R66).
 */
export interface DailyReset {
  enabled: boolean;
  hour: number;
  keep: boolean;
}

/** The part of the reset the plan date, the boundary and the cache read (R66). */
export type ResetDay = Pick<DailyReset, 'enabled' | 'hour'>;

/** Never saved, or unreadable: on, the new day at 12am, keep off (D2, R34, R46). */
export const DEFAULT_RESET: DailyReset = { enabled: true, hour: 0, keep: false };

/** The hours the new day can start at, 12am to 12pm (D3, R40). */
export const RESET_HOURS: readonly number[] = Array.from({ length: 13 }, (_, h) => h);

/** One of `RESET_HOURS` as the dropdown shows it: 0 → "12am", 4 → "4am", 12 → "12pm". */
export const resetHourLabel = (hour: number): string =>
  hour === 0 ? '12am' : hour < 12 ? `${hour}am` : '12pm';

/** The daily reset a response's settings carry (R28, R64). Structural. */
export const resetOf = (settings: {
  resetEnabled: boolean;
  resetHour: number;
  resetKeepTodos: boolean;
}): DailyReset => ({
  enabled: settings.resetEnabled,
  hour: settings.resetHour,
  keep: settings.resetKeepTodos,
});

/** Same plan date and boundary: keep is not compared, so it re-arms nothing (R65). */
export const sameReset = (a: ResetDay, b: ResetDay): boolean =>
  a.enabled === b.enabled && a.hour === b.hour;

/**
 * The daily reset cached for a plan (R34), from its stored text: only the
 * part that picks the date, as only that is cached (R66). Anything but a
 * well-formed setting, absent included, is the default. Any other key, a
 * `keep` included, is ignored.
 */
export function parseCachedReset(raw: string | null): ResetDay {
  try {
    const value: unknown = raw === null ? null : JSON.parse(raw);
    if (typeof value === 'object' && value !== null) {
      const { enabled, hour } = value as Record<string, unknown>;
      if (
        typeof enabled === 'boolean' &&
        typeof hour === 'number' &&
        RESET_HOURS.includes(hour)
      ) {
        return { enabled, hour };
      }
    }
  } catch {
    // Not JSON: the default.
  }
  return { enabled: DEFAULT_RESET.enabled, hour: DEFAULT_RESET.hour };
}

/** A local calendar day as `YYYY-MM-DD`. */
const dateOnly = (y: number, m: number, d: number): string => {
  const day = new Date(y, m, d);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
};

/**
 * The card's plan date at `now` (R33, D4): the local date, one day earlier
 * while the local hour is before the reset hour; with the reset off, the
 * plain local date. Read off the local wall clock, so a daylight-saving
 * change never moves the turn of the day off H:00.
 */
export function planDate(reset: ResetDay, now: Date): string {
  const early = reset.enabled && now.getHours() < reset.hour;
  return dateOnly(now.getFullYear(), now.getMonth(), now.getDate() - (early ? 1 : 0));
}

/**
 * The instant the card's day next turns over after `now` (R36): the next
 * local H:00 with the reset on, the next local midnight with it off. Built
 * from local fields, so it stays on the wall clock across daylight saving;
 * an hour the clocks skip lands on the first real instant after it.
 */
export function nextBoundary(reset: ResetDay, now: Date): Date {
  const hour = reset.enabled ? reset.hour : 0;
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const today = new Date(y, m, d, hour);
  return today > now ? today : new Date(y, m, d + 1, hour);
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

/** The fields the focus queue reads. Structural, so a resolved entry fits. */
export interface QueueEntry {
  id: string;
  ticked: boolean;
  skippedAt?: string;
}

/**
 * The focus queue (FS-BQ6GA R20): what Focus mode serves, in order. The
 * entries not ticked for the day, the not-skipped ones first in position
 * order (the order given), then the skipped ones by skip time, oldest first,
 * so a skip sends an entry to the end. Never stored: a tick takes an entry
 * out, and an untick puts it back where its position or its skip time says,
 * its skip kept. Pass the plan's entries on screen, dismissed ones already
 * out: the counter's N excludes them too (R43).
 */
export function focusQueue<E extends QueueEntry>(entries: readonly E[]): E[] {
  const open = entries.filter((e) => !e.ticked);
  const skipTime = (e: E) => Date.parse(e.skippedAt ?? '');
  // Array.prototype.sort is stable: two skipped at the same instant keep
  // their positions.
  const skipped = open
    .filter((e) => e.skippedAt !== undefined)
    .sort((a, b) => skipTime(a) - skipTime(b));
  return [...open.filter((e) => e.skippedAt === undefined), ...skipped];
}

/**
 * The stamp an optimistic skip takes until the server's arrives (FS-BQ6GA
 * R50): now, or just after the latest skip among `entries` when that is
 * later. The other skips were stamped by the server's clock, and a skip
 * stamped earlier than one of them would sort ahead of it, not at the end.
 */
export function skipStamp(
  entries: readonly Pick<QueueEntry, 'skippedAt'>[],
  now: Date
): string {
  const latest = Math.max(
    ...entries.map((e) => (e.skippedAt ? Date.parse(e.skippedAt) : -Infinity))
  );
  return new Date(Math.max(now.getTime(), latest + 1)).toISOString();
}

/**
 * How Focus mode presents the queue (FS-BQ6GA U4, R59–R62), one per user. The
 * API's `FocusStyle`, named here so these rules stay free of the API module.
 */
export type FocusStyle = 'spotlight' | 'up_next' | 'path' | 'deck';

const FOCUS_STYLES: readonly FocusStyle[] = ['spotlight', 'up_next', 'path', 'deck'];

/** The style to render in: Up next, the default, for one this client doesn't know (R70). */
export const focusStyleOf = (value: string | undefined): FocusStyle =>
  FOCUS_STYLES.find((s) => s === value) ?? 'up_next';

/**
 * The line over the current to-do (FS-BQ6GA R43): "k of N", N the plan's
 * entries on screen and k the ticked ones plus one; the eyebrow "Start here"
 * while nothing is ticked, then "Next up" on Spotlight and "Now" elsewhere.
 */
export function focusCounter(
  entries: readonly QueueEntry[],
  style: FocusStyle
): { count: string; eyebrow: string } {
  const ticked = entries.filter((e) => e.ticked).length;
  return {
    count: `${ticked + 1} of ${entries.length}`,
    eyebrow:
      ticked === 0 ? 'Start here' : style === 'spotlight' ? 'Next up' : 'Now',
  };
}

/** One step on Path's rail (FS-BQ6GA R61). */
export interface PathStep<E> {
  entry: E;
  /** Ticked for the day; the current to-do (the queue's first); still to come. */
  state: 'done' | 'current' | 'later';
  /**
   * The link from the step before, on a later step: its why, shown as
   * "↳ <why>" (S9: the links are the whys). Absent with no why.
   */
  link?: string;
}

/**
 * Path's steps (FS-BQ6GA R61): every entry on the rail, the ticked ones
 * first in position order, then the focus queue, whose first is current.
 */
export function pathSteps<E extends QueueEntry & { reason: string }>(
  entries: readonly E[]
): PathStep<E>[] {
  const done = entries
    .filter((e) => e.ticked)
    .map((entry): PathStep<E> => ({ entry, state: 'done' }));
  const queued = focusQueue(entries).map(
    (entry, i): PathStep<E> => ({
      entry,
      state: i === 0 ? 'current' : 'later',
      ...(i > 0 && entry.reason ? { link: entry.reason } : {}),
    })
  );
  return [...done, ...queued];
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
 * My day's entries once an order's response lands (FS-BQ6GA R7, R55). Unlike
 * an add's, the response wins outright: it carries the new positions, the
 * whys and the cleared skips, and My day's ticks and removes waited on it
 * (R54). Only an add can land meanwhile: an entry on screen the response
 * doesn't know of stays, at the end, where the server put it too. An entry
 * removed here never comes back.
 *
 * With the arguments swapped it serves the other way round: a read or an add
 * the server built before an order, landing after it, keeps the order on
 * screen and only brings what that order didn't know of, last.
 */
export function adoptOrdered<E extends { id: string }>(
  onScreen: readonly E[],
  served: readonly E[],
  removed: ReadonlySet<string>
): E[] {
  const known = new Set(served.map((e) => e.id));
  return [...served, ...onScreen.filter((e) => !known.has(e.id))].filter(
    (e) => !removed.has(e.id)
  );
}

/**
 * What My day offers about Order my day (FS-BQ6GA R53, R56). `ordered`: an
 * entry has a why, so FireIntelligence ordered the day. `canOrder`: 2 or more
 * entries are unticked; with fewer the server would keep the order without a
 * call (R2), so the card offers no order to make.
 */
export function orderOffer(
  entries: readonly { ticked: boolean; reason: string }[]
): { ordered: boolean; canOrder: boolean } {
  return {
    ordered: entries.some((e) => e.reason !== ''),
    canOrder: entries.filter((e) => !e.ticked).length >= 2,
  };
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
