'use client';

import { useLayoutEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { useDroppable } from '@dnd-kit/core';
import { cn } from '@/lib/utils';
import { InfoTooltip } from '@/components/InfoTooltip';

/**
 * The item area's width, in px, at which the margin reading starts (FS-KP5R3 R67, G26). Under
 * it the margin folds into the card grid (R72). The area's own width, never the viewport's.
 */
export const MARGIN_MIN_WIDTH = 900;

/** The drag set every margin tile belongs to, and the empty margins drops can land in (G28). */
export const MARGIN_SET = 'plan-margin';

/** A drop into a row's margin that holds no drawing yet: `margin:<itemId>`. */
export const MARGIN_DROP_PREFIX = 'margin:';

/**
 * Whether `el` is at least `min` px wide, watched with a ResizeObserver. False until it mounts,
 * and where there is no observer to watch with, so the plan reads as today's grid rather than
 * guessing. Takes the element, not a ref, so it starts watching when the element arrives.
 */
export function useWideEnough(el: HTMLElement | null, min: number = MARGIN_MIN_WIDTH): boolean {
  const [wide, setWide] = useState(false);
  // Before paint, so the first frame is already the right reading.
  useLayoutEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => setWide(el.clientWidth >= min);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [el, min]);
  return wide;
}

export interface MarginRowView {
  key: string;
  /** The milestone or note card, or null for the lead row's empty plan cell. */
  card: ReactNode | null;
  /** The drawing tiles beside it, in plan order. */
  tiles: ReactNode[];
  /** The id an empty margin takes drops under, for a row with an item. */
  dropId?: string;
}

/** A row's margin. An empty one still takes a drawing dropped into it (G28). */
function MarginCell({ tiles, dropId }: { tiles: ReactNode[]; dropId?: string }) {
  const empty = tiles.length === 0 && !!dropId;
  const { setNodeRef, isOver } = useDroppable({
    id: dropId ?? 'margin:none',
    disabled: !empty,
    data: { sortable: { containerId: MARGIN_SET } },
  });
  return (
    <div
      ref={empty ? setNodeRef : undefined}
      data-margin-cell
      className={cn(
        'grid min-h-full content-start gap-3 self-stretch border-l-[1.5px] border-dashed border-input pl-3.5',
        isOver && 'border-primary/60'
      )}
    >
      {tiles}
    </div>
  );
}

/**
 * The margin's "i", beside its header: what the column is for. The shared dark note
 * (`InfoTooltip`), shown while the header or any row's margin is hovered, or the "i" has focus,
 * and always on a device with no hover. `group-has` reads the hover off the margin cells, which
 * are a column only to the eye: each sits in its own row.
 */
function MarginInfo() {
  return (
    <InfoTooltip
      label="What the margin is for"
      title="Drawings that go with each row sit beside it here."
      className="ml-1.5 self-center opacity-0 transition-opacity focus-within:opacity-100 group-has-[[data-margin-cell]:hover]/margin:opacity-100 group-has-[[data-margin-head]:hover]/margin:opacity-100 [@media(hover:none)]:opacity-100"
    >
      <p>Drop a drawing into a row&apos;s margin to link it. Open Board to draw one.</p>
    </InfoTooltip>
  );
}

/**
 * The margin reading (FS-KP5R3 R67, R73): the plan as a notebook page. Each row is a card in the
 * wide plan column and, beside it in a narrow margin behind a dashed rule, the drawings that
 * follow it; a short dashed tether joins a row to its margin. A header names both columns and
 * carries the plan's way to the board. Layout only: the rows come in already made.
 */
export function PlanMargin({ rows }: { rows: MarginRowView[] }) {
  return (
    <div data-plan-margin className="group/margin">
      <div className="mb-1.5 grid grid-cols-[minmax(0,1fr)_230px] gap-[18px] text-xs uppercase tracking-[0.06em] text-muted-foreground">
        <span>Plan</span>
        <span data-margin-head className="flex items-baseline">
          Margin
          <MarginInfo />
          <Link
            href="/board"
            className="ml-2 rounded-sm text-sm normal-case tracking-normal text-foreground/70 outline-none transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            Board
            <ArrowUpRight aria-hidden className="ml-0.5 inline h-3.5 w-3.5 align-text-bottom" />
          </Link>
        </span>
      </div>
      <div className="space-y-3">
      {rows.map((row) => (
        <div
          key={row.key}
          data-margin-row={row.key}
          className="relative grid grid-cols-[minmax(0,1fr)_230px] items-start gap-[18px]"
        >
          <div className="min-w-0">{row.card}</div>
          <MarginCell tiles={row.tiles} dropId={row.card ? row.dropId : undefined} />
          {row.card && row.tiles.length > 0 && (
            <span
              aria-hidden
              data-tether
              className="pointer-events-none absolute left-[calc(100%-248px)] top-[34px] w-4 border-t-[1.5px] border-dashed border-primary/50"
            />
          )}
        </div>
      ))}
      </div>
    </div>
  );
}
