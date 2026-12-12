import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { config } from '@/config/environment';
import { AuthProvider } from '@/context/AuthContext';
import { EntitlementsProvider } from '@/context/EntitlementsContext';
import { DEFAULT_LAYOUT } from '@/lib/planLayout';
import { GUEST_BOARD_KEY, saveGuestBoard } from '@/drawing/guestBoard';
import { DEFAULT_STYLE } from '@/drawing/model/style';
import type { BoxShape } from '@/drawing/model/shape';
import { mockMatchMedia } from '@/test/motion';

const replace = vi.fn();
const search = vi.hoisted(() => ({ value: 'tab=signup' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(search.value),
}));

import AuthPage from './page';

/**
 * The auth page (FS-Y3QMN R38–R40): a member is sent home, a guest signs up by
 * claiming its account. Driven through the real providers and typed client
 * over a stand-in gateway, so the session, entitlements and board calls are
 * the ones the app makes.
 */
const user = (id: string, email: string, name = 'Guest') => ({
  id,
  name,
  email,
  displayName: null,
  bio: null,
  createdAt: '2026-12-12T09:00:00Z',
  updatedAt: '2026-12-12T09:00:00Z',
});

const entitlements = (role: 'guest' | 'member') => ({
  role,
  features: { video_recommendations: role === 'member', drawing_board_sync: role === 'member' },
  limits: {},
  usage: {},
  day: '2026-12-12',
});

const auth = (accessToken: string, userInfo: ReturnType<typeof user>) => ({
  accessToken,
  refreshToken: `${accessToken}-refresh`,
  accessExpiresIn: 900_000_000_000,
  refreshExpiresIn: 2_592_000_000_000_000,
  userInfo,
});

function json(status: number, body?: unknown, type = 'application/json'): Response {
  if (body === undefined) return new Response(null, { status, headers: { 'Content-Length': '0' } });
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': type } });
}

const problem = (status: number, code: string) =>
  json(status, { status, code, errors: null }, 'application/problem+json');

const box = (id: string): BoxShape => ({ id, type: 'rectangle', x: 0, y: 0, width: 10, height: 10, ...DEFAULT_STYLE });

/** A stand-in gateway. Entitlements answer by bearer: the guest's token reads as a guest. */
function gateway(answers: { claim?: () => Response } = {}) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      const path = request.url.replace(config.apiBaseUrl, '');
      const text = await request.clone().text();
      calls.push({ method: request.method, path, body: text ? JSON.parse(text) : undefined });
      const bearer = request.headers.get('Authorization')?.replace('Bearer ', '');
      const route = `${request.method} ${path}`;
      switch (route) {
        case 'GET /api/me/entitlements':
          return json(200, entitlements(bearer === 'guest-access' ? 'guest' : 'member'));
        case 'POST /api/guest/claim':
          return answers.claim?.() ?? json(200, auth('claimed-access', user('guest-1', 'ada@example.com', 'Ada')));
        case 'POST /api/users/signup':
          return json(201);
        case 'POST /api/users/signin':
          return json(200, auth('member-access', user('member-2', 'bo@example.com', 'Bo')));
        case 'GET /api/preferences/plan-layout':
          return json(200, DEFAULT_LAYOUT);
        case 'PUT /api/preferences/plan-layout':
          return json(200, JSON.parse(text));
        case 'PUT /api/board':
          return json(200, { document: JSON.parse(text).document, version: 1, updatedAt: '2026-12-12T09:00:00Z', link: null });
        case 'GET /api/plans':
          return json(200, [{ id: 'plan-1', name: 'My free plan', relation: 'owner' }]);
      }
      throw new Error(`unexpected call to ${route}`);
    }),
  );
  return {
    calls,
    called: (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path),
  };
}

function signedInAs(accessToken: string, signedIn: ReturnType<typeof user>) {
  localStorage.setItem('accessToken', accessToken);
  localStorage.setItem('refreshToken', `${accessToken}-refresh`);
  localStorage.setItem('user', JSON.stringify(signedIn));
}

const renderAuth = () =>
  render(
    <AuthProvider>
      <EntitlementsProvider>
        <AuthPage />
      </EntitlementsProvider>
    </AuthProvider>,
  );

async function fillSignUp(name: string, email: string, password: string) {
  fireEvent.change(await screen.findByPlaceholderText('Your name'), { target: { value: name } });
  fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: email } });
  fireEvent.change(screen.getByPlaceholderText('Min 6 characters'), { target: { value: password } });
  fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign Up' }));
}

beforeEach(() => {
  mockMatchMedia({});
  localStorage.clear();
  replace.mockClear();
  search.value = 'tab=signup';
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('AuthPage — who sees it', () => {
  it('should send a signed-in member home', async () => {
    gateway();
    signedInAs('member-access', user('member-2', 'bo@example.com', 'Bo'));
    renderAuth();

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(screen.queryByRole('button', { name: 'Sign Up' })).toBeNull();
  });

  it('should show a guest the Sign Up form, headed so the trial is kept, and not send it away (R38)', async () => {
    gateway();
    signedInAs('guest-access', user('guest-1', ''));
    renderAuth();

    expect(await screen.findByRole('button', { name: 'Sign Up' })).toBeTruthy();
    expect(screen.getByText(/keep your free plan/i)).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });
});

describe('AuthPage — signing up from a trial (R38, R39)', () => {
  it('should claim the account, not sign up, then store the session, upload the board, keep videos hidden and go to the plan', async () => {
    const gw = gateway();
    signedInAs('guest-access', user('guest-1', ''));
    saveGuestBoard([box('a')]);
    renderAuth();

    await fillSignUp('Ada', 'ada@example.com', 'secret1');

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/plan/plan-1'));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(gw.called('POST', '/api/guest/claim')[0].body).toEqual({ name: 'Ada', email: 'ada@example.com', password: 'secret1' });
    expect(gw.called('POST', '/api/users/signup')).toHaveLength(0);
    expect(localStorage.getItem('accessToken')).toBe('claimed-access');
    expect(JSON.parse(localStorage.getItem('user')!).email).toBe('ada@example.com');
    expect(gw.called('PUT', '/api/board')[0].body).toEqual({ document: { version: 3, shapes: [box('a')] }, version: 0 });
    expect(localStorage.getItem(GUEST_BOARD_KEY)).toBeNull();
    expect((gw.called('PUT', '/api/preferences/plan-layout')[0].body as { hidden: string[] }).hidden).toContain('videos');
  });

  it('should say the email already has an account and offer Sign in, keeping the guest session', async () => {
    const gw = gateway({ claim: () => problem(409, 'ALREADY_EXISTS') });
    signedInAs('guest-access', user('guest-1', ''));
    saveGuestBoard([box('a')]);
    renderAuth();

    await fillSignUp('Ada', 'ada@example.com', 'secret1');

    expect(await screen.findByText(/already has an account/i)).toBeTruthy();
    expect(localStorage.getItem('accessToken')).toBe('guest-access');
    expect(gw.called('PUT', '/api/board')).toHaveLength(0);
    expect(replace).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('button', { name: 'Sign In' })).toBeTruthy();
  });
});

describe('AuthPage — signing in from a trial (R40)', () => {
  it('should sign in to that account and leave the local board alone', async () => {
    search.value = '';
    const gw = gateway();
    signedInAs('guest-access', user('guest-1', ''));
    saveGuestBoard([box('a')]);
    renderAuth();

    fireEvent.change(await screen.findByPlaceholderText('you@example.com'), { target: { value: 'bo@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'secret1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(localStorage.getItem('accessToken')).toBe('member-access');
    expect(gw.called('POST', '/api/guest/claim')).toHaveLength(0);
    expect(gw.called('PUT', '/api/board')).toHaveLength(0);
    expect(localStorage.getItem(GUEST_BOARD_KEY)).not.toBeNull();
  });
});

describe('AuthPage — signing up signed out', () => {
  it('should sign up, then sign in, as before', async () => {
    const gw = gateway();
    renderAuth();

    await fillSignUp('Bo', 'bo@example.com', 'secret1');

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(gw.calls.map((c) => `${c.method} ${c.path}`).slice(0, 2)).toEqual([
      'POST /api/users/signup',
      'POST /api/users/signin',
    ]);
    expect(gw.called('POST', '/api/guest/claim')).toHaveLength(0);
  });
});
