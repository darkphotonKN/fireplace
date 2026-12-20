import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type Problem } from '@/api/client';
import type { DayPlanEntry } from '@/api/insights';

const insights = vi.hoisted(() => ({
  getDayPlan: vi.fn(),
  getCustomDayPlan: vi.fn(),
  removeDayPlanEntry: vi.fn(),
  removeCustomDayPlanEntry: vi.fn(),
}));
vi.mock('@/api/insights', () => insights);
vi.mock('@/lib/dailyResetCache', () => ({ cachedPlanDate: vi.fn(() => '2026-12-19') }));

import { cachedPlanDate } from '@/lib/dailyResetCache';
import { findDayEntries, removeDayEntries } from './dayPlanLinks';

const entry = (id: string, fields: Partial<DayPlanEntry>): DayPlanEntry => ({
  id,
  kind: 'existing_item',
  reason: '',
  text: id,
  ticked: false,
  ...fields,
});
const generated = (...entries: DayPlanEntry[]) => ({ groups: [{ label: 'g', entries }] });
const custom = (...entries: DayPlanEntry[]) => ({ entries });
const problem = (code: string, status: number) => new ApiError({ code } as Problem, status);

// A milestone `m` with a step `s`, and an unrelated `x`.
const items = [{ id: 'm' }, { id: 's', parentId: 'm' }, { id: 'x' }];

beforeEach(() => {
  vi.clearAllMocks();
  insights.getDayPlan.mockResolvedValue(generated());
  insights.getCustomDayPlan.mockResolvedValue(custom());
  insights.removeDayPlanEntry.mockResolvedValue(undefined);
  insights.removeCustomDayPlanEntry.mockResolvedValue(undefined);
});

describe('findDayEntries', () => {
  it("should read both of today's plans for the date the Day plan card shows", async () => {
    await findDayEntries('plan-1', 'm', items);

    expect(cachedPlanDate).toHaveBeenCalledWith('plan-1', expect.any(Date));
    expect(insights.getDayPlan).toHaveBeenCalledWith('plan-1', '2026-12-19');
    expect(insights.getCustomDayPlan).toHaveBeenCalledWith('plan-1', '2026-12-19');
  });

  it('should find nothing when neither plan holds the item', async () => {
    insights.getDayPlan.mockResolvedValue(generated(entry('e1', { itemId: 'x' })));
    insights.getCustomDayPlan.mockResolvedValue(custom(entry('c1', { itemId: 'x' })));

    expect(await findDayEntries('plan-1', 'm', items)).toEqual([]);
  });

  it("should find the item's entries on both plans, with which plan holds each", async () => {
    insights.getDayPlan.mockResolvedValue(generated(entry('e1', { itemId: 'x' }), entry('e2', { itemId: 's' })));
    insights.getCustomDayPlan.mockResolvedValue(custom(entry('c1', { itemId: 's' })));

    expect(await findDayEntries('plan-1', 's', items)).toEqual([
      { entryId: 'e2', plan: 'generated' },
      { entryId: 'c1', plan: 'custom' },
    ]);
  });

  it("should count a descendant's entry and a new step under the item or a descendant (D7)", async () => {
    insights.getDayPlan.mockResolvedValue(
      generated(
        entry('step', { itemId: 's', parentItemId: 'm' }),
        entry('new-under-m', { kind: 'new_step', parentItemId: 'm' }),
        entry('new-under-s', { kind: 'new_step', parentItemId: 's' }),
        entry('new-under-x', { kind: 'new_step', parentItemId: 'x' }),
      ),
    );

    expect((await findDayEntries('plan-1', 'm', items)).map((f) => f.entryId)).toEqual([
      'step',
      'new-under-m',
      'new-under-s',
    ]);
  });

  it("should not match an existing item's entry by the parent it carries", async () => {
    insights.getCustomDayPlan.mockResolvedValue(custom(entry('c1', { itemId: 'x', parentItemId: 'm' })));

    expect(await findDayEntries('plan-1', 'm', items)).toEqual([]);
  });

  it('should find nothing, without throwing, when both reads fail (R11)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    insights.getDayPlan.mockRejectedValue(problem('INTERNAL_ERROR', 503));
    insights.getCustomDayPlan.mockRejectedValue(problem('INTERNAL_ERROR', 503));

    expect(await findDayEntries('plan-1', 'm', items)).toEqual([]);
  });

  it('should still find what the readable plan holds when the other read fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    insights.getDayPlan.mockRejectedValue(problem('INTERNAL_ERROR', 503));
    insights.getCustomDayPlan.mockResolvedValue(custom(entry('c1', { itemId: 'm' })));

    expect(await findDayEntries('plan-1', 'm', items)).toEqual([{ entryId: 'c1', plan: 'custom' }]);
  });
});

describe('removeDayEntries', () => {
  it('should remove each entry through its own plan', async () => {
    await removeDayEntries([
      { entryId: 'e1', plan: 'generated' },
      { entryId: 'c1', plan: 'custom' },
    ]);

    expect(insights.removeDayPlanEntry).toHaveBeenCalledWith('e1');
    expect(insights.removeDayPlanEntry).toHaveBeenCalledTimes(1);
    expect(insights.removeCustomDayPlanEntry).toHaveBeenCalledWith('c1');
    expect(insights.removeCustomDayPlanEntry).toHaveBeenCalledTimes(1);
  });

  it('should count an entry already gone as removed, quietly', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    insights.removeDayPlanEntry.mockRejectedValue(problem('NOT_FOUND', 404));

    await removeDayEntries([{ entryId: 'e1', plan: 'generated' }]);

    expect(logged).not.toHaveBeenCalled();
  });

  it('should log any other failure, never throw, and still try the rest', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    insights.removeCustomDayPlanEntry.mockRejectedValue(problem('INTERNAL_ERROR', 503));

    await expect(
      removeDayEntries([
        { entryId: 'c1', plan: 'custom' },
        { entryId: 'e1', plan: 'generated' },
      ]),
    ).resolves.toBeUndefined();

    expect(logged).toHaveBeenCalledTimes(1);
    expect(insights.removeDayPlanEntry).toHaveBeenCalledWith('e1');
  });
});
