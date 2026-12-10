import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { readLastOpenedPlan, recordLastOpenedPlan } from './lastOpenedPlan';

/** FS-QMRB1 R35: the last-opened plan, kept on this device. */

const plans = [
  { id: 'old', updatedAt: '2026-01-01T00:00:00Z' },
  { id: 'newest', updatedAt: '2026-03-01T00:00:00Z' },
  { id: 'middle', updatedAt: '2026-02-01T00:00:00Z' },
];

describe('readLastOpenedPlan', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('should pick the recorded plan when it is in the list', () => {
    recordLastOpenedPlan('old');
    expect(readLastOpenedPlan(plans)).toBe('old');
  });

  it.each([
    ['nothing is recorded', () => {}],
    ['the recorded plan is gone (deleted, or no longer shared)', () => recordLastOpenedPlan('gone')],
  ])('should fall back to the latest-updated plan when %s', (_, arrange) => {
    arrange();
    expect(readLastOpenedPlan(plans)).toBe('newest');
  });

  it('should pick nothing from no plans', () => {
    recordLastOpenedPlan('old');
    expect(readLastOpenedPlan([])).toBeNull();
  });

  it('should fall back, and record without throwing, when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });

    expect(() => recordLastOpenedPlan('old')).not.toThrow();
    expect(readLastOpenedPlan(plans)).toBe('newest');
  });
});
