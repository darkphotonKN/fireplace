import { api, apiErrorFrom } from "./client";
import type { components } from "./generated/schema";
import { markTouchedToday } from "@/lib/touchedToday";
import { notifyPlansChanged } from "@/lib/plansChanged";

/**
 * The plans surface through the generated client (FS-0004, I-0016).
 *
 * SHAPE CHANGE from the hand-written versions in services/api.ts: responses are
 * bare resources. `getPlan` returns the plan itself, not
 * `{statusCode, message, result}`. Callers read `plan.name`, not
 * `response.result.name`.
 *
 * Date keys are camelCase (`createdAt`, `updatedAt`). PlanResp published them
 * snake_case; nothing in this client read them, so the rename is invisible here.
 *
 * TOUCHED TODAY (FS-KSJFR R12): every mutating function below records the
 * touched-today stamp once its call has resolved successfully. It lives here
 * rather than in the callers because this is the one seam every mutation
 * already crosses — add a mutation to this file, add the line. A read never
 * gets one (R13), and a rejected call never reaches it (R14).
 *
 * PLANS CHANGED: create, update and delete also announce the change, so the
 * shell's plan list (which outlives every page) refetches. Same seam, same
 * reason: a page can't forget to tell it.
 */
export type Plan = components["schemas"]["PlanResp"];
export type CreatePlanRequest = components["schemas"]["CreatePlanReq"];
export type UpdatePlanRequest = components["schemas"]["UpdatePlanReq"];
export type SearchResult = components["schemas"]["SearchResult"];

export const listPlans = async (): Promise<Plan[]> => {
  const { data, error, response } = await api.GET("/api/plans");
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

export const getPlan = async (id: string): Promise<Plan> => {
  const { data, error, response } = await api.GET("/api/plans/{id}", {
    params: { path: { id } },
  });
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

export const createPlan = async (plan: CreatePlanRequest): Promise<Plan> => {
  const { data, error, response } = await api.POST("/api/plans", { body: plan });
  if (error) throw apiErrorFrom(error, response.status);
  markTouchedToday();
  notifyPlansChanged();
  return data!;
};

export const updatePlan = async (
  id: string,
  updates: UpdatePlanRequest,
): Promise<Plan> => {
  const { data, error, response } = await api.PATCH("/api/plans/{id}", {
    params: { path: { id } },
    body: updates,
  });
  if (error) throw apiErrorFrom(error, response.status);
  markTouchedToday();
  notifyPlansChanged();
  return data!;
};

export const deletePlan = async (id: string): Promise<void> => {
  const { error, response } = await api.DELETE("/api/plans/{id}", {
    params: { path: { id } },
  });
  if (error) throw apiErrorFrom(error, response.status);
  markTouchedToday();
  notifyPlansChanged();
};

export const listSharedPlans = async (
  limit = 20,
  offset = 0,
): Promise<Plan[]> => {
  const { data, error, response } = await api.GET("/api/plans/shared", {
    params: { query: { limit, offset } },
  });
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/**
 * Searches the caller's plans.
 *
 * The response carries no total count, so "last page" is detected by the
 * returned array being shorter than `limit` — unchanged from the legacy
 * behaviour, and the reason limit/offset are still exposed rather than hidden
 * behind a page abstraction.
 */
export const searchPlans = async (
  term: string,
  limit = 20,
  offset = 0,
): Promise<SearchResult[]> => {
  const { data, error, response } = await api.GET("/api/plans/search", {
    params: { query: { term, limit, offset } },
  });
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/**
 * The people on a plan (FS-12ZMF R15–R19): the owner first, then members in
 * the order they were added. Listing is open to the owner and to members;
 * adding and removing are the owner's alone (403 for a member).
 */
export type PlanMember = components["schemas"]["PlanMemberResp"];

export const listPlanMembers = async (planId: string): Promise<PlanMember[]> => {
  const { data, error, response } = await api.GET("/api/plans/{id}/members", {
    params: { path: { id: planId } },
  });
  if (error) throw apiErrorFrom(error, response.status);
  // The contract marks the array nullable. A plan always has its owner, but
  // an empty list is the honest reading of a null.
  return data ?? [];
};

/**
 * Re-adding someone already on the plan answers 201 with their existing
 * entry, so every success reads the same. Refusals carry
 * `NO_ACCOUNT_FOR_EMAIL` or `MEMBER_IS_OWNER` (400), or 422 for a malformed
 * email.
 */
export const addPlanMember = async (
  planId: string,
  email: string,
): Promise<PlanMember> => {
  const { data, error, response } = await api.POST("/api/plans/{id}/members", {
    params: { path: { id: planId } },
    body: { email },
  });
  if (error) throw apiErrorFrom(error, response.status);
  markTouchedToday();
  return data!;
};

export const removePlanMember = async (
  planId: string,
  userId: string,
): Promise<void> => {
  const { error, response } = await api.DELETE(
    "/api/plans/{id}/members/{userId}",
    { params: { path: { id: planId, userId } } },
  );
  if (error) throw apiErrorFrom(error, response.status);
  markTouchedToday();
};
