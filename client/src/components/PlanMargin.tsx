'use client';

import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { DragOverlay, useDndContext, useDroppable } from '@dnd-kit/core';
import { cn } from '@/lib/utils';
import { InfoTooltip } from '@/components/InfoTooltip';
import { usePrefersReducedMotion } from '@/components/landing/motion/useMediaQuery';
import {
  isDrawingTile,
  marginLandingOf,
  marginRowDroppable,
  type MarginLanding,
} from '@/lib/marginCollision';

/**
 * The item area's width, in px, at which the margin reading starts (FS-KP5R3 R67, G26). Under
 * it the margin folds into the card grid (R72). The area's own width, never the viewport's.
 */
export const MARGIN_MIN_WIDTH = 900;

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
  /** The row's item, or null for the lead row. */
  head: string | null;
  /** The milestone or note card, or null for the lead row's empty plan cell. */
  card: ReactNode | null;
  /** The drawing tiles beside it, in plan order, and their ids. */
  tiles: ReactNode[];
  tileIds: string[];
  /** Where a drawing dropped here goes, in words: "beside ‹card›" (G25, `besidePhrase`). */
  beside: string;
}

/** What a drawing being dragged in the margin reading is over, or nulls for any other drag. */
interface MarginDrag {
  /** The drawing being dragged. */
  tile: string | null;
  /** Where it would land now (R211). */
  landing: MarginLanding | null;
  /** The height of the slot opened for it: the tile's own. */
  slotHeight: number;
}

function useMarginDrag(): MarginDrag & { dragging: boolean } {
  const { active, activeNodeRect, collisions } = useDndContext();
  const tile = active && isDrawingTile(active.id, active.data) ? String(active.id) : null;
  return {
    dragging: !!active,
    tile,
    landing: tile ? marginLandingOf(collisions) : null,
    slotHeight: activeNodeRect?.height ?? 0,
  };
}

/**
 * The open slot (R212): a dashed outline a tile's height where the drawing will land. It opens
 * from nothing, so the tiles below it slide down; under reduced motion it just appears (R214).
 */
function OpenSlot({ height }: { height: number }) {
  return (
    <div data-margin-slot aria-hidden className="grid animate-foldIn motion-reduce:animate-none">
      <div className="min-h-0 overflow-hidden">
        <div
          style={{ height }}
          className="rounded-tile border-[1.5px] border-dashed border-primary/60 bg-primary/5"
        />
      </div>
    </div>
  );
}

/**
 * One row of the notebook page: its card and its margin, together one drop target for a drawing
 * (R210). Lit while it is the target, with the slot open where the drawing would land, unless
 * that is the drawing's own place: the faded original marks that (R212).
 */
function MarginRow({ row, drag }: { row: MarginRowView; drag: MarginDrag }) {
  const target = marginRowDroppable({ key: row.key, head: row.head, tiles: row.tileIds });
  // Measured once, at the drag's start: a slot that grows this row must not move the targets.
  const noResize = { disabled: true };
  const whole = useDroppable({ id: target.id, data: target.data, resizeObserverConfig: noResize });
  const cell = useDroppable({ id: target.cellId, data: target.cellData, resizeObserverConfig: noResize });

  const lit = drag.landing?.row === target.id;
  const others = row.tileIds.filter((id) => id !== drag.tile);
  const home = drag.tile !== null && row.tileIds.indexOf(drag.tile) === drag.landing?.slot;
  const tiles = [...row.tiles];
  if (lit && !home) {
    const before = others[drag.landing!.slot];
    const at = before === undefined ? tiles.length : row.tileIds.indexOf(before);
    tiles.splice(at, 0, <OpenSlot key="open-slot" height={drag.slotHeight} />);
  }

  return (
    <div
      ref={whole.setNodeRef}
      data-margin-row={row.key}
      data-drop-target={lit || undefined}
      className="relative grid grid-cols-[minmax(0,1fr)_230px] items-start gap-[18px]"
    >
      <div
        className={cn(
          'min-w-0 rounded-xl transition-shadow duration-300',
          lit && 'ring-1 ring-primary/40'
        )}
      >
        {row.card}
      </div>
      <div
        ref={cell.setNodeRef}
        data-margin-cell
        className={cn(
          'grid min-h-full content-start gap-3 self-stretch border-l-[1.5px] border-dashed border-input pl-3.5',
          'transition-colors duration-300',
          lit && 'border-primary bg-primary/5'
        )}
      >
        {tiles}
      </div>
      {row.card && row.tiles.length > 0 && (
        <span
          aria-hidden
          data-tether
          className="pointer-events-none absolute left-[calc(100%-248px)] top-[34px] w-4 border-t-[1.5px] border-dashed border-primary/50"
        />
      )}
    </div>
  );
}

/**
 * The copy of the tile that rides under the pointer (R212), captioned with where it would land.
 * Mounted only for a drawing's drag, and kept through its drop for the settle: a card's drag never
 * has an overlay, so its feel is unchanged. Under reduced motion the drop doesn't settle (R214).
 */
function MarginDragOverlay({
  drag,
  dragging,
  rows,
  copyOf,
}: {
  drag: MarginDrag;
  dragging: boolean;
  rows: MarginRowView[];
  copyOf: (id: string) => ReactNode;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const [settling, setSettling] = useState(false);
  useEffect(() => {
    if (dragging) setSettling(drag.tile !== null);
  }, [dragging, drag.tile]);
  if (drag.tile === null && (dragging || !settling)) return null;

  const caption = drag.landing ? rows.find((r) => r.head === drag.landing!.head)?.beside : null;
  return (
    <DragOverlay dropAnimation={reducedMotion ? null : undefined} zIndex={50}>
      {drag.tile !== null && (
        <div aria-hidden data-drag-overlay className="cursor-grabbing">
          <div className="rounded-tile shadow-lg">{copyOf(drag.tile)}</div>
          {caption && (
            <div className="mt-2 inline-flex max-w-full rounded-full bg-secondary px-2.5 py-0.5 text-xs text-secondary-foreground shadow-sm">
              <span className="truncate">{caption}</span>
            </div>
          )}
        </div>
      )}
    </DragOverlay>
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
 * carries the plan's way to the board. The rows come in already made; what a drawing's drag
 * shows (the lit row, the open slot, the overlay) is drawn here (R212).
 */
export function PlanMargin({
  rows,
  copyOf,
}: {
  rows: MarginRowView[];
  /** A copy of a drawing's tile, for the overlay that rides under the pointer. */
  copyOf: (id: string) => ReactNode;
}) {
  const { dragging, ...drag } = useMarginDrag();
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
          <MarginRow key={row.key} row={row} drag={drag} />
        ))}
      </div>
      <MarginDragOverlay drag={drag} dragging={dragging} rows={rows} copyOf={copyOf} />
    </div>
  );
}
