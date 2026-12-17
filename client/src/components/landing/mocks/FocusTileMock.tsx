'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import Mock from './Mock';
import { FOCUS, type MockDayEntry } from './content';
import { RevealIn, RevealSwap } from '../bento/reveal';
import { Check } from './glyphs';

/**
 * The reveal's beats, in ms. The last delay plus the module's --reveal-ms must
 * stay inside BentoTile's REVEAL_MS (R36: no delay over 500ms).
 */
const TICK_MS = 0; // the current to-do ticks
const SWAP_MS = 380; // it leaves, the next rises into its place, the counter turns
const SHIFT_MS = 500; // Up next moves up a row

/** How many of the queue after the current to-do Up next names (as FocusUpNext). */
const SHOWN = 2;

const [CURRENT, ...NEXT_AT_START] = FOCUS.start.queue;
const [INCOMING, ...NEXT_AT_END] = FOCUS.end.queue;

/**
 * The FOCUS MODE tile (FS-XCTMG R33): Focus mode in its Up next style on the
 * Tuesday the TODAY tile plans, drawn after FocusUpNext and FocusActions. On
 * reveal the current to-do ticks and leaves, the next one rises into its place
 * with its milestone and why, the counter turns, and Up next moves up a row.
 * The emptied row keeps its space, so the tile's box never changes (R38). Up
 * next sits on the mock's floor, so the tile reads full beside TODAY (R74).
 */
export default function FocusTileMock() {
  return (
    // h-full as a column: beside the taller TODAY the slack falls between the
    // actions and Up next, which sits on the floor, never as a band under the
    // mock (R74). Below md, with no slack, pt-4 keeps the gap.
    <Mock className="flex h-full flex-col rounded-none border-0 border-transparent bg-transparent p-0 shadow-none">
      <div data-focus-counter className="flex items-baseline justify-between gap-3">
        <Changes
          before={FOCUS.start.eyebrow}
          after={FOCUS.end.eyebrow}
          delay={SWAP_MS}
          className="text-xs font-semibold uppercase tracking-[0.08em] text-primary"
        />
        <Changes
          before={FOCUS.start.count}
          after={FOCUS.end.count}
          delay={SWAP_MS}
          className="shrink-0 text-sm tabular-nums text-foreground/45"
        />
      </div>

      <div data-focus-current className="mt-1.5">
        <RevealSwap delay={SWAP_MS} before={<Current entry={CURRENT} ticks />} after={<Current entry={INCOMING} />} />
      </div>

      <Actions />

      <div data-focus-up-next className="mt-auto pt-4">
        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-foreground/45">Up next</p>
        <ol className="mt-1">
          {Array.from({ length: SHOWN }, (_, i) => (
            <li key={i} data-focus-next>
              <NextRow n={i + 1} before={NEXT_AT_START[i]} after={NEXT_AT_END[i]} />
            </li>
          ))}
        </ol>
      </div>
    </Mock>
  );
}

/** A value that may change on reveal: cross-faded if it does, static if not. */
function Changes({
  before,
  after,
  delay,
  className,
}: {
  before: string;
  after: string;
  delay: number;
  className?: string;
}) {
  if (before === after) return <span className={className}>{before}</span>;
  return <RevealSwap delay={delay} before={before} after={after} className={className} />;
}

/**
 * The current to-do as FocusCurrent draws it: milestone small and faded, the
 * to-do large, its why in italic. `ticks`: a tick lands beside it on reveal.
 * Spans throughout, since it sits inside RevealSwap's spans.
 */
function Current({ entry, ticks }: { entry: MockDayEntry; ticks?: boolean }) {
  return (
    <span className="block">
      <span className="block text-xs text-foreground/40">{entry.milestone}</span>
      <span className="mt-1 flex items-start justify-between gap-2">
        <span className="block min-w-0 text-lg font-medium leading-7 text-foreground [overflow-wrap:anywhere]">
          {entry.step}
        </span>
        {ticks && (
          <RevealIn as="span" delay={TICK_MS} className="mt-1 shrink-0">
            <Tick />
          </RevealIn>
        )}
      </span>
      <span className="mt-1 block text-sm italic leading-5 text-foreground/55">{entry.reason}</span>
    </span>
  );
}

/** The day tick: a coral disc with a check, as Done for today leaves it. */
function Tick() {
  return (
    <span data-tick className="flex h-5 w-5 items-center justify-center rounded-full bg-primary">
      <Check />
    </span>
  );
}

/** FocusActions' three pills, drawn: spans, never buttons (mocks are decorative). */
function Actions() {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      <span
        className={cn(PILL, 'bg-action font-medium text-action-foreground shadow-[0_2px_14px_-3px_hsl(var(--action)/0.6)]')}
      >
        Done for today
      </span>
      <span className={cn(PILL, 'border border-foreground/10 bg-background text-foreground')}>Done for good</span>
      <span className={cn(PILL, 'ml-auto px-1.5 text-foreground/55')}>Skip for now →</span>
    </div>
  );
}

const PILL = 'whitespace-nowrap rounded-full px-3 py-1 text-xs leading-5';

/**
 * One numbered Up next row, as FocusUpNext draws it, at start and at end. A row
 * that keeps an entry turns to its new one; a row that empties fades out whole,
 * hairline and all, while still holding its space.
 */
function NextRow({ n, before, after }: { n: number; before?: MockDayEntry; after?: MockDayEntry }) {
  const row = (text: ReactNode) => (
    <span className="flex gap-2 border-t border-foreground/[0.07] py-2 text-sm leading-5 text-foreground/55">
      <span className="w-4 shrink-0 tabular-nums text-foreground/35">{n}</span>
      <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
    </span>
  );
  if (before && after) {
    return row(<Changes before={before.step} after={after.step} delay={SHIFT_MS} />);
  }
  if (before) return <RevealSwap delay={SHIFT_MS} before={row(before.step)} after={null} className="w-full" />;
  if (after) return <RevealIn delay={SHIFT_MS}>{row(after.step)}</RevealIn>;
  return null;
}
