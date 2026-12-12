import { saveBoard } from '@/api/board'
import { ApiError, errorCode, type Problem } from '@/api/client'
import { drawingDocument, parseDrawing, serializeDrawing } from './document/drawingDocument'
import type { Drawing } from './model/shape'
import { MAX_SAVE_BYTES } from './useDrawingAutosave'

/**
 * The guest's board (FS-Y3QMN R36, charter D10): kept in this browser only, one per browser,
 * never sent to the server while the role lacks `drawing_board_sync`. A claim uploads it once and
 * then clears it (R39). Stored as the v3 drawing document a server save would send.
 */
export const GUEST_BOARD_KEY = 'fireplace:guest-board'

/**
 * The stored board's shapes. Nothing stored, a value that isn't a readable drawing, or storage
 * the browser won't open all read as the empty board. Never throws.
 */
export function loadGuestBoard(): Drawing {
  let raw: string | null
  try {
    raw = window.localStorage.getItem(GUEST_BOARD_KEY)
  } catch {
    return []
  }
  const parsed = parseDrawing(raw)
  return parsed.kind === 'ok' ? parsed.shapes : []
}

/**
 * Stores `shapes` as the board. Throws when the browser refuses the write (storage full or off),
 * and refuses a board the claim couldn't upload: one whose save body (`{document, version}`, the
 * shape the claim sends) is over the server's 2 MiB cap throws `DRAWING_TOO_LARGE`, as the server
 * would, and the stored board is left as it was.
 */
export function saveGuestBoard(shapes: Drawing): void {
  const body = JSON.stringify({ document: drawingDocument(shapes), version: 0 })
  if (new TextEncoder().encode(body).length > MAX_SAVE_BYTES) {
    throw new ApiError({ code: 'DRAWING_TOO_LARGE' } as Problem, 413)
  }
  window.localStorage.setItem(GUEST_BOARD_KEY, serializeDrawing(shapes))
}

/** Removes the stored board. Never throws. */
export function clearGuestBoard(): void {
  try {
    window.localStorage.removeItem(GUEST_BOARD_KEY)
  } catch {
    // Storage the browser won't open holds no board.
  }
}

/**
 * The account a claim queued this browser's board for, until it is uploaded or settled (R39).
 * Keyed by account so a plain sign-in in this browser never uploads the board (R40).
 */
const CLAIMED_BY_KEY = 'fireplace:guest-board-claimed-by'

/**
 * After a claim (R39, charter D10): queues this browser's board for `userId`, the claimed
 * account, and uploads it at once. Never throws: a failed upload stays queued for
 * `uploadClaimedGuestBoard`.
 */
export async function claimGuestBoard(userId: string): Promise<void> {
  if (loadGuestBoard().length === 0) return
  try {
    window.localStorage.setItem(CLAIMED_BY_KEY, userId)
  } catch {
    // Storage the browser won't write: the upload below is the only try.
  }
  await upload()
}

/**
 * The retry (R39): uploads the board a claim queued for `userId` and couldn't upload then.
 * Anything else, a board no claim queued or one queued for another account, is left as it is.
 * Never throws.
 */
export async function uploadClaimedGuestBoard(userId: string): Promise<void> {
  let claimedBy: string | null
  try {
    claimedBy = window.localStorage.getItem(CLAIMED_BY_KEY)
  } catch {
    return
  }
  if (claimedBy === userId) await upload()
}

/**
 * Saves the board as the account's first (version 0), then clears it. Settled, and never tried
 * again, once it is saved, empty, or refused by a version conflict: the account already has a
 * board, which the local copy must not overwrite, so the copy stays in this browser. Any other
 * failure stays queued.
 */
async function upload(): Promise<void> {
  const shapes = loadGuestBoard()
  if (shapes.length > 0) {
    try {
      await saveBoard({ document: drawingDocument(shapes), version: 0 })
      clearGuestBoard()
    } catch (err) {
      if (errorCode(err) !== 'VERSION_CONFLICT') return
    }
  }
  try {
    window.localStorage.removeItem(CLAIMED_BY_KEY)
  } catch {
    // Storage the browser won't open holds no queue.
  }
}
