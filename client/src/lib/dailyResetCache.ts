import { parseCachedReset, planDate, type ResetDay } from '@/lib/dayPlan';

/**
 * A plan's daily reset as this device last saw it (FS-KK5FT R34): what the
 * Day plan card picks its first day by, and what anything else on the page
 * that needs "today's plan date" reads, so the two agree (FS-9UZD3 R7).
 * `useDailyReset` writes it from every read, draw and save.
 */

/** Where a plan's daily reset is cached (R34). */
const resetKey = (planId: string) => `dayPlanReset:${planId}`;

/** The plan's cached daily reset; the default if absent, bad or blocked. */
export function readCachedReset(planId: string): ResetDay {
  try {
    return parseCachedReset(window.localStorage.getItem(resetKey(planId)));
  } catch {
    return parseCachedReset(null);
  }
}

/** Caches a plan's daily reset; storage blocked, it is just not kept. */
export function cacheReset(planId: string, { enabled, hour }: ResetDay) {
  try {
    window.localStorage.setItem(resetKey(planId), JSON.stringify({ enabled, hour }));
  } catch {
    // As above.
  }
}

/** The plan date the Day plan card shows for `planId` now, by the cached reset. */
export const cachedPlanDate = (planId: string, now = new Date()): string =>
  planDate(readCachedReset(planId), now);
