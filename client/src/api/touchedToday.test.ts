import { describe, it, expect, vi, beforeEach } from 'vitest';
import { wasTouchedToday } from '@/lib/touchedToday';

/**
 * FS-KSJFR R11–R14: the touched-today stamp is written here, in the API layer,
 * because this is the one place every mutation already passes through. A new
 * mutation that forgets the stamp is the bug this placement prevents — so the
 * cover below is a row per mutating function, not a sample.
 */

const api = vi.hoisted(() => ({
  GET: vi.fn(),
  POST: vi.fn(),
  PATCH: vi.fn(),
  PUT: vi.fn(),
  DELETE: vi.fn(),
}));

vi.mock('./client', () => ({
  api,
  apiErrorFrom: (_error: unknown, status: number) =>
    new Error(`request failed with ${status}`),
  ApiError: class ApiError extends Error {},
}));

import {
  createPlan,
  updatePlan,
  deletePlan,
  listPlans,
  addPlanMember,
  removePlanMember,
} from './plans';
import {
  createChecklistItem,
  updateChecklistItem,
  updateChecklistDates,
  reorderChecklists,
  duplicateChecklistItem,
  archiveChecklistItem,
  deleteChecklistItem,
} from './checklists';
import { createPlanDrawing, savePlanDrawing } from './drawings';
import { createBoardCopy, updateBoardCopy } from './board';

const succeed = () => {
  const ok = { data: [], error: undefined, response: { status: 200 } };
  for (const verb of [api.GET, api.POST, api.PATCH, api.PUT, api.DELETE]) {
    verb.mockResolvedValue(ok);
  }
};

const reject = () => {
  const failed = {
    data: undefined,
    error: { code: 'VALIDATION_FAILED' },
    response: { status: 422 },
  };
  for (const verb of [api.GET, api.POST, api.PATCH, api.PUT, api.DELETE]) {
    verb.mockResolvedValue(failed);
  }
};

/**
 * The call never reaching a server at all — offline, DNS, a cut connection.
 * `openapi-fetch` hands that back as a rejected promise rather than as an
 * `{error}` field, so it is a different path through every function below and
 * the stamp has to stay unwritten on both (R14).
 */
const crash = () => {
  for (const verb of [api.GET, api.POST, api.PATCH, api.PUT, api.DELETE]) {
    verb.mockRejectedValue(new TypeError('Failed to fetch'));
  }
};

const mutations: [string, () => Promise<unknown>][] = [
  ['createPlan', () => createPlan({ name: 'n', focus: 'f', planType: 'personal' })],
  ['updatePlan', () => updatePlan('plan-1', { name: 'n' })],
  ['deletePlan', () => deletePlan('plan-1')],
  ['addPlanMember', () => addPlanMember('plan-1', 'friend@example.com')],
  ['removePlanMember', () => removePlanMember('plan-1', 'user-2')],
  ['createChecklistItem', () => createChecklistItem('plan-1', { description: 'd' })],
  ['updateChecklistItem', () => updateChecklistItem('plan-1', 'item-1', { done: true })],
  ['updateChecklistDates', () => updateChecklistDates('plan-1', 'item-1', { dueDate: '2026-03-09' })],
  [
    'reorderChecklists',
    () => reorderChecklists('plan-1', { ids: ['item-1'], parentId: null, scope: 'daily' }),
  ],
  ['duplicateChecklistItem', () => duplicateChecklistItem('plan-1', 'item-1')],
  ['archiveChecklistItem', () => archiveChecklistItem('plan-1', 'item-1', true)],
  ['deleteChecklistItem', () => deleteChecklistItem('plan-1', 'item-1')],
  [
    'savePlanDrawing',
    () => savePlanDrawing('plan-1', 'item-1', { document: { version: 3, shapes: [] }, version: 1, thumbnail: 'UklGRg==' }),
  ],
  [
    'createPlanDrawing',
    () => createPlanDrawing('plan-1', { title: 't', document: { version: 3, shapes: [] }, thumbnail: 'UklGRg==' }),
  ],
  [
    'createBoardCopy',
    () => createBoardCopy({ planId: 'plan-1', title: 't', boardVersion: 1, thumbnail: 'UklGRg==' }),
  ],
  ['updateBoardCopy', () => updateBoardCopy({ boardVersion: 1, thumbnail: 'UklGRg==' })],
];

/** The answer a copy call gets for its own failures (FS-KP5R3 R33, D21). */
const answer = (code: string, status: number, extra: object = {}) => {
  const failed = { data: undefined, error: { code, ...extra }, response: { status } };
  for (const verb of [api.POST, api.PUT]) verb.mockResolvedValue(failed);
};

/** The copy calls: an item may be written even when the call fails (R33). */
const copies = mutations.filter(([name]) => name === 'createBoardCopy' || name === 'updateBoardCopy');

const reads: [string, () => Promise<unknown>][] = [
  ['listPlans', () => listPlans()],
];

describe('the touched-today stamp in the API layer', () => {
  beforeEach(() => {
    window.localStorage.clear();
    succeed();
  });

  it.each(mutations)('should record a touch after %s succeeds', async (_name, call) => {
    await call();

    expect(wasTouchedToday()).toBe(true);
  });

  it.each([mutations[0]])('should record nothing when %s is rejected', async (_name, call) => {
    reject();

    await expect(call()).rejects.toThrow();
    expect(wasTouchedToday()).toBe(false);
  });

  it.each([mutations[6]])(
    'should record nothing when %s never reaches the server',
    async (_name, call) => {
      crash();

      await expect(call()).rejects.toThrow(/failed to fetch/i);
      expect(wasTouchedToday()).toBe(false);
    },
  );

  it.each(copies)(
    'should record a touch when %s wrote the copy but not the link (DRAWING_COPY_UNLINKED)',
    async (_name, call) => {
      answer('DRAWING_COPY_UNLINKED', 503, { copy: { planId: 'plan-1', itemId: 'item-9' } });

      await expect(call()).rejects.toThrow();
      expect(wasTouchedToday()).toBe(true);
    },
  );

  it.each(copies)('should record nothing when %s wrote nothing (SERVICE_UNAVAILABLE)', async (_name, call) => {
    answer('SERVICE_UNAVAILABLE', 503);

    await expect(call()).rejects.toThrow();
    expect(wasTouchedToday()).toBe(false);
  });

  it.each([reads[0]])('should record nothing for %s — reading is not touching', async (_name, call) => {
    await call();

    expect(wasTouchedToday()).toBe(false);
  });
});
