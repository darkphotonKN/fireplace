import { api, apiErrorFrom } from "./client";
import type { components } from "./generated/schema";

/**
 * A plan's shared scratchpad (FS-7VZMC R19–R26, §API surface), through the
 * generated client. One text per plan, the same for its owner and every
 * member; a read with nothing saved yet answers `""` at version 0.
 *
 * THROWS an `ApiError`. Callers switch on its `code` (ADR-0004):
 * `VERSION_CONFLICT` (the save started from a version that is no longer
 * current; nothing was written), `NOT_FOUND` (the plan can't be reached),
 * `VALIDATION_FAILED` (over 10,000 code points).
 */
export type Scratchpad = components["schemas"]["ScratchpadResp"];
export type ScratchpadSave = components["schemas"]["ScratchpadReq"];

const path = (planId: string) => ({ params: { path: { id: planId } } });

/** The plan's scratchpad, or the empty one (R20). A read never writes. */
export const getScratchpad = async (planId: string): Promise<Scratchpad> => {
  const { data, error, response } = await api.GET("/api/plans/{id}/scratchpad", path(planId));
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/** Saves the whole text from the version the edit started from (R22). */
export const saveScratchpad = async (
  planId: string,
  save: ScratchpadSave,
): Promise<Scratchpad> => {
  const { data, error, response } = await api.PUT("/api/plans/{id}/scratchpad", {
    ...path(planId),
    body: save,
  });
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};
