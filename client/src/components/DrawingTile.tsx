'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Paperclip, PenLine } from 'lucide-react';
import { getPlanDrawingThumbnail } from '@/api/drawings';
import { MATCH_WASH } from '@/lib/itemSearch';
import { fullDateTime, relativeTime } from '@/lib/relativeTime';
import { cn } from '@/lib/utils';
import type { DragBinding } from '@/components/SortableItem';

/** A drawing's own page (FS-KP5R3 R51): where its tile and its row open. */
export const drawingPageHref = (planId: string, itemId: string) => `/plan/${planId}/d/${itemId}`;

/** The DOM id of a drawing's tile or row, the target of `/plan/<planId>#drawing-<itemId>` (G32). */
export const drawingSpotId = (itemId: string) => `drawing-${itemId}`;

/**
 * What a drawing's tile and row read of its item. `updatedAt` is its edited time (G18): the wire
 * carries it on every item, the client's item type doesn't name it.
 */
export interface DrawingItem {
  id: string;
  description: string;
  updatedAt?: string;
}

/** The words the viewer's own clipped copy wears (R68, R71, G31). */
export const FROM_YOUR_BOARD = 'from your board';

/**
 * The thumbnails read this session, by drawing and edited time: a tile that remounts (a page
 * flipped back, the margin folding at a resize) reuses its image rather than reading it again, so
 * a page reads each drawing's thumbnail once (R59). A changed drawing has a new edited time and
 * is read again; a failed read is forgotten, so the next mount tries again.
 */
const thumbnails = new Map<string, Promise<Blob>>();

function readThumbnail(planId: string, itemId: string, version: string | undefined): Promise<Blob> {
  const key = `${planId}/${itemId}@${version ?? ''}`;
  let read = thumbnails.get(key);
  if (!read) {
    for (const old of thumbnails.keys()) if (old.startsWith(`${planId}/${itemId}@`)) thumbnails.delete(old);
    read = getPlanDrawingThumbnail(planId, itemId);
    read.catch(() => thumbnails.delete(key));
    thumbnails.set(key, read);
  }
  return read;
}

/** Forgets every thumbnail read, for tests that count reads. */
export function forgetThumbnails() {
  thumbnails.clear();
}

/**
 * The drawing's stored preview as an object URL, or `failed` (R41, R59), revoked when the tile
 * goes. Never the document.
 */
function useThumbnail(planId: string, itemId: string, version: string | undefined) {
  const [state, setState] = useState<{ url: string | null; failed: boolean }>({ url: null, failed: false });
  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    setState({ url: null, failed: false });
    readThumbnail(planId, itemId, version).then(
      (blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setState({ url, failed: false });
      },
      () => {
        if (!cancelled) setState({ url: null, failed: true });
      }
    );
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [planId, itemId, version]);
  return state;
}

export interface DrawingTileProps {
  planId: string;
  item: DrawingItem;
  /** The viewer's own clipped copy: the paper clip and "from your board" (G31). */
  clipped: boolean;
  /** The Drawings filter's "beside ‹neighbour›" (R70). */
  caption?: string | null;
  /** The margin's alternating lean, under a degree (R68). */
  tilt?: 'left' | 'right' | null;
  /** The title, or its rename input while renaming. */
  title: ReactNode;
  /** The grip, when it has somewhere to go. */
  handle?: ReactNode;
  /** The item's menu (R58). */
  actions: ReactNode;
  /** Search matched it (FS-MKX8V R11, G30). */
  matched?: boolean;
  /** Just arrived at by `#drawing-<id>` (G32): a brief highlight. */
  highlighted?: boolean;
  /** Fades in where it landed, as a new card does. */
  arriving?: boolean;
  bind?: DragBinding['bind'];
  /**
   * The copy a drag's overlay carries (FS-KP5R3 R212): no link, and not the drawing's spot, so
   * `#drawing-<id>` and every query for the tile still find the original.
   */
  copy?: boolean;
}

/**
 * A drawing in a plan's grid (FS-KP5R3 R68): its thumbnail, title and edited time, in the margin
 * or, folded, among the cards. The whole tile is a real link to its page, under its menu and grip.
 */
export function DrawingTile({
  planId,
  item,
  clipped,
  caption,
  tilt,
  title,
  handle,
  actions,
  matched,
  highlighted,
  arriving,
  bind,
  copy = false,
}: DrawingTileProps) {
  const thumbnail = useThumbnail(planId, item.id, item.updatedAt);
  return (
    <div
      {...bind}
      id={copy ? undefined : drawingSpotId(item.id)}
      data-drawing-tile={copy ? undefined : item.id}
      data-drawing-copy={copy ? item.id : undefined}
      data-clipped={clipped || undefined}
      data-highlighted={highlighted || undefined}
      data-actions-anchor
      className={cn(
        'group/card relative rounded-tile border border-transparent bg-foreground/[0.04] p-2 pb-2.5 shadow-tile',
        // Under reduced motion a highlight is a steady ring, never a fade (FS-KP5R3 R214).
        'transition-[border-color,box-shadow] duration-300 motion-reduce:transition-none hover:border-primary/35 dark:border-border',
        tilt === 'left' && '-rotate-[0.6deg]',
        tilt === 'right' && 'rotate-[0.5deg]',
        highlighted && 'ring-2 ring-primary/60',
        arriving && 'animate-fadeIn'
      )}
    >
      {!copy && (
        <Link
          href={drawingPageHref(planId, item.id)}
          aria-label={`Open drawing: ${item.description}`}
          className="absolute inset-0 rounded-tile outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        />
      )}
      {clipped && (
        <Paperclip
          aria-hidden
          data-clip
          className="absolute -top-2 left-5 z-10 h-5 w-5 text-primary"
        />
      )}
      {/* The grip and the menu ride on the thumbnail's corner, so the narrow
          margin gives the title its whole width. Each shows on the tile's
          hover, as a card's do. */}
      <span className="absolute right-3 top-3 z-10 flex items-center rounded-full transition-colors group-hover/card:bg-card/90 focus-within:bg-card/90 [@media(hover:none)]:bg-card/90">
        {handle}
        {actions}
      </span>
      <span
        data-thumbnail={thumbnail.url ? 'shown' : thumbnail.failed ? 'failed' : 'pending'}
        className="block aspect-[16/10] overflow-hidden rounded-[calc(var(--fp-radius-tile)-6px)] bg-muted"
      >
        {thumbnail.url && (
          // A blob URL the tile made itself: next/image has nothing to optimise.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbnail.url} alt="" className="block h-full w-full object-contain" />
        )}
      </span>
      <div className={cn('flex items-start gap-1.5 rounded-md px-1 pt-2', matched && cn(MATCH_WASH, '-mx-0.5 px-1.5'))}>
        <PenLine aria-hidden strokeWidth={1.75} className="mt-[3px] h-3.5 w-3.5 shrink-0 text-foreground/50" />
        <span className="min-w-0 flex-1 break-words text-sm font-semibold leading-5">{title}</span>
      </div>
      {item.updatedAt && (
        <div className="px-1 pt-0.5 text-xs text-muted-foreground">
          Edited{' '}
          <time dateTime={item.updatedAt} title={fullDateTime(item.updatedAt)}>
            {relativeTime(item.updatedAt)}
          </time>
        </div>
      )}
      {caption && <div className="px-1 pt-0.5 text-xs text-muted-foreground">{caption}</div>}
      {clipped && <div className="px-1 pt-0.5 text-xs text-muted-foreground">{FROM_YOUR_BOARD}</div>}
    </div>
  );
}

/**
 * A drawing's row in the list reading (R70, R71): the drawing icon and its muted title, a link to
 * its page, then what trails it. No thumbnail, so nothing is fetched.
 */
export function DrawingRowText({
  planId,
  item,
  trail,
}: {
  planId: string;
  item: DrawingItem;
  trail: readonly string[];
}) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <PenLine aria-hidden strokeWidth={1.75} className="h-4 w-4 shrink-0 text-foreground/50" />
      <Link
        href={drawingPageHref(planId, item.id)}
        data-drawing-row={item.id}
        onClick={(e) => e.stopPropagation()}
        className="min-w-0 break-words text-base text-muted-foreground transition-colors hover:text-foreground"
      >
        {item.description}
      </Link>
      {trail.length > 0 && (
        <span className="shrink-0 text-sm text-muted-foreground">{trail.join(' · ')}</span>
      )}
    </span>
  );
}
