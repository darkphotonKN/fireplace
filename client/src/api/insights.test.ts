import { describe, it, expect, vi, beforeEach } from 'vitest';

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));

vi.mock('./client', () => ({
  api,
  apiErrorFrom: (error: { code: string }, status: number) =>
    Object.assign(new Error(`request failed with ${status}`), { code: error.code, status }),
}));

import {
  addCustomDayPlanEntry,
  getCustomDayPlan,
  listDayPlanCandidates,
  removeCustomDayPlanEntry,
  setDayPlanReset,
  setDayPlanSettings,
} from './insights';

/** FS-02JBZ §Change: Hours a day, §API surface: setDayPlanSettings. */
const PATH = '/api/insights/day-plan/settings';

beforeEach(() => {
  api.GET.mockReset();
  api.POST.mockReset();
  api.PUT.mockReset();
  api.DELETE.mockReset();
});

describe('setDayPlanSettings', () => {
  it('should put the plan and its daily minutes and resolve to the saved setting', async () => {
    const saved = { dailyMinutes: 120, asked: true };
    api.PUT.mockResolvedValue({ data: saved, error: undefined, response: { status: 200 } });
    await expect(setDayPlanSettings('plan-1', 120)).resolves.toEqual(saved);
    expect(api.PUT).toHaveBeenCalledWith(PATH, { body: { planId: 'plan-1', dailyMinutes: 120 } });
  });

  it('should send an explicit null to go back to the default, never omit it', async () => {
    api.PUT.mockResolvedValue({ data: { asked: true }, error: undefined, response: { status: 200 } });
    await expect(setDayPlanSettings('plan-1', null)).resolves.toEqual({ asked: true });
    const [, init] = api.PUT.mock.calls[0];
    expect(init.body).toHaveProperty('dailyMinutes', null);
  });

  it('should throw the problem with its code', async () => {
    api.PUT.mockResolvedValue({ data: undefined, error: { code: 'NOT_FOUND' }, response: { status: 404 } });
    await expect(setDayPlanSettings('plan-1', 60)).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });
});

/** FS-KK5FT R44, §API surface: setDayPlanReset. */
describe('setDayPlanReset', () => {
  it('should put the plan, the switch and the hour and resolve to the saved setting', async () => {
    const saved = { asked: false, resetEnabled: false, resetHour: 4 };
    api.PUT.mockResolvedValue({ data: saved, error: undefined, response: { status: 200 } });
    await expect(setDayPlanReset('plan-1', false, 4)).resolves.toEqual(saved);
    expect(api.PUT).toHaveBeenCalledWith('/api/insights/day-plan/reset', {
      body: { planId: 'plan-1', enabled: false, hour: 4 },
    });
  });

  it('should throw the problem with its code', async () => {
    api.PUT.mockResolvedValue({ data: undefined, error: { code: 'NOT_FOUND' }, response: { status: 404 } });
    await expect(setDayPlanReset('plan-1', true, 0)).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });
});

/** FS-QVWTD §API surface: the custom day plan and its pickable items. */
const customPlan = { planId: 'plan-1', date: '2026-10-25', status: 'planned', entries: [] };
const ok = (data: unknown) => ({ data, error: undefined, response: { status: 200 } });

describe('getCustomDayPlan', () => {
  it('should get the plan and date and resolve to the custom day plan', async () => {
    api.GET.mockResolvedValue(ok(customPlan));
    await expect(getCustomDayPlan('plan-1', '2026-10-25')).resolves.toEqual(customPlan);
    expect(api.GET).toHaveBeenCalledWith('/api/insights/day-plan/custom', {
      params: { query: { planId: 'plan-1', date: '2026-10-25' } },
    });
  });
});

describe('addCustomDayPlanEntry', () => {
  it('should post the plan, date and item and resolve to the custom day plan', async () => {
    api.POST.mockResolvedValue(ok(customPlan));
    await expect(addCustomDayPlanEntry('plan-1', '2026-10-25', 'item-1')).resolves.toEqual(customPlan);
    expect(api.POST).toHaveBeenCalledWith('/api/insights/day-plan/custom/entries', {
      body: { planId: 'plan-1', date: '2026-10-25', itemId: 'item-1' },
    });
  });

  it('should throw the problem with its code', async () => {
    api.POST.mockResolvedValue({ data: undefined, error: { code: 'CUSTOM_DAY_PLAN_FULL' }, response: { status: 400 } });
    await expect(addCustomDayPlanEntry('plan-1', '2026-10-25', 'item-1')).rejects.toMatchObject({
      code: 'CUSTOM_DAY_PLAN_FULL',
      status: 400,
    });
  });
});

describe('removeCustomDayPlanEntry', () => {
  it('should delete the entry by id', async () => {
    api.DELETE.mockResolvedValue({ data: undefined, error: undefined, response: { status: 204 } });
    await expect(removeCustomDayPlanEntry('entry-1')).resolves.toBeUndefined();
    expect(api.DELETE).toHaveBeenCalledWith('/api/insights/day-plan/custom/entries/{id}', {
      params: { path: { id: 'entry-1' } },
    });
  });

  it('should throw the problem with its code', async () => {
    api.DELETE.mockResolvedValue({ data: undefined, error: { code: 'NOT_FOUND' }, response: { status: 404 } });
    await expect(removeCustomDayPlanEntry('entry-1')).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });
});

describe('listDayPlanCandidates', () => {
  const candidates = [{ itemId: 'item-1', text: 'Solve 3 BFS problems', parentItemId: 'p-1', parentText: 'Graphs' }];

  it('should get the plan and resolve to its candidates, sending no q when none is given', async () => {
    api.GET.mockResolvedValue(ok({ candidates }));
    await expect(listDayPlanCandidates('plan-1')).resolves.toEqual(candidates);
    expect(api.GET).toHaveBeenCalledWith('/api/insights/day-plan/candidates', {
      params: { query: { planId: 'plan-1' } },
    });
  });

  it('should send q when given', async () => {
    api.GET.mockResolvedValue(ok({ candidates: [] }));
    await expect(listDayPlanCandidates('plan-1', 'bfs')).resolves.toEqual([]);
    expect(api.GET).toHaveBeenCalledWith('/api/insights/day-plan/candidates', {
      params: { query: { planId: 'plan-1', q: 'bfs' } },
    });
  });
});
