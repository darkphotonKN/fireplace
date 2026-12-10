'use client';

import { useEffect, useRef, useState } from 'react';
import type { ResolvedEntry } from '@/lib/dayPlan';
import { cn } from '@/lib/utils';
import {
  FocusActions,
  FocusCue,
  FocusCurrent,
  FocusText,
  type FocusStyleProps,
} from '@/components/FocusActions';

/** How many cards the stack shows: the top one and two behind it. */
const STACKED = 3;

/** How long a card takes to fly off or tuck under, in ms: the cards' `duration-300`. */
const DECK_MOTION_MS = 300;

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/** Asked at the press, so a change of the setting counts at once. */
const reducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia(REDUCED_MOTION).matches;

/** The handler an action reaches the hook through. */
type Act = 'onDoneForToday' | 'onDoneForGood' | 'onSkip';

type Leaving = { entry: ResolvedEntry; how: 'off' | 'under'; act: Act };

/**
 * Deck (FS-BQ6GA R62): the queue as a stack of up to three cards, the ones
 * behind offset and scaled down, the top one holding the actions. Done (either)
 * flies the top card off to the right and Skip tucks it under the stack; the
 * action reaches the hook once the card has gone, or at once with reduced
 * motion. While a card is leaving, more presses do nothing, so an action is
 * never applied twice. It is applied through the handlers as they are then,
 * not as they were at the press: the hook's guards judge what is true when it
 * lands (a redraw started meanwhile holds a tick). CSS transitions only: a
 * card is keyed by its entry, so the one behind slides up into the top place
 * by itself.
 */
export default function FocusDeck({ queue, counter, actions }: FocusStyleProps) {
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  const pending = useRef<Leaving | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The latest render's handlers, for an action applied after its press.
  const latest = useRef(actions);
  latest.current = actions;
  const apply = ({ entry, act }: Leaving) => latest.current[act](entry);

  // Leaving Focus (or the card) mid-flight still applies what was pressed.
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (pending.current) apply(pending.current);
    },
    []
  );

  const animated = (how: Leaving['how'], act: Act) => (entry: ResolvedEntry) => {
    if (pending.current) return;
    const next: Leaving = { entry, how, act };
    if (reducedMotion()) return apply(next);
    pending.current = next;
    setLeaving(next);
    timer.current = setTimeout(() => {
      pending.current = null;
      setLeaving(null);
      apply(next);
    }, DECK_MOTION_MS);
  };

  const stack = queue.slice(0, STACKED);
  const more = queue.length - 1;
  return (
    <div>
      {/* One grid cell for every card, so the stage is as tall as the tallest;
          clipped across so a card flying off never scrolls the page sideways. */}
      <div className="-mx-3 grid overflow-x-clip px-3 pb-8">
        {stack.map((entry, depth) => {
          const top = depth === 0;
          const out = leaving?.entry.id === entry.id ? leaving.how : null;
          return (
            <div
              key={entry.id}
              aria-hidden={top ? undefined : true}
              inert={!top}
              style={{ zIndex: STACKED - depth }}
              className={cn(
                'rounded-2xl bg-background px-4 pb-4 pt-4 shadow-[0_1px_2px_rgba(10,10,10,0.06),0_8px_24px_rgba(10,10,10,0.05)] [grid-area:1/1]',
                'transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none',
                depth === 1 && 'translate-y-[18px] scale-95 opacity-75',
                depth === 2 && 'translate-y-[36px] scale-90 opacity-45',
                out === 'off' && 'translate-x-[110%] rotate-6 opacity-0',
                out === 'under' && 'translate-y-[30px] scale-90 opacity-0'
              )}
            >
              {top ? (
                <>
                  <FocusCurrent
                    entry={entry}
                    counter={counter}
                    cue={
                      entry.skippedAt && (
                        <FocusCue>Back from the bottom of the stack.</FocusCue>
                      )
                    }
                  />
                  <FocusActions
                    {...actions}
                    onDoneForToday={animated('off', 'onDoneForToday')}
                    onDoneForGood={animated('off', 'onDoneForGood')}
                    onSkip={animated('under', 'onSkip')}
                  />
                </>
              ) : (
                // A card behind shows only its text: the stack's depth, not a second current to-do.
                <FocusText entry={entry} className="text-base leading-6 text-foreground/60" />
              )}
            </div>
          );
        })}
      </div>
      {more > 0 && (
        <p className="mt-1 px-0.5 text-sm text-foreground/50">
          {more} more in the stack
        </p>
      )}
    </div>
  );
}
