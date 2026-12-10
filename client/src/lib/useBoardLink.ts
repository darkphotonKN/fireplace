import { useEffect, useState } from 'react';
import { getBoardLink, type DrawingBoardLink } from '@/api/board';

/**
 * The viewer's own board link, read once per mount from the link-only read (FS-KP5R3 R75, G31),
 * never the whole board: the plan page and the plan drawing page learn which drawing is the
 * viewer's clipped copy from it. Null while pending, when unlinked, and when the read fails: a
 * failed read shows no clip and never an error.
 */
export function useBoardLink(): DrawingBoardLink | null {
  const [link, setLink] = useState<DrawingBoardLink | null>(null);
  useEffect(() => {
    let cancelled = false;
    getBoardLink().then(
      (read) => {
        if (!cancelled) setLink(read);
      },
      () => {}
    );
    return () => {
      cancelled = true;
    };
  }, []);
  return link;
}

/** The item id of the viewer's clipped copy in plan `planId`, or null when it isn't in this plan. */
export function clippedItemIn(link: DrawingBoardLink | null, planId: string): string | null {
  return link && link.planId === planId ? link.itemId : null;
}
