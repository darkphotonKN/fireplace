'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createChecklistItem,
  fetchChecklist,
  updateChecklistItem,
} from '@/services/api';
import type { ChecklistItem } from '@/api/checklists';
import { ApiError } from '@/api/client';
import {
  getCustomDayPlan,
  getDayPlan,
  planMyDay,
  removeCustomDayPlanEntry,
  setItemRevisions,
  tickDayPlanEntry,
  untickDayPlanEntry,
  type CustomDayPlan,
  type DayPlan,
  type DayPlanEntry,
  type DayPlanSettings,
} from '@/api/insights';
import { readMilestones } from '@/lib/milestones';
import {
  mergeAddedEntries,
  planDate,
  resetOf,
  resolveDayPlan,
  resolveMyDay,
  restoreEntry,
  sameReset,
  toggled,
  type ResetDay,
  type ResolvedEntry,
} from '@/lib/dayPlan';
import { announcePlanItemsChanged } from '@/lib/planItemsChanged';
import {
  saveHours,
  useHoursSaver,
  type HoursAnswer,
} from '@/components/DayPlanHours';
import { useResetSaver } from '@/components/DayPlanReset';
import { useDailyReset } from '@/components/useDailyReset';
import type { DoneAsk } from '@/components/DayPlanRows';

/**
 * The Day plan card's two plans and everything done to them (FS-02JBZ
 * R62–R83, FS-QVWTD R23–R35): the reads, FireIntelligence's draw, and the
 * day ticks, Don't revise, Add, dismiss and Remove both plans' rows share.
 * `DayPlanSection` is the view over it.
 *
 * Opening the page only READS the day plan (ADR-0019, D7): `plan` and
 * `answerAndPlan`, behind Cook up my day and Plan again, are the only draws.
 * Nothing done to My day draws.
 *
 * Self-contained: every entry points at the plan's long-term items, so the
 * hook reads that list itself and acts on it through the existing item
 * endpoints. The rules for which entries still make sense live in
 * `lib/dayPlan`.
 *
 * Day ticks and the revisions switch are the item's, not the entry's (D8), so
 * both plans' rows for one item move and wait together (R32). Every response
 * that can land late is guarded: a read or draw yields to a newer one, and an
 * add to My day yields to the day moving on and to what this tab did since.
 *
 * The day both plans belong to is the plan date under the plan's daily reset
 * (FS-KK5FT R33–R36), held by `useDailyReset`: cached per plan so the first
 * read picks it, taken from every read, draw and save, and rolled over by
 * its timer at the next boundary as well as on focus, a tab switch and
 * before a draw. The Daily reset block's saves land here too (R41, R42).
 */

/** `gone` is a 404 (R70): the page's own "not here" state applies. */
export type DayPlansStatus = 'loading' | 'ready' | 'failed' | 'gone';

/**
 * What the last Plan my day / Plan again said, until the next one.
 * `hours-unsaved`: the first ask's save failed but the plan was drawn (R110).
 */
export type PlanNotice = 'unchanged' | 'failed' | 'hours-unsaved' | null;

/** The redraw cap is spent (R15). The client's `ErrorCode` list predates it. */
const REFRESH_LIMIT_REACHED = 'BRIEF_REFRESH_LIMIT_REACHED';

/** The checklist's copy for a failed create, reused as is (R73). */
const ADD_FAILED = 'Failed to add suggested task. Please try again.';

/** A tick on an entry that can't be ticked as it stands (R26, R79). */
const NOT_TICKABLE = 'DAY_PLAN_ENTRY_NOT_TICKABLE';

/** A tick on an entry from a draw another tab replaced: the entry is gone. */
const NOT_FOUND = 'NOT_FOUND';

const MARK_DONE_FAILED = "Couldn't mark it done. Please try again.";

/** How long "Also mark '<item>' done?" stays (S12). */
const ASK_MS = 8_000;

/** What a row shows about its own requests in flight. */
export type RowState = {
  /** A new step that Add has made into an item (R76). */
  added: boolean;
  adding: boolean;
  /** The item's tick or untick is in flight, from either plan's row. */
  ticking: boolean;
  /** The item's revisions switch is in flight, from either plan's row. */
  switching: boolean;
};

export function useDayPlans(
  planId: string,
  {
    onNewDay,
  }: {
    /** A new day (or plan) starts: the view drops what belonged to the old. */
    onNewDay: () => void;
  }
) {
  const [status, setStatus] = useState<DayPlansStatus>('loading');
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [dayPlan, setDayPlan] = useState<DayPlan | null>(null);
  // My day (FS-QVWTD): the custom day plan for the same date.
  const [customPlan, setCustomPlan] = useState<CustomDayPlan | null>(null);
  const [removeFailed, setRemoveFailed] = useState(false);
  // Per day and per page view: a reload brings dismissed entries back (S18).
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  // Entry id → the item Add created from it: the id its first tick binds (R76).
  const [added, setAdded] = useState<ReadonlyMap<string, string>>(new Map());
  const [adding, setAdding] = useState<ReadonlySet<string>>(new Set());
  // Items with a tick or untick in flight: one request per item at a time.
  // Keyed by item, not entry: the tick is the item's (D8), so both plans'
  // rows for it wait together (FS-QVWTD R32).
  const [ticking, setTicking] = useState<ReadonlySet<string>>(new Set());
  // Items with a revisions switch in flight, likewise.
  const [switching, setSwitching] = useState<ReadonlySet<string>>(new Set());
  const [ask, setAsk] = useState<DoneAsk | null>(null);
  const [planning, setPlanning] = useState(false);
  const [notice, setNotice] = useState<PlanNotice>(null);
  const [error, setError] = useState<string | null>(null);
  // The first ask's last answer, so its retry sends it again (R110).
  const [lastAnswer, setLastAnswer] = useState<{ minutes: HoursAnswer } | null>(
    null
  );

  // The date the day plan on screen belongs to, and a counter so a read that
  // lost a race never writes over a newer one.
  const dayRef = useRef<string>('');
  const readRef = useRef(0);
  // My day's entries removed this day: an add's response read before the
  // remove reached the server must not bring one back (FS-QVWTD R35).
  const removedRef = useRef<Set<string>>(new Set());
  // The items as they stand, for a callback that outlives its render.
  const itemsRef = useRef(items);
  itemsRef.current = items;
  // Both plans as they stand, likewise.
  const plansRef = useRef([dayPlan, customPlan] as const);
  plansRef.current = [dayPlan, customPlan];
  const onNewDayRef = useRef(onNewDay);
  onNewDayRef.current = onNewDay;
  // The plan the card shows now: an add for one it showed before is dropped.
  const planRef = useRef(planId);
  planRef.current = planId;

  // The daily reset the card picks its day by (FS-KK5FT R33–R36). At its
  // boundary a visible page starts the new day; on a hidden one the
  // visibility check below does, when the user comes back. The callback only
  // runs when the timer fires, after this render has defined `startDay`.
  const daily = useDailyReset(planId, {
    onBoundary: () => {
      if (
        document.visibilityState !== 'hidden' &&
        daily.today() !== dayRef.current
      ) {
        startDay();
      }
    },
  });

  // The one way settings reach the card, from a read, a draw or a save: the
  // day plan on screen carries them and the daily reset follows them, so the
  // two never disagree (FS-KK5FT R35, R42; R114). With `plan`, that plan is
  // shown carrying them. Returns the day part of the reset they hold (R66).
  const adoptSettings = useCallback(
    (settings: DayPlanSettings, plan?: DayPlan): ResetDay => {
      setDayPlan((prev) => {
        const shown = plan ?? prev;
        return shown && { ...shown, settings };
      });
      return daily.adopt(settings);
    },
    [daily]
  );

  // The settings this tab saved last, and how many saves there have been. A
  // read or a draw takes the settings when it starts, so one that a save
  // overtook would bring the older ones back: the newer save wins when it
  // lands (R114; FS-KK5FT R35, R42).
  const savedRef = useRef<{ count: number; settings: DayPlanSettings | null }>(
    { count: 0, settings: null }
  );
  // What a read or draw that started after `savesBefore` saves brought back,
  // unless a save landed meanwhile: then what that save stored.
  const latest = useCallback(
    (served: DayPlanSettings, savesBefore: number): DayPlanSettings => {
      const saved = savedRef.current;
      return saved.count !== savesBefore && saved.settings
        ? saved.settings
        : served;
    },
    []
  );

  // Both plans and the items for one date, together: an entry can't be
  // judged without the items, and the two plans share ticks, so one failure
  // fails the whole card (FS-QVWTD R24, S10).
  const readPlans = useCallback(
    (day: string) =>
      Promise.all([
        getDayPlan(planId, day),
        getCustomDayPlan(planId, day),
        fetchChecklist(planId, 'longterm'),
      ]),
    [planId]
  );

  // The day under the reset the card holds, read with the skeleton or
  // without it (a save's re-read keeps the card, and its settings view, in
  // place). When the read's setting gives another date, that date is read at
  // once instead, once: the second read's setting is only adopted (R35).
  const readDay = useCallback(
    async (skeleton: boolean) => {
      const read = ++readRef.current;
      const savesBefore = savedRef.current.count;
      const held = daily.current();
      let day = planDate(held, new Date());
      dayRef.current = day;
      if (skeleton) setStatus('loading');
      try {
        let next = await readPlans(day);
        if (read !== readRef.current) return;
        let settings = latest(next[0].settings, savesBefore);
        const served = adoptSettings(settings);
        const servedDay = planDate(served, new Date());
        if (!sameReset(served, held) && servedDay !== day) {
          day = servedDay;
          dayRef.current = day;
          next = await readPlans(day);
          if (read !== readRef.current) return;
          settings = latest(next[0].settings, savesBefore);
        }
        const [nextPlan, nextCustom, nextItems] = next;
        adoptSettings(settings, nextPlan);
        setCustomPlan(nextCustom);
        setItems(nextItems);
        setStatus('ready');
      } catch (err) {
        if (read !== readRef.current) return;
        if (err instanceof ApiError && err.status === 404) {
          setStatus('gone');
          return;
        }
        // Quiet by design (R71): out-of-range dates and 503s land here too.
        console.error('Failed to load the day plan:', err);
        setStatus('failed');
      }
    },
    [daily, readPlans, latest, adoptSettings]
  );

  // "Also mark done?" goes away on its own (S12).
  useEffect(() => {
    if (!ask) return;
    const timer = setTimeout(() => setAsk(null), ASK_MS);
    return () => clearTimeout(timer);
  }, [ask]);

  // A new day (or plan) starts clean: what was dismissed, added or removed
  // belonged to the day plan it was done to. `startDayQuietly` reads it
  // without the skeleton.
  const beginDay = useCallback(
    (skeleton: boolean) => {
      removedRef.current = new Set();
      setDismissed(new Set());
      setAdded(new Map());
      setRemoveFailed(false);
      setAsk(null);
      setNotice(null);
      setError(null);
      onNewDayRef.current();
      readDay(skeleton);
    },
    [readDay]
  );
  const startDay = useCallback(() => beginDay(true), [beginDay]);
  const startDayQuietly = useCallback(() => beginDay(false), [beginDay]);

  // A plan's first read takes its day from the plan's cached reset (R34).
  useEffect(() => {
    startDay();
  }, [startDay]);

  // A fresh read of the same day without the skeleton, for when the day plan
  // on screen turned out stale (R79). It yields to any read or draw started
  // meanwhile, and to the day moving on. A setting that gives another date
  // (changed on another device) starts that day instead (R35).
  const refresh = useCallback(async () => {
    const read = readRef.current;
    const day = dayRef.current;
    const savesBefore = savedRef.current.count;
    try {
      const [nextPlan, nextCustom, nextItems] = await readPlans(day);
      if (read !== readRef.current || day !== dayRef.current) return;
      const settings = latest(nextPlan.settings, savesBefore);
      if (planDate(resetOf(settings), new Date()) !== day) {
        adoptSettings(settings);
        startDayQuietly();
        return;
      }
      adoptSettings(settings, nextPlan);
      // A Remove made while this read was in flight stays (R35).
      setCustomPlan({
        ...nextCustom,
        entries: nextCustom.entries.filter((e) => !removedRef.current.has(e.id)),
      });
      setItems(nextItems);
    } catch (err) {
      // Keep what is on screen; the next return to the page reads again.
      console.error('Failed to re-read the day plan:', err);
    }
  }, [readPlans, latest, adoptSettings, startDayQuietly]);

  // Coming back to the page: a new plan date (the daily reset's, FS-KK5FT
  // R36) reads that day's plan (R64); the same day re-reads the items only,
  // so an item finished elsewhere renders done. Focus and visibilitychange
  // both fire on a tab switch; one read covers both.
  useEffect(() => {
    let inFlight = false;
    const reread = async () => {
      if (document.visibilityState === 'hidden' || inFlight) return;
      if (daily.today() !== dayRef.current) {
        startDay();
        return;
      }
      const read = readRef.current;
      inFlight = true;
      try {
        const nextItems = await fetchChecklist(planId, 'longterm');
        if (read === readRef.current) setItems(nextItems);
      } catch {
        // Keep what is on screen; the next return tries again.
      } finally {
        inFlight = false;
      }
    };
    window.addEventListener('focus', reread);
    document.addEventListener('visibilitychange', reread);
    return () => {
      window.removeEventListener('focus', reread);
      document.removeEventListener('visibilitychange', reread);
    };
  }, [planId, startDay, daily]);

  const groups = useMemo(
    () =>
      resolveDayPlan(dayPlan?.groups ?? [], items)
        .map((g) => ({
          ...g,
          entries: g.entries.filter((e) => !dismissed.has(e.id)),
        }))
        .filter((g) => g.entries.length > 0),
    [dayPlan, items, dismissed]
  );
  const hasMilestones = useMemo(
    () => readMilestones(items).total > 0,
    [items]
  );
  // Items already in My day: the picker shows them as Added (R35).
  const myDayItemIds = useMemo(
    () =>
      new Set(
        (customPlan?.entries ?? []).flatMap((e) => (e.itemId ? [e.itemId] : []))
      ),
    [customPlan]
  );
  // My day's entries: snapshots with their own state. An archived or deleted
  // to-do's entry is hidden; the to-do's done and later edits never show
  // (FS-QVWTD §Change: My day keeps its own state).
  const myDayEntries = useMemo(
    () => resolveMyDay(customPlan?.entries ?? [], items),
    [customPlan, items]
  );

  const dropAsk = () => setAsk(null);

  // Add on a new step (R73, R84).
  const addStep = async (entry: ResolvedEntry) => {
    if (!entry.parentItemId || adding.has(entry.id)) return;
    setAsk(null);
    setAdding((prev) => toggled(prev, entry.id, true));
    setError(null);
    try {
      // A long-term child of the entry's parent, never a daily item (R73, R84).
      const created = await createChecklistItem(entry.text, planId, 'longterm', {
        type: 'task',
        parentId: entry.parentItemId,
      });
      setItems((prev) => [...prev, created]);
      setAdded((prev) => new Map(prev).set(entry.id, created.id));
      announcePlanItemsChanged(planId);
    } catch (err) {
      console.error('Failed to add day plan step:', err);
      setError(ADD_FAILED);
    } finally {
      setAdding((prev) => toggled(prev, entry.id, false));
    }
  };

  const dismiss = (entry: ResolvedEntry) => {
    setAsk(null);
    setDismissed((prev) => new Set(prev).add(entry.id));
  };

  const setTickingOf = (itemId: string, on: boolean) =>
    setTicking((prev) => toggled(prev, itemId, on));

  // The item an entry's tick is about: an existing item's, or the step a new
  // step was added as (R76). A new step not yet added has none; its own id
  // stands in, since nothing else can tick it.
  const itemOf = (entry: ResolvedEntry): string =>
    entry.itemId ?? added.get(entry.id) ?? entry.addedItemId ?? entry.id;

  // An entry lives in one plan; patching both finds it wherever it is.
  const patchEntries = (
    match: (e: DayPlanEntry) => boolean,
    patch: Partial<DayPlanEntry>
  ) => {
    setDayPlan((prev) => prev && withEntries(prev, match, patch));
    setCustomPlan(
      (prev) => prev && { ...prev, entries: patched(prev.entries, match, patch) }
    );
  };
  const patchEntry = (entryId: string, patch: Partial<DayPlanEntry>) =>
    patchEntries((e) => e.id === entryId, patch);
  // A day tick and the revisions switch are the item's, not the entry's: the
  // same item's row in the other plan follows at once (FS-QVWTD R32, D8).
  const patchItem = (itemId: string, patch: Partial<DayPlanEntry>) =>
    patchEntries((e) => e.itemId === itemId, patch);

  // The day tick (R75), optimistic. A new step ticks with the item it was
  // added as (R76); the server binds the entry to it and returns it as an
  // existing item. `done` is left alone (R28).
  const tick = async (entry: ResolvedEntry) => {
    const bindTo =
      entry.kind === 'new_step'
        ? added.get(entry.id) ?? entry.addedItemId
        : undefined;
    const itemId = entry.itemId ?? bindTo;
    // No tick while a redraw is in flight: the redraw could drop it.
    if (!itemId || planning || ticking.has(itemId)) return;

    setTickingOf(itemId, true);
    patchEntry(entry.id, { ticked: true });
    patchItem(itemId, { ticked: true });
    const item = items.find((i) => i.id === itemId);
    // Replaces any open ask: ticking is the "other action" that drops it.
    setAsk(
      item && !item.done ? { entryId: entry.id, itemId, text: entry.text } : null
    );
    try {
      // Only the tick and a new step's binding come from the echo. Not an
      // existing item's revisions switch: that is `setRevisions`'s, and one
      // flipped while this tick was in flight is newer than the echo. A new
      // step had no switch to flip, so the one its binding brings is the
      // echo's (a learning plan's, R80).
      const echo = await tickDayPlanEntry(entry.id, bindTo);
      patchEntry(entry.id, {
        kind: echo.kind,
        itemId: echo.itemId,
        ticked: echo.ticked,
        ...(entry.kind === 'new_step'
          ? { revisionsEnabled: echo.revisionsEnabled }
          : {}),
      });
    } catch (err) {
      patchEntry(entry.id, { ticked: false });
      patchItem(itemId, { ticked: false });
      setAsk((prev) => (prev?.entryId === entry.id ? null : prev));
      // Switch on the domain code, never on `detail` (ADR-0004).
      if (
        err instanceof ApiError &&
        (err.code === NOT_TICKABLE || err.code === NOT_FOUND)
      ) {
        // The plan moved on under the day plan (an item archived, deleted),
        // or another tab drew a new plan and this entry went with the old
        // one: quietly read what is true now (R79).
        refresh();
      } else {
        console.error('Failed to tick the day plan entry:', err);
      }
    } finally {
      setTickingOf(itemId, false);
    }
  };

  const untick = async (entry: ResolvedEntry) => {
    const key = itemOf(entry);
    if (planning || ticking.has(key)) return;
    setAsk(null);
    setTickingOf(key, true);
    // Unticking removes the item's tick, whichever plan it came from (R13).
    const setTicked = (ticked: boolean) =>
      entry.itemId
        ? patchItem(entry.itemId, { ticked })
        : patchEntry(entry.id, { ticked });
    setTicked(false);
    try {
      await untickDayPlanEntry(entry.id);
    } catch (err) {
      setTicked(true);
      console.error('Failed to untick the day plan entry:', err);
    } finally {
      setTickingOf(key, false);
    }
  };

  const toggleTick = (entry: ResolvedEntry) =>
    entry.ticked ? untick(entry) : tick(entry);

  // The "Don't revise" switch (R80), optimistic: it is the item's switch, so
  // the label follows it at once (an off switch cancels the open revision,
  // R47). Sent by item and tracked per item, like a tick.
  const setRevisions = async (entry: ResolvedEntry, enabled: boolean) => {
    const { itemId } = entry;
    if (!itemId || switching.has(itemId)) return;
    setAsk(null);
    setSwitching((prev) => toggled(prev, itemId, true));
    patchItem(itemId, { revisionsEnabled: enabled });
    try {
      await setItemRevisions(itemId, planId, enabled);
    } catch (err) {
      patchItem(itemId, { revisionsEnabled: !enabled });
      console.error('Failed to switch revisions for the item:', err);
    } finally {
      setSwitching((prev) => toggled(prev, itemId, false));
    }
  };

  const rowState = (entry: ResolvedEntry): RowState => ({
    added: added.has(entry.id) || !!entry.addedItemId,
    adding: adding.has(entry.id),
    ticking: ticking.has(itemOf(entry)),
    switching: !!entry.itemId && switching.has(entry.itemId),
  });

  // Remove (FS-QVWTD R31), optimistic: the row goes at once and comes back
  // where it stood if the call fails. A 404 means it is already gone (S6).
  // The day tick on its item stays (D7).
  const remove = async (entry: ResolvedEntry) => {
    const index = customPlan?.entries.findIndex((e) => e.id === entry.id) ?? -1;
    if (!customPlan || index < 0) return;
    const removed = customPlan.entries[index];
    // What stood before it, by id: other removes or adds may land before
    // this one fails, so a position would be stale by then.
    const before = customPlan.entries.slice(0, index).map((e) => e.id);
    removedRef.current.add(entry.id);
    setAsk(null);
    setRemoveFailed(false);
    setCustomPlan(
      (prev) =>
        prev && { ...prev, entries: prev.entries.filter((e) => e.id !== entry.id) }
    );
    try {
      await removeCustomDayPlanEntry(entry.id);
    } catch (err) {
      // Switch on the domain code, never on `detail` (ADR-0004).
      if (err instanceof ApiError && err.code === NOT_FOUND) return;
      console.error('Failed to remove the entry from My day:', err);
      removedRef.current.delete(removed.id);
      setCustomPlan(
        (prev) =>
          prev && {
            ...prev,
            entries: restoreEntry(prev.entries, removed, before),
          }
      );
      setRemoveFailed(true);
    }
  };

  // The picker added a to-do: the plan it returned is My day now (R35), as
  // of when the server took the add. A response for a day (past the
  // day's turn, FS-KK5FT R36) or a plan the card has left is dropped. Otherwise what this
  // tab did to My day since wins: a remove or a tick made while the add was
  // in flight stays. A to-do made in the middle card since the last read
  // isn't among the items yet, and an entry with no item would read as
  // deleted, so read them again, under the same guards as any read.
  const customAdded = (next: CustomDayPlan) => {
    const day = dayRef.current;
    if (next.date !== day || next.planId !== planRef.current) return;
    setRemoveFailed(false);
    setCustomPlan((prev) => ({
      ...next,
      entries: mergeAddedEntries(
        prev?.entries ?? [],
        next.entries,
        removedRef.current
      ),
    }));
    const known = new Set(itemsRef.current.map((i) => i.id));
    if (next.entries.some((e) => e.itemId && !known.has(e.itemId))) {
      const read = readRef.current;
      fetchChecklist(planId, 'longterm')
        .then((nextItems) => {
          if (read === readRef.current && day === dayRef.current) {
            setItems(nextItems);
          }
        })
        .catch((err) => console.error('Failed to re-read the items:', err));
    }
  };

  // "Also mark done?" → Yes: the item's own `done`, through the existing item
  // update (R77), optimistic. The day tick stays as it is (R28).
  const markDone = async ({ itemId }: DoneAsk) => {
    setAsk(null);
    setError(null);
    const setDone = (done: boolean) =>
      setItems((prev) =>
        prev.map((i) => (i.id === itemId ? { ...i, done } : i))
      );
    setDone(true);
    try {
      const updated = await updateChecklistItem(itemId, { done: true }, planId);
      setItems((prev) => prev.map((i) => (i.id === itemId ? updated : i)));
      announcePlanItemsChanged(planId);
    } catch (err) {
      setDone(false);
      console.error('Failed to mark the item done:', err);
      setError(MARK_DONE_FAILED);
    }
  };

  // A save landed, from the first ask, the hours or the daily reset: what it
  // stored is the card's, and newer than any read or draw in flight.
  const settingsSaved = (settings: DayPlanSettings): ResetDay => {
    savedRef.current = { count: savedRef.current.count + 1, settings };
    return adoptSettings(settings);
  };

  // Takes the planning state if a draw can start now, and returns the read
  // it owns; null if not. Past the day's turn (FS-KK5FT R36) the plan on screen is
  // yesterday's, and today's is a read, not a redraw of the old one.
  const startPlanning = (): number | null => {
    if (!dayPlan || planning || dayPlan.refreshesRemaining <= 0) return null;
    if (daily.today() !== dayRef.current) {
      startDay();
      return null;
    }
    setPlanning(true);
    setNotice(null);
    setAsk(null);
    return ++readRef.current;
  };

  // The draw itself (R65, R68), under a planning state already taken. The
  // first draw of the day is free; the server says what is left in
  // `refreshesRemaining`. True when the new day plan was applied.
  const draw = async (read: number): Promise<boolean> => {
    const savesBefore = savedRef.current.count;
    try {
      // The items are read again alongside, so a step created since the last
      // read resolves. Best effort: a counted draw is already spent, so a
      // failed item read must not throw its entries away.
      const [next, nextItems] = await Promise.all([
        planMyDay(planId, dayRef.current),
        fetchChecklist(planId, 'longterm').catch(() => null),
      ]);
      if (read !== readRef.current) return false;
      if (nextItems) setItems(nextItems);
      if (dayPlan && isUnchangedRedraw(dayPlan, next)) {
        setNotice('unchanged');
      } else {
        // New entries replace the old; what was added or dismissed belonged
        // to entries that are gone.
        const kept = new Set(
          next.groups.flatMap((g) => g.entries.map((e) => e.id))
        );
        setAdded((prev) => keepOnlyKeys(prev, kept));
        setDismissed((prev) => keepOnly(prev, kept));
      }
      adoptSettings(latest(next.settings, savesBefore), next);
      return true;
    } catch (err) {
      if (read !== readRef.current) return false;
      // Switch on the domain code, never on `detail` (ADR-0004).
      if (err instanceof ApiError && err.code === REFRESH_LIMIT_REACHED) {
        // Another tab spent the last one; the stored plan is unchanged, so
        // the entries on screen stay and only the action retires (R68).
        setDayPlan((prev) => prev && { ...prev, refreshesRemaining: 0 });
        return false;
      }
      // Quiet, like a failed read (R71): the entries stay and the stored plan
      // is untouched, so retrying is correct (a 503 spends nothing).
      console.error('Failed to plan the day:', err);
      setNotice('failed');
      return false;
    }
  };

  // Plan my day and Plan again are the same call (R65, R68).
  const plan = async () => {
    const read = startPlanning();
    if (read === null) return;
    try {
      await draw(read);
    } finally {
      // Unconditional: a read that superseded this draw must not leave the
      // action stuck. Only one draw is ever in flight.
      setPlanning(false);
    }
  };

  // The first ask (R109): the answer is saved, then the day is drawn, under
  // one planning state. A failed save still plans, with whatever the server
  // holds (R110); a saved answer stops the ask even if the draw then fails
  // (R111).
  const answerAndPlan = async (minutes: HoursAnswer) => {
    const read = startPlanning();
    if (read === null) return;
    setLastAnswer({ minutes });
    try {
      const saved = await saveHours(planId, minutes);
      if (read !== readRef.current) return;
      if (saved.outcome === 'gone') {
        setStatus('gone'); // R70
        return;
      }
      if (saved.outcome === 'saved') settingsSaved(saved.settings);
      const drawn = await draw(read);
      if (drawn && saved.outcome === 'failed') setNotice('hours-unsaved');
    } finally {
      setPlanning(false);
    }
  };

  // The ask's retry: the last answer, saved again, then the draw (R110).
  const retryAnswer = () =>
    lastAnswer ? answerAndPlan(lastAnswer.minutes) : plan();

  // The cog's saves (R117). A success lands in the day plan's settings, which
  // the tooltip and the first ask read (R114, R118).
  const hours = useHoursSaver({
    planId,
    onSaved: settingsSaved,
    onGone: () => setStatus('gone'), // R70
  });

  // A saved daily reset (FS-KK5FT R42): the card's settings, the cache and
  // the timer follow it. A new plan date is read at once. Turning the reset
  // off while a plan on screen is `not_planned` reads the same date again,
  // so the carry shows now; otherwise the plans on screen stay (D7). keep
  // moves neither the date nor the boundary, so a save that changes only
  // keep reads nothing, `not_planned` or not, and re-arms nothing (R65).
  const resetSaved = (settings: DayPlanSettings) => {
    const wasOn = daily.current().enabled;
    const reset = settingsSaved(settings);
    if (planDate(reset, new Date()) !== dayRef.current) {
      startDayQuietly();
    } else if (
      wasOn &&
      !reset.enabled &&
      plansRef.current.some((p) => p?.status === 'not_planned')
    ) {
      refresh();
    }
  };
  const dailyReset = useResetSaver({
    planId,
    onSaved: resetSaved,
    onGone: () => setStatus('gone'), // R41, R70
  });

  return {
    status,
    dayPlan,
    customPlan,
    /** The date both plans on screen belong to: My day's adds are for it. */
    date: dayRef.current,
    /** FireIntelligence's groups, resolved, without dismissed entries. */
    groups,
    hasMilestones,
    myDayEntries,
    myDayItemIds,
    planning,
    notice,
    error,
    ask,
    removeFailed,
    hours,
    /** The Daily reset block's saves, from either cog (FS-KK5FT R41). */
    dailyReset,
    rowState,
    /** Reads the day again, with the skeleton: the failed read's Try again. */
    reload: startDay,
    plan,
    answerAndPlan,
    retryAnswer,
    dropAsk,
    addStep,
    dismiss,
    toggleTick,
    markDone,
    setRevisions,
    remove,
    customAdded,
  };
}

/**
 * Whether a draw came back as the plan already on screen, i.e. the rule gate
 * served the stored plan and spent nothing (R17, R68).
 *
 * The response carries no "gate served" flag, so this compares `generatedAt`:
 * a draw that reached the model was made at a new instant. Chosen over
 * "`refreshesRemaining` did not drop" because that count is shared by every
 * tab, so a count read earlier can be stale, while `generatedAt` names the
 * exact draw this tab is showing.
 */
function isUnchangedRedraw(onScreen: DayPlan, next: DayPlan): boolean {
  return (
    onScreen.status === 'planned' && next.generatedAt === onScreen.generatedAt
  );
}

const keepOnly = (
  ids: ReadonlySet<string>,
  kept: ReadonlySet<string>
): ReadonlySet<string> => new Set([...ids].filter((id) => kept.has(id)));

const keepOnlyKeys = <V,>(
  map: ReadonlyMap<string, V>,
  kept: ReadonlySet<string>
): ReadonlyMap<string, V> =>
  new Map([...map].filter(([id]) => kept.has(id)));

/** `entries` with every entry that `match`es patched. */
const patched = (
  entries: DayPlanEntry[],
  match: (e: DayPlanEntry) => boolean,
  patch: Partial<DayPlanEntry>
): DayPlanEntry[] => entries.map((e) => (match(e) ? { ...e, ...patch } : e));

/** The day plan with the entries that `match` patched, wherever they sit. */
function withEntries(
  plan: DayPlan,
  match: (e: DayPlanEntry) => boolean,
  patch: Partial<DayPlanEntry>
): DayPlan {
  return {
    ...plan,
    groups: plan.groups.map((g) => ({
      ...g,
      entries: patched(g.entries, match, patch),
    })),
  };
}
