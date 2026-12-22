'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { DayPlan, DayPlanSettings } from '@/api/insights';
import {
  hoursInWords,
  MY_DAY_MAX,
  type DayPlanView,
  type ResolvedEntry,
} from '@/lib/dayPlan';
import { cn } from '@/lib/utils';
import { HoursSettings, type HoursAnswer } from '@/components/DayPlanHours';
import {
  QUIET_CARD,
  SettingsCog,
  SettingsView,
} from '@/components/DayPlanSettings';
import { DailyResetSettings } from '@/components/DayPlanReset';
import { FocusStyleSettings } from '@/components/FocusStyleSettings';
import { DayProgress, EntryRow, GROUP_CARD } from '@/components/DayPlanRows';
import DayPlanPicker from '@/components/DayPlanPicker';
import DeleteConfirm from '@/components/DeleteConfirm';
import { FireIntelligence } from '@/components/FireIntelligence';
import { InfoTooltip } from '@/components/InfoTooltip';
import FocusView from '@/components/FocusView';
import MyDay from '@/components/MyDay';
import OrderMyDay, { AllowanceLine } from '@/components/OrderMyDay';
import { PillSwitch } from '@/components/PillSwitch';
import {
  REMOVE_DRAWN_FAILED,
  useDayPlans,
  type Allowance,
  type PlanNotice,
} from '@/components/useDayPlans';
import { useFocusMode, type DayPlanMode } from '@/components/useFocusMode';
import { usePlanSwitch } from '@/components/usePlanSwitch';

/**
 * The Day plan section (FS-02JBZ R62–R74): where the plan page's Daily card
 * was, the day's entries in up to three labelled groups. Grown from Today's
 * moves (A5), whose show/hide toggle, Add, dismiss and quiet retry carry over.
 *
 * The card holds two plans (FS-QVWTD R23): FireIntelligence's, the drawn one,
 * and My day, the one the user builds by hand in the picker. A switch in the
 * header moves between them once either exists (`usePlanSwitch`), and an
 * unplanned day offers Cook up my day or Build it myself.
 *
 * This is the view. Both plans' state and everything done to them, the
 * reads, the draw, the day ticks both plans share (R32) and My day's adds
 * and removes, live in `useDayPlans`; My day's card (`MyDay`) and its picker
 * (`DayPlanPicker`) are their own files. Opening the page only READS
 * (ADR-0019, D7): only Cook up my day and Plan again draw.
 *
 * The entry checkbox is the day tick, "done for today" (D4, R75). It never
 * sets the item's `done`; after a tick, an inline "Also mark '<item>' done?"
 * offers that separately (R77) and goes away on its own.
 *
 * Hours a day (§Change: Hours a day) is split out into `DayPlanHours`: the
 * one save the first ask and the cog share, and the cog's row. The cog, its
 * view and the save queue are `DayPlanSettings`'; the Daily reset block is
 * `DayPlanReset`'. The first ask's view stays here.
 *
 * Either plan shows in List, the cards above, or in Focus (FS-BQ6GA R40–R45),
 * one to-do at a time through `FocusView`, chosen by a second switch beside
 * the plan switch (`useFocusMode`). Focus takes the body's place only; the
 * Basic plan line, Plan again and My day's Add to-dos stay as they are.
 * My day, in either mode, carries Order my day under its body (`OrderMyDay`,
 * FS-BQ6GA R53–R58); FireIntelligence's plan is ordered by its draw.
 *
 * A role with daily allowances (FS-Y3QMN R35) sees how many free plans are
 * left under Cook up my day, Plan again and Order my day; at zero those are
 * disabled with the sign-up line, and the stored plan, Build it myself,
 * ticks, skips and settings carry on. A role with none sees nothing new.
 *
 * A plan with no task at all, open or done, has nothing to plan from
 * (FS-QVWTD §Change: Nothing to plan from): the body is one quiet line, in
 * place of Cook up my day and Build it myself or of a stored empty plan, and
 * the plan switch is gone. The cog and Hide stay.
 */

/** The key Today's moves used, so a hidden section stays hidden (R72). */
const SHOW_KEY = 'showDailyInsights';

const HOUR_CHIPS: readonly { label: string; minutes: number }[] = [
  { label: '30m', minutes: 30 },
  { label: '1h', minutes: 60 },
  { label: '2h', minutes: 120 },
  { label: '3h', minutes: 180 },
  { label: '4h', minutes: 240 },
];

const HOURS_QUESTION = 'How much time do you have for this plan each day?';

export default function DayPlanSection({ planId }: { planId: string }) {
  const [shown, setShown] = useState(true);
  // Build it myself was pressed: My day shows before anything is stored (R28).
  const [building, setBuilding] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Cook up my day was pressed on a plan never asked its hours (S4).
  const [asking, setAsking] = useState(false);
  // The cog's settings view, in place of the body (R116), and the view it
  // was opened from: My day's holds only the Daily reset block (FS-KK5FT
  // R39). Kept from the open, so a save that moves the day doesn't swap it.
  const [settingsFrom, setSettingsFrom] = useState<DayPlanView | null>(null);
  const settingsOpen = settingsFrom !== null;
  const closeSettings = () => setSettingsFrom(null);
  const planSwitch = usePlanSwitch();
  const focusMode = useFocusMode();
  const plans = useDayPlans(planId, {
    // A new day (or plan) starts from its own default view.
    onNewDay: () => {
      setBuilding(false);
      planSwitch.unpick();
      setPickerOpen(false);
      setAsking(false);
    },
  });
  const { status, dayPlan, customPlan, planning, notice, error, ask, removeAsk } = plans;

  // Loaded in an effect, not the initializer: there is no storage during the
  // server render.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SHOW_KEY);
      if (saved !== null) setShown(saved === 'true');
    } catch {
      // Storage blocked: shown, and not remembered.
    }
  }, []);

  // Every switch stores the choice (R26).
  const pick = (view: DayPlanView) => {
    plans.dropAsk();
    setPickerOpen(false);
    planSwitch.pick(view);
  };
  const pickMode = (mode: DayPlanMode) => {
    plans.dropAsk();
    focusMode.pick(mode);
  };

  const toggleShown = () => {
    plans.dropAsk();
    closeSettings();
    setPickerOpen(false);
    const next = !shown;
    setShown(next);
    try {
      window.localStorage.setItem(SHOW_KEY, String(next));
    } catch {
      // As above.
    }
  };

  if (status === 'gone') return null;

  const isPlanned = dayPlan?.status === 'planned';
  const isBasic = isPlanned && dayPlan?.source === 'rules';
  const hasMyDay = customPlan?.status === 'planned';
  // The value comes from the read, so the cog waits for one (R116).
  const loaded = status === 'ready' && dayPlan !== null && customPlan !== null;
  const inSettings = shown && loaded && settingsOpen;
  const view = loaded
    ? planSwitch.viewOf({ generated: isPlanned, custom: hasMyDay, building })
    : null;
  // The header's extras wait for a read, and give way to the settings view.
  const extras = shown && loaded && !settingsOpen;
  // FireIntelligence's entries on screen, dismissed ones out (FS-BQ6GA R43).
  const drawn = plans.groups.flatMap((g) => g.entries);
  // The view on screen has entries: List | Focus applies (FS-BQ6GA R40).
  const hasEntries =
    view === 'myDay'
      ? plans.myDayEntries.length > 0
      : view === 'fireIntelligence' && isPlanned && drawn.length > 0;
  const inFocus = hasEntries && focusMode.mode === 'focus';
  // Nothing to plan from (§Change: Nothing to plan from): no task, and no My
  // day entry still on screen. Waits for a read, as the items come with it.
  const nothingToPlan =
    loaded && !plans.hasTasks && plans.myDayEntries.length === 0;

  // Cook up my day (FS-QVWTD R27): Plan my day, after the hours ask on a plan
  // never asked (S4).
  const cookUp = () =>
    dayPlan?.settings.asked ? plans.plan() : setAsking(true);
  // Build it myself (R28): My day with the picker, nothing written yet.
  const build = () => {
    plans.dropAsk();
    setAsking(false);
    setBuilding(true);
    setPickerOpen(true);
  };
  const back = () => {
    setBuilding(false);
    setPickerOpen(false);
  };

  const notPlanned = (generated: DayPlan, onBuild?: () => void) =>
    planning ? (
      <DayPlanSkeleton label="Planning your day" />
    ) : (
      <NotPlanned
        failed={notice === 'failed'}
        retired={generated.refreshesRemaining <= 0}
        allowance={plans.allowances.plan}
        asking={asking && !generated.settings.asked}
        onCookUp={cookUp}
        onRetry={() => plans.plan()}
        onBuild={onBuild}
        onAnswer={plans.answerAndPlan}
        onRetryAnswer={plans.retryAnswer}
      />
    );

  // Focus mode's view of a plan's entries (FS-BQ6GA R42): the same actions on
  // either plan, held while a redraw or the entry's own request is in flight.
  const focusOn = (entries: readonly ResolvedEntry[], on: DayPlanView) => (
    <FocusView
      entries={entries}
      style={plans.focusStyle.readout(dayPlan?.settings)}
      disabled={(entry) => {
        const { adding, ticking, skipping, ordering } = plans.rowState(entry);
        return planning || adding || ticking || skipping || ordering;
      }}
      // An order holds a shared item's tick, not another plan's skip (R54).
      skipDisabled={(entry) => {
        const { adding, ticking, skipping, orderHoldsSkip } =
          plans.rowState(entry);
        return planning || adding || ticking || skipping || orderHoldsSkip;
      }}
      itemDone={plans.itemDone}
      onDoneForToday={plans.doneForToday}
      onDoneForGood={(entry) => plans.doneForGood(entry, on)}
      onSkip={plans.skip}
    />
  );

  // One row for both plans (FS-QVWTD R30): My day's X removes, the other's
  // dismisses.
  const row = (
    entry: ResolvedEntry,
    close: { verb: 'Dismiss' | 'Remove'; onClick: () => void },
    compact = false
  ) => {
    const state = plans.rowState(entry);
    return (
      <EntryRow
        key={entry.id}
        entry={entry}
        compact={compact}
        {...state}
        // An order in flight holds the row's tick as a redraw does (FS-BQ6GA
        // R54); a My day row's Remove waits on it too.
        planning={planning || state.ordering}
        close={{ ...close, disabled: close.verb === 'Remove' && state.ordering }}
        ask={ask?.entryId === entry.id ? ask : null}
        onAdd={() => plans.addStep(entry)}
        onTick={() => plans.toggleTick(entry)}
        onMarkDone={plans.markDone}
        onRevisions={(enabled) => plans.setRevisions(entry, enabled)}
      />
    );
  };

  return (
    <section aria-labelledby="day-plan-heading">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-2">
          <h2 id="day-plan-heading" className="text-lg font-semibold">
            Day plan
          </h2>
          <DayPlanInfo settings={dayPlan?.settings} />
        </div>
        {/* The header's controls. The cog sits left of Hide/Show, so the
            toggle that is always there never moves when it comes and goes. */}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {/* Once either plan exists (FS-QVWTD R26). */}
          {extras && view && (isPlanned || hasMyDay) && !nothingToPlan && (
            <PillSwitch
              label="Plan"
              options={PLAN_OPTIONS}
              value={view}
              onPick={pick}
            />
          )}
          {/* Whenever the view has entries (FS-BQ6GA R40). */}
          {extras && hasEntries && (
            <PillSwitch
              label="Mode"
              options={MODE_OPTIONS}
              value={focusMode.mode}
              onPick={pickMode}
            />
          )}
          {/* In every view (FS-KK5FT R38); what it holds depends on the
              view (R39). */}
          {extras && (
            <SettingsCog
              onOpen={() => {
                plans.dropAsk();
                setPickerOpen(false);
                plans.hours.clearFailed();
                plans.dailyReset.clearFailed();
                plans.focusStyle.clearFailed();
                setSettingsFrom(view ?? 'fireIntelligence');
              }}
            />
          )}
          <button
            type="button"
            onClick={toggleShown}
            className="text-sm text-foreground/45 transition-colors hover:text-foreground"
          >
            {shown ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>

      {inSettings && dayPlan ? (
        <SettingsView onBack={closeSettings}>
          {/* Hours belong to FireIntelligence: not on My day (FS-QVWTD R29). */}
          {settingsFrom !== 'myDay' && (
            <HoursSettings
              minutes={plans.hours.readout(dayPlan.settings)}
              failed={plans.hours.failed}
              onChange={plans.hours.save}
            />
          )}
          <DailyResetSettings
            reset={plans.dailyReset.readout(dayPlan.settings)}
            failed={plans.dailyReset.failed}
            onChange={plans.dailyReset.save}
          />
          {/* Both cogs, one style for the account (FS-BQ6GA R67). */}
          <FocusStyleSettings
            style={plans.focusStyle.readout(dayPlan.settings)}
            failed={plans.focusStyle.failed}
            onChange={plans.focusStyle.save}
          />
        </SettingsView>
      ) : shown && (
        <div className="space-y-4">
          {error && (
            <div className="p-2 text-base text-red-600 bg-red-50 rounded-md">
              {error}
            </div>
          )}

          {status === 'loading' ? (
            <DayPlanSkeleton label="Loading the day plan" />
          ) : status === 'failed' || !dayPlan || !customPlan ? (
            <p className="flex items-center gap-2 text-sm text-foreground/50">
              Couldn&apos;t load the day plan.
              <button
                type="button"
                onClick={plans.reload}
                className="underline-offset-4 hover:underline hover:text-foreground"
              >
                Try again
              </button>
            </p>
          ) : nothingToPlan ? (
            <NothingToPlan />
          ) : view === null ? (
            // Neither plan yet (FS-QVWTD R25).
            notPlanned(dayPlan, build)
          ) : view === 'myDay' ? (
            <MyDay
              entries={plans.myDayEntries}
              renderRow={(entry) =>
                row(
                  entry,
                  { verb: 'Remove', onClick: () => plans.remove(entry) },
                  true
                )
              }
              picker={
                pickerOpen && (
                  <DayPlanPicker
                    planId={planId}
                    date={plans.date}
                    addedItemIds={plans.myDayItemIds}
                    full={customPlan.entries.length >= MY_DAY_MAX}
                    beginAdd={plans.beginAdd}
                    onClose={() => setPickerOpen(false)}
                  />
                )
              }
              onAddTodos={() => {
                plans.dropAsk();
                setPickerOpen(true);
              }}
              // Only Build it myself gets here with no plan at all (S16).
              onBack={isPlanned || hasMyDay ? undefined : back}
              removeFailed={plans.removeFailed === 'myDay'}
              focus={inFocus && focusOn(plans.myDayEntries, 'myDay')}
              order={
                <OrderMyDay
                  entries={plans.myDayEntries}
                  mode={inFocus ? 'focus' : 'list'}
                  ordering={plans.ordering}
                  remaining={customPlan.ordersRemaining}
                  allowance={plans.allowances.order}
                  notice={plans.orderNotice}
                  onOrder={plans.orderMyDay}
                />
              }
            />
          ) : !isPlanned ? (
            // My day exists: Build it myself is the switch now (R29).
            notPlanned(dayPlan)
          ) : (
            <>
              {isBasic && (
                <p className="text-sm text-foreground/50">
                  <span className="mr-2 rounded-full bg-foreground/[0.08] px-2 py-0.5 text-xs font-medium text-foreground/80">
                    Basic plan
                  </span>
                  The AI wasn&apos;t available, so this plan was made by
                  simple rules.
                </p>
              )}
              {plans.groups.length === 0 ? (
                <p className="text-sm text-foreground/50">
                  {plans.hasMilestones
                    ? 'Nothing to plan for today.'
                    : 'Start a milestone in your plan and the day plan will help you push it forward.'}
                </p>
              ) : inFocus ? (
                <div className={QUIET_CARD}>
                  {focusOn(drawn, 'fireIntelligence')}
                </div>
              ) : (
                <>
                <DayProgress entries={drawn} />
                <div className="grid grid-cols-cards items-start gap-4">
                  {plans.groups.map((group, i) => (
                    <div key={`${i}-${group.label}`} className={GROUP_CARD}>
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="text-base font-medium leading-6 text-foreground">
                          {group.label}
                        </h3>
                        <GroupMinutes entries={group.entries} />
                      </div>
                      <ul className="mt-3 space-y-3 border-t border-foreground/[0.07] pt-3">
                        {group.entries.map((entry) =>
                          row(entry, {
                            verb: 'Dismiss',
                            onClick: () => plans.dismiss(entry),
                          })
                        )}
                      </ul>
                    </div>
                  ))}
                </div>
                </>
              )}
              {plans.removeFailed === 'fireIntelligence' && (
                <p aria-live="polite" className="text-sm text-foreground/50">
                  {REMOVE_DRAWN_FAILED}
                </p>
              )}
              <PlanBar
                label={isBasic ? 'Plan my day' : 'Plan again'}
                remaining={dayPlan.refreshesRemaining}
                allowance={plans.allowances.plan}
                planning={planning}
                notice={notice}
                onPlan={() => plans.plan()}
              />
            </>
          )}
        </div>
      )}
      {removeAsk &&
        // On the page, not in the card: the widget's backdrop blur would hold
        // a fixed dialog inside it. Keyed, so the next ask takes the keyboard.
        createPortal(
          <DeleteConfirm
            key={removeAsk.entryId}
            description={removeAsk.text}
            title={`'${removeAsk.text}' is done for good`}
            body="It's checked off in your plan. Remove it from your day plan too?"
            confirmLabel="Remove"
            cancelLabel="Keep"
            tone="calm"
            onCancel={() => plans.keepAsked(removeAsk)}
            onConfirm={() => plans.removeAsked(removeAsk)}
          />,
          document.body
        )}
    </section>
  );
}

/**
 * The plan switch (FS-QVWTD R26): FireIntelligence | My day, in the card's
 * header, so which plan is on screen is visible at a glance.
 */
const PLAN_OPTIONS = [
  ['fireIntelligence', <FireIntelligence key="fi" />],
  ['myDay', 'My day'],
] as const;

/** The List | Focus switch (FS-BQ6GA R40), beside it in the same pill. */
const MODE_OPTIONS = [
  ['list', 'List'],
  ['focus', 'Focus'],
] as const;

/**
 * The "i" tooltip (R63, D11): "your daily progression". The shared dark note
 * (`InfoTooltip`). It opens downward over the section, so the layout lifts
 * this card above the middle card (see its comment). Centred under the icon
 * so its 16rem fits a 375px screen (FS-49CQ2 R22).
 */
function DayPlanInfo({ settings }: { settings?: DayPlanSettings }) {
  return (
    <InfoTooltip
      label="Information about the day plan"
      title="Your daily progression"
    >
      <p>
        Plan your day, then tick what you did today. What&apos;s left, and
        anything due for revision, comes back on its own.
      </p>
      {/* What the day is sized for, so the cog is remembered (R114). Read
          from state, so a save shows here at once. */}
      {settings && (
        <p className="mt-2">
          {settings.dailyMinutes
            ? `Sized for ${hoursInWords(settings.dailyMinutes)} a day. Change it with the cog.`
            : 'Sized for a typical day. Set your hours with the cog.'}
        </p>
      )}
    </InfoTooltip>
  );
}

/**
 * A plan with nothing to plan from (FS-QVWTD §Change: Nothing to plan from):
 * no task items at all, so Plan my day would store an empty plan and Build it
 * myself would open an empty picker. One quiet line says what to add instead.
 */
function NothingToPlan() {
  return (
    <p className={cn(QUIET_CARD, 'text-sm text-foreground/50')}>
      <FireIntelligence /> plans your day from your milestones and their steps.
      Add one and it can start.
    </p>
  );
}

function NotPlanned({
  failed,
  retired,
  allowance,
  asking,
  onCookUp,
  onRetry,
  onBuild,
  onAnswer,
  onRetryAnswer,
}: {
  failed: boolean;
  retired: boolean;
  /** Plan my day's allowance (FS-Y3QMN R35): at zero it retires too. */
  allowance: Allowance;
  /**
   * Cook up my day was pressed on a plan never asked its hours (R108; FS-QVWTD
   * S4). Retired wins: a chip must be able to plan (R112).
   */
  asking: boolean;
  onCookUp: () => void;
  /** A failed draw's quiet retry: plans again, asking nothing (R71). */
  onRetry: () => void;
  /** Build it myself, offered only while neither plan exists (FS-QVWTD R25, R29). */
  onBuild?: () => void;
  onAnswer: (answer: HoursAnswer) => void;
  /** The ask's retry: the last answer, saved again, then the draw (R110). */
  onRetryAnswer: () => void;
}) {
  const off = retired || allowance.left === 0;
  if (asking && !off) {
    return (
      <HoursAsk
        failed={failed}
        onAnswer={onAnswer}
        onRetry={onRetryAnswer}
        onBuild={onBuild}
      />
    );
  }
  return (
    <div
      className={cn(
        QUIET_CARD,
        'flex flex-wrap items-center justify-between gap-3'
      )}
    >
      <p
        aria-live="polite"
        className="flex items-center gap-2 text-sm text-foreground/50"
      >
        {failed ? (
          <PlanFailed onRetry={onRetry} />
        ) : (
          "You haven't planned today yet."
        )}
      </p>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {/* FS-02JBZ's Plan my day, under FireIntelligence's name (FS-QVWTD
            R27, A4). Still Build it myself beside it when it is retired.
            Allowed to shrink, so the long label wraps on a phone (FS-49CQ2). */}
        <button
          type="button"
          onClick={onCookUp}
          disabled={off}
          className={cn(PRIMARY_ACTION, 'shrink text-left')}
        >
          Cook up my day{' '}
          <span className="font-normal">
            with <FireIntelligence />
          </span>
        </button>
        {onBuild && (
          <button type="button" onClick={onBuild} className={QUIET_ACTION}>
            Build it myself
          </button>
        )}
      </div>
      <AllowanceLine allowance={allowance} className="basis-full" />
    </div>
  );
}

/**
 * The first ask (R108, R113): the question, five chips and a quiet skip, on
 * the not-planned card's surface. Every answer plans; there is no "save only"
 * here (the cog is for that).
 */
function HoursAsk({
  failed,
  onAnswer,
  onRetry,
  onBuild,
}: {
  failed: boolean;
  onAnswer: (answer: HoursAnswer) => void;
  onRetry: () => void;
  /** Build it myself, still offered, quietly (FS-QVWTD S4). */
  onBuild?: () => void;
}) {
  return (
    <div className={cn(QUIET_CARD, 'space-y-3')}>
      <p id="day-plan-hours-ask" className="text-base leading-6 text-foreground">
        {HOURS_QUESTION}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div
          role="group"
          aria-labelledby="day-plan-hours-ask"
          className="flex flex-wrap gap-2"
        >
          {HOUR_CHIPS.map(({ label, minutes }) => (
            <button
              key={minutes}
              type="button"
              onClick={() => onAnswer(minutes)}
              // Compact on screen, in words to a screen reader (R115).
              aria-label={hoursInWords(minutes)}
              className={HOURS_CHIP}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => onAnswer(null)}
          className={QUIET_LINK}
        >
          Skip, plan anyway
        </button>
        {onBuild && (
          <button type="button" onClick={onBuild} className={QUIET_LINK}>
            Build it myself
          </button>
        )}
      </div>
      {failed && (
        // A draw that failed after a failed save: the ask stays, and its
        // retry sends the answer again (R110).
        <p
          aria-live="polite"
          className="flex items-center gap-2 text-sm text-foreground/50"
        >
          <PlanFailed onRetry={onRetry} />
        </p>
      )}
    </div>
  );
}

/** A failed draw, said quietly (R71): the stored plan is untouched. */
function PlanFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <>
      Couldn&apos;t plan your day.
      <button
        type="button"
        onClick={onRetry}
        className="underline-offset-4 hover:underline hover:text-foreground"
      >
        Try again
      </button>
    </>
  );
}

function PlanBar({
  label,
  remaining,
  allowance,
  planning,
  notice,
  onPlan,
}: {
  label: string;
  remaining: number;
  /** Plan my day's allowance (FS-Y3QMN R35); the smaller count wins (R19). */
  allowance: Allowance;
  planning: boolean;
  notice: PlanNotice;
  onPlan: () => void;
}) {
  const left =
    allowance.left === null ? remaining : Math.min(remaining, allowance.left);
  return (
    <div className="flex items-center justify-between gap-3 text-sm text-foreground/45">
      <div className="min-w-0 space-y-1">
        <p aria-live="polite" className="flex min-w-0 items-center gap-2">
          {notice === 'unchanged' &&
            'Nothing has changed since this plan was made.'}
          {notice === 'failed' && <PlanFailed onRetry={onPlan} />}
          {notice === 'hours-unsaved' &&
            "Couldn't save your hours, so this plan uses a typical day."}
        </p>
        {/* Insights' own cap, at zero, says so on the button alone. */}
        {remaining > 0 && <AllowanceLine allowance={allowance} />}
      </div>
      <button
        type="button"
        onClick={onPlan}
        // Retired at zero (R68): the count is on the day plan, and the
        // allowance in the entitlements, so no request is needed to find out.
        disabled={planning || left <= 0}
        className="shrink-0 rounded-control px-2.5 py-1 tabular-nums transition-colors hover:bg-primary/10 hover:text-primary disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-foreground/45"
      >
        {planning ? 'Planning…' : label} · {left} left
      </button>
    </div>
  );
}

function DayPlanSkeleton({ label }: { label: string }) {
  return (
    <ul
      data-testid="day-plan-skeleton"
      aria-busy="true"
      aria-label={label}
      className="space-y-3"
    >
      {[0, 1, 2].map((i) => (
        <li key={i} className="space-y-1.5 animate-pulse">
          <div className="h-3 w-24 rounded bg-foreground/10" />
          <div className="h-4 w-3/4 rounded bg-foreground/10" />
          <div className="h-3 w-1/2 rounded bg-foreground/5" />
        </li>
      ))}
    </ul>
  );
}

/** The primary action, in the ember the rest of the plan page uses. */
const PRIMARY_ACTION =
  'shrink-0 rounded-control bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary transition-colors hover:bg-primary/15 disabled:opacity-50 disabled:hover:bg-primary/10';

/** The second action beside the primary: quiet, never coral (one per view). */
const QUIET_ACTION =
  'shrink-0 rounded-control px-3 py-1.5 text-sm text-foreground/60 outline-none transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring';

/** A quiet text action, like the first ask's skip. */
const QUIET_LINK =
  'text-sm text-foreground/45 underline-offset-4 outline-none transition-colors hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:underline';

/** A first-ask chip (R113): the primary action's look, sized to sit in a row. */
const HOURS_CHIP = cn(
  PRIMARY_ACTION,
  'min-w-12 tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-primary/40'
);

/** A group's rough total, when the model sized more than one entry. */
function GroupMinutes({ entries }: { entries: ResolvedEntry[] }) {
  const sized = entries.filter((e) => e.minutes !== undefined);
  // One sized entry already shows its own minutes; a total adds nothing.
  if (sized.length < 2) return null;
  const total = sized.reduce((sum, e) => sum + (e.minutes ?? 0), 0);
  const label =
    total >= 60
      ? `~${Math.floor(total / 60)}h${total % 60 ? ` ${total % 60}m` : ''}`
      : `~${total} min`;
  return (
    <span className="shrink-0 text-sm tabular-nums text-foreground/40">
      {label}
    </span>
  );
}
