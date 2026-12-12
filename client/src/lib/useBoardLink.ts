import { useEffect, useState } from 'react';
import { getBoardLink, type DrawingBoardLink } from '@/api/board';
import { useEntitlements } from '@/context/EntitlementsContext';

/**
 * The viewer's own board link, read once per mount from the link-only read (FS-KP5R3 R75, G31),
 * never the whole board: the plan page and the plan drawing page learn which drawing is the
 * viewer's clipped copy from it. Null while pending, when unlinked, and when the read fails: a
 * failed read shows no clip and never an error.
 *
 * Only a role with `drawing_board_sync` has an account board to link (FS-Y3QMN R36): without it,
 * and until the role is known (fail closed), there is no read and the link is null.
 */
export function useBoardLink(): DrawingBoardLink | null {
  const { loaded, can } = useEntitlements();
  const synced = loaded && can('drawing_board_sync');
  const [link, setLink] = useState<DrawingBoardLink | null>(null);
  useEffect(() => {
    if (!synced) {
      setLink(null);
      return;
    }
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
  }, [synced]);
  return link;
}

/** The item id of the viewer's clipped copy in plan `planId`, or null when it isn't in this plan. */
export function clippedItemIn(link: DrawingBoardLink | null, planId: string): string | null {
  return link && link.planId === planId ? link.itemId : null;
}
