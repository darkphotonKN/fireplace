'use client';

import { pathSteps } from '@/lib/dayPlan';
import { cn } from '@/lib/utils';
import { RevisionTag } from '@/components/DayPlanRows';
import {
  FocusActions,
  FocusCounter,
  FocusTag,
  FocusText,
  FocusWhy,
  type FocusStyleProps,
} from '@/components/FocusActions';

/**
 * Path (FS-BQ6GA R61), the default focus style: the day as steps on a
 * vertical rail. The steps ticked today come first, struck, with filled dots;
 * then the queue. The current step opens in place as a card with the
 * counter, its why and the actions, its dot ringed; the later ones are faded.
 * Every step carries its revision tag, as in List (R44).
 * Between queued steps, each later one shows its why as the link from the
 * step before ("↳ <why>", S9); a step with no why shows none.
 */
export default function FocusPath({
  entries,
  counter,
  actions,
  itemDone,
}: FocusStyleProps) {
  const steps = pathSteps(entries);
  return (
    <ol aria-label="Your day, step by step">
      {steps.map(({ entry, state, link }, i) => (
        <li
          key={entry.id}
          aria-current={state === 'current' ? 'step' : undefined}
          className="flex gap-3"
        >
          <div aria-hidden className="flex w-5 shrink-0 flex-col items-center">
            <span
              className={cn(
                'mt-1.5 h-3.5 w-3.5 shrink-0 rounded-full border-2',
                state === 'done' && 'border-primary bg-primary',
                state === 'current' &&
                  'border-primary bg-background ring-4 ring-primary/20',
                state === 'later' && 'border-foreground/20 bg-background'
              )}
            />
            {i < steps.length - 1 && (
              <span className="min-h-3.5 w-0.5 flex-1 bg-foreground/10" />
            )}
          </div>
          <div className="min-w-0 flex-1 pb-3">
            {link && (
              <p className="mb-0.5 text-xs italic leading-5 text-primary">
                ↳ {link}
              </p>
            )}
            {state === 'current' ? (
              <div className="mt-1 rounded-xl bg-background px-3.5 py-3 shadow-[0_1px_2px_rgba(10,10,10,0.06)]">
                <FocusCounter counter={counter} />
                {entry.milestoneTitle && (
                  <p className="mt-1 text-xs text-foreground/40">
                    {entry.milestoneTitle}
                  </p>
                )}
                <FocusText
                  entry={entry}
                  className="mt-0.5 text-base font-medium leading-6 text-foreground"
                />
                {entry.skippedAt && (
                  <p className="mt-1">
                    <FocusTag>skipped</FocusTag>
                  </p>
                )}
                <FocusWhy entry={entry} className="mt-1" />
                <FocusActions {...actions} />
              </div>
            ) : (
              <p
                className={cn(
                  'flex flex-wrap items-baseline gap-x-1.5 pt-0.5 text-sm leading-6',
                  state === 'done'
                    ? 'text-foreground/45'
                    : 'text-foreground/60'
                )}
              >
                {state === 'done' && <span className="sr-only">Done today: </span>}
                <span className={cn(state === 'done' && 'line-through')}>
                  {entry.text}
                </span>
                {entry.revision !== undefined && (
                  <RevisionTag revision={entry.revision} />
                )}
                {state === 'later' && entry.skippedAt && <FocusTag>skipped</FocusTag>}
                {state === 'done' && itemDone(entry) && (
                  <FocusTag>done for good</FocusTag>
                )}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
