'use client';

import { useEffect, useRef, useState } from 'react';
import { orderOffer, type ResolvedEntry } from '@/lib/dayPlan';
import { cn } from '@/lib/utils';
import { FireIntelligence } from '@/components/FireIntelligence';
import type { OrderNotice } from '@/components/useDayPlans';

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
 */
export default function OrderMyDay({
  entries,
  mode,
  ordering,
  remaining,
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
  notice: OrderNotice;
  onOrder: () => void;
}) {
  const { ordered, canOrder } = orderOffer(entries);

  const region = useRef<HTMLDivElement>(null);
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
    const button = region.current?.querySelector<HTMLElement>('button');
    if (lost && !button) {
      region.current?.focus({ preventScroll: true });
      return;
    }
    if (lost) button?.focus({ preventScroll: true });
    setHeld(false);
  }, [ordering, held]);

  // The offer to order, or, with none left, the line in its place.
  const spent = remaining <= 0;
  const noMore = <span>No more orders today</span>;
  const again = spent ? noMore : <OrderAgain onOrder={onOrder} />;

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
    said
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
          <button type="button" onClick={onOrder} className={PRIMARY_PILL}>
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

  const shown = Boolean(said || body);
  // Named while it shows something or holds the focus.
  const named = shown || held;
  return (
    <div
      ref={region}
      tabIndex={-1}
      role={named ? 'group' : undefined}
      aria-label={named ? 'Order my day' : undefined}
      onBlur={(e) => {
        if (e.target === e.currentTarget) setHeld(false);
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

function OrderAgain({ onOrder }: { onOrder: () => void }) {
  return (
    <button
      type="button"
      onClick={onOrder}
      className="underline underline-offset-4 outline-none transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
    >
      order again
    </button>
  );
}

/** Focus's primary pill (FocusActions' Done for today), for the nudge. */
const PRIMARY_PILL = cn(
  'shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
  'bg-action text-action-foreground shadow-[0_2px_14px_-3px_hsl(var(--action)/0.6)] hover:bg-action/90'
);
