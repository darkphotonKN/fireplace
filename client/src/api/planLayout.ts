import { api, apiErrorFrom } from "./client";
import type { components } from "./generated/schema";

/**
 * The plan page layout through the generated client (FS-QMRB1 R7, R8): one
 * layout per account, the same on every plan and device. No plan in the path.
 *
 * Ids are plain strings on the wire (R9): the client model normalises unknown
 * or missing ids on read (R14), not this module.
 *
 * The answer and the body are separate types (§API surface): an answered row
 * always carries `side`; a sent row may leave it out.
 */
export type PlanLayout = components["schemas"]["PlanLayout"];
export type PlanLayoutRow = components["schemas"]["PlanLayoutRow"];
export type SetPlanLayoutRequest = components["schemas"]["SetPlanLayoutRequest"];

/**
 * The caller's layout, or the default (R5) when none is stored. A read never
 * writes. THROWS an `ApiError`; callers switch on its `code` (ADR-0004).
 */
export const getPlanLayout = async (): Promise<PlanLayout> => {
  const { data, error, response } = await api.GET("/api/preferences/plan-layout");
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/**
 * Replaces the caller's layout with `layout`, last write wins (R11), and
 * resolves to it as stored: `side` kept on a section with widgets (`right` when
 * omitted) and `right` on every other row (R3, R8). Reset to default is this
 * call with the default layout (R12).
 *
 * THROWS an `ApiError`: `VALIDATION_FAILED` (400 for a broken row rule, 422 for
 * a malformed body) means nothing was written.
 */
export const setPlanLayout = async (layout: SetPlanLayoutRequest): Promise<PlanLayout> => {
  const { data, error, response } = await api.PUT("/api/preferences/plan-layout", {
    body: layout,
  });
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};
