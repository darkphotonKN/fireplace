import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { config } from '@/config/environment';
import { api } from '@/api/client';
import type { Entitlements } from '@/api/entitlements';

let user: { id: string } | null = { id: 'guest-1' };
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user, isAuthenticated: !!user }) }));

import { EntitlementsProvider, useEntitlements } from './EntitlementsContext';

/**
 * The client's one entitlements read (FS-Y3QMN R31, §Edge States). Driven
 * through the real typed client over a stubbed fetch, so the 403 hook is the
 * one the app runs.
 */
const ENTITLEMENTS_URL = `${config.apiBaseUrl}/api/me/entitlements`;

const guest: Entitlements = {
  role: 'guest',
  features: { plan_sharing: false, day_plan: true },
  limits: { day_plan_generations_per_day: 2, plans: null },
  usage: { day_plan_generations_per_day: 1 },
  day: '2026-12-12',
};
const member: Entitlements = { ...guest, role: 'member', features: { plan_sharing: true } };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** A stand-in gateway: entitlements answer from a queue, anything else from `other`. */
function gateway(
  answers: (() => Response | Promise<Response>)[],
  other: () => Response = () => json(200, {}),
) {
  const reads: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      if (request.url === ENTITLEMENTS_URL) {
        reads.push(request.url);
        const next = answers.length > 1 ? answers.shift()! : answers[0];
        return next();
      }
      return other();
    }),
  );
  return reads;
}

const wrapper = ({ children }: { children: ReactNode }) => (
  <EntitlementsProvider>{children}</EntitlementsProvider>
);

beforeEach(() => {
  user = { id: 'guest-1' };
  localStorage.setItem('accessToken', 'access');
});

describe('EntitlementsProvider', () => {
  it('should read once per session and answer role, can, limit and used from it', async () => {
    const reads = gateway([() => json(200, guest)]);
    const { result, rerender } = renderHook(() => useEntitlements(), { wrapper });
    expect(result.current.status).toBe('pending');
    expect(result.current.day).toBeNull();

    await waitFor(() => expect(result.current.role).toBe('guest'));
    rerender();

    expect(reads).toHaveLength(1);
    expect(result.current.status).toBe('loaded');
    expect(result.current.loaded).toBe(true);
    expect(result.current.day).toBe('2026-12-12');
    expect(result.current.can('day_plan')).toBe(true);
    expect(result.current.can('plan_sharing')).toBe(false);
    // An open record: a key the server didn't send is off, unlimited, unused.
    expect(result.current.can('unknown_feature')).toBe(false);
    expect(result.current.limit('day_plan_generations_per_day')).toBe(2);
    expect(result.current.limit('plans')).toBeNull();
    expect(result.current.used('day_plan_generations_per_day')).toBe(1);
    expect(result.current.used('plans')).toBe(0);
  });

  it('should read again on refresh, as after a claim', async () => {
    const reads = gateway([() => json(200, guest), () => json(200, member)]);
    const { result } = renderHook(() => useEntitlements(), { wrapper });
    await waitFor(() => expect(result.current.role).toBe('guest'));

    await act(() => result.current.refresh());

    expect(reads).toHaveLength(2);
    expect(result.current.role).toBe('member');
    expect(result.current.can('plan_sharing')).toBe(true);
  });

  it('should drop what it held on a reset refresh, so a failed read after a claim leaves the member state', async () => {
    let answer!: (response: Response) => void;
    const held = new Promise<Response>((resolve) => (answer = resolve));
    const reads = gateway([() => json(200, guest), () => held]);
    const { result } = renderHook(() => useEntitlements(), { wrapper });
    await waitFor(() => expect(result.current.role).toBe('guest'));

    let refreshed!: Promise<void>;
    act(() => {
      refreshed = result.current.refresh({ reset: true });
    });
    expect(result.current.status).toBe('pending');
    expect(result.current.role).toBe('member');
    expect(result.current.day).toBeNull();

    await act(async () => {
      answer(json(503, { status: 503, code: 'SERVICE_UNAVAILABLE' }));
      await refreshed;
    });

    expect(reads).toHaveLength(2);
    expect(result.current.status).toBe('failed');
    expect(result.current.role).toBe('member');
    expect(result.current.loaded).toBe(false);
    expect(result.current.can('plan_sharing')).toBe(true);
  });

  it('should keep the last good read, loaded, when a later read without reset fails', async () => {
    gateway([() => json(200, guest), () => json(503, { status: 503, code: 'SERVICE_UNAVAILABLE' })]);
    const { result } = renderHook(() => useEntitlements(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('loaded'));

    await act(() => result.current.refresh());

    expect(result.current.status).toBe('loaded');
    expect(result.current.role).toBe('guest');
    expect(result.current.day).toBe('2026-12-12');
  });

  it('should read again when any call is refused 403 FEATURE_NOT_IN_ROLE, and not on another 403', async () => {
    let refusal = 'FORBIDDEN';
    const reads = gateway([() => json(200, guest)], () => json(403, { status: 403, code: refusal }));
    const { result } = renderHook(() => useEntitlements(), { wrapper });
    await waitFor(() => expect(result.current.role).toBe('guest'));

    await act(() => api.GET('/api/users/profile'));
    expect(reads).toHaveLength(1);

    refusal = 'FEATURE_NOT_IN_ROLE';
    await act(() => api.GET('/api/users/profile'));
    await waitFor(() => expect(reads).toHaveLength(2));
  });

  it('should share one read across a burst of 403 FEATURE_NOT_IN_ROLE refusals', async () => {
    let answer!: (response: Response) => void;
    const held = new Promise<Response>((resolve) => (answer = resolve));
    const reads = gateway(
      [() => json(200, guest), () => held],
      () => json(403, { status: 403, code: 'FEATURE_NOT_IN_ROLE' }),
    );
    const { result } = renderHook(() => useEntitlements(), { wrapper });
    await waitFor(() => expect(result.current.role).toBe('guest'));

    await act(() =>
      Promise.all([
        api.GET('/api/users/profile'),
        api.GET('/api/users/profile'),
        api.GET('/api/users/profile'),
      ]),
    );
    await act(async () => answer(json(200, member)));

    await waitFor(() => expect(result.current.role).toBe('member'));
    expect(reads).toHaveLength(2);
  });

  it('should leave every feature on while the read has failed', async () => {
    gateway([() => json(503, { status: 503, code: 'SERVICE_UNAVAILABLE' })]);
    const { result } = renderHook(() => useEntitlements(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('failed'));

    expect(result.current.role).toBe('member');
    expect(result.current.loaded).toBe(false);
    expect(result.current.day).toBeNull();
    expect(result.current.can('plan_sharing')).toBe(true);
    expect(result.current.limit('day_plan_generations_per_day')).toBeNull();
  });

  it('should load on a later read that succeeds after a failed one', async () => {
    gateway([() => json(503, { status: 503, code: 'SERVICE_UNAVAILABLE' }), () => json(200, guest)]);
    const { result } = renderHook(() => useEntitlements(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('failed'));

    await act(() => result.current.refresh());

    expect(result.current.status).toBe('loaded');
    expect(result.current.loaded).toBe(true);
    expect(result.current.role).toBe('guest');
    expect(result.current.day).toBe('2026-12-12');
  });

  it("should not carry one account's entitlements to the next when the read for the next fails", async () => {
    let answerB!: (response: Response) => void;
    const heldB = new Promise<Response>((resolve) => (answerB = resolve));
    const reads = gateway([() => json(200, guest), () => heldB]);
    const { result, rerender } = renderHook(() => useEntitlements(), { wrapper });
    await waitFor(() => expect(result.current.role).toBe('guest'));

    // A guest signs in as a member: the user id changes with no sign-out between.
    user = { id: 'member-1' };
    rerender();
    await waitFor(() => expect(reads).toHaveLength(2));

    // B's read is out: nothing of A's shows meanwhile.
    expect(result.current.status).toBe('pending');
    expect(result.current.role).toBe('member');
    expect(result.current.day).toBeNull();
    expect(result.current.loaded).toBe(false);
    expect(result.current.can('plan_sharing')).toBe(true);

    await act(async () => answerB(json(503, { status: 503, code: 'SERVICE_UNAVAILABLE' })));
    await waitFor(() => expect(result.current.status).toBe('failed'));

    // B's read has failed: still the member state, not A's guest role.
    expect(result.current.role).toBe('member');
    expect(result.current.day).toBeNull();
    expect(result.current.loaded).toBe(false);
    expect(result.current.can('plan_sharing')).toBe(true);
    expect(result.current.limit('day_plan_generations_per_day')).toBeNull();
  });

  it("should drop the last account's read when it lands after a switch of account", async () => {
    let answerA!: (response: Response) => void;
    const heldA = new Promise<Response>((resolve) => (answerA = resolve));
    const reads = gateway([() => heldA, () => json(200, guest)]);
    user = { id: 'member-1' };
    const { result, rerender } = renderHook(() => useEntitlements(), { wrapper });
    await waitFor(() => expect(reads).toHaveLength(1));

    user = { id: 'guest-1' };
    rerender();
    await waitFor(() => expect(result.current.role).toBe('guest'));
    await act(async () => answerA(json(200, member)));

    expect(reads).toHaveLength(2);
    expect(result.current.role).toBe('guest');
    expect(result.current.loaded).toBe(true);
  });

  it('should drop a read that lands after a sign-out, when the same account signs back in', async () => {
    let answerFirst!: (response: Response) => void;
    const first = new Promise<Response>((resolve) => (answerFirst = resolve));
    const second = new Promise<Response>(() => {});
    const reads = gateway([() => first, () => second]);
    const { result, rerender } = renderHook(() => useEntitlements(), { wrapper });
    await waitFor(() => expect(reads).toHaveLength(1));

    user = null;
    rerender();
    await act(async () => answerFirst(json(200, guest)));
    user = { id: 'guest-1' };
    rerender();
    await waitFor(() => expect(reads).toHaveLength(2));

    // The read for this sign-in is still out: nothing from before the sign-out shows.
    expect(result.current.status).toBe('pending');
    expect(result.current.role).toBe('member');
    expect(result.current.loaded).toBe(false);
  });

  it('should not read on refresh while signed out', async () => {
    user = null;
    const reads = gateway([() => json(200, guest)]);
    const { result } = renderHook(() => useEntitlements(), { wrapper });

    await act(() => result.current.refresh());

    expect(reads).toHaveLength(0);
    expect(result.current.loaded).toBe(false);
  });

  it('should not read while signed out', () => {
    user = null;
    const reads = gateway([() => json(200, guest)]);
    const { result } = renderHook(() => useEntitlements(), { wrapper });

    expect(reads).toHaveLength(0);
    expect(result.current.role).toBe('member');
    expect(result.current.status).toBe('pending');
    expect(result.current.loaded).toBe(false);
  });

  it('should read as a member, not loaded, outside a provider', () => {
    const { result } = renderHook(() => useEntitlements());

    expect(result.current.role).toBe('member');
    expect(result.current.status).toBe('pending');
    expect(result.current.day).toBeNull();
    expect(result.current.loaded).toBe(false);
    expect(result.current.can('plan_sharing')).toBe(true);
  });
});
