// @vitest-environment node
import { describe, it, expect } from 'vitest';
import type { ChecklistItem } from '@/services/api';
import type { ChecklistGroup } from './nesting';
import { pagesOf } from './paging';

const task = (id: string, parentId?: string): ChecklistItem => ({
  id,
  description: id,
  done: false,
  type: 'task',
  parentId,
});

// n top-level groups named 1..n, each with `childCount` children.
const groups = (n: number, childCount = 0): ChecklistGroup[] =>
  Array.from({ length: n }, (_, i) => ({
    item: task(`g${i + 1}`),
    children: Array.from({ length: childCount }, (_, c) =>
      task(`g${i + 1}c${c + 1}`, `g${i + 1}`)
    ),
  }));

const heads = (gs: ChecklistGroup[]) => gs.map((g) => g.item.id);

describe('pagesOf', () => {
  // FS-KP5R3 G27: drawings ride on the page of the row they follow, and never count.
  const counts = (r: string) => !r.startsWith('d');

  it('should count only the rows that count, the rest riding on the page before them', () => {
    expect(pagesOf(['a', 'b', 'd1', 'c', 'd2', 'd3', 'e'], 2, counts)).toEqual([
      ['a', 'b', 'd1'],
      ['c', 'd2', 'd3', 'e'],
    ]);
  });

  it('should put riders before any counted row on page 1, and give one empty page for nothing', () => {
    expect(pagesOf(['d0', 'a', 'b', 'c'], 2, counts)).toEqual([['d0', 'a', 'b'], ['c']]);
    expect(pagesOf(['d0'], 2, counts)).toEqual([['d0']]);
    expect(pagesOf([], 2, counts)).toEqual([[]]);
  });

  it('should count every row when told nothing', () => {
    expect(pagesOf(['a', 'b', 'c'], 2)).toEqual([['a', 'b'], ['c']]);
  });

  it('should cut twenty groups a page by default, never splitting a family', () => {
    const pages = pagesOf(groups(25, 8));
    expect(pages.map(heads)).toEqual([heads(groups(20)), heads(groups(25)).slice(20)]);
    expect(pages.flat().every((g) => g.children.length === 8)).toBe(true);
  });
});
