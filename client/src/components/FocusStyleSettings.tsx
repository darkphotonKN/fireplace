'use client';

import { setFocusStyle, type DayPlanSettings } from '@/api/insights';
import { focusStyleOf, type FocusStyle } from '@/lib/dayPlan';
import { cn } from '@/lib/utils';
import {
  QUIET_CARD,
  SaveFailed,
  saveSetting,
  useSaveQueue,
} from '@/components/DayPlanSettings';
import { OptionDropdown } from '@/components/OptionDropdown';

/**
 * The Focus style block (FS-BQ6GA R67–R70): how Focus mode presents the
 * queue, one style per account (ADR-0020), picked in both cogs. Every change
 * saves through the same queue as the cogs' other settings; the saved style
 * lands in the card's settings, which `FocusView` renders in. Saving never
 * draws (ADR-0019).
 */

/** The styles in the cog's order, each with its quiet line (S11). */
const STYLES: readonly { value: FocusStyle; label: string; line: string }[] = [
  { value: 'spotlight', label: 'Spotlight', line: 'One to-do fills the card.' },
  { value: 'up_next', label: 'Up next', line: 'The current to-do, and the next two.' },
  { value: 'path', label: 'Path', line: 'Your day as steps, and why each leads on.' },
  { value: 'deck', label: 'Deck', line: 'A stack: done flies off, skip tucks under.' },
];

/**
 * The block's saves (R69), through `useSaveQueue`. The PUT answers only the
 * style, so a save answers with `held()`, the settings on screen when it
 * lands, carrying it: every plan view reads its style from there. `onSaved`
 * is the card's way in for a landed save, so a read in flight that left
 * before it can't bring an older style back.
 */
export function useFocusStyleSaver({
  held,
  onSaved,
}: {
  held: () => DayPlanSettings | undefined;
  onSaved: (settings: DayPlanSettings) => void;
}) {
  const queue = useSaveQueue<FocusStyle>({
    send: (style) =>
      saveSetting(async () => {
        const focusStyle = await setFocusStyle(style);
        const settings = held();
        // The cog opens only over a read plan, so settings are always held.
        if (!settings) throw new Error('no day plan settings to carry the style');
        return { ...settings, focusStyle };
      }, 'the focus style'),
    onSaved,
    // The style is the account's, not a plan's: no save of it is a 404.
    onGone: () => {},
  });
  return {
    /**
     * The style to show and render in: the one being saved, else the saved
     * one, Path for one this client doesn't know (R70).
     */
    readout: (saved: DayPlanSettings | undefined): FocusStyle =>
      queue.draft ? queue.draft.value : focusStyleOf(saved?.focusStyle),
    failed: queue.failed,
    save: queue.save,
    clearFailed: queue.clearFailed,
  };
}

/**
 * The block itself (R67): the label, the dropdown of the four styles, and
 * one quiet line saying what the chosen one does.
 */
export function FocusStyleSettings({
  style,
  failed,
  onChange,
}: {
  /** The readout: the style being saved, else the saved one. */
  style: FocusStyle;
  failed: boolean;
  onChange: (style: FocusStyle) => void;
}) {
  const line = STYLES.find((s) => s.value === style)?.line;
  return (
    <div className={cn(QUIET_CARD, 'space-y-3')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p id="day-plan-focus-style-label" className="text-base leading-6 text-foreground">
          Focus style
        </p>
        <OptionDropdown
          options={STYLES}
          value={style}
          disabled={false}
          labelledBy="day-plan-focus-style-label"
          onChoose={onChange}
        />
      </div>
      <p className="text-sm text-foreground/45">{line}</p>
      {failed && <SaveFailed />}
    </div>
  );
}
