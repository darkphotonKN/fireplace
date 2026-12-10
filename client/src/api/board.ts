import { api, apiErrorFrom } from "./client";
import type { components } from "./generated/schema";
import { markTouchedToday } from "@/lib/touchedToday";

/**
 * The account's Drawing board (FS-KP5R3 R15–R17, §API surface), through the
 * generated client. One board per account, the user is the token's; a read
 * with nothing stored answers no document at version 0 and no link (G9).
 *
 * THROWS an `ApiError`. Callers switch on its `code` (ADR-0004):
 * `VERSION_CONFLICT` (the save started from a version that is no longer
 * current; nothing was written), `DRAWING_TOO_LARGE` (the body is over 2 MiB),
 * `SERVICE_UNAVAILABLE`.
 */
export type DrawingBoard = components["schemas"]["DrawingBoardResp"];
export type DrawingBoardSave = components["schemas"]["DrawingBoardReq"];
export type DrawingBoardLink = components["schemas"]["DrawingBoardLink"];
export type NewBoardCopy = components["schemas"]["CreateBoardCopyReq"];
export type BoardCopyUpdate = components["schemas"]["UpdateBoardCopyReq"];
export type BoardCopy = components["schemas"]["BoardCopyResp"];

const PATH = "/api/board";

/** The board, or the empty one (R15). A read never writes. */
export const getBoard = async (): Promise<DrawingBoard> => {
  const { data, error, response } = await api.GET(PATH);
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/**
 * The board's link alone, or `null` when the board is unlinked or there is
 * none (R75). Never the document: the plan page and the plan drawing page use
 * this, not `getBoard` (G31). A read never writes.
 */
export const getBoardLink = async (): Promise<DrawingBoardLink | null> => {
  const { data, error, response } = await api.GET(`${PATH}/link`);
  if (error) throw apiErrorFrom(error, response.status);
  return data!.link ?? null;
};

/** Saves the whole document from the version the edit started from (R16, R12). */
export const saveBoard = async (save: DrawingBoardSave): Promise<DrawingBoard> => {
  const { data, error, response } = await api.PUT(PATH, { body: save });
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/** New board: removes the document and the link; the next save starts from 0 (R17). */
export const deleteBoard = async (): Promise<void> => {
  const { error, response } = await api.DELETE(PATH);
  if (error) throw apiErrorFrom(error, response.status);
};

/**
 * R33's partial save: the copy was created or written in its plan, and only the board's link
 * wasn't. An item was written, so it counts as touching a plan today (FS-KSJFR R11 rules over
 * R14; FS-KP5R3 R33). Every other failure wrote nothing and doesn't touch.
 */
function touchIfCopyStands(error: { code?: string }) {
  if (error.code === "DRAWING_COPY_UNLINKED") markTouchedToday();
}

/**
 * Copies the stored board, at `boardVersion`, into a plan as a new drawing item, and moves the
 * board's link to it (R27, R28). It creates a plan item, so it counts as touching a plan today
 * (FS-KSJFR R11, R12).
 *
 * Its own codes: `NOT_FOUND` (no relation to the plan, or no plan), `VALIDATION_FAILED` (the
 * title, the thumbnail). `SERVICE_UNAVAILABLE` means plan-service wasn't reached: nothing was
 * written. `DRAWING_COPY_UNLINKED` is R33's partial save: the copy stands, the link didn't move,
 * and the problem's `copy` names the copy (`{planId, itemId}`). It touches today too.
 */
export const createBoardCopy = async (copy: NewBoardCopy): Promise<BoardCopy> => {
  const { data, error, response } = await api.POST(`${PATH}/copies`, { body: copy });
  if (error) {
    touchIfCopyStands(error);
    throw apiErrorFrom(error, response.status);
  }
  markTouchedToday();
  return data!;
};

/**
 * Rewrites the linked copy's document and thumbnail from the stored board at `boardVersion`,
 * keeping its title, and advances the link (R29, R30). Counts as touching a plan today.
 *
 * Refused, writing nothing (R31): `DRAWING_COPY_CHANGED` (edited in its plan since),
 * `DRAWING_COPY_GONE` (deleted, archived, its plan gone or out of reach, or no link). Never
 * retried. `SERVICE_UNAVAILABLE`: nothing was written. `DRAWING_COPY_UNLINKED` is R33's partial
 * save: the copy was written, the link wasn't advanced, and the problem's `copy` names the copy
 * written. It touches today too.
 */
export const updateBoardCopy = async (update: BoardCopyUpdate): Promise<BoardCopy> => {
  const { data, error, response } = await api.PUT(`${PATH}/copy`, { body: update });
  if (error) {
    touchIfCopyStands(error);
    throw apiErrorFrom(error, response.status);
  }
  markTouchedToday();
  return data!;
};
