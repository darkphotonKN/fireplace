import { describe, it, expect, vi } from 'vitest';
import { createDayTallyStore, tickedKeys } from './dayTally';

/**
 * The Day plan section's ticked set, as the Today tally reads it (FS-7VZMC
 * R35, R36, R38).
 */

const entry = (id: string, ticked: boolean, itemId?: string) => ({ id, ticked, itemId });

describe('tickedKeys', () => {
  it('should count an item ticked on both plans once, and an entry with no item by its id', () => {
    const fireIntelligence = [
      entry('fi-1', true, 'S1'),
      entry('fi-2', true, 'S2'),
      entry('fi-3', false, 'S3'),
    ];
    const myDay = [entry('md-1', true, 'S1'), entry('md-2', true, 'S4')];

    const keys = tickedKeys([...fireIntelligence, ...myDay]);

    expect(keys).toEqual(new Set(['S1', 'S2', 'S4']));
  });

  it('should key an unbound new step by its entry id', () => {
    expect(tickedKeys([entry('new-1', true), entry('new-2', false)])).toEqual(new Set(['new-1']));
  });

  it('should be empty for an empty day', () => {
    expect(tickedKeys([]).size).toBe(0);
  });
});

describe('the day tally store', () => {
  const ready = (ticked: string[]) => ({
    status: 'ready' as const,
    date: '2026-12-11',
    ticked: new Set(ticked),
  });

  it("should hand back what was published for a plan, and nothing for another plan", () => {
    const store = createDayTallyStore();
    const published = ready(['S1']);

    store.publish('plan-a', published);

    expect(store.get('plan-a')).toBe(published);
    expect(store.get('plan-b')).toBeUndefined();
  });

  it('should tell subscribers of every publish and clear, until they unsubscribe', () => {
    const store = createDayTallyStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.publish('plan-a', ready(['S1']));
    store.clear('plan-a');
    expect(listener).toHaveBeenCalledTimes(2);
    expect(store.get('plan-a')).toBeUndefined();

    unsubscribe();
    store.publish('plan-a', ready([]));
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
