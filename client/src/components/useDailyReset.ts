'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DayPlanSettings } from '@/api/insights';
import {
  nextBoundary,
  parseCachedReset,
  planDate,
  resetOf,
  sameReset,
  type ResetDay,
} from '@/lib/dayPlan';

/**
 * A plan's daily reset as the Day plan card holds it (FS-KK5FT R33–R36): the
 * setting the card picks its day by, its cache, and the rollover timer. Only
 * the part that picks the day: keep moves neither the date nor the boundary,
 * is never cached, and the block shows it from the settings (R66).
 *
 * The plan's cached setting until `adopt` is handed the settings a read, a
 * draw or a save brought back (R34, R35, R42). Every change goes through
 * `adopt`, so the setting, its cache and the timer can't disagree. A new
 * plan reads its own cached setting the first time it is asked for, so
 * nothing depends on which effect runs first.
 *
 * The timer is armed for the next boundary while the card is mounted, again
 * after it fires and whenever the setting changes; `onBoundary` decides what
 * a boundary does (S13).
 */

/** Where a plan's daily reset is cached (R34). */
const resetKey = (planId: string) => `dayPlanReset:${planId}`;

/** The plan's cached daily reset; the default if absent, bad or blocked. */
function readCachedReset(planId: string): ResetDay {
  try {
    return parseCachedReset(window.localStorage.getItem(resetKey(planId)));
  } catch {
    return parseCachedReset(null);
  }
}

/** Caches a plan's daily reset; storage blocked, it is just not kept. */
function cacheReset(planId: string, { enabled, hour }: ResetDay) {
  try {
    window.localStorage.setItem(resetKey(planId), JSON.stringify({ enabled, hour }));
  } catch {
    // As above.
  }
}

export function useDailyReset(
  planId: string,
  {
    onBoundary,
  }: {
    /** The timer reached the next boundary. */
    onBoundary: () => void;
  }
) {
  // The setting and the plan it is for: another plan's is never used.
  const heldRef = useRef<{ planId: string; reset: ResetDay } | null>(null);
  // Bumped when the setting changes or the timer fires: the timer re-arms.
  const [arming, setArming] = useState(0);
  const onBoundaryRef = useRef(onBoundary);
  onBoundaryRef.current = onBoundary;

  /** The setting the card picks its day by. */
  const current = useCallback((): ResetDay => {
    if (heldRef.current?.planId !== planId) {
      heldRef.current = { planId, reset: readCachedReset(planId) };
    }
    return heldRef.current.reset;
  }, [planId]);

  /** The plan date as of now, under that setting (R33). */
  const today = useCallback(() => planDate(current(), new Date()), [current]);

  /**
   * The settings brought back are the plan's now: their reset is the card's,
   * cached for the next visit, and the timer follows it. Returns that reset.
   */
  const adopt = useCallback(
    (settings: DayPlanSettings): ResetDay => {
      const { enabled, hour } = resetOf(settings);
      const reset = { enabled, hour };
      const changed = !sameReset(reset, current());
      heldRef.current = { planId, reset };
      cacheReset(planId, reset);
      if (changed) setArming((n) => n + 1);
      return reset;
    },
    [planId, current]
  );

  useEffect(() => {
    const now = new Date();
    const timer = setTimeout(() => {
      onBoundaryRef.current();
      setArming((n) => n + 1);
    }, nextBoundary(current(), now).getTime() - now.getTime());
    return () => clearTimeout(timer);
  }, [current, arming]);

  return useMemo(() => ({ current, today, adopt }), [current, today, adopt]);
}
