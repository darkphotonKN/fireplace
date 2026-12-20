'use client';

import { X } from 'lucide-react';
import type { DayPlanView, ResolvedEntry } from '@/lib/dayPlan';
import { cn } from '@/lib/utils';
import { Checkbox } from '@/components/ui/checkbox';

/**
 * The pieces both of the Day plan card's plans draw with (FS-02JBZ R66–R83,
 * FS-QVWTD R30): the entry row, the card it sits in, and the day-progress
 * readout. FireIntelligence's groups and My day's one card use the same row,
 * so a day tick, "Also mark done" and "Don't revise" behave the same in both.
 */

/** The open "Also mark '<item>' done?": at most one, on the entry just ticked. */
export type DoneAsk = { entryId: string; itemId: string; text: string };

/**
 * The open "'<text>' is done for good. Remove it from today's plan too?"
 * (FS-9UZD3 R5): on the entry Done for good was pressed on, in the plan it
 * was pressed in. It shares the one ask with `DoneAsk`, so there is one at most.
 */
export type RemoveAsk = {
  kind: 'remove';
  entryId: string;
  text: string;
  plan: DayPlanView;
};

/** A group's card: FireIntelligence's groups and My day's one card. */
export const GROUP_CARD = cn(
  'rounded-xl bg-foreground/[0.04] px-4 py-4 backdrop-blur-sm',
  'transition-[background-color,box-shadow] duration-300',
  'hover:bg-foreground/[0.06] hover:shadow-[0_2px_18px_-12px_rgba(247,111,83,0.55)]'
);

export function EntryRow({
  entry,
  compact = false,
  added,
  adding,
  ticking,
  planning,
  switching,
  ask,
  close,
  onAdd,
  onTick,
  onMarkDone,
  onRevisions,
}: {
  entry: ResolvedEntry;
  /** My day's list: a step smaller than FireIntelligence's rows. */
  compact?: boolean;
  added: boolean;
  adding: boolean;
  ticking: boolean;
  /** A redraw is in flight: day ticks wait for it (it could drop them). */
  planning: boolean;
  switching: boolean;
  ask: DoneAsk | null;
  /**
   * The row's X: Dismiss hides a FireIntelligence entry for the session
   * (FS-02JBZ R74); Remove takes an entry out of My day (FS-QVWTD R31).
   */
  close: { verb: 'Dismiss' | 'Remove'; onClick: () => void; disabled?: boolean };
  onAdd: () => void;
  onTick: () => void;
  onMarkDone: (ask: DoneAsk) => void;
  onRevisions: (enabled: boolean) => void;
}) {
  // Only an entry about a real item can be ticked (D3): an existing item, or
  // a new step once it has been added.
  const tickable = entry.kind === 'existing_item' || added;
  return (
    <li className="group/row flex items-start gap-2.5">
      {tickable ? (
        // The same checkbox the milestone cards use, so a day tick reads as
        // a tick; what it means ("done for today") is in its name.
        <span className="mt-[3px] shrink-0">
          <Checkbox
            checked={entry.ticked}
            onCheckedChange={onTick}
            disabled={ticking || planning}
            aria-label={`Done for today: ${entry.text}`}
            title="Done for today"
          />
        </span>
      ) : (
        // Keeps the text column aligned with tickable rows.
        <span aria-hidden className="mt-[3px] h-4 w-4 shrink-0" />
      )}
      <div className="min-w-0 flex-1">
        {entry.milestoneTitle && (
          <p className="text-xs text-foreground/40">{entry.milestoneTitle}</p>
        )}
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span
            className={cn(
              'text-foreground transition-colors',
              compact ? 'text-sm' : 'text-base leading-6',
              // Struck only when the item itself is done; a day tick just
              // settles the row, since done for today isn't done.
              entry.ticked && !entry.done && 'text-foreground/55',
              entry.done && 'line-through text-foreground/50'
            )}
          >
            {entry.text}
          </span>
          {entry.revision !== undefined && (
            <RevisionTag revision={entry.revision} />
          )}
        </p>
        {/* My day's entries carry neither (FS-QVWTD R30): no empty line. */}
        {(entry.reason || entry.minutes !== undefined) && (
          <p className="text-sm leading-5 text-foreground/45">
            {entry.reason}
            {entry.minutes !== undefined && (
              <span className="ml-2 whitespace-nowrap text-xs tabular-nums text-foreground/35">
                ~{entry.minutes} min
              </span>
            )}
          </p>
        )}
        {entry.kind === 'existing_item' &&
          entry.revisionsEnabled !== undefined && (
            <DontRevise
              text={entry.text}
              off={!entry.revisionsEnabled}
              disabled={switching}
              onChange={(off) => onRevisions(!off)}
            />
          )}
        {ask && (
          // Inline and quiet, never a modal (D4): it names the item, whatever
          // level it sits at, and goes away on its own.
          <p
            aria-live="polite"
            className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-foreground/55"
          >
            <span>{`Also mark '${ask.text}' done?`}</span>
            <button
              type="button"
              onClick={() => onMarkDone(ask)}
              disabled={planning}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Yes
            </button>
          </p>
        )}
      </div>
      {entry.kind === 'new_step' &&
        (added ? (
          <span className="shrink-0 text-sm leading-6 text-foreground/40">Added</span>
        ) : (
          <button
            type="button"
            onClick={onAdd}
            disabled={adding}
            aria-label={`Add ${entry.text}`}
            className="-my-0.5 shrink-0 rounded-control px-2 py-0.5 text-sm leading-6 text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
          >
            Add
          </button>
        ))}
      <button
        type="button"
        onClick={close.onClick}
        disabled={close.disabled}
        aria-label={`${close.verb} ${entry.text}`}
        title={close.verb}
        className={cn(
          'mt-[3px] shrink-0 text-foreground/25 opacity-0 transition-[color,opacity] hover:text-foreground focus-visible:opacity-100 group-hover/row:opacity-100',
          // Held (an order in flight, FS-BQ6GA R54): dimmed, no highlight.
          'disabled:cursor-not-allowed disabled:hover:text-foreground/25 disabled:group-hover/row:opacity-40'
        )}
      >
        <X strokeWidth={1.75} className="h-4 w-4" />
      </button>
    </li>
  );
}

/** "Revision N" on a revision entry (R81), in List and in Focus (FS-BQ6GA R44). */
export function RevisionTag({ revision }: { revision: number }) {
  return (
    <span className="whitespace-nowrap rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
      {`Revision ${revision}`}
    </span>
  );
}

/**
 * The "Don't revise" switch (R80): a small toggle, on when the item's
 * revisions are switched OFF, so the wording reads as what it does.
 */
function DontRevise({
  text,
  off,
  disabled,
  onChange,
}: {
  text: string;
  off: boolean;
  disabled: boolean;
  onChange: (off: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={off}
      aria-label={`Don't revise: ${text}`}
      onClick={() => onChange(!off)}
      disabled={disabled}
      className={cn(
        'mt-1.5 inline-flex items-center gap-1.5 text-xs text-foreground/40 transition-[color,opacity] hover:text-foreground disabled:opacity-50',
        // Quiet until it matters: shown on the row's hover or focus, and
        // always once switched on, so a set switch is never hidden.
        !off &&
          'opacity-0 focus-visible:opacity-100 group-hover/row:opacity-100 group-focus-within/row:opacity-100'
      )}
    >
      <span
        aria-hidden
        className={cn(
          'relative inline-block h-3 w-5 rounded-full transition-colors',
          off ? 'bg-primary' : 'bg-foreground/20'
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 h-2 w-2 rounded-full bg-white transition-all',
            off ? 'left-2.5' : 'left-0.5'
          )}
        />
      </span>
      Don&apos;t revise
    </button>
  );
}

/**
 * Today's date and how much of the day is ticked: the day plan's answer to
 * the Items card's "N of M milestones" line, with the same quiet meter.
 */
export function DayProgress({ entries }: { entries: readonly ResolvedEntry[] }) {
  const ticked = entries.filter((e) => e.ticked).length;
  const pct = entries.length ? Math.round((ticked / entries.length) * 100) : 0;
  const today = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return (
    <div className="space-y-2">
      <p className="text-sm tabular-nums text-foreground/45">
        {today} · {ticked} of {entries.length} done today
      </p>
      <div
        aria-hidden
        className="h-1.5 overflow-hidden rounded-full bg-foreground/[0.08]"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
