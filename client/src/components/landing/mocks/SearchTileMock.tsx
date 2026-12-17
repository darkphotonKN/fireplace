'use client';

import { cn } from '@/lib/utils';
import Mock from './Mock';
import MilestoneCard from './MilestoneCard';
import { PLAN_DRAWINGS, SEARCH } from './content';
import { Cog, Glass, GridGlyph, ListGlyph } from './glyphs';
import { RevealFill, RevealSwap, RevealType } from '../bento/reveal';

/** Between one typed character and the next, in ms: the last lands at 3 × 90. */
const KEY_MS = 90;

/**
 * When the match wash lights up, in ms: once the last character has landed
 * (3 × KEY_MS plus the keystroke's own 90ms). Plus the module's --reveal-ms it
 * stays inside BentoTile's REVEAL_MS (R36: no delay over 500ms).
 */
const WASH_MS = 400;

const { milestone, matches } = SEARCH;

/**
 * The card's rows: its steps up to the last match, so both matches show, and
 * the rest summed up in an "N more" line, as a bounded card trims.
 */
const lastMatch = Math.max(...matches.map((label) => milestone.steps.findIndex((s) => s.label === label)));

/** The type filter's pills, as the Items header has them; All is the active one. */
const PILLS = ['All', 'Notes', 'Checklist', 'Drawings'] as const;

/**
 * The SEARCH tile (FS-XCTMG R33, R71): the Items toolbar, drawn after Todo's
 * items header and ItemSearchBox, over the one milestone card the query
 * leaves. On reveal the field takes focus as production's does (the coral
 * rule draws over the neutral one from the left, the glass turns coral), the
 * query types out a character at a time, the placeholder gone with the first,
 * and the matching steps light up with the match wash (FS-MKX8V R11). The card
 * is there from the start and keeps its rows, so nothing narrows and the
 * tile's box never changes (R38).
 */
export default function SearchTileMock() {
  return (
    <Mock className="space-y-4 rounded-none border-0 border-transparent bg-transparent p-0 shadow-none">
      {/* Wraps as production's header does: on a narrow tile the controls drop under "Items". */}
      <div data-items-toolbar className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span className="text-lg font-semibold leading-7 text-foreground">Items</span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <SearchField />
          {/* Wraps too, unlike production's, so at 320px the pills never overflow the tile (R76). */}
          <span className="flex flex-wrap items-center gap-0.5 text-xs leading-4">
            {PILLS.map((pill) => (
              <span
                key={pill}
                data-pill
                className={cn(
                  'whitespace-nowrap rounded-control px-2 py-1',
                  pill === 'All'
                    ? 'bg-muted font-medium text-foreground dark:bg-primary/15 dark:font-normal dark:text-primary'
                    : 'text-foreground opacity-60'
                )}
              >
                {pill}
                {pill === 'Drawings' && <span className="tabular-nums opacity-70"> {PLAN_DRAWINGS.length}</span>}
              </span>
            ))}
          </span>
          <span className="flex items-center gap-1.5">
            <span data-view-toggle className="flex items-center gap-0.5 rounded-full border border-foreground/10 p-0.5">
              <span className="grid h-6 w-6 place-items-center rounded-full text-foreground/40">
                <ListGlyph className="h-3.5 w-3.5" />
              </span>
              <span className="grid h-6 w-6 place-items-center rounded-full bg-primary/15 text-primary">
                <GridGlyph className="h-3.5 w-3.5" />
              </span>
            </span>
            <span data-cog className="grid h-7 w-7 place-items-center text-foreground/40">
              <Cog className="h-4 w-4" />
            </span>
          </span>
        </span>
      </div>

      <MilestoneCard milestone={milestone} shown={lastMatch + 1} wash={{ labels: matches, delay: WASH_MS }} more />
    </Mock>
  );
}

/**
 * ItemSearchBox, drawn: a glass and the placeholder over a plain 1px rule, no
 * border and no box. Spans, never an input (mocks are decorative). Its width
 * is fixed, so the pills wrap before they ever squeeze it (R76).
 */
function SearchField() {
  return (
    <span data-search-box className="relative flex h-8 w-44 shrink-0 items-center gap-1.5 pr-1">
      <RevealSwap
        before={<Glass className="h-4 w-4 text-foreground/50" />}
        after={<Glass className="h-4 w-4 text-primary" />}
      />
      {/* The resting rule, and the coral one that draws over it from the left. */}
      <span className="absolute inset-x-0 bottom-0 h-px bg-foreground/20" />
      <RevealFill from={0} to={1} className="absolute inset-x-0 bottom-0 h-px bg-primary" />
      <span data-search-query className="min-w-0 flex-1 overflow-hidden">
        <RevealType
          text={SEARCH.query}
          placeholder={<span className="text-muted-foreground">Search items</span>}
          stagger={KEY_MS}
          className="text-sm leading-5 text-foreground"
        />
      </span>
    </span>
  );
}
