'use client';

import { useId } from 'react';
import {
  FocusActions,
  FocusCurrent,
  FocusTag,
  FocusText,
  type FocusStyleProps,
} from '@/components/FocusActions';

/** How many of the queue after the current to-do Up next names. */
const SHOWN = 2;

/**
 * Up next (FS-BQ6GA R60): the current to-do as in Spotlight, without the bar,
 * then the next two in the queue, numbered and faded, each with its revision
 * tag as in List (R44), and how many more wait after them. A skipped to-do
 * is tagged where it shows (R52), and the "more" line says when a skipped
 * one is among those it counts.
 */
export default function FocusUpNext({ queue, counter, actions }: FocusStyleProps) {
  const label = useId();
  const entry = actions.entry;
  const after = queue.slice(1);
  const next = after.slice(0, SHOWN);
  const more = after.slice(SHOWN);
  return (
    <div>
      <FocusCurrent
        entry={entry}
        counter={counter}
        cue={
          entry.skippedAt && (
            <p className="mt-1.5">
              <FocusTag>skipped</FocusTag>
            </p>
          )
        }
      />
      <FocusActions {...actions} />
      {next.length > 0 && (
        <div className="mt-4">
          <p
            id={label}
            className="text-xs font-semibold uppercase tracking-[0.06em] text-foreground/45"
          >
            Up next
          </p>
          <ol aria-labelledby={label} className="mt-1">
            {next.map((e, i) => (
              <li
                key={e.id}
                className="flex gap-2 border-t border-foreground/[0.07] py-2 text-sm leading-5 text-foreground/55"
              >
                <span aria-hidden className="w-4 shrink-0 tabular-nums text-foreground/35">
                  {i + 1}
                </span>
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 [overflow-wrap:anywhere]">
                  <FocusText entry={e} />
                  {e.skippedAt && <FocusTag>skipped</FocusTag>}
                </div>
              </li>
            ))}
          </ol>
          {more.length > 0 && (
            <p className="border-t border-foreground/[0.07] py-2 pl-6 text-sm text-foreground/45">
              + {more.length} more
              {more.some((e) => e.skippedAt) && ' · incl. skipped'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
