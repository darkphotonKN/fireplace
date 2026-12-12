'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { orderOffer, type ResolvedEntry } from '@/lib/dayPlan';
import { cn } from '@/lib/utils';
import { FireIntelligence } from '@/components/FireIntelligence';
import { SIGN_UP_HREF } from '@/components/landing/CtaLink';
import type { Allowance, OrderNotice } from '@/components/useDayPlans';

/**
 * Order my day on My day's card (FS-BQ6GA R53–R58), under the list or the
 * focus view. Before an order (no entry has a why) it nudges: "Not sure where
 * to start?" and the Order my day pill (C8). While one runs it is the working
 * state. Once ordered, List says FireIntelligence ordered it and offers
 * order again; Focus offers a small order again link. With no orders left
 * the offer is "No more orders today", not a button. Only on My day:
 * FireIntelligence's plan is ordered by its draw (R58).
 *
 * The press is the only way an order starts (ADR-0019). Offered only with 2
 * or more unticked entries: with fewer the server keeps the order anyway.
 * The working state and what the order said (ordered, kept, none left,
 * failed) are announced politely, from a region that is always there. The
 * button pressed goes away while the order runs, so once it settles the
 * focus comes back here: to the order button it leaves, or, with none, to
 * this block, a group named Order my day.
 *
 * A role with a daily allowance (FS-Y3QMN R35) sees how many free plans are
 * left under the offer; at zero the offer is disabled with the sign-up line.
 * Insights' own cap ("No more orders today") wins over it. The count read
 * after an order lands after the focus came back to order again: if it spends
 * the last one, that button goes disabled under the focus, which moves on to
 * the sign-up link (or this block).
 */
export default function OrderMyDay({
  entries,
  mode,
  ordering,
  remaining,
  allowance,
  notice,
  onOrder,
}: {
  /** My day's entries on screen. */
  entries: readonly ResolvedEntry[];
  /** Which view it sits under: the copy differs (R56). */
  mode: 'list' | 'focus';
  /** An order is in flight (R54). */
  ordering: boolean;
  /** `ordersRemaining`: 0 retires the offer (R56, R57). */
  remaining: number;
  /** The role's allowance for Order my day: null `left` shows nothing (R35). */
  allowance: Allowance;
  notice: OrderNotice;
  onOrder: () => void;
}) {
  const { ordered, canOrder } = orderOffer(entries);

  const region = useRef<HTMLDivElement>(null);
  // The focus to a live target here: the first enabled button or link, or,
  // with none, this block.
  const focusLive = () => {
    const live = region.current?.querySelector<HTMLElement>(LIVE);
    (live ?? region.current)?.focus({ preventScroll: true });
  };
  // What here holds the focus, kept while the focus goes nowhere in
  // particular: a browser may drop it from a button disabled under it to the
  // body, with or without a blur.
  const focusedIn = useRef<Element | null>(null);
  // `held`: the block may hold the focus, so it is a named group even with
  // nothing to show (an order that left fewer than 2 to order). Set as the
  // order settles, in that same render, so the block is named before it is
  // focused; dropped when the focus goes elsewhere or leaves it.
  const [held, setHeld] = useState(false);
  const [wasOrdering, setWasOrdering] = useState(ordering);
  if (wasOrdering !== ordering) {
    setWasOrdering(ordering);
    if (!ordering) setHeld(true);
  }
  useEffect(() => {
    if (ordering || !held) return;
    const lost =
      !document.activeElement || document.activeElement === document.body;
    const button = region.current?.querySelector<HTMLElement>(LIVE);
    if (lost && !button) {
      region.current?.focus({ preventScroll: true });
      return;
    }
    if (lost) button?.focus({ preventScroll: true });
    setHeld(false);
  }, [ordering, held]);

  // The offer to order, or, with none left, the line in its place.
  const spent = remaining <= 0;
  // Today's free plans are used (FS-Y3QMN R35): offered, but disabled.
  const exhausted = allowance.left === 0;

  // The allowance ran out with the focus on the offer: it is disabled now,
  // so the focus moves on, whether the browser kept it on the disabled
  // button or dropped it.
  useEffect(() => {
    if (!exhausted) return;
    const was = focusedIn.current;
    const active = document.activeElement;
    const stranded =
      was instanceof HTMLButtonElement &&
      was.disabled &&
      (active === was || !active || active === document.body);
    if (stranded) focusLive();
  }, [exhausted]);
  const noMore = <span>No more orders today</span>;
  const again = spent ? noMore : (
    <OrderAgain onOrder={onOrder} disabled={exhausted} />
  );

  // What the order said, shown and announced. An order that went through
  // and one refused for the limit are only announced: the view already says
  // so (Ordered by, No more orders today).
  const said =
    notice === 'kept' ? (
      <>
        <FireIntelligence /> couldn&apos;t order your day, so it kept your
        order.
      </>
    ) : notice === 'failed' ? (
      "Couldn't order your day. Try again."
    ) : null;
  const announced = ordering ? (
    <WorkingLine />
  ) : notice === 'ordered' ? (
    <>
      Ordered by <FireIntelligence />.
    </>
  ) : notice === 'spent' ? (
    'No more orders today'
  ) : (
    said ?? (exhausted && !spent && canOrder ? SPENT_LINE : null)
  );

  let body;
  if (ordering) {
    body = <Working />;
  } else if (!ordered) {
    body = canOrder && (
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span>Not sure where to start?</span>
        {spent ? (
          noMore
        ) : (
          <button
            type="button"
            onClick={onOrder}
            disabled={exhausted}
            className={PRIMARY_PILL}
          >
            <span aria-hidden className="mr-1">
              ✦
            </span>
            Order my day
          </button>
        )}
      </div>
    );
  } else if (mode === 'list') {
    body = (
      <p className="flex flex-wrap items-center gap-x-1.5">
        <span>
          <span aria-hidden className="mr-1 text-primary">
            ✦
          </span>
          Ordered by <FireIntelligence />
        </span>
        {canOrder && (
          <>
            <span aria-hidden>·</span>
            {again}
          </>
        )}
      </p>
    );
  } else {
    body = canOrder && again;
  }

  // How many free plans are left, under an offer that can still be made.
  // At zero the status region above says the line, so only its link shows
  // to assistive tech.
  const allowanceLine = !ordering && canOrder && !spent && (
    <AllowanceLine allowance={allowance} announced />
  );

  const shown = Boolean(said || body);
  // Named while it shows something or holds the focus.
  const named = shown || held;
  return (
    <div
      ref={region}
      tabIndex={-1}
      role={named ? 'group' : undefined}
      aria-label={named ? 'Order my day' : undefined}
      onFocus={(e) => {
        focusedIn.current = e.target;
      }}
      onBlur={(e) => {
        if (e.target === e.currentTarget) setHeld(false);
        if (e.relatedTarget && !region.current?.contains(e.relatedTarget)) {
          focusedIn.current = null;
        }
      }}
      className="outline-none"
    >
      <p role="status" className="sr-only">
        {announced}
      </p>
      {shown && (
        <div className="mt-3 space-y-2 text-sm text-foreground/50">
          {/* Said once, by the status region above. */}
          {said && <p aria-hidden>{said}</p>}
          {body}
          {allowanceLine}
        </div>
      )}
    </div>
  );
}

function WorkingLine() {
  return (
    <>
      <FireIntelligence /> is working out where to start…
    </>
  );
}

/**
 * The working state (R54): three pulsing dots, still under reduced motion,
 * and the line. The status region above says it to assistive tech.
 */
function Working() {
  return (
    <p aria-hidden className="flex items-center gap-2.5 py-1 italic">
      <span aria-hidden className="inline-flex gap-1">
        {[0, 150, 300].map((delay) => (
          <span
            key={delay}
            style={{ animationDelay: `${delay}ms` }}
            className="h-1.5 w-1.5 rounded-full bg-primary motion-safe:animate-pulse"
          />
        ))}
      </span>
      <span>
        <WorkingLine />
      </span>
    </p>
  );
}

/** What here can take the focus: an enabled button or a link. */
const LIVE = 'button:not(:disabled), a[href]';

/** The line at zero (FS-Y3QMN R35), as said to a screen reader. */
const SPENT_LINE = "Today's free plans are used · sign up free for more";

/**
 * A day plan allowance, said quietly (FS-Y3QMN R35): how many free plans are
 * left today, or at zero that they are used, with sign up free linked. A role
 * with no limit shows nothing. Plan my day and Order my day both use it.
 * `announced`: a status region already says the zero line, so its words are
 * hidden from assistive tech and only the link shows.
 */
export function AllowanceLine({
  allowance: { left },
  announced = false,
  className,
}: {
  allowance: Allowance;
  announced?: boolean;
  className?: string;
}) {
  if (left === null) return null;
  return (
    <p className={cn('text-xs text-muted-foreground tabular-nums', className)}>
      {left > 0 ? (
        `${left} free ${left === 1 ? 'plan' : 'plans'} left today`
      ) : (
        <>
          <span aria-hidden={announced || undefined}>
            Today&apos;s free plans are used ·
          </span>{' '}
          <Link
            href={SIGN_UP_HREF}
            className="rounded-sm text-foreground underline decoration-primary underline-offset-4 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            sign up free
          </Link>{' '}
          <span aria-hidden={announced || undefined}>for more</span>
        </>
      )}
    </p>
  );
}

function OrderAgain({
  onOrder,
  disabled,
}: {
  onOrder: () => void;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onOrder}
      disabled={disabled}
      className="underline underline-offset-4 outline-none transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:hover:text-inherit motion-reduce:transition-none"
    >
      order again
    </button>
  );
}

/** Focus's primary pill (FocusActions' Done for today), for the nudge. */
const PRIMARY_PILL = cn(
  'shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
  'bg-action text-action-foreground shadow-[0_2px_14px_-3px_hsl(var(--action)/0.6)] hover:bg-action/90',
  'disabled:opacity-50 disabled:shadow-none disabled:hover:bg-action'
);
