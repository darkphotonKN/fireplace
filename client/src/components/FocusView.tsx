'use client';

import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import {
  focusCounter,
  focusQueue,
  focusStyleOf,
  type FocusStyle,
  type ResolvedEntry,
} from '@/lib/dayPlan';
import FocusDeck from '@/components/FocusDeck';
import FocusPath from '@/components/FocusPath';
import FocusSpotlight from '@/components/FocusSpotlight';
import FocusUpNext from '@/components/FocusUpNext';
import type { FocusHandlers, FocusStyleProps } from '@/components/FocusActions';
import type { RemoveAsk } from '@/components/DayPlanRows';

/**
 * Focus mode's body on the Day plan card, on the surface the card gives it (FS-BQ6GA R42–R52, R63, R65): the
 * focus queue of the plan on screen, one to-do at a time, rendered in the
 * user's focus style. It reads only what the card already holds and makes no
 * request of its own; the actions are `useDayPlans`'.
 *
 * The queue, the counter and the style are worked out here, so every style is
 * layout only. With nothing left in the queue it is That's the day, whatever
 * the style. It is a region named "Focus"; the current to-do is announced
 * politely as it changes, and after an action the focus moves to the new
 * current to-do's primary action, or to That's the day; an action that leaves
 * the current to-do as it was puts a lost focus back on its primary action.
 */

/** The renderer per style (FS-BQ6GA R59–R62). */
const STYLES: Record<FocusStyle, ComponentType<FocusStyleProps>> = {
  spotlight: FocusSpotlight,
  up_next: FocusUpNext,
  path: FocusPath,
  deck: FocusDeck,
};

export default function FocusView({
  entries,
  style,
  disabled,
  skipDisabled = disabled,
  itemDone,
  removeAsk = null,
  removeDisabled = false,
  onRemove,
  onKeep,
  ...handlers
}: FocusHandlers & {
  /** The plan's entries on screen in position order, dismissed ones out. */
  entries: readonly ResolvedEntry[];
  /** `settings.focusStyle`; one this client doesn't know renders Up next (R70). */
  style: string | undefined;
  /** Whether an entry's actions wait (R49, R51). */
  disabled: (entry: ResolvedEntry) => boolean;
  /** Whether its Skip for now waits, when that differs; `disabled` if unset. */
  skipDisabled?: (entry: ResolvedEntry) => boolean;
  /** Whether an entry's item is done for good, its own `done` (R61). */
  itemDone: (entry: ResolvedEntry) => boolean;
  /** Done for good's open ask on this plan (FS-9UZD3 R5), if any. */
  removeAsk?: RemoveAsk | null;
  /** Whether its Remove waits (a redraw or an order in flight). */
  removeDisabled?: boolean;
  onRemove?: (ask: RemoveAsk) => void;
  onKeep?: () => void;
}) {
  const known = focusStyleOf(style);
  const queue = useMemo(() => focusQueue(entries), [entries]);
  const current = queue[0] ?? null;

  // An action was taken on this entry and hasn't settled: once the current
  // to-do changes, the focus follows it (R65). A settled action is forgotten,
  // so a later change it didn't make (Plan again landing, a re-read) leaves
  // the focus where the user put it.
  const region = useRef<HTMLElement>(null);
  const actedOn = useRef<string | null>(null);
  const focusPrimary = () =>
    region.current
      ?.querySelector<HTMLElement>('[data-focus-primary]')
      ?.focus({ preventScroll: true });
  const currentId = current?.id ?? null;
  useEffect(() => {
    if (actedOn.current === null || actedOn.current === currentId) return;
    actedOn.current = null;
    focusPrimary();
  }, [currentId]);

  // The last action to settle. The pressed button disables while its action
  // is in flight, and the browser drops the focus from it; so when an action
  // settles, changed or not, a focus left on nothing goes to the current
  // to-do's primary action. Run after the render the settle brings, when that
  // action is enabled again, and after the effect above.
  const [settled, setSettled] = useState<{ entryId: string } | null>(null);
  useEffect(() => {
    if (!settled) return;
    if (actedOn.current === settled.entryId) actedOn.current = null;
    const active = document.activeElement;
    if (!active || active === document.body) focusPrimary();
  }, [settled]);

  const acting =
    (act: (entry: ResolvedEntry) => unknown) => (entry: ResolvedEntry) => {
      actedOn.current = entry.id;
      // A new object each time, so every settle counts.
      const settle = () => setSettled({ entryId: entry.id });
      // A handler that returns no promise has settled already.
      const result = act(entry);
      if (result instanceof Promise) void result.finally(settle);
      else settle();
    };

  const Style = STYLES[known];
  const counter = focusCounter(entries, known);
  return (
    <section ref={region} aria-label="Focus">
      <p aria-live="polite" className="sr-only">
        {current
          ? `${counter.count}: ${current.text}`
          : `That's the day. All ${entries.length} done.`}
      </p>
      {current ? (
        <Style
          entries={entries}
          queue={queue}
          counter={counter}
          actions={{
            entry: current,
            disabled: disabled(current),
            skipDisabled: skipDisabled(current),
            onDoneForToday: acting(handlers.onDoneForToday),
            onDoneForGood: acting(handlers.onDoneForGood),
            onSkip: acting(handlers.onSkip),
          }}
          itemDone={itemDone}
        />
      ) : (
        <TheDay count={entries.length} />
      )}
      {removeAsk && (
        // Inline and quiet like "Also mark done?", never a modal (FS-9UZD3
        // D4): under the current to-do, and it goes away on its own.
        <p
          aria-live="polite"
          className="mt-3 flex flex-wrap items-center gap-2 px-2 text-sm text-foreground/55"
        >
          <span>{`'${removeAsk.text}' is done for good. Remove it from today's plan too?`}</span>
          <button
            type="button"
            onClick={() => onRemove?.(removeAsk)}
            disabled={removeDisabled}
            className="font-medium text-primary underline-offset-4 hover:underline disabled:opacity-50"
          >
            Remove
          </button>
          <button
            type="button"
            onClick={onKeep}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Keep
          </button>
        </p>
      )}
    </section>
  );
}

/** Every entry ticked (R63): the same in every style. */
function TheDay({ count }: { count: number }) {
  return (
    <div className="px-2 py-4 text-center">
      <h3
        data-focus-primary
        tabIndex={-1}
        className="text-xs font-semibold uppercase tracking-[0.08em] text-primary outline-none"
      >
        That&apos;s the day
      </h3>
      <p className="mt-1.5 text-lg font-medium text-foreground">
        All {count} done.
      </p>
      <p className="mt-1 text-sm italic text-foreground/55">
        Untick anything in the list to bring it back.
      </p>
    </div>
  );
}
