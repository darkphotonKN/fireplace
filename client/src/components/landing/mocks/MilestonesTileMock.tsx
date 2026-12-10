'use client';

import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import Mock from './Mock';
import { PLAN_MILESTONES, PLAN_TITLE, type MockStripMilestone } from './content';
import { RevealFill, RevealSwap } from '../bento/reveal';

/**
 * Gap between one segment starting to fill and the next, in ms. Only open
 * segments fill, so the last one's delay is (open − 1) × STAGGER_MS, and that
 * plus the module's --reveal-ms must stay inside BentoTile's REVEAL_MS. Ten
 * open segments at 50ms end at 450ms + 700ms, inside 1200ms.
 */
const STAGGER_MS = 50;

const TOTAL = PLAN_MILESTONES.length;

/** Closed: every step done. The strip's headline counts these (CONTEXT.md). */
function isClosed(milestone: MockStripMilestone): boolean {
  return milestone.total > 0 && milestone.done === milestone.total;
}

const CLOSED = PLAN_MILESTONES.filter(isClosed).length;

/**
 * When each segment starts filling on reveal: the open ones, left to right,
 * one STAGGER_MS apart. Closed segments are full already and have none. A
 * milestone's row in the list fills and counts up at its segment's delay (R58).
 */
const FILL_DELAYS = new Map(
  PLAN_MILESTONES.filter((m) => !isClosed(m)).map((m, k) => [m, k * STAGGER_MS])
);
const LAST_FILL = Math.max(0, ...FILL_DELAYS.values());

/** Rows in each column of the two-column list (from md): half, rounded up. */
const LIST_ROWS = Math.ceil(TOTAL / 2);

/**
 * The MILESTONES tile (FS-XCTMG R15, R57): the plan header's overview, styled
 * like production's progress strip. The headline "N of 14 milestones" sits over
 * every milestone listed by name with its own bar and count, and under them one
 * strip segment per milestone. On reveal the open ones fill one by one, each
 * row in step with its segment (R58), and the headline cross-fades to match as
 * the last one lands.
 */
export default function MilestonesTileMock() {
  return (
    // h-full, with the list taking the slack: from md, beside PLAN, the row is
    // taller than this mock, so the rows spread out and the strip sits on the
    // floor. Below md the tile is just header and strip.
    <Mock className="flex h-full flex-col gap-5 rounded-none border-0 border-transparent bg-transparent p-0 shadow-none">
      <div className="space-y-1.5">
        <p className="text-lg font-medium leading-7 text-foreground">{PLAN_TITLE}</p>
        <p className="text-sm tabular-nums text-foreground/60">
          <RevealSwap
            delay={LAST_FILL}
            before={`${CLOSED} of ${TOTAL} milestones`}
            after={`${TOTAL} of ${TOTAL} milestones`}
          />
        </p>
      </div>

      {/* From md only: below it the tiles stack and this one sizes to its content, so the
          list would just make it tall (R57). Plan order reads down column 1, then column 2.
          Count-dependent rows, hence the variable. */}
      <ul
        data-milestone-list
        className="hidden flex-1 gap-x-6 gap-y-3 md:grid md:grid-flow-col md:grid-cols-2 md:grid-rows-[repeat(var(--milestone-rows),auto)] md:content-between"
        style={{ '--milestone-rows': String(LIST_ROWS) } as CSSProperties}
      >
        {PLAN_MILESTONES.map((milestone) => (
          <MilestoneRow key={milestone.title} milestone={milestone} />
        ))}
      </ul>

      {/* One equal column per milestone, as production's track. Count-dependent, hence inline. */}
      <div
        data-milestone-track
        className="grid gap-0.5"
        style={{ gridTemplateColumns: `repeat(${TOTAL}, minmax(0, 1fr))` }}
      >
        {PLAN_MILESTONES.map((milestone) => (
          <span
            key={milestone.title}
            data-milestone-segment={milestone.title}
            className="h-2 overflow-hidden rounded-full bg-foreground/[0.08]"
          >
            <RevealFill
              from={milestone.done / milestone.total}
              to={1}
              delay={FILL_DELAYS.get(milestone)}
              className="h-full rounded-full bg-primary"
            />
          </span>
        ))}
      </div>
    </Mock>
  );
}

/**
 * One milestone by name, as the PLAN tile's cards draw it: title, a thin bar
 * and a count. An open one fills and counts up with its strip segment; a
 * closed one is full already and has no reveal part.
 */
function MilestoneRow({ milestone }: { milestone: MockStripMilestone }) {
  const { title, done, total } = milestone;
  const closed = isClosed(milestone);
  const delay = FILL_DELAYS.get(milestone);

  return (
    <li data-milestone-row={title} className="min-w-0">
      <span className={cn('block truncate text-sm leading-5', closed ? 'text-foreground/45' : 'text-foreground')}>
        {title}
      </span>
      <span className="mt-1.5 flex items-center gap-2.5">
        <span className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/[0.08]">
          {closed ? (
            <span className="block h-full rounded-full bg-primary" />
          ) : (
            <RevealFill from={done / total} to={1} delay={delay} className="h-full rounded-full bg-primary" />
          )}
        </span>
        <span className="shrink-0 text-xs tabular-nums text-foreground/45">
          {closed ? (
            `${done}/${total}`
          ) : (
            <RevealSwap delay={delay} before={`${done}/${total}`} after={`${total}/${total}`} />
          )}
        </span>
      </span>
    </li>
  );
}
