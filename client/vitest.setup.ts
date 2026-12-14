import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import './src/test/realFetch';

// jsdom implements neither matchMedia nor IntersectionObserver. Provide an inert
// default so components that merely *ask* don't explode; tests that care about
// either one install their own controllable stub via the helpers in
// src/test/motion.ts. A plain function, not a vi.fn: the restoreAllMocks below
// would strip a mock's implementation after the first test, and every later
// matchMedia call in the file would answer undefined.
if (typeof window !== 'undefined' && !window.matchMedia) {
  const noop = () => {};
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: noop,
    removeEventListener: noop,
    addListener: noop,
    removeListener: noop,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

// No test reaches the network. An unstubbed fetch fails at once instead of hitting
// whatever is listening on the gateway's port. Assigned directly rather than
// vi.stubGlobal'd, so vi.unstubAllGlobals() can never bring the real fetch back.
const blockedFetch = ((input: RequestInfo | URL) => {
  const url = input instanceof Request ? input.url : String(input);
  return Promise.reject(new TypeError(`fetch is disabled in tests (unstubbed call to ${url})`));
}) as typeof fetch;
globalThis.fetch = blockedFetch;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  // Components remember UI state (e.g. collapsed groups) in localStorage;
  // don't let one test's clicks leak into the next.
  if (typeof window !== 'undefined') window.localStorage.clear();
});
