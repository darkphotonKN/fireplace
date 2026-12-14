import { describe, it, expect, vi } from 'vitest';
import { loadMarginHidden, saveMarginHidden } from './marginVisibility';

/**
 * FS-KP5R3 R219: whether the plan margin is hidden, remembered on this device for every plan,
 * and a broken storage never hides it.
 * (vitest.setup restores storage mocks, then clears storage, after each test.)
 */

describe('marginVisibility', () => {
  it('should read back what was saved, and shown when nothing was', () => {
    expect(loadMarginHidden()).toBe(false);

    saveMarginHidden(true);
    expect(window.localStorage.getItem('planMargin')).toBe('hidden');
    expect(loadMarginHidden()).toBe(true);

    saveMarginHidden(false);
    expect(loadMarginHidden()).toBe(false);
  });

  it('should treat any stored value but "hidden" as shown', () => {
    window.localStorage.setItem('planMargin', 'HIDDEN');
    expect(loadMarginHidden()).toBe(false);
  });

  it('should read shown, without throwing, when storage throws on read', () => {
    window.localStorage.setItem('planMargin', 'hidden');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });

    expect(loadMarginHidden()).toBe(false);
  });

  it('should not throw when storage throws on write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });

    expect(() => saveMarginHidden(true)).not.toThrow();
    expect(() => saveMarginHidden(false)).not.toThrow();
  });
});
