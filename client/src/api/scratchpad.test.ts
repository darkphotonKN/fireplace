// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';

const api = vi.hoisted(() => ({ GET: vi.fn(), PUT: vi.fn() }));

vi.mock('./client', () => ({
  api,
  apiErrorFrom: (error: { code: string }, status: number) =>
    Object.assign(new Error(`request failed with ${status}`), { code: error.code, status }),
}));

import { getScratchpad, saveScratchpad, type Scratchpad } from './scratchpad';

/** FS-7VZMC R34, §API surface: getPlanScratchpad, putPlanScratchpad. */
const PATH = '/api/plans/{id}/scratchpad';
const params = { params: { path: { id: 'plan-1' } } };
const pad: Scratchpad = { text: 'a thought', version: 3, updatedAt: '2026-12-11T09:00:00Z' };

beforeEach(() => {
  api.GET.mockReset();
  api.PUT.mockReset();
});

describe('getScratchpad', () => {
  it("should resolve to the plan's scratchpad", async () => {
    api.GET.mockResolvedValue({ data: pad, error: undefined, response: { status: 200 } });
    await expect(getScratchpad('plan-1')).resolves.toEqual(pad);
    expect(api.GET).toHaveBeenCalledWith(PATH, params);
  });

  it('should throw the problem with its code', async () => {
    api.GET.mockResolvedValue({ data: undefined, error: { code: 'NOT_FOUND' }, response: { status: 404 } });
    await expect(getScratchpad('plan-1')).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });
});

describe('saveScratchpad', () => {
  it('should put the text with the version it started from and resolve to the new state', async () => {
    api.PUT.mockResolvedValue({ data: { ...pad, version: 4 }, error: undefined, response: { status: 200 } });
    await expect(saveScratchpad('plan-1', { text: 'a thought', version: 3 })).resolves.toMatchObject({
      version: 4,
    });
    expect(api.PUT).toHaveBeenCalledWith(PATH, { ...params, body: { text: 'a thought', version: 3 } });
  });

  it('should throw VERSION_CONFLICT for a stale version', async () => {
    api.PUT.mockResolvedValue({
      data: undefined,
      error: { code: 'VERSION_CONFLICT' },
      response: { status: 409 },
    });
    await expect(saveScratchpad('plan-1', { text: 'x', version: 1 })).rejects.toMatchObject({
      code: 'VERSION_CONFLICT',
      status: 409,
    });
  });
});
