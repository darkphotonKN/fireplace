'use client';

import Mock from './Mock';
import { SEARCH, progressOf, type MockStep } from './content';
import { RevealFill, RevealGlow, RevealType } from '../bento/reveal';

/** Between one typed character and the next, in ms: the last lands at 3 × 90. */
const KEY_MS = 90;

/**
 * When the match wash lights up, in ms: once the last character has landed
 * (3 × KEY_MS plus the keystroke's own 90ms). Plus the module's --reveal-ms it
 * stays inside BentoTile's REVEAL_MS (R36: no delay over 500ms).
 */
const WASH_MS = 400;

const { milestone, matches } = SEARCH;
const { done, total } = progressOf(milestone);

/**
 * The card's rows: its steps up to the last match, so both matches show, and
 * the rest summed up in an "N more" line, as a bounded card trims.
 */
const lastMatch = Math.max(...matches.map((label) => milestone.steps.findIndex((s) => s.label === label)));
const visible = milestone.steps.slice(0, lastMatch + 1);
const more = milestone.steps.length - visible.length;

/**
 * The SEARCH tile (FS-XCTMG R33): the Items header with its search box, drawn
 * after ItemSearchBox, over the one milestone card the query leaves. On reveal
 * the query types out in the box, a character at a time, the placeholder gone
 * with the first; then the matching steps light up with the match wash
 * (FS-MKX8V R11), row by row. The card is there from the start and keeps its
 * rows, so nothing narrows and the tile's box never changes (R38).
 */
export default function SearchTileMock() {
  return (
    <Mock className="space-y-4 rounded-none border-0 border-transparent bg-transparent p-0 shadow-none">
      <div className="flex items-center justify-between gap-3">
        <span className="text-lg font-semibold leading-7 text-foreground">Items</span>
        {/* The box, drawn: a span, never an input (mocks are decorative). */}
        <span
          data-search-box
          className="flex h-8 w-44 min-w-0 items-center gap-1.5 rounded-md border border-border bg-background pl-2.5 pr-1"
        >
          <SearchIcon />
          <RevealType
            text={SEARCH.query}
            placeholder={<span className="text-muted-foreground">Search items</span>}
            stagger={KEY_MS}
            className="min-w-0 flex-1 overflow-hidden text-sm leading-5 text-foreground"
          />
        </span>
      </div>

      <div data-milestone={milestone.title} className="rounded-xl bg-foreground/[0.04] px-4 py-4">
        <div className="flex items-start gap-2.5">
          <span className="mt-[3px] shrink-0">
            <Box done={false} />
          </span>
          <span className="text-base font-medium leading-6 text-foreground">{milestone.title}</span>
        </div>

        <div className="mt-2.5 flex items-center gap-2.5">
          <span className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/[0.08]">
            <RevealFill from={done / total} to={done / total} className="h-full rounded-full bg-primary" />
          </span>
          <span className="shrink-0 text-sm tabular-nums text-foreground/45">{`${done}/${total}`}</span>
        </div>

        <ul className="mt-3 space-y-0.5 border-t border-foreground/[0.07] pt-2.5">
          {visible.map((step) => (
            <li key={step.label}>
              <StepRow step={step} matched={matches.includes(step.label)} />
            </li>
          ))}
          {more > 0 && (
            <li className="flex justify-end py-1">
              <span className="text-xs leading-4 text-foreground/40">{more} more</span>
            </li>
          )}
        </ul>
      </div>
    </Mock>
  );
}

/**
 * A card's step row. A matched one carries the wash on a layer behind it, the
 * row's size: bled a little past the row each side, as production's ROW_WASH.
 */
function StepRow({ step, matched }: { step: MockStep; matched: boolean }) {
  return (
    <div data-step className="relative flex items-start gap-2.5 py-1">
      {matched && <RevealGlow delay={WASH_MS} className="absolute inset-y-0 -inset-x-1.5 rounded-md bg-primary/20" />}
      <span className="relative mt-[2px] shrink-0">
        <Box done={step.done} />
      </span>
      <span
        className={
          step.done
            ? 'relative text-sm leading-5 text-foreground/40 line-through'
            : 'relative text-sm leading-5 text-foreground/80'
        }
      >
        {step.label}
      </span>
    </div>
  );
}

/** A fake checkbox: a `<span>`, never an `<input>` (mocks are decorative). */
function Box({ done }: { done: boolean }) {
  if (!done) return <span className="block h-4 w-4 rounded-sm border border-foreground/25" />;
  return (
    <span className="flex h-4 w-4 items-center justify-center rounded-sm bg-primary">
      <svg viewBox="0 0 12 12" className="h-3 w-3 text-primary-foreground">
        <path
          d="M2.5 6.2 4.8 8.5 9.5 3.8"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

/** lucide's Search at ItemSearchBox's size and weight, drawn inline. */
function SearchIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}
