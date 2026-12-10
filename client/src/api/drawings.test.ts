// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';

const api = vi.hoisted(() => ({ GET: vi.fn(), PUT: vi.fn() }));

vi.mock('./client', () => ({
  api,
  apiErrorFrom: (error: { code: string }, status: number) =>
    Object.assign(new Error(`request failed with ${status}`), { code: error.code, status }),
}));

import { getPlanDrawing, getPlanDrawingThumbnail, savePlanDrawing, type PlanDrawing } from './drawings';

/** FS-KP5R3 §API surface: getPlanDrawing, putPlanDrawing. */
const PATH = '/api/plans/{id}/drawings/{itemId}';
const params = { path: { id: 'plan-1', itemId: 'item-1' } };
const drawing: PlanDrawing = {
  itemId: 'item-1',
  document: { version: 3, shapes: [] },
  version: 4,
  updatedAt: '2026-12-11T09:00:00Z',
};
const refused = (code: string, status: number) => ({ data: undefined, error: { code }, response: { status } });

beforeEach(() => {
  api.GET.mockReset();
  api.PUT.mockReset();
});

describe('getPlanDrawing', () => {
  it("should resolve to the plan's drawing", async () => {
    api.GET.mockResolvedValue({ data: drawing, error: undefined, response: { status: 200 } });
    await expect(getPlanDrawing('plan-1', 'item-1')).resolves.toEqual(drawing);
    expect(api.GET).toHaveBeenCalledWith(PATH, { params });
  });

  it('should throw the problem with its code', async () => {
    api.GET.mockResolvedValue(refused('NOT_FOUND', 404));
    await expect(getPlanDrawing('plan-1', 'item-1')).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });
});

describe('savePlanDrawing', () => {
  it('should put the document, the version it started from and the thumbnail, and resolve to the new version', async () => {
    const saved = { version: 5, updatedAt: '2026-12-11T09:01:00Z' };
    api.PUT.mockResolvedValue({ data: saved, error: undefined, response: { status: 200 } });
    const body = { document: { version: 3, shapes: [] }, version: 4, thumbnail: 'UklGRg==' };

    await expect(savePlanDrawing('plan-1', 'item-1', body)).resolves.toEqual(saved);
    expect(api.PUT).toHaveBeenCalledWith(PATH, { params, body });
  });

  it('should throw the problem with its code', async () => {
    api.PUT.mockResolvedValue(refused('VERSION_CONFLICT', 409));
    await expect(
      savePlanDrawing('plan-1', 'item-1', { document: {}, version: 1, thumbnail: '' }),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT', status: 409 });
  });
});

describe('getPlanDrawingThumbnail', () => {
  it('should read the thumbnail alone, as a blob, never the document (R41, R59)', async () => {
    const blob = new Blob(['RIFF'], { type: 'image/webp' });
    api.GET.mockResolvedValue({ data: blob, error: undefined, response: { status: 200 } });
    await expect(getPlanDrawingThumbnail('plan-1', 'item-1')).resolves.toBe(blob);
    expect(api.GET).toHaveBeenCalledWith(`${PATH}/thumbnail`, { params, parseAs: 'blob' });
  });

  it('should throw the problem with its code', async () => {
    api.GET.mockResolvedValue(refused('NOT_FOUND', 404));
    await expect(getPlanDrawingThumbnail('plan-1', 'item-1')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
