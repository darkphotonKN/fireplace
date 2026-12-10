import { createBoardCopy, updateBoardCopy, type BoardCopy, type DrawingBoardLink } from '@/api/board'
import { errorCode, type ApiError } from '@/api/client'
import type { Drawing } from './model/shape'
import { makeThumbnail } from './thumbnail'
import type { FlushResult } from './useDrawingAutosave'

/**
 * Save to plan (FS-KP5R3 R27–R33): the board, as stored, copied into a plan as a new drawing, or
 * written over the linked copy. Framework free: the dialog runs it, the board page hosts it.
 */

/** What the user chose: a new copy into a plan, named; or the linked copy's update (never renamed, G3). */
export type SaveChoice = { kind: 'new'; planId: string; title: string } | { kind: 'update'; link: DrawingBoardLink }

/** The board the save copies. */
export interface SaveToPlanHost {
  /** Finishes any pending autosave (R27), resolving to the version it left stored: the one a copy names. */
  flush: () => Promise<FlushResult>
  /** The board's shapes, read after the flush, for the thumbnail (R28). */
  shapes: () => Drawing
  /** Reloads the stored board after a copy was refused as stale (R27). Resolves to whether it loaded. */
  reload: () => Promise<boolean>
}

export type SaveOutcome =
  /** Done: the copy and the board's new link (R32). */
  | { kind: 'saved'; copy: BoardCopy }
  /** The update was refused and nothing written (R31). A new copy may be saved instead. */
  | { kind: 'refused'; code: 'DRAWING_COPY_CHANGED' | 'DRAWING_COPY_GONE' }
  /** The board changed in another tab, and nothing was copied (R27). `reloaded`: whether it is reloaded now. */
  | { kind: 'stale'; reloaded: boolean }
  /**
   * R33: the copy stands in the plan, and the board's link is unchanged. `itemId` null only when the
   * problem named no copy for a new one: its spot isn't known.
   */
  | { kind: 'unlinked'; mode: SaveChoice['kind']; planId: string; itemId: string | null }
  /** Nothing was written. */
  | { kind: 'not_saved'; reason: NotSavedReason }

/**
 * `board`: the board itself isn't stored (the flush failed, or it is too large to autosave);
 * `too_large`: over the 2 MiB cap; `not_found`: the plan is gone or out of reach; `unavailable`:
 * plan-service was down; `failed`: anything else, a thumbnail that couldn't be made included.
 */
export type NotSavedReason = 'board' | 'too_large' | 'not_found' | 'unavailable' | 'failed'

/**
 * Saves the board into a plan. The outcome is read from the answer's code alone (ADR-0004, D21):
 * `DRAWING_COPY_UNLINKED` is R33's partial save, and its problem's `copy` names the copy that
 * stands; a plain `SERVICE_UNAVAILABLE` means nothing was written. The plan is never read again.
 */
export async function saveToPlan(choice: SaveChoice, host: SaveToPlanHost): Promise<SaveOutcome> {
  const flushed = await host.flush()
  if (flushed.kind !== 'saved') return { kind: 'not_saved', reason: 'board' }

  let thumbnail: string
  try {
    thumbnail = (await makeThumbnail(host.shapes())).base64
  } catch {
    return { kind: 'not_saved', reason: 'failed' }
  }

  const boardVersion = flushed.version
  try {
    const copy =
      choice.kind === 'new'
        ? await createBoardCopy({ planId: choice.planId, title: choice.title.trim(), boardVersion, thumbnail })
        : await updateBoardCopy({ boardVersion, thumbnail })
    return { kind: 'saved', copy }
  } catch (err) {
    const code = errorCode(err)
    switch (code) {
      case 'DRAWING_COPY_CHANGED':
      case 'DRAWING_COPY_GONE':
        return { kind: 'refused', code }
      case 'VERSION_CONFLICT':
        return { kind: 'stale', reloaded: await host.reload() }
      case 'DRAWING_COPY_UNLINKED':
        return unlinked(choice, err as ApiError)
      case 'SERVICE_UNAVAILABLE':
        return { kind: 'not_saved', reason: 'unavailable' }
      case 'DRAWING_TOO_LARGE':
        return { kind: 'not_saved', reason: 'too_large' }
      case 'NOT_FOUND':
        return { kind: 'not_saved', reason: 'not_found' }
      default:
        return { kind: 'not_saved', reason: 'failed' }
    }
  }
}

/**
 * R33's copy, as the problem names it. Without `copy` (it should always be there), the copy is
 * placed no further than is known: the chosen plan for a new one, the linked copy for an update.
 */
function unlinked(choice: SaveChoice, err: ApiError): SaveOutcome {
  const named = err.problem?.copy
  if (named) return { kind: 'unlinked', mode: choice.kind, planId: named.planId, itemId: named.itemId }
  return choice.kind === 'new'
    ? { kind: 'unlinked', mode: 'new', planId: choice.planId, itemId: null }
    : { kind: 'unlinked', mode: 'update', planId: choice.link.planId, itemId: choice.link.itemId }
}
