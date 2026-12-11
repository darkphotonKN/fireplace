import { cn } from '@/lib/utils';
import { progressTitle, type MilestoneReading } from '@/lib/milestones';

/**
 * A plan's progress across its milestones on a dashboard Continue card
 * (FS-FSFEC R23–R28): the headline "N of M milestones" and one segment per
 * milestone, each filled to that milestone's own progress. Nothing is averaged
 * or weighted, so a big milestone at 9/10 still reads as nearly there and
 * can't swamp small ones. The plan header draws `MilestoneRibbon` instead.
 *
 * It settles into a row that is already on screen without changing its
 * height (R27): it takes that row's size and colour, and the track takes
 * whatever width the headline leaves. The headline is the text equivalent;
 * the fills are decorative and each segment titles its milestone (R21).
 */

export interface MilestoneStripProps {
  reading: MilestoneReading;
  /**
   * `neutral` where the accent colour is spoken for elsewhere on the screen,
   * as on the dashboard (R28).
   */
  tone?: 'accent' | 'neutral';
  className?: string;
}

// Past twelve the gaps start to eat the segments, so they tighten (C5).
const ROOMY_UP_TO = 12;
const GAP_PX = { roomy: 4, tight: 2 };
// Tight gaps are still (M−1)×2px whatever the track's width, which on a
// phone-width card overflows somewhere past a hundred milestones. So past
// twelve all the gaps together never take more than this share of the
// track: each is the smaller of its px size and a slice of the share, and
// the segments always keep the rest (R18: no cap, never a scroll).
const GAP_SHARE_PCT = 25;

function columnGap(total: number): string {
  if (total <= ROOMY_UP_TO) return `${GAP_PX.roomy}px`;
  // Rounded down, so the slices together never add up past the share.
  const slice = Math.floor((GAP_SHARE_PCT / (total - 1)) * 1e4) / 1e4;
  return `min(${GAP_PX.tight}px, ${slice}%)`;
}

const FILL = {
  accent: 'bg-primary',
  neutral: 'bg-foreground/45',
};

export default function MilestoneStrip({
  reading,
  tone = 'accent',
  className,
}: MilestoneStripProps) {
  const { milestones, closed, total } = reading;
  // No "0 of 0": a plan without milestones has no strip to show (R19).
  if (total === 0) return null;

  return (
    <div
      className={cn('flex min-w-0 flex-1 flex-row-reverse items-center gap-3', className)}
      data-milestone-strip
    >
      {/* First in the DOM, the text read before the decorative track;
          row-reverse draws the track ahead of it. */}
      <p className="shrink-0 whitespace-nowrap tabular-nums">
        {closed} of {total} {total === 1 ? 'milestone' : 'milestones'}
      </p>
      {/* A grid rather than flex: one equal column per milestone that may
          shrink to nothing, so any count fits one line with no scroll (R18).
          Count-dependent, hence inline. */}
      <div
        data-milestone-track
        aria-hidden
        className="grid min-w-0 flex-1"
        style={{
          gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))`,
          columnGap: columnGap(total),
        }}
      >
        {milestones.map((m) => (
          <span
            key={m.id}
            data-milestone-segment
            title={progressTitle(m)}
            className="h-1.5 overflow-hidden rounded-full bg-foreground/[0.08]"
          >
            <span
              data-milestone-fill
              style={{ width: `${m.progress * 100}%` }}
              className={cn(
                'block h-full rounded-full transition-[width] duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]',
                FILL[tone]
              )}
            />
          </span>
        ))}
      </div>
    </div>
  );
}

