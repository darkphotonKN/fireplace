import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { mockMatchMedia, mockIntersectionObserver } from '@/test/motion';
import BentoGrid from './BentoGrid';

/**
 * BentoTile's span classes (R40, R53): `lg` two columns at lg, `md` both at md
 * only, `full` both from md up. `md` stays defined though no tile uses it now.
 */
const SPAN_CLASSES = {
  md: ['md:col-span-2', 'lg:col-span-1'],
  lg: ['lg:col-span-2'],
  full: ['md:col-span-2'],
} as const;

interface Tile {
  label: string;
  caption: string;
  span?: keyof typeof SPAN_CLASSES;
  captionAt: 'top' | 'bottom';
}

/**
 * The four feature sections (R47–R49, R60–R63): heading, subhead, columns at md
 * and lg, and the tiles in DOM order with R44's and R62's captions, their spans
 * and R52's and R63's `captionAt`.
 */
const SECTIONS: { heading: string; subhead: string; columns: { md: number; lg: number }; tiles: Tile[] }[] = [
  {
    heading: 'The whole road.',
    subhead: "Your project laid out start to finish, and how far you've come.",
    columns: { md: 2, lg: 3 },
    tiles: [
      { label: 'Plan', caption: 'Turn the dream into milestones you can actually finish.', captionAt: 'top' },
      {
        label: 'Milestones',
        caption: 'Watch the project come together, one bar per milestone.',
        span: 'lg',
        captionAt: 'bottom',
      },
      {
        label: 'Search',
        caption: 'Type a few letters and every matching step lights up.',
        span: 'lg',
        captionAt: 'bottom',
      },
      { label: 'Calendar', caption: 'Put dates on steps and see the month ahead.', captionAt: 'top' },
    ],
  },
  {
    heading: 'Then just today.',
    subhead: 'A short list for today, worked one to-do at a time.',
    columns: { md: 2, lg: 2 },
    tiles: [
      { label: 'Today', caption: 'Ask for a day plan and get the few steps that move it forward.', captionAt: 'top' },
      {
        label: 'Focus mode',
        caption: 'Work one to-do at a time, with the next two lined up below.',
        captionAt: 'bottom',
      },
      {
        label: 'My day',
        caption: 'Pick your own to-dos for the day, or let the AI pick them.',
        span: 'full',
        captionAt: 'top',
      },
    ],
  },
  {
    heading: "When the day's done.",
    subhead: 'Write down how it went, and talk it over with the people on your plan.',
    columns: { md: 2, lg: 2 },
    tiles: [
      {
        label: 'Review',
        caption: 'Close the day with a few lines on what got done and what slipped.',
        captionAt: 'bottom',
      },
      {
        label: 'Notes',
        caption: 'Write notes with a short summary, and let people on the plan comment.',
        captionAt: 'top',
      },
    ],
  },
  {
    heading: 'Sketch it out.',
    subhead: 'A board for thinking on paper. Clip what you draw into a plan, right beside its steps.',
    columns: { md: 2, lg: 3 },
    tiles: [
      { label: 'Drawing board', caption: 'Draw boxes and arrows to work an idea out.', span: 'lg', captionAt: 'bottom' },
      { label: 'Plan drawings', caption: 'Clip a drawing into a plan, right next to its steps.', captionAt: 'top' },
    ],
  },
];

const TILES = SECTIONS.flatMap((section) => section.tiles);

/** The rendered feature sections, in DOM order. */
function sectionsOf(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(':scope > section'));
}

/** A section's tiles: the links directly in its grid, in DOM order. */
function tilesOf(section: HTMLElement): HTMLElement[] {
  return Array.from(section.querySelectorAll<HTMLElement>('[data-bento-grid] > a'));
}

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

  it('should render the four sections in order, each opening with its h2 and subhead over its grid', () => {
    const { container } = render(<BentoGrid />);
    const sections = sectionsOf(container);

    expect(sections).toHaveLength(SECTIONS.length);
    sections.forEach((section, i) => {
      const heading = within(section).getByRole('heading', { level: 2 });
      const subhead = within(section).getByText(SECTIONS[i].subhead);
      const grid = section.querySelector('[data-bento-grid]')!;

      expect(heading).toHaveTextContent(SECTIONS[i].heading);
      // Heading, then subhead, then grid, in document order.
      expect(heading.compareDocumentPosition(subhead) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(subhead.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(SECTIONS.map((s) => s.heading));
  });

  it("should hold each section's tiles in order, each a sign-up link described by its caption, with TODAY carrying the hero badge anchor", () => {
    const { container } = render(<BentoGrid />);
    const sections = sectionsOf(container);

    expect(sections).toHaveLength(SECTIONS.length);
    sections.forEach((section, i) => {
      const expected = SECTIONS[i].tiles.map(({ label }) =>
        within(section).getByRole('link', { name: `${label} Try it` })
      );
      expect(tilesOf(section)).toEqual(expected);
      expected.forEach((tile, j) => {
        expect(tile).toHaveAttribute('href', '/auth?tab=signup');
        expect(tile).toHaveAccessibleDescription(SECTIONS[i].tiles[j].caption);
      });
    });
    const today = screen.getByRole('link', { name: 'Today Try it' });
    expect(today).toHaveAttribute('id', 'today');
    // Clears the fixed chrome bar when the badge jumps here.
    expect(today).toHaveClass('scroll-mt-28');
  });

  it('should span the wide tiles as R47–R49 lay them out, and no other', () => {
    render(<BentoGrid />);
    const spanned = [...new Set(Object.values(SPAN_CLASSES).flat())];

    TILES.forEach(({ label, span }) => {
      const classes = screen.getByRole('link', { name: `${label} Try it` }).className.split(/\s+/);
      expect(spanned.filter((c) => classes.includes(c)), label).toEqual(span ? [...SPAN_CLASSES[span]] : []);
    });
  });

  it("should place each tile's label and caption on its R52 edge of the mock", () => {
    render(<BentoGrid />);

    TILES.forEach(({ label, captionAt }) => {
      const tile = screen.getByRole('link', { name: `${label} Try it` });
      const mock = tile.querySelector('[data-landing-mock]')!;
      // The elements the link is named and described by; a mock may repeat the label's text.
      const [labelId] = tile.getAttribute('aria-labelledby')!.split(' ');
      const labelEl = document.getElementById(labelId)!;
      const captionEl = document.getElementById(tile.getAttribute('aria-describedby')!)!;
      const after = (el: Node) => Boolean(mock.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);

      expect([after(labelEl), after(captionEl)], label).toEqual(
        captionAt === 'bottom' ? [true, true] : [false, false]
      );
    });
  });

  it('should fill every row of every section at md and lg from DOM order alone, leaving no empty cell', () => {
    const { container } = render(<BentoGrid />);
    const sections = sectionsOf(container);

    expect(sections).toHaveLength(SECTIONS.length);
    sections.forEach((section, i) => {
      const grid = section.querySelector('[data-bento-grid]')!;
      const tiles = tilesOf(section);
      const classes = [grid, ...tiles].flatMap((el) => el.className.split(/\s+/));
      const { columns, heading } = SECTIONS[i];

      expect(classes.filter((c) => /(^|:)(grid-flow-dense|order-)/.test(c)), heading).toEqual([]);
      // The grid has exactly the columns the rows below assume.
      expect(grid, heading).toHaveClass(`md:grid-cols-${columns.md}`);
      if (columns.lg !== columns.md) expect(grid, heading).toHaveClass(`lg:grid-cols-${columns.lg}`);
      else expect(classes.some((c) => c.startsWith('lg:grid-cols-')), heading).toBe(false);

      for (const bp of ['md', 'lg'] as const) {
        const rows = rowsOf(
          tiles.map((tile) => widthAt(tile.className.split(/\s+/), bp)),
          columns[bp]
        );
        expect(rows.every((r) => r === columns[bp]), `${heading} at ${bp}: ${rows}`).toBe(true);
      }
    });
  });

  it('should put every heading, subhead and caption in the server-rendered markup', () => {
    const html = renderToString(<BentoGrid />);
    // React escapes the apostrophe; compare against the escaped form.
    const escape = (text: string) => text.replace(/'/g, '&#x27;');
    for (const { heading, subhead } of SECTIONS) {
      expect(html).toContain(escape(heading));
      expect(html).toContain(escape(subhead));
    }
    TILES.forEach(({ caption }) => expect(html).toContain(escape(caption)));
  });

  it("should keep every tile's caption to R35's rule", () => {
    const { container } = render(<BentoGrid />);
    const tiles = Array.from(container.querySelectorAll<HTMLElement>('[data-bento-grid] > a'));

    expect(tiles).toHaveLength(TILES.length);
    expect(TILES).toHaveLength(11);
    for (const tile of tiles) {
      const caption = document.getElementById(tile.getAttribute('aria-describedby') ?? '')?.textContent ?? '';
      const problems = caption ? captionProblems(caption) : ['no caption'];
      expect(problems, caption || tile.textContent || '').toEqual([]);
    }
  });
});
