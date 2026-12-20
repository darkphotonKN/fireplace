// @vitest-environment node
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
  orderCustomDayPlan,
  removeCustomDayPlanEntry,
  removeDayPlanEntry,
  setDayPlanReset,
  setDayPlanSettings,
  setFocusStyle,
  skipDayPlanEntry,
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

/** FS-KK5FT R44, R58, R64, §API surface: setDayPlanReset. */
describe('setDayPlanReset', () => {
  it('should put the plan, the switch, the hour and keep and resolve to the saved setting', async () => {
    const saved = { asked: false, resetEnabled: false, resetHour: 4, resetKeepTodos: true };
    api.PUT.mockResolvedValue({ data: saved, error: undefined, response: { status: 200 } });
    await expect(setDayPlanReset('plan-1', false, 4, true)).resolves.toEqual(saved);
    expect(api.PUT).toHaveBeenCalledWith('/api/insights/day-plan/reset', {
      body: { planId: 'plan-1', enabled: false, hour: 4, keepTodos: true },
    });
  });

  // An absent keepTodos stores keep off (R58), so keep off is sent too (R64).
  it('should send keep off rather than leave it out', async () => {
    api.PUT.mockResolvedValue({ data: {}, error: undefined, response: { status: 200 } });
    await setDayPlanReset('plan-1', true, 0, false);
    expect(api.PUT).toHaveBeenCalledWith('/api/insights/day-plan/reset', {
      body: { planId: 'plan-1', enabled: true, hour: 0, keepTodos: false },
    });
  });

  it('should throw the problem with its code', async () => {
    api.PUT.mockResolvedValue({ data: undefined, error: { code: 'NOT_FOUND' }, response: { status: 404 } });
    await expect(setDayPlanReset('plan-1', true, 0, false)).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });
});

/** FS-QVWTD §API surface: the custom day plan and its pickable items. */
const customPlan = { planId: 'plan-1', date: '2026-10-25', status: 'planned', entries: [], ordersRemaining: 5 };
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
});

describe('removeCustomDayPlanEntry', () => {
  it('should delete the entry by id', async () => {
    api.DELETE.mockResolvedValue({ data: undefined, error: undefined, response: { status: 204 } });
    await expect(removeCustomDayPlanEntry('entry-1')).resolves.toBeUndefined();
    expect(api.DELETE).toHaveBeenCalledWith('/api/insights/day-plan/custom/entries/{id}', {
      params: { path: { id: 'entry-1' } },
    });
  });
});

describe('removeDayPlanEntry', () => {
  it('should delete the generated entry by id', async () => {
    api.DELETE.mockResolvedValue({ data: undefined, error: undefined, response: { status: 204 } });
    await expect(removeDayPlanEntry('entry-1')).resolves.toBeUndefined();
    expect(api.DELETE).toHaveBeenCalledWith('/api/insights/day-plan/entries/{id}', {
      params: { path: { id: 'entry-1' } },
    });
  });

  it('should throw the problem code when the entry is gone', async () => {
    api.DELETE.mockResolvedValue({ data: undefined, error: { code: 'NOT_FOUND' }, response: { status: 404 } });
    await expect(removeDayPlanEntry('entry-1')).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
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

/** FS-BQ6GA R33–R37, §API surface: Order my day, Skip for now, the focus style. */
describe('orderCustomDayPlan', () => {
  it('should post the plan and date and resolve to the outcome and the plan', async () => {
    const answer = { outcome: 'ordered', plan: { ...customPlan, ordersRemaining: 4 } };
    api.POST.mockResolvedValue(ok(answer));
    await expect(orderCustomDayPlan('plan-1', '2026-10-25')).resolves.toEqual(answer);
    expect(api.POST).toHaveBeenCalledWith('/api/insights/day-plan/custom/order', {
      body: { planId: 'plan-1', date: '2026-10-25' },
    });
  });

  it('should throw the 6th order with its code', async () => {
    api.POST.mockResolvedValue({ data: undefined, error: { code: 'DAY_PLAN_ORDER_LIMIT' }, response: { status: 429 } });
    await expect(orderCustomDayPlan('plan-1', '2026-10-25')).rejects.toMatchObject({ code: 'DAY_PLAN_ORDER_LIMIT', status: 429 });
  });
});

describe('skipDayPlanEntry', () => {
  it('should put the skip by entry id with no body and resolve to the entry', async () => {
    const entry = { id: 'entry-1', kind: 'existing_item', text: 'Cook', reason: '', ticked: false, skippedAt: '2026-10-25T09:30:00Z' };
    api.PUT.mockResolvedValue(ok(entry));
    await expect(skipDayPlanEntry('entry-1')).resolves.toEqual(entry);
    expect(api.PUT).toHaveBeenCalledWith('/api/insights/day-plan/entries/{id}/skip', {
      params: { path: { id: 'entry-1' } },
    });
  });

  it('should throw the problem with its code', async () => {
    api.PUT.mockResolvedValue({ data: undefined, error: { code: 'NOT_FOUND' }, response: { status: 404 } });
    await expect(skipDayPlanEntry('entry-1')).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });
});

describe('setFocusStyle', () => {
  it('should put the style, naming no plan, and resolve to the style as stored', async () => {
    api.PUT.mockResolvedValue(ok({ focusStyle: 'deck' }));
    await expect(setFocusStyle('deck')).resolves.toBe('deck');
    expect(api.PUT).toHaveBeenCalledWith('/api/insights/day-plan/focus-style', { body: { focusStyle: 'deck' } });
  });

  it('should throw the problem with its code', async () => {
    api.PUT.mockResolvedValue({ data: undefined, error: { code: 'SERVICE_UNAVAILABLE' }, response: { status: 503 } });
    await expect(setFocusStyle('path')).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503 });
  });
});
