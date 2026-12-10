'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import type { ResolvedEntry } from '@/lib/dayPlan';
import { cn } from '@/lib/utils';
import { DayProgress, GROUP_CARD } from '@/components/DayPlanRows';

/**
 * My day's view in the Day plan card (FS-QVWTD R28, R30, R31): the day
 * progress, then one card of the user's own entries in the order they were
 * added, with the picker opening inside it.
 *
 * Layout only. The rows come from the section (`renderRow`), which owns the
 * day ticks both plans share (R32), and the picker comes in as a slot. In
 * Focus mode (FS-BQ6GA R42) the focus view comes in as a slot too and takes
 * the list's place, under the same Add to-dos and picker. Order my day
 * (FS-BQ6GA R53) comes in as a slot under either.
 */
export default function MyDay({
  entries,
  renderRow,
  picker,
  onAddTodos,
  onBack,
  removeFailed,
  focus,
  order,
}: {
  /** My day's entries, resolved against the plan's items (R30). */
  entries: readonly ResolvedEntry[];
  renderRow: (entry: ResolvedEntry) => ReactNode;
  /** The open picker, or null when it is closed. */
  picker: ReactNode;
  onAddTodos: () => void;
  /**
   * Back to the unplanned card: only while My day was opened by Build it
   * myself and nothing has been added (R28, S16).
   */
  onBack?: () => void;
  /** The last Remove failed and its row came back (R31). */
  removeFailed: boolean;
  /** Focus mode's view, in place of the progress and the list; absent in List. */
  focus?: ReactNode;
  /** Order my day, under the list or the focus view (FS-BQ6GA R53). */
  order?: ReactNode;
}) {
  // Done and Escape close the picker from inside it, which takes the focused
  // control away with it: the focus goes back to Add to-dos, so a keyboard
  // user is where they started (R38). A click outside put the focus where it
  // was meant to go, so that is left alone.
  const addTodos = useRef<HTMLButtonElement>(null);
  const open = !!picker;
  const wasOpen = useRef(open);
  useEffect(() => {
    const lost =
      !document.activeElement || document.activeElement === document.body;
    if (wasOpen.current && !open && lost) addTodos.current?.focus();
    wasOpen.current = open;
  }, [open]);

  return (
    <div className="space-y-4">
      {entries.length > 0 && !focus && <DayProgress entries={entries} />}
      <div className={GROUP_CARD}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-medium leading-6 text-foreground">
            My day
          </h3>
          {!picker && (
            <button
              ref={addTodos}
              type="button"
              onClick={onAddTodos}
              className="-my-1 inline-flex shrink-0 items-center gap-1 rounded-control px-2 py-1 text-sm text-primary outline-none transition-colors hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus aria-hidden strokeWidth={1.75} className="h-4 w-4" />
              Add to-dos
            </button>
          )}
        </div>
        {picker}
        {focus ? (
          <div className="mt-3 border-t border-foreground/[0.07] pt-3">{focus}</div>
        ) : entries.length > 0 ? (
          <ul
            aria-label="My day"
            className="mt-3 space-y-3 border-t border-foreground/[0.07] pt-3"
          >
            {entries.map(renderRow)}
          </ul>
        ) : (
          !picker && (
            <p className="mt-3 border-t border-foreground/[0.07] pt-3 text-sm text-foreground/50">
              {onBack
                ? 'Pick to-dos from your plan to build your day.'
                : 'Nothing in My day yet.'}
            </p>
          )
        )}
        {order}
        {(removeFailed || onBack) && (
          <div
            className={cn(
              'mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-foreground/50',
              !removeFailed && 'justify-end'
            )}
          >
            {removeFailed && (
              <p aria-live="polite" className="flex-1">
                Couldn&apos;t remove it. Please try again.
              </p>
            )}
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="text-foreground/45 underline-offset-4 outline-none transition-colors hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:underline"
              >
                Back
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
