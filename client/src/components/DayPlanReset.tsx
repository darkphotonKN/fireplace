'use client';

import { setDayPlanReset, type DayPlanSettings } from '@/api/insights';
import {
  RESET_HOURS,
  resetHourLabel,
  resetOf,
  type DailyReset,
} from '@/lib/dayPlan';
import { cn } from '@/lib/utils';
import {
  QUIET_CARD,
  SaveFailed,
  saveSetting,
  useSaveQueue,
} from '@/components/DayPlanSettings';

/**
 * The Daily reset block (FS-KK5FT R38–R45): when the user's day starts, one
 * setting per plan that both cogs hold, My day's on its own and
 * FireIntelligence's under Hours a day. Every change saves through the same
 * queue as the hours. Saving never draws and never adds (R43, ADR-0019):
 * what a saved setting does to the card's day is `useDayPlans`'.
 */

/**
 * The block's saves (R41): the whole setting, both fields, every change,
 * one after another through `useSaveQueue`.
 */
export function useResetSaver({
  planId,
  onSaved,
  onGone,
}: {
  planId: string;
  onSaved: (settings: DayPlanSettings) => void;
  onGone: () => void;
}) {
  const queue = useSaveQueue<DailyReset>({
    send: ({ enabled, hour }) =>
      saveSetting(
        () => setDayPlanReset(planId, enabled, hour),
        'the daily reset'
      ),
    onSaved,
    onGone,
  });
  return {
    /** What the block shows: the setting being saved, else the saved one. */
    readout: (saved: DayPlanSettings): DailyReset =>
      queue.draft ? queue.draft.value : resetOf(saved),
    failed: queue.failed,
    save: queue.save,
    clearFailed: queue.clearFailed,
  };
}

/**
 * The block itself (R40, R45): a switch, Start fresh each day, and a native
 * select, New day starts at, disabled while the switch is off but keeping
 * its value, then one quiet line saying what the setting does.
 */
export function DailyResetSettings({
  reset,
  failed,
  onChange,
}: {
  /** The readout: the setting being saved, else the saved one. */
  reset: DailyReset;
  failed: boolean;
  onChange: (reset: DailyReset) => void;
}) {
  const { enabled, hour } = reset;
  return (
    <div className={cn(QUIET_CARD, 'space-y-3')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p
          id="day-plan-reset-label"
          className="text-base leading-6 text-foreground"
        >
          Start fresh each day
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-labelledby="day-plan-reset-label"
          onClick={() => onChange({ enabled: !enabled, hour })}
          className={cn(
            'relative inline-flex h-6 w-10 shrink-0 items-center rounded-full outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring',
            enabled ? 'bg-primary' : 'bg-foreground/20'
          )}
        >
          <span
            aria-hidden
            className={cn(
              'absolute h-4 w-4 rounded-full bg-white shadow-sm transition-all duration-200',
              enabled ? 'left-5' : 'left-1'
            )}
          />
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label
          htmlFor="day-plan-reset-hour"
          className={cn(
            'text-base leading-6 transition-colors',
            enabled ? 'text-foreground' : 'text-foreground/45'
          )}
        >
          New day starts at
        </label>
        <select
          id="day-plan-reset-hour"
          value={hour}
          disabled={!enabled}
          onChange={(e) => onChange({ enabled, hour: Number(e.target.value) })}
          className="rounded-control border border-foreground/10 bg-background px-3 py-1.5 text-sm tabular-nums text-foreground outline-none transition-colors hover:border-foreground/20 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:hover:border-foreground/10"
        >
          {RESET_HOURS.map((h) => (
            <option key={h} value={h}>
              {resetHourLabel(h)}
            </option>
          ))}
        </select>
      </div>
      <p className="text-sm text-foreground/45">
        {enabled
          ? `Your day plans start fresh at ${resetHourLabel(hour)}.`
          : 'Your day plans carry over to the next day.'}
      </p>
      {failed && <SaveFailed />}
    </div>
  );
}
