import { byRecentlyUpdated } from '@/lib/homePlans';

/**
 * The last-opened plan (FS-QMRB1 R35): the plan whose page last loaded on this
 * device, where `/myplans`' Customize layout link sends the user (R34). Kept in
 * `localStorage` (ADR-0020 rule 5), so it is per device and may name a plan
 * that is gone; the reader checks it against the plan list.
 */
const KEY = 'lastOpenedPlanId';

/** Records a plan whose page loaded (not a 404). Blocked storage: not remembered. */
export function recordLastOpenedPlan(planId: string): void {
  try {
    window.localStorage.setItem(KEY, planId);
  } catch {
    // Storage blocked: not remembered.
  }
}

/**
 * The last-opened plan among `plans`: the recorded one if it is still in the
 * list, otherwise the latest-updated (FS-KSJFR R36's order), so a deleted or
 * unshared plan never leads to a 404. Null only when there are no plans.
 */
export function readLastOpenedPlan(
  plans: readonly { id: string; updatedAt?: string }[],
): string | null {
  let recorded: string | null = null;
  try {
    recorded = window.localStorage.getItem(KEY);
  } catch {
    // Storage blocked: fall back as if nothing was recorded.
  }
  if (recorded && plans.some((plan) => plan.id === recorded)) return recorded;
  return byRecentlyUpdated(plans)[0]?.id ?? null;
}
