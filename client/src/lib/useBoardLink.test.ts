import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { EntitlementsValue } from '@/context/EntitlementsContext';

const board = vi.hoisted(() => ({ getBoardLink: vi.fn() }));
vi.mock('@/api/board', () => board);

/** The caller's entitlements, as the hook reads them. */
const entitlements = vi.hoisted(() => ({ value: null as unknown as EntitlementsValue }));
vi.mock('@/context/EntitlementsContext', () => ({ useEntitlements: () => entitlements.value }));

import { useBoardLink } from './useBoardLink';

const role = (loaded: boolean, features: string[]): EntitlementsValue => ({
  role: features.includes('drawing_board_sync') ? 'member' : 'guest',
  status: loaded ? 'loaded' : 'pending',
  loaded,
  day: loaded ? '2026-12-12' : null,
  can: (feature) => features.includes(feature),
  limit: () => null,
  used: () => 0,
  refresh: async () => {},
});

const LINK = { planId: 'plan-1', itemId: 'item-1', copyVersion: 1, boardVersion: 1 };

beforeEach(() => {
  board.getBoardLink.mockReset().mockResolvedValue(LINK);
});

describe('useBoardLink', () => {
  it('should read the link for a role with drawing_board_sync', async () => {
    entitlements.value = role(true, ['drawing_board_sync']);
    const { result } = renderHook(() => useBoardLink());
    await waitFor(() => expect(result.current).toEqual(LINK));
    expect(board.getBoardLink).toHaveBeenCalledTimes(1);
  });

  // A guest has no account board (FS-Y3QMN R36): the read would only be refused by role.
  it('should make no link read, and give null, for a role without drawing_board_sync', async () => {
    entitlements.value = role(true, []);
    const { result } = renderHook(() => useBoardLink());
    await Promise.resolve();
    expect(result.current).toBeNull();
    expect(board.getBoardLink).not.toHaveBeenCalled();
  });

  it('should make no link read until the role is known, then read once it allows', async () => {
    entitlements.value = role(false, ['drawing_board_sync']);
    const { result, rerender } = renderHook(() => useBoardLink());
    await Promise.resolve();
    expect(board.getBoardLink).not.toHaveBeenCalled();

    entitlements.value = role(true, ['drawing_board_sync']);
    rerender();
    await waitFor(() => expect(result.current).toEqual(LINK));
    expect(board.getBoardLink).toHaveBeenCalledTimes(1);
  });

  it('should give null when the read fails', async () => {
    entitlements.value = role(true, ['drawing_board_sync']);
    board.getBoardLink.mockRejectedValue(new Error('down'));
    const { result } = renderHook(() => useBoardLink());
    await waitFor(() => expect(board.getBoardLink).toHaveBeenCalled());
    expect(result.current).toBeNull();
  });
});
