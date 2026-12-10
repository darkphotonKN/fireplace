'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { ApiError } from '@/api/client';
import {
  addCustomDayPlanEntry,
  listDayPlanCandidates,
  type CustomDayPlan,
  type DayPlanCandidate,
} from '@/api/insights';
import { groupCandidates, MY_DAY_MAX, toggled } from '@/lib/dayPlan';
import { cn } from '@/lib/utils';

/**
 * My day's picker (FS-QVWTD R33–R38): a search box over every pickable to-do
 * of the plan, grouped by milestone. Opening it (mounting it) reads the
 * candidates once; typing filters that list locally, with no further request.
 * A click adds the to-do to My day and the picker stays open for the next.
 *
 * It only picks: it never creates an item and never plans (ADR-0019).
 */

/** Refusals the picker reads by `code`, never by `detail` (ADR-0004). */
const FULL = 'CUSTOM_DAY_PLAN_FULL';
const NOT_PICKABLE = 'DAY_PLAN_ITEM_NOT_PICKABLE';

type Load = 'loading' | 'ready' | 'failed';

export default function DayPlanPicker({
  planId,
  date,
  addedItemIds,
  full,
  beginAdd,
  onClose,
}: {
  planId: string;
  /** My day's date, the browser-local day the card shows. */
  date: string;
  /** Items already in My day: shown as Added (R35). */
  addedItemIds: ReadonlySet<string>;
  /** My day holds MY_DAY_MAX entries already (R36). */
  full: boolean;
  /**
   * An add is being sent: returns what takes the plan the server returns,
   * which replaces My day's. Called as the add goes, so My day can tell what
   * changed on screen while it was in flight.
   */
  beginAdd: () => (plan: CustomDayPlan) => void;
  /** Done, Escape, or a click outside (S11). */
  onClose: () => void;
}) {
  const [load, setLoad] = useState<Load>('loading');
  const [candidates, setCandidates] = useState<DayPlanCandidate[]>([]);
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  // To-dos that stopped being pickable while the picker was open (R36).
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [refusedFull, setRefusedFull] = useState(false);
  const [goneNote, setGoneNote] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  const read = async () => {
    setLoad('loading');
    try {
      setCandidates(await listDayPlanCandidates(planId));
      setLoad('ready');
    } catch (err) {
      console.error('Failed to load the to-dos to pick from:', err);
      setLoad('failed');
    }
  };

  // Once per open (R33).
  useEffect(() => {
    read();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  // A click anywhere outside closes it (S11).
  useEffect(() => {
    const outside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) onCloseRef.current();
    };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, []);

  // A to-do refused as not pickable leaves the list (R36).
  const open = useMemo(
    () => candidates.filter((c) => !gone.has(c.itemId)),
    [candidates, gone]
  );
  const groups = useMemo(() => groupCandidates(open, query), [open, query]);

  const isFull = full || refusedFull;

  // A row about to leave the list hands its focus on, to the next row, else
  // the one before, else the search: focus left on <body> is outside the
  // picker, where Escape no longer closes it (R38).
  const keepFocusFrom = (itemId: string) => {
    const rows = Array.from(
      rootRef.current?.querySelectorAll<HTMLElement>('[data-item-id]') ?? []
    );
    const at = rows.findIndex((r) => r.dataset.itemId === itemId);
    if (at < 0 || rows[at] !== document.activeElement) return;
    (rows[at + 1] ?? rows[at - 1] ?? searchRef.current)?.focus();
  };

  const add = async (itemId: string) => {
    if (isFull || pending.has(itemId) || addedItemIds.has(itemId)) return;
    setPending((prev) => toggled(prev, itemId, true));
    setFailed((prev) => toggled(prev, itemId, false));
    const landed = beginAdd();
    try {
      landed(await addCustomDayPlanEntry(planId, date, itemId));
    } catch (err) {
      if (err instanceof ApiError && err.code === FULL) {
        setRefusedFull(true);
      } else if (err instanceof ApiError && err.code === NOT_PICKABLE) {
        keepFocusFrom(itemId);
        setGone((prev) => toggled(prev, itemId, true));
        setGoneNote(true);
      } else {
        console.error('Failed to add the to-do to My day:', err);
        setFailed((prev) => toggled(prev, itemId, true));
      }
    } finally {
      setPending((prev) => toggled(prev, itemId, false));
    }
  };

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label="Pick to-dos for My day"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
      className="mt-3 space-y-3 border-t border-foreground/[0.07] pt-3"
    >
      <label className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 focus-within:ring-2 focus-within:ring-ring">
        <Search aria-hidden strokeWidth={1.75} className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search to-dos"
          aria-label="Search to-dos"
          className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
      </label>

      <div className="max-h-72 overflow-y-auto overscroll-contain pr-1">
        {load === 'loading' ? (
          <p aria-busy="true" className="text-sm text-foreground/50">
            Loading your to-dos…
          </p>
        ) : load === 'failed' ? (
          <p className="flex items-center gap-2 text-sm text-foreground/50">
            Couldn&apos;t load your to-dos.
            <button
              type="button"
              onClick={read}
              className="underline-offset-4 hover:underline hover:text-foreground"
            >
              Try again
            </button>
          </p>
        ) : open.length === 0 ? (
          <p className="text-sm text-foreground/50">
            Nothing to pick. Add to-dos to the plan first.
          </p>
        ) : groups.length === 0 ? (
          <p className="text-sm text-foreground/50">No to-dos match</p>
        ) : (
          <div className="space-y-3">
            {groups.map((group) => {
              // A pickable milestone is its group's first row, and heads it.
              const headedByRow = group.rows[0]?.itemId === group.id;
              return (
                <div key={group.id} role="group" aria-label={group.heading}>
                  {!headedByRow && (
                    <p className="px-2 pb-1 text-xs text-foreground/40">
                      {group.heading}
                    </p>
                  )}
                  <ul className="space-y-0.5">
                    {group.rows.map((row) => (
                      <li key={row.itemId}>
                        <PickerRow
                          itemId={row.itemId}
                          text={row.text}
                          milestone={row.itemId === group.id}
                          state={
                            addedItemIds.has(row.itemId)
                              ? 'added'
                              : pending.has(row.itemId)
                                ? 'adding'
                                : failed.has(row.itemId)
                                  ? 'failed'
                                  : isFull
                                    ? 'full'
                                    : 'open'
                          }
                          onAdd={() => add(row.itemId)}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p aria-live="polite" className="min-w-0 flex-1 text-sm text-foreground/50">
          {isFull
            ? `My day is full (${MY_DAY_MAX}).`
            : goneNote
              ? "That to-do can't be added any more."
              : null}
        </p>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded-control px-3 py-1 text-sm font-medium text-foreground/70 outline-none transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          Done
        </button>
      </div>
    </div>
  );
}

type RowState = 'open' | 'adding' | 'added' | 'failed' | 'full';

/**
 * One to-do in the picker: a click adds it (R35). A row that can't add right
 * now (adding, added, full) says so with `aria-disabled` rather than
 * `disabled`, so the focus a keyboard user pressed Enter on stays on it and
 * Tab goes on to the next (R38); `add` ignores the click.
 */
function PickerRow({
  itemId,
  text,
  milestone,
  state,
  onAdd,
}: {
  itemId: string;
  text: string;
  /** The milestone itself: it heads its group. */
  milestone: boolean;
  state: RowState;
  onAdd: () => void;
}) {
  const trailing =
    state === 'added'
      ? 'Added'
      : state === 'adding'
        ? 'Adding…'
        : state === 'failed'
          ? "Couldn't add. Try again"
          : null;
  return (
    <button
      type="button"
      data-item-id={itemId}
      onClick={onAdd}
      aria-disabled={
        state === 'added' || state === 'adding' || state === 'full' || undefined
      }
      aria-busy={state === 'adding' || undefined}
      className={cn(
        'flex w-full items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-left outline-none transition-colors duration-200',
        'hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring',
        'aria-disabled:hover:bg-transparent',
        state === 'full' && 'opacity-50'
      )}
    >
      <span
        className={cn(
          'min-w-0 text-sm leading-6',
          milestone ? 'font-medium text-foreground' : 'text-foreground/80',
          state === 'added' && 'text-foreground/45'
        )}
      >
        {text}
      </span>
      {trailing && (
        <span
          className={cn(
            'shrink-0 text-xs',
            state === 'failed' ? 'text-foreground/60' : 'text-foreground/40'
          )}
        >
          {trailing}
        </span>
      )}
    </button>
  );
}
