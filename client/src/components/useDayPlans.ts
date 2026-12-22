'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import {
  createChecklistItem,
  fetchChecklist,
  updateChecklistItem,
} from '@/services/api';
import type { ChecklistItem } from '@/api/checklists';
import { ApiError, errorCode } from '@/api/client';
import {
  getCustomDayPlan,
  getDayPlan,
  orderCustomDayPlan,
  planMyDay,
  removeCustomDayPlanEntry,
  removeDayPlanEntry,
  setItemRevisions,
  skipDayPlanEntry,
  tickDayPlanEntry,
  untickDayPlanEntry,
  type CustomDayPlan,
  type DayPlan,
  type DayPlanEntry,
  type DayPlanSettings,
} from '@/api/insights';
import { isTask, readMilestones } from '@/lib/milestones';
import {
  adoptOrdered,
  mergeAddedEntries,
  planDate,
  resetOf,
  resolveDayPlan,
  resolveMyDay,
  restoreEntry,
  sameReset,
  skipStamp,
  toggled,
  type DayPlanView,
  type ResetDay,
  type ResolvedEntry,
} from '@/lib/dayPlan';
import {
  announcePlanItemsChanged,
  onPlanItemsChanged,
} from '@/lib/planItemsChanged';
import { dayTally, tickedKeys } from '@/lib/dayTally';
import {
  saveHours,
  useHoursSaver,
  type HoursAnswer,
} from '@/components/DayPlanHours';
import { useResetSaver } from '@/components/DayPlanReset';
import { useFocusStyleSaver } from '@/components/FocusStyleSettings';
import { useDailyReset } from '@/components/useDailyReset';
import type { DoneAsk, RemoveAsk } from '@/components/DayPlanRows';
import {
  useEntitlements,
  type EntitlementsValue,
} from '@/context/EntitlementsContext';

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
 *
 * The role's daily allowances (FS-Y3QMN R35) bound both generators on top of
 * insights' own caps: read from the entitlements, never counted here. A draw
 * or an order that the server answered refreshes them, since only the server
 * knows whether it counted. They count by the server's UTC day: a count whose
 * `day` isn't today's UTC date isn't shown, and is read again (R46).
 */

/** `gone` is a 404 (R70): the page's own "not here" state applies. */
export type DayPlansStatus = 'loading' | 'ready' | 'failed' | 'gone';

/**
 * What the last Plan my day / Plan again said, until the next one.
 * `hours-unsaved`: the first ask's save failed but the plan was drawn (R110).
 */
export type PlanNotice = 'unchanged' | 'failed' | 'hours-unsaved' | null;

/**
 * What the last Order my day said, until the next one or the next day
 * (FS-BQ6GA R55, R57). `ordered`: FireIntelligence ordered it. `kept`: it
 * kept your order. `spent`: no orders were left (a 429). `failed`: the call
 * failed and the plan is as it was.
 */
export type OrderNotice = 'ordered' | 'kept' | 'spent' | 'failed' | null;

/**
 * A role's daily allowance for one generator (FS-Y3QMN R35): how many are
 * left today, by the server's count, or null when the role has no limit.
 */
export type Allowance = { left: number | null };

/** Plan my day's and Order my day's limit keys (FS-Y3QMN D6). */
const PLAN_ALLOWANCE = 'day_plan_generations_per_day';
const ORDER_ALLOWANCE = 'custom_day_plan_generations_per_day';
type AllowanceKey = typeof PLAN_ALLOWANCE | typeof ORDER_ALLOWANCE;

/** Today's date on the UTC clock the allowances count by (FS-Y3QMN). */
const utcToday = () => new Date().toISOString().slice(0, 10);

/**
 * How long an automatic re-read of a stale count waits after one for the
 * same server day (R46): a client clock ahead of the server's keeps the count
 * looking stale after a re-read, and focus events mustn't turn that into a
 * stream of reads.
 */
const STALE_RETRY_MS = 60_000;

/** A refusal (429) per allowance: the server day and count it came at. */
type Refusals = Partial<Record<AllowanceKey, { day: string | null; used: number }>>;

/** A re-read settled: the value then on hand, and whether a read landed. */
type Reread = { value: EntitlementsValue; landed: boolean };

/** Whether the role has a day plan allowance at all. */
const hasLimit = (value: EntitlementsValue) =>
  value.limit(PLAN_ALLOWANCE) !== null || value.limit(ORDER_ALLOWANCE) !== null;

/**
 * The count on hand is for an earlier UTC day than the client's (R46): the
 * server's `day` isn't today's UTC date. Only a loaded read with a limit can
 * be; the member fallback carries no day. The client's clock decides "today",
 * so one running ahead reads the server's day as stale until a re-read
 * confirms it (`confirmedDay`).
 */
const isStale = (value: EntitlementsValue) =>
  value.status === 'loaded' &&
  value.day !== null &&
  value.day !== utcToday() &&
  hasLimit(value);

/**
 * One allowance as the card shows it (R35). A refusal held for this day and
 * count is none left. An untrusted (stale) count shows nothing, as no limit
 * would: a press reads it again first.
 */
const allowanceFor = (
  value: EntitlementsValue,
  refusedAt: Refusals,
  key: AllowanceKey,
  trusted: boolean
): Allowance => {
  const used = value.used(key);
  const refusal = refusedAt[key];
  if (refusal && refusal.day === value.day && refusal.used === used) {
    return { left: 0 };
  }
  const limit = value.limit(key);
  if (limit === null || !trusted) return { left: null };
  return { left: Math.max(0, limit - used) };
};

/** The redraw cap is spent (R15). The client's `ErrorCode` list predates it. */
const REFRESH_LIMIT_REACHED = 'BRIEF_REFRESH_LIMIT_REACHED';

/** The checklist's copy for a failed create, reused as is (R73). */
const ADD_FAILED = 'Failed to add suggested task. Please try again.';

/** A tick on an entry that can't be ticked as it stands (R26, R79). */
const NOT_TICKABLE = 'DAY_PLAN_ENTRY_NOT_TICKABLE';

/** A tick on an entry from a draw another tab replaced: the entry is gone. */
const NOT_FOUND = 'NOT_FOUND';

const MARK_DONE_FAILED = "Couldn't mark it done. Please try again.";

/** FireIntelligence's Remove failed and the entry is back (FS-9UZD3 R6). */
export const REMOVE_DRAWN_FAILED =
  "Couldn't remove it from today's plan. Please try again.";

/** How long "Also mark '<item>' done?" and Done for good's ask stay (S12; FS-9UZD3 R5). */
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
  /** The entry's Skip for now is in flight (FS-BQ6GA R51). */
  skipping: boolean;
  /**
   * My day's order is in flight and this row's tick waits on it (FS-BQ6GA
   * R54): a My day entry, or the same item's row in the other plan, whose
   * tick lands in My day too (FS-QVWTD R32).
   */
  ordering: boolean;
  /**
   * My day's order is in flight and holds this entry's Skip for now: a My
   * day entry only. A skip is the entry's, so the other plan's row for the
   * same item skips freely.
   */
  orderHoldsSkip: boolean;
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
  // The plan whose last Remove failed, so only that plan says so (FS-9UZD3 R6).
  const [removeFailed, setRemoveFailed] = useState<DayPlanView | null>(null);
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
  // Entries with a Skip for now in flight (FS-BQ6GA R51). By entry: a skip is
  // the entry's, not the item's.
  const [skipping, setSkipping] = useState<ReadonlySet<string>>(new Set());
  // The one open "Also mark done?".
  const [ask, setAsk] = useState<DoneAsk | null>(null);
  // Done for good's asks still waiting for an answer, oldest first (FS-9UZD3
  // R15, R16). Apart from `ask`: no timer and no other action drops one.
  const [removeAsks, setRemoveAsks] = useState<readonly RemoveAsk[]>([]);
  const [planning, setPlanning] = useState(false);
  const [notice, setNotice] = useState<PlanNotice>(null);
  // Order my day (FS-BQ6GA R54–R57): in flight, and what the last one said.
  const [ordering, setOrdering] = useState(false);
  const [orderNotice, setOrderNotice] = useState<OrderNotice>(null);
  const [error, setError] = useState<string | null>(null);
  // The first ask's last answer, so its retry sends it again (R110).
  const [lastAnswer, setLastAnswer] = useState<{ minutes: HoursAnswer } | null>(
    null
  );

  // The day plan allowances (FS-Y3QMN R35, R46). A refusal is held at the
  // server day and count it was refused at: the server said none are left,
  // so the action stays off until a read moves that count (another tab's
  // draw) or the day. A count from an earlier UTC day than the client's
  // (`isStale`) isn't shown as the answer: it is read again on mount, at the
  // UTC midnight it turns stale, on coming back to the tab, and before a
  // press, which then goes by the count that read brings.
  const entitlements = useEntitlements();
  const entitlementsRef = useRef(entitlements);
  entitlementsRef.current = entitlements;
  const [refusedAt, setRefusedAt] = useState<Refusals>({});
  // A stale day a re-read landed on and left in place: the server still
  // counts on it (the client's clock runs ahead), so its count is the answer.
  const [confirmedDay, setConfirmedDay] = useState<string | null>(null);
  const stale = isStale(entitlements);
  const trusted = !stale || entitlements.day === confirmedDay;
  const allowances = {
    plan: allowanceFor(entitlements, refusedAt, PLAN_ALLOWANCE, trusted),
    order: allowanceFor(entitlements, refusedAt, ORDER_ALLOWANCE, trusted),
  };
  // The server answered a generator: whether it counted is the server's to
  // say (a stored plan, rules or kept don't), so read the count again.
  const answered = (key: AllowanceKey) => {
    if (entitlements.limit(key) !== null) void entitlements.refresh();
  };
  const refused = (key: AllowanceKey) => {
    const now = entitlementsRef.current;
    setRefusedAt((prev) => ({
      ...prev,
      [key]: { day: now.day, used: now.used(key) },
    }));
    void now.refresh();
  };

  // The stale count read again, one read at a time: a press, a focus and the
  // mount share it. It resolves once the read has settled and rendered, with
  // the value then on hand and whether a read landed at all (a failed read
  // keeps the old value, which stays unconfirmed).
  const rereadRef = useRef<Promise<Reread> | null>(null);
  const renderedRef = useRef<(() => void) | null>(null);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  // The last re-read sent: an automatic one for the same day waits
  // STALE_RETRY_MS after it, so a server still on that day isn't asked in a
  // loop (only a press asks again sooner, one press at a time).
  const triedRef = useRef<{ day: string | null; at: number } | null>(null);
  useEffect(() => {
    const done = renderedRef.current;
    renderedRef.current = null;
    done?.();
  });
  const reread = useCallback((): Promise<Reread> => {
    if (rereadRef.current) return rereadRef.current;
    const sent = entitlementsRef.current;
    triedRef.current = { day: sent.day, at: Date.now() };
    const settled = () =>
      new Promise<void>((resolve) => {
        renderedRef.current = resolve;
        rerender();
      });
    const run = sent
      .refresh()
      .catch(() => {})
      .then(settled)
      .then((): Reread => {
        const value = entitlementsRef.current;
        const landed = value !== sent;
        if (landed && value.day !== null && value.day === sent.day) {
          setConfirmedDay(value.day);
        }
        return { value, landed };
      })
      .finally(() => {
        rereadRef.current = null;
      });
    rereadRef.current = run;
    return run;
  }, []);
  // Mount, focus, visibility and the UTC midnight: read a stale count again,
  // unless one is in flight or one for the same day went out lately.
  const rereadIfStale = useCallback(() => {
    const value = entitlementsRef.current;
    if (!isStale(value) || rereadRef.current) return;
    const tried = triedRef.current;
    if (tried && tried.day === value.day && Date.now() - tried.at < STALE_RETRY_MS) {
      return;
    }
    void reread();
  }, [reread]);
  useEffect(() => {
    if (stale) rereadIfStale();
  }, [stale, entitlements.day, rereadIfStale]);
  // A tab left open: at the next UTC midnight the count on hand turns stale.
  // One timer per server day held, and only for a role with a limit; it only
  // renders, and the rule above does the read.
  const limited = hasLimit(entitlements);
  useEffect(() => {
    if (entitlements.status !== 'loaded' || !limited) return;
    const now = Date.now();
    const midnight = new Date(now);
    midnight.setUTCHours(24, 0, 0, 0);
    const timer = setTimeout(rerender, midnight.getTime() - now);
    return () => clearTimeout(timer);
  }, [entitlements.status, entitlements.day, limited]);
  // Before a press: whether the allowance lets it go ahead, by a fresh count
  // when the one on hand is stale. Only the server's count refuses; a read
  // that failed lets the press go, and the server's 429 is handled by code.
  const allowedNow = async (key: AllowanceKey): Promise<boolean> => {
    let value = entitlementsRef.current;
    let trustedNow = !isStale(value) || value.day === confirmedDay;
    if (!trustedNow) {
      const fresh = await reread();
      value = fresh.value;
      trustedNow = !isStale(value) || fresh.landed;
    }
    return allowanceFor(value, refusedAt, key, trustedNow).left !== 0;
  };

  // The date the day plan on screen belongs to, and a counter so a read that
  // lost a race never writes over a newer one.
  const dayRef = useRef<string>('');
  const readRef = useRef(0);
  // Entries removed this day, from either plan: an add's response or a
  // re-read made before the remove reached the server must not bring one
  // back (FS-QVWTD R35, FS-9UZD3 R6).
  const removedRef = useRef<Set<string>>(new Set());
  // The items as they stand, for a callback that outlives its render.
  const itemsRef = useRef(items);
  itemsRef.current = items;
  // Both plans as they stand, likewise.
  const plansRef = useRef([dayPlan, customPlan] as const);
  plansRef.current = [dayPlan, customPlan];
  // Whether a draw is in flight now: an action that awaited first (Focus's
  // add, then tick) asks this, not the render it started in (FS-BQ6GA R51).
  const planningRef = useRef(planning);
  planningRef.current = planning;
  // Sets both at once, so the ref holds before the next render does.
  const setPlanningNow = (on: boolean) => {
    planningRef.current = on;
    setPlanning(on);
  };
  // The order in flight now, by its token, read live as `planningRef` is: a
  // tick after an awaited add must still wait on an order that started
  // meanwhile. A token, not a flag: a new day or plan lets go of the order in
  // flight, and that order settling late must not end a newer one's.
  const orderRef = useRef<number | null>(null);
  const orderTokensRef = useRef(0);
  const setOrderingNow = (token: number | null) => {
    orderRef.current = token;
    setOrdering(token !== null);
  };
  // How many orders this tab has adopted. A read or an add sent before one
  // landed was built from the order before it (FS-BQ6GA R55): when it lands,
  // My day's order on screen stands and it only brings what the order didn't
  // know of.
  const orderEpochRef = useRef(0);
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

  // My day as a read or an add served it. Unless an order landed after it was
  // sent: then it was built from the order before, so the order on screen
  // (its positions, its whys) stands, and only the entries it didn't know of
  // join it, last (FS-BQ6GA R55). A removed entry stays out. Within a day the
  // count of orders left only falls, so the lower one stands: a response
  // built before an order or a refusal (R57) doesn't give one back. My day on
  // screen for another day or plan has nothing to keep: it is served as is.
  const sinceOrder = useCallback(
    (
      served: CustomDayPlan,
      prev: CustomDayPlan | null,
      epoch: number
    ): CustomDayPlan => {
      if (!sameDay(prev, served)) return served;
      const ordersRemaining = Math.min(prev.ordersRemaining, served.ordersRemaining);
      return epoch === orderEpochRef.current
        ? { ...served, ordersRemaining }
        : {
            ...served,
            ordersRemaining,
            entries: adoptOrdered(served.entries, prev.entries, removedRef.current),
          };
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
      const epoch = orderEpochRef.current;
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
        setCustomPlan((prev) => sinceOrder(nextCustom, prev, epoch));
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
    [daily, readPlans, latest, adoptSettings, sinceOrder]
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
      setRemoveFailed(null);
      setAsk(null);
      setRemoveAsks([]);
      setNotice(null);
      // An order in flight belonged to the old day or plan: its response is
      // dropped, so the new one's card doesn't wait on it.
      orderRef.current = null;
      setOrdering(false);
      setOrderNotice(null);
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
    const epoch = orderEpochRef.current;
    try {
      const [nextPlan, nextCustom, nextItems] = await readPlans(day);
      if (read !== readRef.current || day !== dayRef.current) return;
      const settings = latest(nextPlan.settings, savesBefore);
      if (planDate(resetOf(settings), new Date()) !== day) {
        adoptSettings(settings);
        startDayQuietly();
        return;
      }
      // A Remove made while this read was in flight stays (R35; FS-9UZD3
      // R6), and so does an order that landed meanwhile.
      adoptSettings(settings, withoutEntries(nextPlan, removedRef.current));
      setCustomPlan((prev) =>
        sinceOrder(
          {
            ...nextCustom,
            entries: nextCustom.entries.filter(
              (e) => !removedRef.current.has(e.id)
            ),
          },
          prev,
          epoch
        )
      );
      setItems(nextItems);
    } catch (err) {
      // Keep what is on screen; the next return to the page reads again.
      console.error('Failed to re-read the day plan:', err);
    }
  }, [readPlans, latest, adoptSettings, startDayQuietly, sinceOrder]);

  // Coming back to the page: a new plan date (the daily reset's, FS-KK5FT
  // R36) reads that day's plan (R64); the same day re-reads the items only,
  // so an item finished elsewhere renders done. Focus and visibilitychange
  // both fire on a tab switch; one read covers both.
  // Coming back after the UTC day turned: the allowances are another day's.
  useEffect(() => {
    const comeBack = () => {
      if (document.visibilityState !== 'hidden') rereadIfStale();
    };
    window.addEventListener('focus', comeBack);
    document.addEventListener('visibilitychange', comeBack);
    return () => {
      window.removeEventListener('focus', comeBack);
      document.removeEventListener('visibilitychange', comeBack);
    };
  }, [rereadIfStale]);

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
  // Anything to plan from at all (FS-QVWTD §Change: Nothing to plan from): a
  // task, open or done. With none, Plan my day stores an empty plan and the
  // picker is empty. Done ones count: a learning plan's finished topics can
  // still have revisions due, which only the server sees.
  const hasTasks = useMemo(
    () => items.some((i) => isTask(i) && !i.archived),
    [items]
  );

  // The middle card wrote an item (a task added, a rename, a done, an archive
  // or a delete: FS-02JBZ R77, FS-9UZD3 R1-R2): re-read both day plans and the
  // items, quietly, so "nothing to plan from" gives way and a renamed or
  // removed to-do shows at once. `refresh` carries the guards of any quiet
  // read: a newer read or a new day drops it. The section's own announcements
  // are skipped (the dispatch is synchronous); it already holds what it wrote.
  const announcingRef = useRef(false);
  const announce = () => {
    announcingRef.current = true;
    try {
      announcePlanItemsChanged(planId);
    } finally {
      announcingRef.current = false;
    }
  };
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(
    () =>
      onPlanItemsChanged(planId, () => {
        if (announcingRef.current) return;
        void refreshRef.current();
      }),
    [planId]
  );
  // Items already in My day: the picker shows them as Added (R35).
  const myDayItemIds = useMemo(
    () =>
      new Set(
        (customPlan?.entries ?? []).flatMap((e) => (e.itemId ? [e.itemId] : []))
      ),
    [customPlan]
  );
  // My day's entries: their own state, the to-do's current title. An archived
  // or deleted to-do's entry is hidden; the to-do's done never shows
  // (FS-QVWTD §Change: My day keeps its own state, FS-9UZD3 R4).
  const myDayEntries = useMemo(
    () => resolveMyDay(customPlan?.entries ?? [], items),
    [customPlan, items]
  );

  // The Today tally's ticked figure (FS-7VZMC R35–R38): both plans' ticks as
  // the card shows them, optimistic ones included, published for the plan so
  // the tally needs no read of its own. Gone reads as failed: "–" either way.
  useEffect(() => {
    dayTally.publish(planId, {
      status: status === 'gone' ? 'failed' : status,
      date: dayRef.current,
      ticked: tickedKeys([...groups.flatMap((g) => g.entries), ...myDayEntries]),
    });
  }, [planId, status, groups, myDayEntries]);
  useEffect(() => () => dayTally.clear(planId), [planId]);

  const dropAsk = () => setAsk(null);

  // Add on a new step (R73, R84). Resolves to the item it created, or null
  // when there was nothing to add or the add failed (its error is shown).
  const addStep = async (entry: ResolvedEntry): Promise<string | null> => {
    if (!entry.parentItemId || adding.has(entry.id)) return null;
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
      announce();
      return created.id;
    } catch (err) {
      console.error('Failed to add day plan step:', err);
      setError(ADD_FAILED);
      return null;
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

  // Whether an entry's change waits on My day's order (FS-BQ6GA R54). Read
  // live: the order's response replaces My day, so a change made under it
  // would be lost. A skip is the entry's, so only a My day entry's waits. A
  // tick or untick is the item's, so the same item in the other plan waits
  // too: its tick would land in My day as well (FS-QVWTD R32).
  const waitsOnOrder = (
    entry: ResolvedEntry,
    { on = orderRef.current !== null, byItem = true } = {}
  ) => {
    if (!on) return false;
    const mine = plansRef.current[1]?.entries ?? [];
    const item = itemOf(entry);
    return mine.some(
      (e) => e.id === entry.id || (byItem && e.itemId === item)
    );
  };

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
  // existing item. `done` is left alone (R28). `created` is an item an add
  // just made from the entry, newer than this render's `added`. Null when no
  // tick starts; otherwise the item it is for and whether it held.
  const tick = (
    entry: ResolvedEntry,
    { created }: { created?: string } = {}
  ): { itemId: string; held: Promise<boolean> } | null => {
    const bindTo =
      entry.kind === 'new_step'
        ? created ?? added.get(entry.id) ?? entry.addedItemId
        : undefined;
    const itemId = entry.itemId ?? bindTo;
    // No tick while a redraw is in flight, read live: an add awaited before
    // this tick may have outlasted the render it started in (FS-BQ6GA R51).
    if (
      !itemId ||
      planningRef.current ||
      waitsOnOrder(entry) ||
      ticking.has(itemId)
    ) {
      return null;
    }

    setTickingOf(itemId, true);
    patchEntry(entry.id, { ticked: true });
    patchItem(itemId, { ticked: true });
    const held = (async () => {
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
        return true;
      } catch (err) {
        patchEntry(entry.id, { ticked: false });
        patchItem(itemId, { ticked: false });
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
        return false;
      } finally {
        setTickingOf(itemId, false);
      }
    })();
    return { itemId, held };
  };

  // List's tick (R75, R77): the day tick, and "Also mark '<item>' done?"
  // while it holds, unless the item is done already. It replaces any open
  // ask: ticking is the "other action" that drops it.
  const tickAndAsk = async (entry: ResolvedEntry) => {
    const started = tick(entry);
    if (!started) return;
    const { itemId, held } = started;
    const item = items.find((i) => i.id === itemId);
    setAsk(
      item && !item.done ? { entryId: entry.id, itemId, text: entry.text } : null
    );
    if (!(await held)) {
      setAsk((prev) => (prev?.entryId === entry.id ? null : prev));
    }
  };

  const untick = async (entry: ResolvedEntry) => {
    const key = itemOf(entry);
    if (planning || waitsOnOrder(entry) || ticking.has(key)) return;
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
    entry.ticked ? untick(entry) : tickAndAsk(entry);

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
    skipping: skipping.has(entry.id),
    ordering: waitsOnOrder(entry, { on: ordering }),
    orderHoldsSkip: waitsOnOrder(entry, { on: ordering, byItem: false }),
  });

  // Whether the entry's item is done: its own `done`, read live, for
  // My day's entries too, which never show it in List (FS-BQ6GA R48, R61).
  const itemDone = (entry: ResolvedEntry): boolean =>
    items.find((i) => i.id === itemOf(entry))?.done ?? false;

  // Focus mode's Done for today (FS-BQ6GA R47, R49): the day tick, without
  // the ask. A new step not yet added is added first and ticked bound to the
  // item it became; a failed add ticks nothing. Resolves to the item ticked.
  const doneForToday = async (entry: ResolvedEntry): Promise<string | null> => {
    setAsk(null);
    const unbound =
      entry.kind === 'new_step' && !added.has(entry.id) && !entry.addedItemId;
    const created = unbound ? await addStep(entry) : undefined;
    if (created === null) return null;
    const started = tick(entry, { created });
    return started && (await started.held) ? started.itemId : null;
  };

  // Focus mode's Done for good (FS-BQ6GA R48): the day tick, then the item's
  // own done once the tick holds. Each rolls back only its own part. An item
  // already done gets the tick only. Once both hold, it asks whether to take
  // the entry off the plan it was pressed in (FS-9UZD3 R15).
  const doneForGood = async (entry: ResolvedEntry, plan: DayPlanView) => {
    const itemId = await doneForToday(entry);
    if (!itemId) return;
    const done = itemsRef.current.find((i) => i.id === itemId)?.done;
    if (!done && !(await markDone({ itemId }))) return;
    setRemoveAsks((prev) => [
      ...prev.filter((a) => a.entryId !== entry.id),
      { entryId: entry.id, text: entry.text, plan },
    ]);
  };

  // The ask to show: the oldest whose entry is still in its plan, since a
  // redraw takes an entry with the old draw. It waits out a redraw, and on My
  // day an order, because its Remove would (FS-9UZD3 R16).
  const removeAsk =
    removeAsks.find((a) =>
      a.plan === 'myDay'
        ? !ordering && customPlan?.entries.some((e) => e.id === a.entryId)
        : dayPlan?.groups.some((g) => g.entries.some((e) => e.id === a.entryId))
    ) ?? null;
  const keepAsked = (asked: RemoveAsk) =>
    setRemoveAsks((prev) => prev.filter((a) => a !== asked));

  // Skip for now (FS-BQ6GA R50), optimistic: the entry goes to the end of the
  // queue at once, stamped now or just after the latest skip if the server's
  // clock is ahead, then takes the server's stamp. A failure puts
  // it back. A 404 means the entry went with a redraw that landed meanwhile
  // (R19: "lost with the old draw"), so the card quietly reads what is true.
  const skip = async (entry: ResolvedEntry) => {
    if (
      planningRef.current ||
      waitsOnOrder(entry, { byItem: false }) ||
      skipping.has(entry.id)
    ) {
      return;
    }
    setAsk(null);
    setSkipping((prev) => toggled(prev, entry.id, true));
    const was = entry.skippedAt;
    const [shownPlan, shownCustom] = plansRef.current;
    patchEntry(entry.id, {
      skippedAt: skipStamp(
        [
          ...(shownPlan?.groups.flatMap((g) => g.entries) ?? []),
          ...(shownCustom?.entries ?? []),
        ],
        new Date()
      ),
    });
    try {
      const echo = await skipDayPlanEntry(entry.id);
      patchEntry(entry.id, { skippedAt: echo.skippedAt });
    } catch (err) {
      patchEntry(entry.id, { skippedAt: was });
      // Switch on the domain code, never on `detail` (ADR-0004).
      if (err instanceof ApiError && err.code === NOT_FOUND) refresh();
      else console.error('Failed to skip the day plan entry:', err);
    } finally {
      setSkipping((prev) => toggled(prev, entry.id, false));
    }
  };

  // Remove (FS-QVWTD R31), optimistic: the row goes at once and comes back
  // where it stood if the call fails. A 404 means it is already gone (S6).
  // The day tick on its item stays (D7).
  const remove = async (entry: Pick<ResolvedEntry, 'id'>) => {
    const index = customPlan?.entries.findIndex((e) => e.id === entry.id) ?? -1;
    if (!customPlan || index < 0 || orderRef.current !== null) return;
    const removed = customPlan.entries[index];
    // What stood before it, by id: other removes or adds may land before
    // this one fails, so a position would be stale by then.
    const before = customPlan.entries.slice(0, index).map((e) => e.id);
    removedRef.current.add(entry.id);
    setAsk(null);
    setRemoveFailed(null);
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
      setRemoveFailed('myDay');
    }
  };

  // FireIntelligence's Remove (FS-9UZD3 R6, D6), optimistic as My day's: the
  // entry leaves its group at once (a group left empty is not shown) and
  // comes back where it stood if the call fails. A 404 means a redraw or
  // another tab took it already, so the card quietly reads what is true. It
  // waits on a draw in flight, as every other action does (FS-02JBZ R75).
  const removeDrawn = async (entry: Pick<ResolvedEntry, 'id'>) => {
    const shown = plansRef.current[0];
    if (!shown || planningRef.current) return;
    const group = shown.groups.findIndex((g) =>
      g.entries.some((e) => e.id === entry.id)
    );
    if (group < 0) return;
    const entries = shown.groups[group].entries;
    const index = entries.findIndex((e) => e.id === entry.id);
    const removed = entries[index];
    // What stood before it, by id, as My day's Remove keeps it.
    const before = entries.slice(0, index).map((e) => e.id);
    const drawnAt = shown.generatedAt;
    removedRef.current.add(entry.id);
    setAsk(null);
    setRemoveFailed(null);
    setDayPlan((prev) => prev && withoutEntries(prev, new Set([entry.id])));
    try {
      await removeDayPlanEntry(entry.id);
    } catch (err) {
      // Switch on the domain code, never on `detail` (ADR-0004).
      if (err instanceof ApiError && err.code === NOT_FOUND) {
        refresh();
        return;
      }
      console.error("Failed to remove the entry from today's plan:", err);
      removedRef.current.delete(removed.id);
      // Back into the draw it was taken from; a draw that replaced it since
      // has its own entries.
      setDayPlan(
        (prev) =>
          prev &&
          (prev.generatedAt !== drawnAt
            ? prev
            : {
                ...prev,
                groups: prev.groups.map((g, i) =>
                  i === group
                    ? { ...g, entries: restoreEntry(g.entries, removed, before) }
                    : g
                ),
              })
      );
      setRemoveFailed('fireIntelligence');
    }
  };

  // Done for good's ask → Remove: the entry off the plan it was pressed in
  // (FS-9UZD3 R6).
  const removeAsked = (asked: RemoveAsk) => {
    keepAsked(asked);
    return asked.plan === 'myDay'
      ? remove({ id: asked.entryId })
      : removeDrawn({ id: asked.entryId });
  };

  // Order my day (FS-BQ6GA R53–R57): only ever on the press (ADR-0019). The
  // plan it returns is My day now, ordered or kept as it was; adds made
  // meanwhile stay, last (R7). The ticks, skips and removes it would
  // overwrite wait on it (R54). A response for a day or a plan the card has
  // left is dropped. Past the day's turn (FS-KK5FT R36) the plan on screen is
  // yesterday's: today's is read instead, and no order is spent on the old.
  // Pressed while a quiet day change reads the new day, the plan on screen is
  // still the old day's: the response is the new day's My day, as served.
  const orderMyDay = async () => {
    if (orderRef.current !== null || !plansRef.current[1]) return;
    if (allowances.order.left === 0) {
      // FS-Y3QMN R35. A refusal held from an earlier UTC day is read again.
      rereadIfStale();
      return;
    }
    const day = dayRef.current;
    if (daily.today() !== day) {
      startDay();
      return;
    }
    const plan = planRef.current;
    const current = () => day === dayRef.current && plan === planRef.current;
    const token = ++orderTokensRef.current;
    setOrderingNow(token);
    setOrderNotice(null);
    setAsk(null);
    try {
      // A stale count is read first, under the order's hold (R46): the
      // fresh count decides, and at zero the offer turns disabled unspent.
      if (!(await allowedNow(ORDER_ALLOWANCE)) || !current()) return;
      const { outcome, plan: served } = await orderCustomDayPlan(plan, day);
      answered(ORDER_ALLOWANCE);
      if (!current()) return;
      orderEpochRef.current += 1;
      setCustomPlan((prev) =>
        sameDay(prev, served)
          ? {
              ...served,
              entries: adoptOrdered(prev.entries, served.entries, removedRef.current),
            }
          : served
      );
      setOrderNotice(outcome === 'kept' ? 'kept' : 'ordered');
    } catch (err) {
      if (!current()) return;
      // Switch on the domain code, never on `detail` (ADR-0004).
      const code = errorCode(err);
      if (code === 'ALLOWANCE_EXHAUSTED') {
        // Today's free orders are spent (FS-Y3QMN R35): My day as it was,
        // and the offer says so.
        refused(ORDER_ALLOWANCE);
      } else if (code === 'DAY_PLAN_ORDER_LIMIT') {
        // Another tab spent the last one; the plan is unchanged (R57).
        setCustomPlan((prev) => prev && { ...prev, ordersRemaining: 0 });
        setOrderNotice('spent');
      } else if (code === NOT_FOUND) {
        setStatus('gone'); // FS-02JBZ R70
      } else {
        console.error('Failed to order the day:', err);
        setOrderNotice('failed');
      }
    } finally {
      // Unless a new day or plan let go of it, and maybe started another.
      if (orderRef.current === token) setOrderingNow(null);
    }
  };

  // The picker is sending an add: called as it goes, it returns what to do
  // with the plan the add returns. That plan is My day now (R35), as of when
  // the server took the add. A response for a day (past the day's turn,
  // FS-KK5FT R36) or a plan the card has left is dropped. Otherwise what this
  // tab did to My day since wins: a remove or a tick made while the add was
  // in flight stays, and an order that landed meanwhile keeps its order, the
  // add last (FS-BQ6GA R55). A to-do made in the middle card since the last
  // read isn't among the items yet, and an entry with no item would read as
  // deleted, so read them again, under the same guards as any read.
  const beginAdd = () => {
    const epoch = orderEpochRef.current;
    return (next: CustomDayPlan) => customAdded(next, epoch);
  };
  const customAdded = (next: CustomDayPlan, epoch: number) => {
    const day = dayRef.current;
    if (next.date !== day || next.planId !== planRef.current) return;
    setRemoveFailed((prev) => (prev === 'myDay' ? null : prev));
    setCustomPlan((prev) =>
      sinceOrder(
        {
          ...next,
          entries: mergeAddedEntries(
            prev?.entries ?? [],
            next.entries,
            removedRef.current
          ),
        },
        prev,
        epoch
      )
    );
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
  const markDone = async ({
    itemId,
  }: Pick<DoneAsk, 'itemId'>): Promise<boolean> => {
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
      announce();
      return true;
    } catch (err) {
      setDone(false);
      console.error('Failed to mark the item done:', err);
      setError(MARK_DONE_FAILED);
      return false;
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
    if (allowances.plan.left === 0) {
      // FS-Y3QMN R35. A refusal held from an earlier UTC day is read again.
      rereadIfStale();
      return null;
    }
    if (daily.today() !== dayRef.current) {
      startDay();
      return null;
    }
    setPlanningNow(true);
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
      answered(PLAN_ALLOWANCE);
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
      if (errorCode(err) === 'ALLOWANCE_EXHAUSTED') {
        // Today's free plans are spent (FS-Y3QMN R35): the stored plan stays
        // on screen and only the action retires.
        refused(PLAN_ALLOWANCE);
        return false;
      }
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

  // Under a planning state just taken: whether the draw may go ahead by the
  // allowance (FS-Y3QMN R46), a stale count read first, and the read still
  // the card's.
  const allowedFirst = async (read: number) =>
    (await allowedNow(PLAN_ALLOWANCE)) && read === readRef.current;

  // Plan my day and Plan again are the same call (R65, R68).
  const plan = async () => {
    const read = startPlanning();
    if (read === null) return;
    try {
      if (!(await allowedFirst(read))) return;
      await draw(read);
    } finally {
      // Unconditional: a read that superseded this draw must not leave the
      // action stuck. Only one draw is ever in flight.
      setPlanningNow(false);
    }
  };

  // The first ask (R109): the answer is saved, then the day is drawn, under
  // one planning state. A failed save still plans, with whatever the server
  // holds (R110); a saved answer stops the ask even if the draw then fails
  // (R111).
  const answerAndPlan = async (minutes: HoursAnswer) => {
    const read = startPlanning();
    if (read === null) return;
    try {
      if (!(await allowedFirst(read))) return;
      setLastAnswer({ minutes });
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
      setPlanningNow(false);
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

  // The Focus style's saves (FS-BQ6GA R69): the account's style, carried by
  // the settings on screen, and Focus renders in it at once.
  const focusStyle = useFocusStyleSaver({
    held: () => plansRef.current[0]?.settings,
    onSaved: settingsSaved,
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
    /** The plan has a task, open or done: something to plan from. */
    hasTasks,
    myDayEntries,
    myDayItemIds,
    planning,
    notice,
    /** My day's order is in flight (FS-BQ6GA R54). */
    ordering,
    orderNotice,
    /** The role's daily allowances for Plan my day and Order my day (FS-Y3QMN R35). */
    allowances,
    error,
    /** The open "Also mark done?". */
    ask,
    /** Done for good's ask to answer now (FS-9UZD3 R15, R16), if any. */
    removeAsk: planning ? null : removeAsk,
    /** The plan whose last Remove failed (FS-9UZD3 R6). */
    removeFailed,
    hours,
    /** The Daily reset block's saves, from either cog (FS-KK5FT R41). */
    dailyReset,
    /** The Focus style block's saves, from either cog (FS-BQ6GA R69). */
    focusStyle,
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
    itemDone,
    doneForToday,
    doneForGood,
    skip,
    setRevisions,
    remove,
    removeAsked,
    keepAsked,
    beginAdd,
    orderMyDay,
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

/** The day plan without the entries in `ids`, wherever they sit. */
function withoutEntries(plan: DayPlan, ids: ReadonlySet<string>): DayPlan {
  return {
    ...plan,
    groups: plan.groups.map((g) => ({
      ...g,
      entries: g.entries.filter((e) => !ids.has(e.id)),
    })),
  };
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

/** My day on screen is the served one's day and plan (FS-BQ6GA R55). */
function sameDay(
  onScreen: CustomDayPlan | null,
  served: CustomDayPlan
): onScreen is CustomDayPlan {
  return (
    onScreen !== null &&
    onScreen.date === served.date &&
    onScreen.planId === served.planId
  );
}
