import { api, apiErrorFrom } from "./client";
import type { components } from "./generated/schema";

/**
 * The insights surface through the generated client (FS-0004, I-0019).
 *
 * SHAPE CHANGE from the hand-written versions in services/api.ts: responses are
 * bare. `getChecklistSuggestion` resolves to the suggestion string itself —
 * no `{statusCode, message, result}` wrapper.
 *
 * `plan_id` stays snake_case here while notes uses camelCase. Both are
 * transcribed as they ship; normalizing is a later feature's job.
 *
 * NOTE: these three endpoints are served in-process by the gateway today and
 * are about to be repointed at insights-service over gRPC. This module is the
 * consumer half of the contract that makes that move observable.
 */
export type VideoSuggestion = components["schemas"]["VideoSuggestionResponse"];
export type DayPlan = components["schemas"]["DayPlanResponse"];
export type DayPlanGroup = components["schemas"]["DayPlanGroupResponse"];
export type DayPlanEntry = components["schemas"]["DayPlanEntryResponse"];
export type DayPlanSettings = components["schemas"]["DayPlanSettingsResponse"];
export type CustomDayPlan = components["schemas"]["CustomDayPlanResponse"];
export type DayPlanCandidate = components["schemas"]["DayPlanCandidateResponse"];
/** How Focus mode presents a day plan (FS-BQ6GA R23): the caller's, for every plan. */
export type FocusStyle = components["schemas"]["FocusStyleResponse"]["focusStyle"];
/** What Order my day did (FS-BQ6GA R10): `kept` left the order as it was. */
export type OrderOutcome = components["schemas"]["OrderCustomDayPlanResponse"]["outcome"];
export type CustomDayPlanOrder = components["schemas"]["OrderCustomDayPlanResponse"];

/** Fallback preserved from services/api.ts: a failed suggestion shows copy
 *  rather than nothing. Masks the error by design — pre-existing behaviour. */
const SUGGESTION_FALLBACK = "Review your current project priorities";

export const getChecklistSuggestion = async (
  planId: string,
): Promise<string> => {
  try {
    const { data, error, response } = await api.GET(
      "/api/insights/checklist-suggestion",
      { params: { query: { plan_id: planId } } },
    );
    if (error) throw apiErrorFrom(error, response.status);
    return data!;
  } catch (err) {
    console.error("Failed to get checklist suggestion:", err);
    return SUGGESTION_FALLBACK;
  }
};

/**
 * The caller's day plan for a plan and a browser-local date (FS-02JBZ R14,
 * R64). A read NEVER generates (ADR-0019, D7): a day nobody has planned comes
 * back as `status: not_planned` with no groups.
 *
 * THROWS an `ApiError` on failure: the section shows a quiet retry (R71),
 * which covers `BRIEF_DATE_OUT_OF_RANGE` (a client clock off by more than a
 * day) and 503. A 404 means the plan is not the caller's to see (R70).
 */
export const getDayPlan = async (
  planId: string,
  date: string,
): Promise<DayPlan> => {
  const { data, error, response } = await api.GET("/api/insights/day-plan", {
    params: { query: { planId, date } },
  });
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/**
 * Plan my day / Plan again (FS-02JBZ R13, R15, R17, R65, R68): draws or
 * redraws the caller's day plan for a plan and date and returns it. The first
 * successful draw of a date is free; when nothing changed since the stored
 * plan was drawn, the stored plan comes back (same `generatedAt`) and nothing
 * is spent.
 *
 * THROWS an `ApiError`. Callers switch on its `code` (ADR-0004):
 * `BRIEF_REFRESH_LIMIT_REACHED` (429) means no redraws are left and the
 * stored plan is unchanged; anything else, 503 included, is worth retrying.
 */
export const planMyDay = async (
  planId: string,
  date: string,
): Promise<DayPlan> => {
  const { data, error, response } = await api.POST("/api/insights/day-plan", {
    body: { planId, date },
  });
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/**
 * The day tick, "done for today" (FS-02JBZ R24–R28, R75): ticks an entry by
 * id and returns it ticked. Never touches the item's `done` (R28).
 *
 * `itemId` is only for a `new_step` entry: the item Add created from it (R25,
 * S5). The server checks it and binds the entry, so the entry comes back as
 * `existing_item` for that item. Omit it for an `existing_item` entry.
 * Idempotent: ticking a ticked entry returns it unchanged.
 *
 * THROWS an `ApiError`. Callers switch on its `code` (ADR-0004):
 * `DAY_PLAN_ENTRY_NOT_TICKABLE` (400) means the entry can't be ticked as it
 * stands (its item archived or deleted, or no valid `itemId`) and the day
 * plan on screen is stale.
 */
export const tickDayPlanEntry = async (
  entryId: string,
  itemId?: string,
): Promise<DayPlanEntry> => {
  const { data, error, response } = await api.PUT(
    "/api/insights/day-plan/entries/{id}/tick",
    {
      params: { path: { id: entryId } },
      body: itemId ? { itemId } : {},
    },
  );
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/**
 * Removes an entry's day tick, and the revision that tick scheduled
 * (FS-02JBZ R29, R46, R75). Unticking an unticked entry succeeds.
 *
 * THROWS an `ApiError` on failure.
 */
export const untickDayPlanEntry = async (entryId: string): Promise<void> => {
  const { error, response } = await api.DELETE(
    "/api/insights/day-plan/entries/{id}/tick",
    { params: { path: { id: entryId } } },
  );
  if (error) throw apiErrorFrom(error, response.status);
};

/**
 * Switches the revision ladder on or off for one item of a plan, for the
 * caller (FS-02JBZ R47, R48, R80). Off cancels the item's open revision; on
 * schedules nothing by itself, the item's next day tick does. Accepted, with
 * no effect, on a project plan.
 *
 * THROWS an `ApiError`: 404 when the item is not in the plan or the plan is
 * not the caller's to see.
 */
export const setItemRevisions = async (
  itemId: string,
  planId: string,
  enabled: boolean,
): Promise<void> => {
  const { error, response } = await api.PUT(
    "/api/insights/day-plan/items/{itemId}/revisions",
    {
      params: { path: { itemId } },
      body: { planId, enabled },
    },
  );
  if (error) throw apiErrorFrom(error, response.status);
};

/**
 * Saves the caller's day plan setting for a plan (FS-02JBZ §Change: Hours a
 * day, R102): `dailyMinutes` is whole minutes, 30–720 in steps of 30, or
 * `null` to go back to the default, a typical day. `null` is sent explicitly:
 * the server refuses an omitted member rather than clearing a saved value
 * (R104). Any save marks the plan asked for this user, `null` included, so the
 * not-planned card never asks again (R94). Saving NEVER plans (R103): the day
 * plan on screen stays, and the value applies on the next Plan my day.
 *
 * THROWS an `ApiError`. Callers switch on its `code` (ADR-0004):
 * `NOT_FOUND` (404) means the plan is not the caller's to see (R70, R106);
 * `VALIDATION_FAILED` (422) means a value off the range or step was sent;
 * anything else, 503 included, is worth retrying.
 */
export const setDayPlanSettings = async (
  planId: string,
  dailyMinutes: number | null,
): Promise<DayPlanSettings> => {
  const { data, error, response } = await api.PUT(
    "/api/insights/day-plan/settings",
    { body: { planId, dailyMinutes } },
  );
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/**
 * Saves the caller's daily reset for a plan (FS-KK5FT R25, R44), shared by
 * the generated and the custom day plan: `enabled` starts both fresh each day
 * at `hour`, a whole local hour 0 (12am) to 12 (12pm); off, a day with nothing
 * stored carries the latest stored day forward. `hour` is kept while off.
 * `keep` (§Change: Keep the same to-dos, R58, R64) keeps the to-dos with the
 * reset on: a new day starts with the last day's, unticked. Always sent,
 * since an absent `keepTodos` stores keep off. Kept, and ignored, while off.
 * Resolves to the caller's whole `DayPlanSettings`, `asked` unchanged. Saving
 * NEVER plans or carries (R26): the setting applies from the next read.
 *
 * THROWS an `ApiError`. Callers switch on its `code` (ADR-0004):
 * `NOT_FOUND` (404) means the plan is not the caller's to see;
 * `VALIDATION_FAILED` (422) means an hour off the range was sent;
 * anything else, 503 included, is worth retrying.
 */
export const setDayPlanReset = async (
  planId: string,
  enabled: boolean,
  hour: number,
  keep: boolean,
): Promise<DayPlanSettings> => {
  const { data, error, response } = await api.PUT(
    "/api/insights/day-plan/reset",
    { body: { planId, enabled, hour, keepTodos: keep } },
  );
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/**
 * The caller's custom day plan for a plan and a browser-local date (FS-QVWTD
 * R14): the entries they added by hand, in position order (the order added,
 * or FireIntelligence's once ordered, FS-BQ6GA R8), or `status: not_planned`
 * with no entries when nothing was added for the date. A read never generates.
 * Entries are `DayPlanEntry`s with no `minutes`; `reason` is empty until an
 * order gives the entry its why. `ordersRemaining` is always present.
 *
 * THROWS an `ApiError` on failure, as `getDayPlan` does:
 * `BRIEF_DATE_OUT_OF_RANGE` (a client clock off by more than a day) and 503
 * are worth a quiet retry; 404 means the plan is not the caller's to see.
 */
export const getCustomDayPlan = async (
  planId: string,
  date: string,
): Promise<CustomDayPlan> => {
  const { data, error, response } = await api.GET(
    "/api/insights/day-plan/custom",
    { params: { query: { planId, date } } },
  );
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/**
 * Adds a pickable item to the caller's custom day plan for the date, creating
 * the plan on the first add, and resolves to the plan (FS-QVWTD R9–R11).
 * Adding an item already in the plan resolves to the plan unchanged.
 *
 * THROWS an `ApiError`. Callers switch on its `code` (ADR-0004):
 * `CUSTOM_DAY_PLAN_FULL` (400) means the plan already holds 20 entries;
 * `DAY_PLAN_ITEM_NOT_PICKABLE` (400) means the item is no longer an open task
 * of the plan; `BRIEF_DATE_OUT_OF_RANGE` (400) and 503 are worth retrying.
 */
export const addCustomDayPlanEntry = async (
  planId: string,
  date: string,
  itemId: string,
): Promise<CustomDayPlan> => {
  const { data, error, response } = await api.POST(
    "/api/insights/day-plan/custom/entries",
    { body: { planId, date, itemId } },
  );
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/**
 * Removes an entry from the caller's custom day plan (FS-QVWTD R12). The day
 * tick on its item stays.
 *
 * THROWS an `ApiError`: `NOT_FOUND` (404) means the entry is already gone,
 * which a caller may treat as removed (S6).
 */
export const removeCustomDayPlanEntry = async (
  entryId: string,
): Promise<void> => {
  const { error, response } = await api.DELETE(
    "/api/insights/day-plan/custom/entries/{id}",
    { params: { path: { id: entryId } } },
  );
  if (error) throw apiErrorFrom(error, response.status);
};

/**
 * Removes an entry from the caller's current FireIntelligence (generated) day
 * plan (FS-9UZD3 R12). A group left with no entries is no longer served, and
 * the day tick on its item stays. A My day entry goes through
 * `removeCustomDayPlanEntry` instead.
 *
 * THROWS an `ApiError`: `NOT_FOUND` (404) means the entry is already gone,
 * such as one a redraw replaced, which a caller may treat as removed (R6).
 */
export const removeDayPlanEntry = async (entryId: string): Promise<void> => {
  const { error, response } = await api.DELETE(
    "/api/insights/day-plan/entries/{id}",
    { params: { path: { id: entryId } } },
  );
  if (error) throw apiErrorFrom(error, response.status);
};

/**
 * Every item of the plan that can be added to a custom day plan, in tree
 * order, each child with its parent's id and text (FS-QVWTD R16, R17). `q`
 * filters on the server, case-insensitively, up to 200 characters; the picker
 * fetches once with none and filters locally (D6).
 *
 * THROWS an `ApiError` on failure: 404 means the plan is not the caller's to
 * see.
 */
export const listDayPlanCandidates = async (
  planId: string,
  q?: string,
): Promise<DayPlanCandidate[]> => {
  const { data, error, response } = await api.GET(
    "/api/insights/day-plan/candidates",
    { params: { query: q === undefined ? { planId } : { planId, q } } },
  );
  if (error) throw apiErrorFrom(error, response.status);
  return data!.candidates;
};

/**
 * Order my day (FS-BQ6GA R1–R11, R33): asks FireIntelligence to order the
 * caller's unticked custom day plan entries for the date, and resolves to the
 * outcome and the plan as it now stands. Call it only on the user's press
 * (ADR-0019). `ordered` stored the order, a why in each ordered entry's
 * `reason`, their skips cleared. `kept` left the order as it was: fewer than 2
 * unticked entries, or the generation failed (no order spent either way).
 *
 * THROWS an `ApiError`. Callers switch on its `code` (ADR-0004):
 * `DAY_PLAN_ORDER_LIMIT` (429) means the date's 5 orders are spent and the
 * plan is unchanged; `NOT_FOUND` (404) means the plan is not the caller's to
 * see; `BRIEF_DATE_OUT_OF_RANGE` (400) and 503 are worth retrying.
 */
export const orderCustomDayPlan = async (
  planId: string,
  date: string,
): Promise<CustomDayPlanOrder> => {
  const { data, error, response } = await api.POST(
    "/api/insights/day-plan/custom/order",
    { body: { planId, date } },
  );
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/**
 * Skip for now (FS-BQ6GA R16–R19, R34): stamps an entry of either day plan
 * skipped now, which sends it to the end of the focus queue, and resolves to
 * the entry with `skippedAt`. Skipping again sends it to the end again.
 * Writes nothing else: no tick, no model call.
 *
 * THROWS an `ApiError`: `NOT_FOUND` (404) means the entry is no longer in a
 * current day plan of the caller (removed, or the plan redrawn), so the plan
 * on screen is stale; `BRIEF_DATE_OUT_OF_RANGE` (400) and 503 are worth
 * retrying.
 */
export const skipDayPlanEntry = async (
  entryId: string,
): Promise<DayPlanEntry> => {
  const { data, error, response } = await api.PUT(
    "/api/insights/day-plan/entries/{id}/skip",
    { params: { path: { id: entryId } } },
  );
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/**
 * Saves the caller's focus style (FS-BQ6GA R24, R35): one per user, for every
 * plan, and resolves to the style as stored. It names no plan; every
 * `DayPlanSettings` carries it back as `focusStyle`.
 *
 * THROWS an `ApiError`: `VALIDATION_FAILED` (422) means a style outside the
 * four was sent; 503 is worth retrying.
 */
export const setFocusStyle = async (style: FocusStyle): Promise<FocusStyle> => {
  const { data, error, response } = await api.PUT(
    "/api/insights/day-plan/focus-style",
    { body: { focusStyle: style } },
  );
  if (error) throw apiErrorFrom(error, response.status);
  return data!.focusStyle;
};

/**
 * Summarize with AI (FS-PGG2N R30, R38): asks insights for a summary of one
 * note's body and resolves to the text, one paragraph of 1–280 characters.
 * NOTHING is saved: keep it by sending it as the note's `summary` through
 * `updateChecklistItem`. Call it only on the user's press (ADR-0019, R44).
 *
 * THROWS an `ApiError`. Callers switch on its `code` (ADR-0004):
 * `NOT_FOUND` (404) means the note is gone (deleted, archived, or not in the
 * plan); `ITEM_NOT_A_NOTE` (400) means it is now a task;
 * `LLM_BUDGET_EXHAUSTED` (429) means AI is paused until the next UTC day;
 * `NOTE_SUMMARY_FAILED` (503, the model failed) and `SERVICE_UNAVAILABLE`
 * (503, insights unreachable) are both worth retrying.
 */
export const summarizeNote = async (
  planId: string,
  itemId: string,
): Promise<string> => {
  const { data, error, response } = await api.POST(
    "/api/insights/note-summary",
    { body: { planId, itemId } },
  );
  if (error) throw apiErrorFrom(error, response.status);
  return data!.summary;
};

/**
 * The plan's recommended videos: the set its last refresh found, or none. A
 * read: it never generates, so it is safe on page load (ADR-0019).
 */
export const getSuggestedVideos = async (
  planId: string,
): Promise<VideoSuggestion[]> => {
  const { data, error, response } = await api.GET(
    "/api/insights/suggest-videos",
    { params: { query: { plan_id: planId } } },
  );
  if (error) throw apiErrorFrom(error, response.status);
  return data ?? [];
};

/**
 * Refresh videos: asks insights for new videos from the plan's focus and
 * checklist, which replace the stored set, and resolves to them. A model call:
 * call it only on the user's press (ADR-0019).
 *
 * THROWS an `ApiError`. `LLM_BUDGET_EXHAUSTED` (429) means AI is paused until
 * the next UTC day and the stored videos are unchanged.
 * `VIDEO_REFRESH_LIMIT_REACHED` (429) means the caller's 5 refreshes for the
 * UTC day are spent, across all their plans; the stored videos are unchanged.
 */
export const refreshSuggestedVideos = async (
  planId: string,
): Promise<VideoSuggestion[]> => {
  const { data, error, response } = await api.POST(
    "/api/insights/suggest-videos",
    { params: { query: { plan_id: planId } } },
  );
  if (error) throw apiErrorFrom(error, response.status);
  return data ?? [];
};
