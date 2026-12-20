import {
  getCustomDayPlan,
  getDayPlan,
  removeCustomDayPlanEntry,
  removeDayPlanEntry,
  type DayPlanEntry,
} from '@/api/insights';
import { errorCode } from '@/api/client';
import { cachedPlanDate } from '@/lib/dailyResetCache';

/**
 * The caller's entries on today's two day plans that are about a to-do
 * (FS-9UZD3 R7, D7, D8): what an archive or a delete asks about, and then
 * takes off (R8, R9). Reads only, never a model call (ADR-0019).
 */

/** An entry found on today's plans, and which plan holds it. */
export type DayEntryRef = { entryId: string; plan: 'generated' | 'custom' };

/** The item and every item under it, by `parentId` (D7). */
function subtreeOf(itemId: string, items: { id: string; parentId?: string | null }[]): Set<string> {
  const ids = new Set([itemId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const item of items) {
      if (item.parentId && ids.has(item.parentId) && !ids.has(item.id)) {
        ids.add(item.id);
        grew = true;
      }
    }
  }
  return ids;
}

// An existing item's entry carries its item's parent too, so only a new
// step is matched by its parent; an existing item only by its own id.
const isAbout = (entry: DayPlanEntry, ids: Set<string>) =>
  (entry.itemId !== undefined && ids.has(entry.itemId)) ||
  (entry.kind === 'new_step' && entry.parentItemId !== undefined && ids.has(entry.parentItemId));

/**
 * Looks up the caller's entries about `itemId` (or a descendant, from
 * `items`) on the generated and custom day plans for the date the Day plan
 * card shows (R7). A plan that can't be read counts as holding none, so a
 * failed look-up finds nothing and never blocks the caller (R11, D9).
 */
export async function findDayEntries(
  planId: string,
  itemId: string,
  items: { id: string; parentId?: string | null }[],
): Promise<DayEntryRef[]> {
  const date = cachedPlanDate(planId, new Date());
  const ids = subtreeOf(itemId, items);
  const [generated, custom] = await Promise.allSettled([
    getDayPlan(planId, date),
    getCustomDayPlan(planId, date),
  ]);
  const found: DayEntryRef[] = [];
  if (generated.status === 'fulfilled') {
    for (const group of generated.value.groups ?? []) {
      for (const entry of group.entries) {
        if (isAbout(entry, ids)) found.push({ entryId: entry.id, plan: 'generated' });
      }
    }
  } else {
    console.error('Error reading the day plan:', generated.reason);
  }
  if (custom.status === 'fulfilled') {
    for (const entry of custom.value.entries ?? []) {
      if (isAbout(entry, ids)) found.push({ entryId: entry.id, plan: 'custom' });
    }
  } else {
    console.error('Error reading My day:', custom.reason);
  }
  return found;
}

/**
 * Takes each found entry off its plan (R9). An entry already gone
 * (`NOT_FOUND`) counts as removed; any other failure is logged and leaves
 * the entry hidden by existence (FS-QVWTD R44). Never throws.
 */
export async function removeDayEntries(found: DayEntryRef[]): Promise<void> {
  await Promise.all(
    found.map(async ({ entryId, plan }) => {
      try {
        await (plan === 'custom' ? removeCustomDayPlanEntry(entryId) : removeDayPlanEntry(entryId));
      } catch (err) {
        if (errorCode(err) === 'NOT_FOUND') return;
        console.error('Error removing a day plan entry:', err);
      }
    }),
  );
}
