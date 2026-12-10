// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));

vi.mock('./client', () => ({
  api,
  apiErrorFrom: (error: { code: string }, status: number) =>
    Object.assign(new Error(`request failed with ${status}`), { code: error.code, status }),
}));

import {
  createBoardCopy,
  deleteBoard,
  getBoard,
  getBoardLink,
  saveBoard,
  updateBoardCopy,
  type BoardCopy,
  type DrawingBoard,
} from './board';

/** FS-KP5R3 §API surface: getDrawingBoard, getDrawingBoardLink, putDrawingBoard, deleteDrawingBoard. */
const PATH = '/api/board';
const board: DrawingBoard = {
  document: { version: 3, shapes: [] },
  version: 4,
  updatedAt: '2026-12-11T09:00:00Z',
  link: null,
};

beforeEach(() => {
  api.GET.mockReset();
  api.POST.mockReset();
  api.PUT.mockReset();
  api.DELETE.mockReset();
});

describe('getBoard', () => {
  it("should resolve to the account's board", async () => {
    api.GET.mockResolvedValue({ data: board, error: undefined, response: { status: 200 } });
    await expect(getBoard()).resolves.toEqual(board);
    expect(api.GET).toHaveBeenCalledWith(PATH);
  });

  it('should throw the problem with its code', async () => {
    api.GET.mockResolvedValue({
      data: undefined,
      error: { code: 'SERVICE_UNAVAILABLE' },
      response: { status: 503 },
    });
    await expect(getBoard()).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503 });
  });
});

describe('saveBoard', () => {
  it('should put the document with the version it started from and resolve to the new state', async () => {
    api.PUT.mockResolvedValue({ data: { ...board, version: 5 }, error: undefined, response: { status: 200 } });
    const save = { document: { version: 3, shapes: [] }, version: 4 };
    await expect(saveBoard(save)).resolves.toMatchObject({ version: 5 });
    expect(api.PUT).toHaveBeenCalledWith(PATH, { body: save });
  });

  it('should throw VERSION_CONFLICT for a stale version', async () => {
    api.PUT.mockResolvedValue({
      data: undefined,
      error: { code: 'VERSION_CONFLICT' },
      response: { status: 409 },
    });
    await expect(saveBoard({ document: {}, version: 1 })).rejects.toMatchObject({
      code: 'VERSION_CONFLICT',
      status: 409,
    });
  });
});

describe('deleteBoard', () => {
  it('should delete the board', async () => {
    api.DELETE.mockResolvedValue({ data: undefined, error: undefined, response: { status: 204 } });
    await expect(deleteBoard()).resolves.toBeUndefined();
    expect(api.DELETE).toHaveBeenCalledWith(PATH);
  });

  it('should throw the problem with its code', async () => {
    api.DELETE.mockResolvedValue({
      data: undefined,
      error: { code: 'SERVICE_UNAVAILABLE' },
      response: { status: 503 },
    });
    await expect(deleteBoard()).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  });
});

describe('getBoardLink', () => {
  const link = {
    planId: '550e8400-e29b-41d4-a716-446655440000',
    itemId: '3f1a2b3c-4d5e-6f70-8192-a3b4c5d6e7f8',
    copyVersion: 2,
    boardVersion: 4,
  };

  it("should resolve to the board's link from the link-only read (R75)", async () => {
    api.GET.mockResolvedValue({ data: { link }, error: undefined, response: { status: 200 } });
    await expect(getBoardLink()).resolves.toEqual(link);
    expect(api.GET).toHaveBeenCalledWith(`${PATH}/link`);
  });

  it('should resolve to null when the board is unlinked or there is none', async () => {
    api.GET.mockResolvedValue({ data: { link: null }, error: undefined, response: { status: 200 } });
    await expect(getBoardLink()).resolves.toBeNull();
  });

  it('should throw the problem with its code', async () => {
    api.GET.mockResolvedValue({
      data: undefined,
      error: { code: 'SERVICE_UNAVAILABLE' },
      response: { status: 503 },
    });
    await expect(getBoardLink()).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503 });
  });
});

describe('the copy calls (R28–R31, R33)', () => {
  const copy = {
    item: { id: 'item-1', planId: 'plan-1', type: 'drawing', description: 'Sketch' },
    link: { planId: 'plan-1', itemId: 'item-1', copyVersion: 1, boardVersion: 4 },
  } as BoardCopy;

  it('should post a new copy and resolve to the copy and the new link', async () => {
    api.POST.mockResolvedValue({ data: copy, error: undefined, response: { status: 201 } });
    const req = { planId: 'plan-1', title: 'Sketch', boardVersion: 4, thumbnail: 'UklGRg==' };
    await expect(createBoardCopy(req)).resolves.toEqual(copy);
    expect(api.POST).toHaveBeenCalledWith(`${PATH}/copies`, { body: req });
  });

  it('should put the update of the linked copy and resolve to the copy and the new link', async () => {
    api.PUT.mockResolvedValue({ data: copy, error: undefined, response: { status: 200 } });
    const req = { boardVersion: 5, thumbnail: 'UklGRg==' };
    await expect(updateBoardCopy(req)).resolves.toEqual(copy);
    expect(api.PUT).toHaveBeenCalledWith(`${PATH}/copy`, { body: req });
  });

  it.each([
    ['DRAWING_COPY_CHANGED', 409],
    ['DRAWING_COPY_GONE', 409],
    ['SERVICE_UNAVAILABLE', 503],
    ['DRAWING_COPY_UNLINKED', 503],
  ])('should throw %s with its code', async (code, status) => {
    api.PUT.mockResolvedValue({ data: undefined, error: { code }, response: { status } });
    await expect(updateBoardCopy({ boardVersion: 5, thumbnail: 'x' })).rejects.toMatchObject({ code, status });
  });
});
