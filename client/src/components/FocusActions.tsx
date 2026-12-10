'use client';

import type { ReactNode } from 'react';
import type { ResolvedEntry } from '@/lib/dayPlan';
import { cn } from '@/lib/utils';
import { RevisionTag } from '@/components/DayPlanRows';

/**
 * What every focus style shares (FS-BQ6GA U4, R46, R52): the props a style
 * is given, the three actions on the current to-do, and the small pieces the
 * current to-do is drawn with. A style differs from another only in layout.
 */

/**
 * What the actions do to an entry; `useDayPlans` owns them. Each may return a
 * promise that settles when the action has: the focus waits on it (R65).
 */
export interface FocusHandlers {
  /** The day tick, without the "Also mark done?" ask (R47). */
  onDoneForToday: (entry: ResolvedEntry) => unknown;
  /** The day tick, then the item's own done (R48). */
  onDoneForGood: (entry: ResolvedEntry) => unknown;
  /** To the end of the queue (R50). */
  onSkip: (entry: ResolvedEntry) => unknown;
}

export interface FocusActionsProps extends FocusHandlers {
  /** The current to-do: the queue's first. */
  entry: ResolvedEntry;
  /** A redraw, or this entry's own tick, add or skip, is in flight (R49, R51). */
  disabled: boolean;
  /**
   * Skip for now waits, when it differs from the rest: an order holds a
   * shared item's tick but not another plan's skip (R54). `disabled` if unset.
   */
  skipDisabled?: boolean;
}

/** What `FocusView` gives the style it renders in (R59–R62). */
export interface FocusStyleProps {
  /** The plan's entries on screen in position order, dismissed ones out. */
  entries: readonly ResolvedEntry[];
  /** The focus queue (R20), never empty: an empty one is That's the day. */
  queue: readonly ResolvedEntry[];
  /** "k of N" and the eyebrow over the current to-do (R43). */
  counter: { count: string; eyebrow: string };
  /**
   * The current to-do's actions. A style places `<FocusActions {...actions} />`
   * where its layout wants them; one that animates first may wrap the handlers.
   */
  actions: FocusActionsProps;
  /** Whether an entry's item is done for good (its own `done`), for the tag. */
  itemDone: (entry: ResolvedEntry) => boolean;
}

/**
 * The three actions (R46): Done for today, the primary pill; Done for good, a
 * pill; Skip for now, a ghost pill pushed right. The primary is where focus
 * lands after an action (R65), marked for `FocusView` to find.
 */
export function FocusActions({
  entry,
  disabled,
  skipDisabled = disabled,
  onDoneForToday,
  onDoneForGood,
  onSkip,
}: FocusActionsProps) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button
        type="button"
        data-focus-primary
        onClick={() => onDoneForToday(entry)}
        disabled={disabled}
        className={cn(
          PILL,
          'bg-action font-medium text-action-foreground shadow-[0_2px_14px_-3px_hsl(var(--action)/0.6)] hover:bg-action/90'
        )}
      >
        Done for today
      </button>
      <button
        type="button"
        onClick={() => onDoneForGood(entry)}
        disabled={disabled}
        className={cn(
          PILL,
          'border border-foreground/10 bg-background text-foreground hover:border-foreground/25'
        )}
      >
        Done for good
      </button>
      <button
        type="button"
        onClick={() => onSkip(entry)}
        disabled={skipDisabled}
        className={cn(PILL, 'ml-auto text-foreground/55 hover:text-foreground')}
      >
        Skip for now <span aria-hidden>→</span>
      </button>
    </div>
  );
}

const PILL =
  'rounded-full px-3.5 py-1.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none';

/** The eyebrow and "k of N" on one row, over the current to-do (R43). */
export function FocusCounter({ counter }: { counter: FocusStyleProps['counter'] }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-xs font-semibold uppercase tracking-[0.08em] text-primary">
        {counter.eyebrow}
      </span>
      <span className="shrink-0 text-sm tabular-nums text-foreground/45">
        {counter.count}
      </span>
    </div>
  );
}

/**
 * An entry's why (R44): its reason, italic under its text. None for an empty
 * reason: My day before it is ordered has no whys.
 */
export function FocusWhy({ entry, className }: { entry: ResolvedEntry; className?: string }) {
  if (!entry.reason) return null;
  return (
    <p className={cn('text-sm italic leading-5 text-foreground/55', className)}>
      {entry.reason}
    </p>
  );
}

/** The current to-do's text, with its revision tag as in List (R44). */
export function FocusText({ entry, className }: { entry: ResolvedEntry; className?: string }) {
  return (
    <p className={cn('flex flex-wrap items-baseline gap-x-2', className)}>
      <span>{entry.text}</span>
      {entry.revision !== undefined && <RevisionTag revision={entry.revision} />}
    </p>
  );
}

/** A small quiet tag on a step: "skipped" (R52) or "done for good" (R61). */
export function FocusTag({ children }: { children: ReactNode }) {
  return (
    <span className="whitespace-nowrap rounded-full bg-foreground/[0.06] px-2 py-px text-xs text-foreground/55">
      {children}
    </span>
  );
}

/**
 * The current to-do as Spotlight, Up next and Deck draw it: the
 * eyebrow and counter on one row, its milestone, the text large, the why
 * italic, then the style's own skipped cue (R52). The actions are the
 * style's to place.
 */
export function FocusCurrent({
  entry,
  counter,
  cue,
}: {
  entry: ResolvedEntry;
  counter: FocusStyleProps['counter'];
  cue?: ReactNode;
}) {
  return (
    <>
      <FocusCounter counter={counter} />
      {entry.milestoneTitle && (
        <p className="mt-1.5 text-xs text-foreground/40">{entry.milestoneTitle}</p>
      )}
      <FocusText
        entry={entry}
        className="mt-1 text-xl font-medium leading-7 text-foreground [overflow-wrap:anywhere]"
      />
      <FocusWhy entry={entry} className="mt-1" />
      {cue}
    </>
  );
}

/** A quiet line under the why: a style's skipped cue (R52). */
export function FocusCue({ children }: { children: ReactNode }) {
  return <p className="mt-1.5 text-sm text-foreground/50">{children}</p>;
}
