import { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { config } from '@/config/environment';
import { AuthProvider } from '@/context/AuthContext';
import { mockMatchMedia } from '@/test/motion';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));

import TryPage from './page';

const GUEST_URL = `${config.apiBaseUrl}/api/guest`;
const PROFILE_URL = `${config.apiBaseUrl}/api/users/profile`;

const GUEST = {
  id: 'guest-1',
  name: 'Guest',
  email: '',
  displayName: null,
  bio: null,
  createdAt: '2026-12-12T09:00:00Z',
  updatedAt: '2026-12-12T09:00:00Z',
};

function json(status: number, body: unknown, type = 'application/json'): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': type } });
}

const session = () =>
  json(201, {
    accessToken: 'guest-access',
    refreshToken: 'guest-refresh',
    accessExpiresIn: 900_000_000_000,
    refreshExpiresIn: 2_592_000_000_000_000,
    planId: 'plan-1',
  });

const problem = (status: number, code: string) =>
  json(status, { status, code, errors: null }, 'application/problem+json');

/**
 * A stand-in gateway: createGuest answers from `guest`, the profile from the
 * bearer it was sent unless `profile` answers first.
 */
function gateway(guest: () => Response | Promise<Response>, profile?: () => Response | undefined) {
  const calls: { url: string; bearer: string | null }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      const bearer = request.headers.get('Authorization')?.replace('Bearer ', '') ?? null;
      calls.push({ url: request.url, bearer });
      if (request.url === GUEST_URL && request.method === 'POST') return guest();
      if (request.url === PROFILE_URL) {
        return profile?.() ?? (bearer === 'guest-access' ? json(200, GUEST) : problem(401, 'UNAUTHENTICATED'));
      }
      throw new Error(`unexpected call to ${request.url}`);
    }),
  );
  return {
    calls,
    guestCalls: () => calls.filter((c) => c.url === GUEST_URL).length,
  };
}

/** Strict mode on purpose: its doubled effects must not make a second guest (R30). */
const renderTry = () =>
  render(
    <StrictMode>
      <AuthProvider>
        <TryPage />
      </AuthProvider>
    </StrictMode>,
  );

describe('TryPage', () => {
  beforeEach(() => {
    mockMatchMedia({ wide: true });
    replace.mockClear();
    vi.unstubAllGlobals();
  });

  it('should make one guest, keep its session as sign-in does and open its plan', async () => {
    const gw = gateway(session);
    renderTry();

    expect(screen.getByText('Setting up your free plan…')).toBeInTheDocument();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/plan/plan-1'));

    expect(gw.guestCalls()).toBe(1);
    // The profile is read with the guest's own bearer: the session is live before the plan opens.
    expect(gw.calls.find((c) => c.url === PROFILE_URL)?.bearer).toBe('guest-access');
    expect(localStorage.getItem('accessToken')).toBe('guest-access');
    expect(localStorage.getItem('refreshToken')).toBe('guest-refresh');
    // Refresh keeps a renewed pair only for the stored user's id, so the user is stored too.
    expect(JSON.parse(localStorage.getItem('user')!)).toMatchObject({ id: 'guest-1' });
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it('should send a visitor already signed in home without making a guest', async () => {
    const gw = gateway(session);
    localStorage.setItem('accessToken', 'member-access');
    localStorage.setItem('refreshToken', 'member-refresh');
    localStorage.setItem('user', JSON.stringify({ ...GUEST, id: 'member-1' }));
    renderTry();

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(gw.calls).toHaveLength(0);
    expect(localStorage.getItem('accessToken')).toBe('member-access');
  });

  it('should say the trial is busy and offer sign-up and sign-in, without retrying, on GUEST_LIMIT_REACHED', async () => {
    const gw = gateway(() => problem(429, 'GUEST_LIMIT_REACHED'));
    renderTry();

    expect(await screen.findByText('The free trial is busy right now.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign up free' })).toHaveAttribute('href', '/auth?tab=signup');
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/auth');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(gw.guestCalls()).toBe(1);
    expect(replace).not.toHaveBeenCalled();
    expect(localStorage.getItem('accessToken')).toBeNull();
  });

  it('should offer Retry and the same links on any other failure, and make the guest on Retry', async () => {
    let answer = () => problem(503, 'SERVICE_UNAVAILABLE');
    const gw = gateway(() => answer());
    renderTry();

    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(screen.getByRole('link', { name: 'Sign up free' })).toHaveAttribute('href', '/auth?tab=signup');
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/auth');
    expect(gw.guestCalls()).toBe(1);

    answer = session;
    fireEvent.click(retry);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/plan/plan-1'));
    expect(gw.guestCalls()).toBe(2);
  });

  it('should keep no session when the guest is made but its user cannot be read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) =>
        request.url === GUEST_URL ? session() : problem(503, 'SERVICE_UNAVAILABLE'),
      ),
    );
    renderTry();

    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(localStorage.getItem('accessToken')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });

  it('should resume with the guest already made on Retry, not make a second one', async () => {
    let profileDown = true;
    const gw = gateway(session, () => (profileDown ? problem(503, 'SERVICE_UNAVAILABLE') : undefined));
    renderTry();

    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(gw.guestCalls()).toBe(1);

    profileDown = false;
    fireEvent.click(retry);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/plan/plan-1'));
    expect(gw.guestCalls()).toBe(1);
    expect(localStorage.getItem('accessToken')).toBe('guest-access');
    expect(localStorage.getItem('refreshToken')).toBe('guest-refresh');
    expect(JSON.parse(localStorage.getItem('user')!)).toMatchObject({ id: 'guest-1' });
  });

  it('should neither keep a session nor navigate when the visitor left before the guest was made', async () => {
    let answerGuest: (response: Response) => void = () => {};
    const gw = gateway(() => new Promise<Response>((resolve) => (answerGuest = resolve)));
    const { unmount } = renderTry();
    await waitFor(() => expect(gw.guestCalls()).toBe(1));

    unmount();
    answerGuest(session());
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(gw.calls.some((c) => c.url === PROFILE_URL)).toBe(false);
    expect(localStorage.getItem('accessToken')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });
});
