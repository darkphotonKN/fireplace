import { describe, it, expect } from 'vitest';
import { itemName } from './noteText';
import { matchName, searchGroups } from './itemSearch';

describe('matchName', () => {
  it('should match exactly on a substring, ignoring case and surrounding whitespace', () => {
    expect(matchName('PROD ', 'Deploy to prod')).toBe('exact');
    expect(matchName('  deploy TO', 'Deploy to prod')).toBe('exact');
  });

  it('should match fuzzily on letters left out, but not on a query shorter than FUZZY_MIN_QUERY', () => {
    expect(matchName('dply', 'Deploy to prod')).toBe('fuzzy');
    expect(matchName('dp', 'Deploy to prod')).toBeNull();
    expect(matchName('milstone', 'First milestone')).toBe('fuzzy');
  });

  it("should not match a short query whose letters are scattered across a long name", () => {
    expect(matchName('abc', 'a long bridge crossing')).toBeNull();
    expect(matchName('dpd', 'Deploy to prod')).toBeNull();
  });

  it('should take a multi-word query as one phrase, not as words', () => {
    expect(matchName('to prod', 'Deploy to prod')).toBe('exact');
    expect(matchName('prod deploy', 'Deploy to prod')).toBeNull();
  });

  it('should treat a whitespace-only query as no query, and never match an empty name', () => {
    expect(matchName('   ', 'Deploy to prod')).toBeNull();
    expect(matchName('deploy', '')).toBeNull();
  });
});

type Row = { id: string; description: string; type?: string; summary?: string | null };
const row = (id: string, description: string, extra: Partial<Row> = {}): Row => ({
  id,
  description,
  ...extra,
});
const group = (item: Row, ...children: Row[]) => ({ item, children });
const ids = (groups: { item: Row }[]) => groups.map((g) => g.item.id);

describe('searchGroups', () => {
  const plan = [
    group(row('A', 'De-ploy the docs'), row('a1', 'Unrelated step')),
    group(row('B', 'Write tests'), row('b1', 'Deploy to staging'), row('b2', 'Ship it')),
    group(row('C', 'Nothing here')),
    group(row('D', 'Deploy to prod')),
  ];

  it('should keep groups holding an exact match ahead of fuzzy-only ones, plan order within each', () => {
    const { groups, matchedIds } = searchGroups(plan, 'deploy', itemName);
    // A holds "deploy" only with a letter between (fuzzy); B holds it in a step; D itself.
    expect(ids(groups)).toEqual(['B', 'D', 'A']);
    expect([...matchedIds].sort()).toEqual(['A', 'D', 'b1']);
  });

  it('should show a group whole, children in plan order, when only a child matches', () => {
    const { groups, matchedIds } = searchGroups(plan, 'staging', itemName);
    expect(groups).toEqual([plan[1]]);
    expect(matchedIds).toEqual(new Set(['b1']));
  });

  it('should hand back every group, nothing matched, when there is no query', () => {
    const { groups, matchedIds } = searchGroups(plan, '  ', itemName);
    expect(groups).toBe(plan);
    expect(matchedIds.size).toBe(0);
  });

  it("should match a note on its name only, not on its body past the first line", () => {
    const note = row('N', 'Groceries\nbuy saffron for the risotto', { type: 'note' });
    expect(ids(searchGroups([group(note)], 'groceries', itemName).groups)).toEqual(['N']);
    expect(searchGroups([group(note)], 'saffron', itemName).groups).toEqual([]);
  });
});
