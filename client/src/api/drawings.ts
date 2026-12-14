import { api, apiErrorFrom } from "./client";
import type { components } from "./generated/schema";
import { markTouchedToday } from "@/lib/touchedToday";

/**
 * A plan's drawings (FS-KP5R3 R47, §API surface), through the generated client.
 * Open to the plan's owner and members.
 *
 * THROWS an `ApiError`. Callers switch on its `code` (ADR-0004): `NOT_FOUND`
 * (no relation, no plan, or the item is missing, archived, not a drawing or
 * another plan's), `VALIDATION_FAILED` (an id that isn't a uuid, or a
 * thumbnail that isn't a WebP or PNG within 100 KiB), `VERSION_CONFLICT` (the
 * save started from a version that is no longer current; nothing was written),
 * `DRAWING_TOO_LARGE` (the body is over 2 MiB), `SERVICE_UNAVAILABLE`.
 */
export type PlanDrawing = components["schemas"]["PlanDrawingResp"];
export type PlanDrawingSave = components["schemas"]["PutPlanDrawingReq"];
export type PlanDrawingSaved = components["schemas"]["PlanDrawingSavedResp"];
export type NewPlanDrawing = components["schemas"]["CreatePlanDrawingReq"];
export type PlanDrawingCreated = components["schemas"]["PlanDrawingCreatedResp"];

const PATH = "/api/plans/{id}/drawings/{itemId}";

/**
 * Makes a drawing in the plan from a title, a document and a thumbnail (R224): the item, placed last
 * in the plan, at version 1. Gated on `drawing_save_to_plan`, so a role without it is refused
 * `FEATURE_NOT_IN_ROLE` before the body is read. Not idempotent: a repeat makes a second drawing,
 * so it is never retried. It creates a plan item, so it counts as touching the plan today
 * (FS-KSJFR R11, R12).
 */
export const createPlanDrawing = async (
  planId: string,
  drawing: NewPlanDrawing,
): Promise<PlanDrawingCreated> => {
  const { data, error, response } = await api.POST("/api/plans/{id}/drawings", {
    params: { path: { id: planId } },
    body: drawing,
  });
  if (error) throw apiErrorFrom(error, response.status);
  markTouchedToday();
  return data!;
};

/** The drawing's document as stored, at its version (R52). A read never writes. */
export const getPlanDrawing = async (planId: string, itemId: string): Promise<PlanDrawing> => {
  const { data, error, response } = await api.GET(PATH, {
    params: { path: { id: planId, itemId } },
  });
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/**
 * Saves the whole document and its thumbnail from the version the edit
 * started from (R12, R49, R50). The document isn't echoed. A stored save counts as
 * touching the plan today (FS-KSJFR R11, R12).
 */
export const savePlanDrawing = async (
  planId: string,
  itemId: string,
  save: PlanDrawingSave,
): Promise<PlanDrawingSaved> => {
  const { data, error, response } = await api.PUT(PATH, {
    params: { path: { id: planId, itemId } },
    body: save,
  });
  if (error) throw apiErrorFrom(error, response.status);
  markTouchedToday();
  return data!;
};

/**
 * The drawing's stored preview, as the image itself (R41, R48, R59): never its document, so a
 * plan page draws no drawing. Read with the browser's HTTP cache, which holds the answer under its
 * `ETag` (`Cache-Control: private, no-cache`) and revalidates with `If-None-Match`, so a revisit of
 * an unchanged drawing is a 304 with no body (G20). A read never writes.
 */
export const getPlanDrawingThumbnail = async (planId: string, itemId: string): Promise<Blob> => {
  const { data, error, response } = await api.GET(`${PATH}/thumbnail`, {
    params: { path: { id: planId, itemId } },
    parseAs: "blob",
  });
  if (error) throw apiErrorFrom(error, response.status);
  return data as Blob;
};
