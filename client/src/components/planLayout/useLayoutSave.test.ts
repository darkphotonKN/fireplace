import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { DEFAULT_LAYOUT, moveSection, type PlanLayout } from '@/lib/planLayout';

/**
 * Saving the layout (FS-QMRB1 R30, R31): optimistic, debounced about 500 ms,
 * at most one PUT in flight, flushed on demand and on unmount. Over a mocked
 * PUT and fake timers.
 */

const setPlanLayout = vi.fn();
vi.mock('@/api/planLayout', () => ({ setPlanLayout: (body: unknown) => setPlanLayout(body) }));

import { useLayoutSave } from './useLayoutSave';
import { ApiError } from '@/api/client';

const one = moveSection(DEFAULT_LAYOUT, 'items', 'up');
const two = moveSection(one, 'schedule', 'up');
const three = moveSection(two, 'videos', 'up');

/** A PUT that settles when the test says so. */
function deferred() {
  let settle!: { resolve: (v: PlanLayout) => void; reject: (e: unknown) => void };
  const promise = new Promise<PlanLayout>((resolve, reject) => {
    settle = { resolve, reject };
  });
  return { promise, ...settle };
}

beforeEach(() => {
  vi.useFakeTimers();
  // Failed saves are logged; the tests below check what the user sees.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  setPlanLayout.mockReset().mockImplementation((body: PlanLayout) => Promise.resolve(body));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup() {
  const apply = vi.fn();
  const hook = renderHook(() => useLayoutSave(apply));
  return { apply, ...hook };
}

describe('useLayoutSave', () => {
  it('should apply each change at once and send the changes of one 500 ms window as one PUT', async () => {
    const { apply, result } = setup();

    act(() => result.current.change(one));
    expect(apply).toHaveBeenLastCalledWith(one);
    expect(result.current.state).toBe('saving');
    await act(() => vi.advanceTimersByTimeAsync(300));
    act(() => result.current.change(two));
    await act(() => vi.advanceTimersByTimeAsync(499));
    expect(setPlanLayout).not.toHaveBeenCalled();

    await act(() => vi.advanceTimersByTimeAsync(1));

    expect(setPlanLayout).toHaveBeenCalledTimes(1);
    expect(setPlanLayout).toHaveBeenCalledWith(two);
    expect(result.current.state).toBe('saved');
  });

  it('should keep one PUT in flight and send the latest change once it settles', async () => {
    const first = deferred();
    setPlanLayout.mockReturnValueOnce(first.promise);
    const { result } = setup();

    act(() => result.current.change(one));
    await act(() => vi.advanceTimersByTimeAsync(500));
    act(() => result.current.change(two));
    act(() => result.current.change(three));
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(setPlanLayout).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe('saving');

    await act(async () => first.resolve(one));

    expect(setPlanLayout).toHaveBeenCalledTimes(2);
    expect(setPlanLayout).toHaveBeenLastCalledWith(three);
    expect(result.current.state).toBe('saved');
  });

  it('should send a pending change at once on flush, and nothing when none is pending', async () => {
    const { result } = setup();
    act(() => result.current.flush());
    expect(setPlanLayout).not.toHaveBeenCalled();

    act(() => result.current.change(one));
    await act(async () => result.current.flush());

    expect(setPlanLayout).toHaveBeenCalledWith(one);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(setPlanLayout).toHaveBeenCalledTimes(1);
  });

  it('should send a pending change when it unmounts', () => {
    const { result, unmount } = setup();

    act(() => result.current.change(one));
    unmount();

    expect(setPlanLayout).toHaveBeenCalledWith(one);
  });

  it('should keep the layout after a failed save and send the current one again on retry (R31)', async () => {
    setPlanLayout.mockRejectedValueOnce(new ApiError(undefined, 500));
    const { apply, result } = setup();

    act(() => result.current.change(one));
    act(() => result.current.change(two));
    await act(async () => result.current.flush());
    expect(result.current.state).toBe('failed');
    expect(apply).toHaveBeenLastCalledWith(two);

    await act(async () => result.current.retry());

    expect(setPlanLayout).toHaveBeenCalledTimes(2);
    expect(setPlanLayout).toHaveBeenLastCalledWith(two);
    expect(result.current.state).toBe('saved');
  });

  it('should call a refusal invalid by its code, never by its detail (ADR-0004)', async () => {
    const { result } = setup();

    setPlanLayout.mockRejectedValueOnce(new ApiError({ code: 'VALIDATION_FAILED', detail: 'rows' } as never, 400));
    act(() => result.current.change(one));
    await act(async () => result.current.flush());
    expect(result.current.state).toBe('invalid');

    setPlanLayout.mockRejectedValueOnce(new ApiError({ code: 'INTERNAL', detail: 'VALIDATION_FAILED' } as never, 500));
    act(() => result.current.change(two));
    await act(async () => result.current.flush());
    expect(result.current.state).toBe('failed');
  });
});
