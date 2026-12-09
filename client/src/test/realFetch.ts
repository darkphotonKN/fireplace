/**
 * Node's own fetch, captured before vitest.setup.ts disables it. Only a test that
 * talks to a socket it opened itself on 127.0.0.1 should use this.
 */
export const realFetch: typeof fetch = globalThis.fetch;
