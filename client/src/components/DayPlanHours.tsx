'use client';

import { Minus, Plus } from 'lucide-react';
import { setDayPlanSettings, type DayPlanSettings } from '@/api/insights';
import { hoursInWords } from '@/lib/dayPlan';
import { cn } from '@/lib/utils';
import {
  QUIET_CARD,
  SaveFailed,
  saveSetting,
  useSaveQueue,
  type SettingsSave,
} from '@/components/DayPlanSettings';

/**
 * Hours a day on the Day plan (FS-02JBZ §Change: Hours a day): the one save
 * both the first ask (R109–R111) and the cog (R116–R118) go through, the
 * cog's saves of it, and the Hours a day row. The cog, its settings view and
 * the save queue are `DayPlanSettings`', shared with the Daily reset block
 * (FS-KK5FT, `DayPlanReset`). Saving never draws (R103, ADR-0019): drawing
 * is the section's job.
 */

/**
 * The user's daily time on a plan, in minutes. `null` is no budget: "Skip,
 * plan anyway" on the first ask, "Use the default" on the cog (R94, R109).
 */
export type HoursAnswer = number | null;

/** Saves the hours once and says how it went. Never throws. */
export const saveHours = (
  planId: string,
  minutes: HoursAnswer
): Promise<SettingsSave> =>
  saveSetting(() => setDayPlanSettings(planId, minutes), 'the hours a day');

/** The cog's saves of the hours (R117), through `useSaveQueue`. */
export function useHoursSaver({
  planId,
  onSaved,
  onGone,
}: {
  planId: string;
  onSaved: (settings: DayPlanSettings) => void;
  onGone: () => void;
}) {
  const queue = useSaveQueue<HoursAnswer>({
    send: (minutes) => saveHours(planId, minutes),
    onSaved,
    onGone,
  });
  return {
    /** What the stepper shows: the value being saved, else the saved one. */
    readout: (saved: DayPlanSettings): HoursAnswer =>
      queue.draft ? queue.draft.value : saved.dailyMinutes ?? null,
    failed: queue.failed,
    save: queue.save,
    clearFailed: queue.clearFailed,
  };
}

/** The stepper's range and step (R94, R116), and where unset starts (R117). */
const HOURS_MIN = 30;
const HOURS_MAX = 720;
const HOURS_STEP = 30;
const HOURS_START = 120;

/** A −/+ in the stepper's pill: quiet, ember on hover, like the view toggle. */
const STEPPER_BUTTON =
  'grid h-8 w-8 place-items-center rounded-full text-foreground/50 outline-none transition-colors duration-200 hover:bg-primary/10 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-foreground/50';

/**
 * The Hours a day row (R116): a stepper that saves on change. Nothing here
 * draws (R118, ADR-0019).
 */
export function HoursSettings({
  minutes,
  failed,
  onChange,
}: {
  /** The readout: the value being saved, else the saved one. */
  minutes: HoursAnswer;
  failed: boolean;
  onChange: (minutes: HoursAnswer) => void;
}) {
  // From unset, either button starts at the middle chip (R117).
  const step = (by: number) =>
    onChange(minutes === null ? HOURS_START : minutes + by);
  return (
    <div className={cn(QUIET_CARD, 'space-y-3')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p
          id="day-plan-hours-label"
          className="text-base leading-6 text-foreground"
        >
          Hours a day
        </p>
        <div
          role="group"
          aria-labelledby="day-plan-hours-label"
          className="flex items-center gap-1 rounded-full border border-foreground/10 p-0.5"
        >
          <button
            type="button"
            onClick={() => step(-HOURS_STEP)}
            disabled={minutes !== null && minutes <= HOURS_MIN}
            aria-label="Less time"
            className={STEPPER_BUTTON}
          >
            <Minus strokeWidth={1.75} className="h-4 w-4" />
          </button>
          <output
            aria-labelledby="day-plan-hours-label"
            aria-live="polite"
            className="min-w-28 text-center text-sm tabular-nums text-foreground"
          >
            {minutes === null ? 'Typical day' : hoursInWords(minutes)}
          </output>
          <button
            type="button"
            onClick={() => step(HOURS_STEP)}
            disabled={minutes !== null && minutes >= HOURS_MAX}
            aria-label="More time"
            className={STEPPER_BUTTON}
          >
            <Plus strokeWidth={1.75} className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm text-foreground/45">
        <p>Applies the next time you plan your day.</p>
        {minutes !== null && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="underline-offset-4 outline-none transition-colors hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:underline"
          >
            Use the default
          </button>
        )}
      </div>
      {failed && <SaveFailed />}
    </div>
  );
}

