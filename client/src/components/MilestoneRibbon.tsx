import { useCallback, useLayoutEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { progressTitle, type Milestone, type MilestoneReading } from '@/lib/milestones';

/**
 * A plan's progress across its milestones in the plan header (FS-FSFEC R15–R21),
 * kept quiet so the cards stay the thing you look at. Folded, it is one line:
 * a thumbnail of the ribbon and the headline. Unfolded, the full ribbon sits
 * under that line. Open or folded is remembered in this browser.
 *
 * The ribbon is one continuous bar: each milestone's stretch is as wide as its
 * task steps and filled to that milestone's own progress, so the bar as a
 * whole reads as the plan's share of steps done.
 *
 * The headline is the text equivalent; the fills are decorative and each
 * segment titles its milestone for anyone hovering (R21).
 */

export interface MilestoneRibbonProps {
  reading: MilestoneReading;
  className?: string;
}

const OPEN_KEY = 'milestoneRibbon:open';

function useRememberedOpen(): [boolean, () => void] {
  // Folded until the browser says otherwise, so the server and the first
  // client render agree.
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    try {
      setOpen(window.localStorage.getItem(OPEN_KEY) === '1');
    } catch {
      // Unreadable: stays folded.
    }
  }, []);
  const toggle = useCallback(() => {
    setOpen((was) => {
      try {
        window.localStorage.setItem(OPEN_KEY, was ? '0' : '1');
      } catch {
        // Not remembered: the toggle still applies on this page.
      }
      return !was;
    });
  }, []);
  return [open, toggle];
}

export default function MilestoneRibbon({ reading, className }: MilestoneRibbonProps) {
  const [open, toggle] = useRememberedOpen();
  const { milestones, closed, total } = reading;
  // No "0 of 0": a plan without milestones has no ribbon to show (R19).
  if (total === 0) return null;

  const steps = milestones.reduce(
    (sum, m) => ({ done: sum.done + m.steps.done, total: sum.total + m.steps.total }),
    { done: 0, total: 0 }
  );

  return (
    <div className={className} data-milestone-strip>
      <button
        type="button"
        aria-expanded={open}
        onClick={toggle}
        className="-ml-1 inline-flex min-h-8 max-w-full items-center gap-2.5 rounded-control py-1 pl-1 pr-2 text-sm text-foreground/50 outline-none transition-colors hover:bg-foreground/[0.04] hover:text-foreground/75 focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        <ChevronRight
          aria-hidden
          strokeWidth={1.75}
          className={cn(
            'h-3.5 w-3.5 shrink-0 transition-transform duration-200 motion-reduce:transition-none',
            open && 'rotate-90'
          )}
        />
        {/* Folded, a thumbnail of the ribbon says there is more here. */}
        {!open && <Ribbon milestones={milestones} size="mini" className="w-[72px] shrink-0" />}
        {/* Each half keeps to one line; on a narrow screen the steps move
            to a second line whole rather than being cut off. */}
        <span className="text-left tabular-nums">
          <span className="whitespace-nowrap">
            {closed} of {total} {total === 1 ? 'milestone' : 'milestones'}
          </span>
          {steps.total > 0 && (
            <>
              {' '}
              <span className="whitespace-nowrap">
                · {steps.done} of {steps.total} {steps.total === 1 ? 'step' : 'steps'}
              </span>
            </>
          )}
        </span>
      </button>
      {open && (
        <Ribbon
          milestones={milestones}
          size="full"
          className="mt-1.5 animate-groupReveal motion-reduce:animate-none"
        />
      )}
    </div>
  );
}

const SIZE = {
  mini: { track: 'h-1', gapPx: 1 },
  full: { track: 'h-2', gapPx: 2 },
};

// Gaps are px, but all of them together never take more than this share of
// the bar, so any number of milestones fits one line with no scroll (R18).
const GAP_SHARE_PCT = 25;

function gap(count: number, px: number): string {
  if (count <= 1) return '0px';
  const slice = Math.floor((GAP_SHARE_PCT / (count - 1)) * 1e4) / 1e4;
  return `min(${px}px, ${slice}%)`;
}

function Ribbon({
  milestones,
  size,
  className,
}: {
  milestones: Milestone[];
  size: keyof typeof SIZE;
  className?: string;
}) {
  return (
    <div
      data-milestone-track
      aria-hidden
      className={cn('flex overflow-hidden rounded-full', SIZE[size].track, className)}
      style={{ columnGap: gap(milestones.length, SIZE[size].gapPx) }}
    >
      {milestones.map((m) => (
        <span
          key={m.id}
          data-milestone-segment
          title={progressTitle(m)}
          // A milestone with no task steps still gets one step's room.
          style={{ flex: `${Math.max(m.steps.total, 1)} 1 0%` }}
          className="h-full min-w-0 overflow-hidden bg-foreground/[0.08]"
        >
          <span
            data-milestone-fill
            style={{ width: `${m.progress * 100}%` }}
            className="block h-full bg-primary transition-[width] duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]"
          />
        </span>
      ))}
    </div>
  );
}

