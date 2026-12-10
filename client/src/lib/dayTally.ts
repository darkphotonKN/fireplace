/**
 * The Day plan section's ticked set, published on the page for the Today tally
 * (FS-7VZMC R35, R36, R38).
 *
 * The section (`useDayPlans`) already holds both of today's day plans,
 * FireIntelligence's and My day. Rather than read them a second time, the
 * tally reads what the section publishes here, keyed by plan id: the distinct
 * ticked entries on the plan date, optimistic ticks included, and whether the
 * day plans are loaded at all. A store with a subscription rather than a
 * window event: the tally may mount after the section has published, so it
 * needs the latest value, not only the next change.
 */

/** `failed` covers a failed read and a gone plan: either way the figure is "–". */
export type DayTallyStatus = 'loading' | 'ready' | 'failed';

export interface DayTally {
  status: DayTallyStatus;
  /** The plan date both day plans belong to (FS-KK5FT), not the local date (R37). */
  date: string;
  /** Distinct ticked entries: by item id, else by entry id. */
  ticked: ReadonlySet<string>;
}

/** What a day plan row needs for the tally: both plans' resolved entries have it. */
export interface TickableEntry {
  id: string;
  itemId?: string;
  ticked: boolean;
}

/**
 * The ticked entries of both plans together, an item ticked in both counted
 * once by its item id; an entry with no item (a new step not yet added) by its
 * entry id (R35).
 */
export function tickedKeys(entries: Iterable<TickableEntry>): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const e of entries) if (e.ticked) keys.add(e.itemId ?? e.id);
  return keys;
}

export interface DayTallyStore {
  /** The plan's latest tally; undefined when no section has published one. */
  get(planId: string): DayTally | undefined;
  publish(planId: string, tally: DayTally): void;
  /** The section left the page: there is no tally for the plan any more. */
  clear(planId: string): void;
  subscribe(onChange: () => void): () => void;
}

export function createDayTallyStore(): DayTallyStore {
  const tallies = new Map<string, DayTally>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((fn) => fn());

  return {
    get: (planId) => tallies.get(planId),
    publish(planId, tally) {
      tallies.set(planId, tally);
      notify();
    },
    clear(planId) {
      if (tallies.delete(planId)) notify();
    },
    subscribe(onChange) {
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
  };
}

/** The page's one store. */
export const dayTally = createDayTallyStore();
