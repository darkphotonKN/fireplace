'use client';

import { cn } from '@/lib/utils';
import Mock from './Mock';
import { AI_NAME, DAY_PLAN, MY_DAY, type MockMyDayEntry } from './content';
import { RevealIn } from '../bento/reveal';

/**
 * When the picked entry drops in, in ms. Plus the module's --reveal-ms it must
 * stay inside BentoTile's REVEAL_MS (R36: no delay over 500ms).
 */
const PICK_MS = 120;

/** The card both plans sit in, as GROUP_CARD draws it (less its hover). */
const CARD = 'rounded-xl px-4 py-4';

/** The hairline under a card's heading. */
const HAIRLINE = 'mt-3 border-t border-foreground/[0.07] pt-3';

/** A My day row: the box, then the milestone over the step. */
const ROW = 'flex items-start gap-2.5';

/**
 * The MY DAY tile (FS-XCTMG R33): the user's own day beside FireIntelligence's,
 * as the Day plan card shows the two. Left, FireIntelligence's Day plan for
 * the TODAY tile's Tuesday, quieter, its day ticks as TODAY starts them. Right,
 * the My day card, drawn after MyDay and GROUP_CARD, with two entries picked by
 * hand. On reveal a third picked entry drops in at the end of My day, into a
 * row held for it from the start, so the tile's box never changes (R38).
 *
 * Side by side at lg; stacked below it, FireIntelligence's first (R38).
 */
export default function MyDayTileMock() {
  return (
    <Mock className="grid gap-3 rounded-none border-0 border-transparent bg-transparent p-0 shadow-none lg:grid-cols-2">
      <div data-my-day-ai className={cn(CARD, 'border border-foreground/[0.06]')}>
        <p className="text-base font-medium leading-6 text-foreground/60">
          <AiName />
        </p>
        <div className={cn(HAIRLINE, 'space-y-3')}>
          {DAY_PLAN.map((group) => (
            <div key={group.label}>
              <p className="text-xs font-medium text-foreground/40">{group.label}</p>
              <ul className="mt-1.5 space-y-2">
                {group.entries.map((entry) => (
                  <li key={entry.step} data-entry className="flex items-start gap-2.5">
                    <Box ticked={entry.ticked} />
                    <span
                      className={cn(
                        'min-w-0 text-sm leading-5 [overflow-wrap:anywhere]',
                        entry.ticked ? 'text-foreground/35' : 'text-foreground/55'
                      )}
                    >
                      {entry.step}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div data-my-day-card className={cn(CARD, 'bg-foreground/[0.04]')}>
        <div className="flex items-center justify-between gap-3">
          <span className="text-base font-medium leading-6 text-foreground">My day</span>
          {/* Add to-dos, drawn: a span, never a button (mocks are decorative). */}
          <span className="-my-1 inline-flex shrink-0 items-center gap-1 px-2 py-1 text-sm text-primary">
            <Plus />
            Add to-dos
          </span>
        </div>
        <ul className={cn(HAIRLINE, 'space-y-3')}>
          {MY_DAY.start.map((entry) => (
            <li key={entry.step} className={ROW}>
              <PickedRow entry={entry} />
            </li>
          ))}
          <RevealIn as="li" delay={PICK_MS} className={ROW}>
            <PickedRow entry={MY_DAY.picked} />
          </RevealIn>
        </ul>
      </div>
    </Mock>
  );
}

/** The name with its small raised ™, as the FireIntelligence component draws it. */
function AiName() {
  return (
    <span className="whitespace-nowrap">
      {AI_NAME}
      <sup className="ml-px align-super text-[0.6em] leading-none">™</sup>
    </span>
  );
}

/** A My day row, as EntryRow draws one: milestone over the step, no reason or minutes. */
function PickedRow({ entry }: { entry: MockMyDayEntry }) {
  return (
    <>
      <Box ticked={false} />
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-foreground/40">{entry.milestone}</span>
        <span className="block text-sm leading-5 text-foreground [overflow-wrap:anywhere]">{entry.step}</span>
      </span>
    </>
  );
}

/** A fake checkbox: a `<span>`, never an `<input>` (mocks are decorative). */
function Box({ ticked }: { ticked: boolean }) {
  if (!ticked) return <span className="mt-[2px] block h-4 w-4 shrink-0 rounded-sm border border-foreground/30" />;
  return (
    <span data-tick className="mt-[2px] flex h-4 w-4 shrink-0 items-center justify-center rounded-sm bg-primary/70">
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

/** lucide's Plus at MyDay's size and weight, drawn inline. */
function Plus() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
      <path d="M5 12h14M12 5v14" />
    </svg>
  );
}
