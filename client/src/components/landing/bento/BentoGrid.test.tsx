import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { mockMatchMedia, mockIntersectionObserver } from '@/test/motion';
import BentoGrid from './BentoGrid';

/** BentoTile's span classes (R31): `lg` two columns at lg, `md` both at md. */
const SPAN_CLASSES = { md: ['md:col-span-2', 'lg:col-span-1'], lg: ['lg:col-span-2'] } as const;

/** R30's order, with R35's captions and R31's spans. A tile slice adds its row here. */
const TILES: { label: string; caption: string; span?: keyof typeof SPAN_CLASSES }[] = [
  { label: 'Plan', caption: 'Break a big goal into milestones, then tick off the steps.' },
  { label: 'Today', caption: 'Ask for a day plan and get a short list of what to do.' },
  { label: 'Review', caption: 'Close the day with a few lines on what got done and what slipped.' },
  { label: 'Milestones', caption: 'See how far the whole plan has come, one bar per milestone.', span: 'lg' },
  { label: 'Calendar', caption: 'Put dates on steps and see the month ahead.', span: 'md' },
  { label: 'Focus mode', caption: 'Work one to-do at a time, with the next two lined up below.' },
  { label: 'My day', caption: 'Pick your own to-dos for the day, or let the AI pick them.', span: 'lg' },
  { label: 'Search', caption: 'Type a few letters and every matching step lights up.', span: 'lg' },
  { label: 'Notes', caption: 'Write notes with a short summary, and let people on the plan comment.' },
];

/**
 * How many columns a tile takes at `md` (2 columns) and `lg` (3), read off the
 * classes it renders with, as the browser would: `md:col-span-2` holds at lg
 * unless `lg:col-span-1` undoes it.
 */
function widthAt(classes: string[], breakpoint: 'md' | 'lg'): number {
  if (breakpoint === 'md') return classes.includes('md:col-span-2') ? 2 : 1;
  if (classes.includes('lg:col-span-2')) return 2;
  if (classes.includes('lg:col-span-1')) return 1;
  return classes.includes('md:col-span-2') ? 2 : 1;
}

/**
 * The rows the grid's auto-placement makes from tiles of these widths, in DOM
 * order with no dense packing: a tile that doesn't fit what is left of a row
 * starts the next one, leaving the rest of the row empty.
 */
function rowsOf(widths: number[], columns: number): number[] {
  const rows: number[] = [];
  for (const width of widths) {
    const last = rows.length - 1;
    if (last >= 0 && rows[last] + width <= columns) rows[last] += width;
    else rows.push(width);
  }
  return rows;
}

/** R35's marketing tells, as whole words or phrases. */
const BANNED = [
  /\bseamless/i,
  /\beffortless/i,
  /\bunlock/i,
  /\bsupercharge/i,
  /\bpowerful\b/i,
  /\bsmart\b/i,
  /\bAI-powered\b/i,
  /\bjourney/i,
  /\blevel up\b/i,
  /\bgame-changer/i,
  /\bnever\b.*\bagain\b/i,
  /\bjust\b/i,
];

/** Why a caption breaks R35's rule, or nothing. */
function captionProblems(caption: string): string[] {
  const problems: string[] = [];
  if (caption.length > 70) problems.push(`${caption.length} characters`);
  if (!caption.endsWith('.')) problems.push('no full stop at the end');
  if (/[.](\s|$)/.test(caption.slice(0, -1))) problems.push('more than one sentence');
  if (/[—–!?]/.test(caption)) problems.push('a dash, ! or ?');
  for (const word of BANNED) if (word.test(caption)) problems.push(`banned: ${word.source}`);
  return problems;
}

describe('BentoGrid', () => {
  beforeEach(() => {
    mockMatchMedia({ wide: true });
    mockIntersectionObserver();
  });

  it('should hold the tiles in order, each a sign-up link described by its caption, with TODAY carrying the hero badge anchor', () => {
    const { container } = render(<BentoGrid />);
    const tiles = TILES.map(({ label }) => screen.getByRole('link', { name: `${label} Try it` }));

    expect(Array.from(container.querySelectorAll('[data-bento-grid] > a'))).toEqual(tiles);
    tiles.forEach((tile, i) => {
      expect(tile).toHaveAttribute('href', '/auth?tab=signup');
      expect(tile).toHaveAccessibleDescription(TILES[i].caption);
    });
    expect(tiles[1]).toHaveAttribute('id', 'today');
  });

  it('should span the wide tiles as R31 lays them out, and no other', () => {
    render(<BentoGrid />);
    const spanned = Object.values(SPAN_CLASSES).flat();

    TILES.forEach(({ label, span }) => {
      const classes = screen.getByRole('link', { name: `${label} Try it` }).className.split(/\s+/);
      expect(spanned.filter((c) => classes.includes(c)), label).toEqual(span ? [...SPAN_CLASSES[span]] : []);
    });
  });

  it('should fill every row at md and lg from DOM order alone, leaving no empty cell', () => {
    const { container } = render(<BentoGrid />);
    const grid = container.querySelector('[data-bento-grid]')!;
    const tiles = Array.from(grid.querySelectorAll<HTMLElement>(':scope > a'));
    const classes = [grid, ...tiles].flatMap((el) => el.className.split(/\s+/));

    expect(tiles).toHaveLength(9);
    expect(classes.filter((c) => /(^|:)(grid-flow-dense|order-)/.test(c))).toEqual([]);
    const widths = (bp: 'md' | 'lg') => tiles.map((tile) => widthAt(tile.className.split(/\s+/), bp));
    // md: PLAN · TODAY / REVIEW · MILESTONES / CALENDAR / FOCUS MODE · MY DAY / SEARCH · NOTES.
    expect(rowsOf(widths('md'), 2)).toEqual([2, 2, 2, 2, 2]);
    // lg: PLAN · TODAY · REVIEW / MILESTONES · CALENDAR / FOCUS MODE · MY DAY / SEARCH · NOTES.
    expect(rowsOf(widths('lg'), 3)).toEqual([3, 3, 3, 3]);
  });

  it('should put every caption in the server-rendered markup', () => {
    const html = renderToString(<BentoGrid />);
    TILES.forEach(({ caption }) => expect(html).toContain(caption));
  });

  it("should keep every tile's caption to R35's rule", () => {
    const { container } = render(<BentoGrid />);
    const tiles = Array.from(container.querySelectorAll<HTMLElement>('[data-bento-grid] > a'));

    expect(tiles.length).toBeGreaterThan(0);
    for (const tile of tiles) {
      const caption = document.getElementById(tile.getAttribute('aria-describedby') ?? '')?.textContent ?? '';
      const problems = caption ? captionProblems(caption) : ['no caption'];
      expect(problems, caption || tile.textContent || '').toEqual([]);
    }
  });
});
