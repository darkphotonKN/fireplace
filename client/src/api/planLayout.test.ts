// @vitest-environment node
import { describe, it, expect, expectTypeOf, vi, beforeEach } from 'vitest';

const api = vi.hoisted(() => ({ GET: vi.fn(), PUT: vi.fn() }));

vi.mock('./client', () => ({
  api,
  apiErrorFrom: (error: { code: string }, status: number) =>
    Object.assign(new Error(`request failed with ${status}`), { code: error.code, status }),
}));

import {
  getPlanLayout,
  setPlanLayout,
  type PlanLayout,
  type PlanLayoutRow,
  type SetPlanLayoutRequest,
} from './planLayout';

/** FS-QMRB1 R7, R8, §API surface: getPlanLayout, setPlanLayout. */
const PATH = '/api/preferences/plan-layout';

const layout: PlanLayout = {
  rows: [
    { section: 'day_plan', widgets: ['pomodoro'], side: 'left' },
    { section: 'items', widgets: [], side: 'right' },
    { section: 'schedule', widgets: [], side: 'right' },
  ],
  hidden: ['videos'],
};

beforeEach(() => {
  api.GET.mockReset();
  api.PUT.mockReset();
});

describe('getPlanLayout', () => {
  it('should resolve to the caller layout', async () => {
    api.GET.mockResolvedValue({ data: layout, error: undefined, response: { status: 200 } });
    await expect(getPlanLayout()).resolves.toEqual(layout);
    expect(api.GET).toHaveBeenCalledWith(PATH);
  });

  it('should throw the problem with its code', async () => {
    api.GET.mockResolvedValue({ data: undefined, error: { code: 'UNAUTHENTICATED' }, response: { status: 401 } });
    await expect(getPlanLayout()).rejects.toMatchObject({ code: 'UNAUTHENTICATED', status: 401 });
  });
});

describe('setPlanLayout', () => {
  it('should put the whole layout and resolve to the layout as stored', async () => {
    api.PUT.mockResolvedValue({ data: layout, error: undefined, response: { status: 200 } });
    await expect(setPlanLayout(layout)).resolves.toEqual(layout);
    expect(api.PUT).toHaveBeenCalledWith(PATH, { body: layout });
  });

  // §API surface (review round 1): checked by tsc, not at run time.
  it('should type side as always present on an answered row and optional on a sent one', () => {
    expectTypeOf<PlanLayoutRow['side']>().toEqualTypeOf<'left' | 'right'>();
    expectTypeOf<SetPlanLayoutRequest['rows'][number]['side']>().toEqualTypeOf<'left' | 'right' | undefined>();
    expectTypeOf(setPlanLayout).parameter(0).toEqualTypeOf<SetPlanLayoutRequest>();
  });

  it('should throw the problem with its code when the layout is refused', async () => {
    api.PUT.mockResolvedValue({ data: undefined, error: { code: 'VALIDATION_FAILED' }, response: { status: 400 } });
    await expect(setPlanLayout(layout)).rejects.toMatchObject({ code: 'VALIDATION_FAILED', status: 400 });
  });
});
