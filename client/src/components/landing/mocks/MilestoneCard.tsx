import { cn } from '@/lib/utils';
import { progressOf, type MockMilestone, type MockStep } from './content';
import { RevealFill, RevealGlow, RevealIn, RevealSwap } from '../bento/reveal';
import { Check, ChevronOpen, Grip, More } from './glyphs';

/** Stagger between the tick and each arriving row, in ms. */
const STAGGER_MS = 120;

export interface MilestoneCardProps {
  milestone: MockMilestone;
  /** Steps drawn from the start, from the first. Default: every step. */
  shown?: number;
  /** Steps after those that arrive on reveal, one STAGGER_MS apart. */
  arriving?: number;
  /** On reveal the first open step ticks, and the count and bar move with it. */
  ticks?: boolean;
  /** Steps that light up with the match wash on reveal, by label, at `delay` ms. */
  wash?: { labels: readonly string[]; delay: number };
  /** Sum the steps never drawn in a quiet "N more" line, as a bounded card trims. */
  more?: boolean;
}

/**
 * A milestone card as the plan's grid draws it today (FS-XCTMG R69), after
 * ChecklistGrid's card and ProgressMeter, shared by every mock that draws one
 * (PLAN, SEARCH, PLAN DRAWINGS) so they can't drift apart:
 *
 *   head   checkbox · title ······················· grip  ···
 *   meter  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━  6/8  ⌄
 *   ─────  hairline
 *   steps  ☐ label
 *
 * The head glyphs and the open chevron are quiet and static: they never take
 * part in a reveal. What moves is chosen by the props, and every row that
 * arrives holds its space from the start, so the card's box never changes.
 */
export default function MilestoneCard({
  milestone,
  shown = milestone.steps.length,
  arriving = 0,
  ticks = false,
  wash,
  more = false,
}: MilestoneCardProps) {
  const { done, total } = progressOf(milestone);
  // The step that ticks on reveal: the first one still open.
  const tickAt = ticks ? milestone.steps.findIndex((step) => !step.done) : -1;
  const after = tickAt >= 0 ? done + 1 : done;
  const drawn = milestone.steps.slice(0, shown + arriving);
  const rest = milestone.steps.length - drawn.length;

  return (
    <div data-milestone={milestone.title} className="rounded-xl bg-foreground/[0.04] px-4 py-4">
      <div className="flex items-start gap-2.5">
        <span className="mt-[3px] shrink-0">
          <Box done={false} />
        </span>
        <span className="min-w-0 flex-1 text-base font-medium leading-6 text-foreground">{milestone.title}</span>
        <span data-card-glyphs className="mt-[5px] flex shrink-0 items-center gap-1.5 text-foreground/35">
          <Grip className="h-3.5 w-3.5" />
          <More className="h-3.5 w-3.5" />
        </span>
      </div>

      <div className="mt-2.5 flex items-center gap-2.5">
        <span className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/[0.08]">
          <RevealFill from={done / total} to={after / total} className="h-full rounded-full bg-primary" />
        </span>
        {after === done ? (
          <Count done={done} total={total} />
        ) : (
          <RevealSwap before={<Count done={done} total={total} />} after={<Count done={after} total={total} />} />
        )}
        <span data-card-chevron className="-mr-1 text-foreground/35">
          <ChevronOpen className="h-4 w-4" />
        </span>
      </div>

      <ul data-card-steps className="mt-3 space-y-0.5 border-t border-foreground/[0.07] pt-2.5">
        {drawn.map((step, i) => {
          const row = (
            <StepRow step={step} ticks={i === tickAt} washDelay={wash?.labels.includes(step.label) ? wash.delay : undefined} />
          );
          return i < shown ? (
            <li key={step.label}>{row}</li>
          ) : (
            <RevealIn key={step.label} as="li" delay={STAGGER_MS * (i - shown + 1)}>
              {row}
            </RevealIn>
          );
        })}
        {more && rest > 0 && (
          <li className="flex justify-end py-1">
            <span className="text-xs leading-4 text-foreground/40">{rest} more</span>
          </li>
        )}
      </ul>
    </div>
  );
}

/** ProgressMeter's count: coral once every step is done. */
function Count({ done, total }: { done: number; total: number }) {
  return (
    <span className={cn('shrink-0 text-sm tabular-nums', done === total ? 'text-primary/80' : 'text-foreground/45')}>
      {`${done}/${total}`}
    </span>
  );
}

/**
 * A step row. `ticks`: its box and label cross-fade to done on reveal. With a
 * `washDelay` it carries the match wash on a layer behind it, the row's size,
 * bled a little past the row each side, as production's ROW_WASH.
 */
function StepRow({ step, ticks, washDelay }: { step: MockStep; ticks: boolean; washDelay?: number }) {
  return (
    <div data-step data-step-done={String(step.done)} className="relative flex items-start gap-2.5 py-1">
      {washDelay !== undefined && (
        <RevealGlow delay={washDelay} className="absolute inset-y-0 -inset-x-1.5 rounded-md bg-primary/20" />
      )}
      <span className="relative mt-[2px] shrink-0">
        {ticks ? <RevealSwap before={<Box done={false} />} after={<Box done />} /> : <Box done={step.done} />}
      </span>
      {ticks ? (
        <RevealSwap
          className="relative"
          before={<StepLabel step={step} />}
          after={<StepLabel step={{ ...step, done: true }} />}
        />
      ) : (
        <StepLabel step={step} />
      )}
    </div>
  );
}

function StepLabel({ step }: { step: MockStep }) {
  return (
    <span
      className={cn(
        'relative text-sm leading-5',
        step.done ? 'text-foreground/40 line-through' : 'text-foreground/80'
      )}
    >
      {step.label}
    </span>
  );
}

/** A fake checkbox: a `<span>`, never an `<input>` (mocks are decorative). */
function Box({ done }: { done: boolean }) {
  if (!done) return <span className="block h-4 w-4 rounded-sm border border-foreground/25" />;
  return (
    <span data-tick className="flex h-4 w-4 items-center justify-center rounded-sm bg-primary">
      <Check />
    </span>
  );
}
