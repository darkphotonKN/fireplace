'use client';

import { useRef, type Ref } from 'react';
import { setDayPlanReset, type DayPlanSettings } from '@/api/insights';
import { resetHourLabel, resetOf, type DailyReset } from '@/lib/dayPlan';
import { cn } from '@/lib/utils';
import {
  QUIET_CARD,
  SaveFailed,
  saveSetting,
  useSaveQueue,
} from '@/components/DayPlanSettings';
import { HourDropdown } from '@/components/HourDropdown';

/**
 * The Daily reset block (FS-KK5FT R38–R44, R67–R72, and §Change: Keep the
 * same to-dos R62–R66): when the user's day starts, and whether its to-dos
 * stay, one setting per plan that both cogs hold, My day's on its own and
 * FireIntelligence's under Hours a day. Every change saves through the same
 * queue as the hours. Saving never draws and never adds (R43, ADR-0019):
 * what a saved setting does to the card's day is `useDayPlans`'.
 */

/**
 * The block's saves (R41, R64): the whole setting, all three fields, every
 * change, one after another through `useSaveQueue`. keep is always sent: an
 * absent one would store keep off (R58).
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
    send: ({ enabled, hour, keep }) =>
      saveSetting(
        () => setDayPlanReset(planId, enabled, hour, keep),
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

/** The block's quiet line: what the setting does (R63). */
function resetLine({ enabled, hour, keep }: DailyReset): string {
  if (!enabled) return 'Your day plans carry over to the next day.';
  return keep
    ? `Your to-dos stay; their progress resets at ${resetHourLabel(hour)}.`
    : `Your day plans start fresh at ${resetHourLabel(hour)}.`;
}

/**
 * One of the block's switches (R40, R62), labelled by the visible text
 * `labelId` names. Disabled, it keeps its value and dims with its label.
 */
function ResetSwitch({
  ref,
  checked,
  disabled = false,
  labelId,
  onToggle,
}: {
  ref?: Ref<HTMLButtonElement>;
  checked: boolean;
  disabled?: boolean;
  labelId: string;
  onToggle: () => void;
}) {
  return (
    <button
      ref={ref}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelId}
      disabled={disabled}
      onClick={onToggle}
      className={cn(
        'relative inline-flex h-6 w-10 shrink-0 items-center rounded-full outline-none transition-[background-color,opacity] duration-200 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
        checked ? 'bg-primary' : 'bg-foreground/20'
      )}
    >
      <span
        aria-hidden
        className={cn(
          'absolute h-4 w-4 rounded-full bg-white shadow-sm transition-all duration-200',
          checked ? 'left-5' : 'left-1'
        )}
      />
    </button>
  );
}

/** A control's visible label, dimmed while its control is disabled. */
const labelClass = (live: boolean) =>
  cn(
    'text-base leading-6 transition-colors',
    live ? 'text-foreground' : 'text-foreground/45'
  );

/**
 * The block itself (R40, R62, R67): Start fresh each day, a switch; New day
 * starts at, an hour dropdown; Keep the same to-dos, a switch. The last two
 * are disabled while the first is off but keep their values (S4, S25). Then
 * one quiet line saying what the setting does (R63).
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
  const { enabled, hour, keep } = reset;
  const switchRef = useRef<HTMLButtonElement>(null);
  return (
    <div className={cn(QUIET_CARD, 'space-y-3')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p id="day-plan-reset-label" className={labelClass(true)}>
          Start fresh each day
        </p>
        <ResetSwitch
          ref={switchRef}
          checked={enabled}
          labelId="day-plan-reset-label"
          onToggle={() => onChange({ ...reset, enabled: !enabled })}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p id="day-plan-reset-hour-label" className={labelClass(enabled)}>
          New day starts at
        </p>
        <HourDropdown
          hour={hour}
          disabled={!enabled}
          labelledBy="day-plan-reset-hour-label"
          fallbackFocusRef={switchRef}
          onChoose={(next) => onChange({ ...reset, hour: next })}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p id="day-plan-reset-keep-label" className={labelClass(enabled)}>
          Keep the same to-dos
        </p>
        <ResetSwitch
          checked={keep}
          disabled={!enabled}
          labelId="day-plan-reset-keep-label"
          onToggle={() => onChange({ ...reset, keep: !keep })}
        />
      </div>
      <p className="text-sm text-foreground/45">{resetLine(reset)}</p>
      {failed && <SaveFailed />}
    </div>
  );
}
