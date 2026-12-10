import {
  listChecklists,
  listArchivedChecklists,
  createChecklistItem as createItem,
  updateChecklistItem as updateItem,
  deleteChecklistItem as deleteItem,
  archiveChecklistItem as archiveItem,
  updateChecklistDates as updateDates,
  reorderChecklists as reorderItems,
  type ChecklistItem as ApiChecklistItem,
  type ItemType,
} from "@/api/checklists";
import { sessionFetchOrThrow } from "@/api/session";
import { config } from "@/config/environment";

// API base URL from environment config
const API_BASE_URL = config.apiBaseUrl;

/**
 * Fetch for endpoints not yet serialized. Token handling lives in `session.ts`;
 * this adds nothing to it. Throws `Error("Unauthorized")` on a sign-out only: a
 * 401 that kept the tokens comes back as a response.
 */
export async function authFetch(
  url: string,
  options: RequestInit = {},
): Promise<Response> {
  return sessionFetchOrThrow(url, options);
}

export const scope = {
  longterm: "longterm",
  daily: "daily",
} as const;
export type ScopeEnum = (typeof scope)[keyof typeof scope];

/** What an item may be. A drawing is read here but never created, retyped or
 *  filtered for through the item routes (FS-KP5R3 R47): those take ItemType. */
export type ChecklistItemType = "task" | "note" | "drawing";

export interface ChecklistItem {
  id: string;
  description: string;
  done: boolean;
  /** @deprecated Backend dropped scheduled_time. UI still reads it where present
   *  for legacy schedule UX in Todo; the value now comes from start_date and is
   *  date-only (midnight UTC). New code should use startDate / dueDate. */
  scheduledTime?: string;
  /** ISO date string (YYYY-MM-DD) — Plan Calendar Gantt range start. */
  startDate?: string;
  /** ISO date string (YYYY-MM-DD) — Plan Calendar Gantt range end. */
  dueDate?: string;
  scope?: ScopeEnum;
  /** "task" (default) renders a checkbox; "note" is plain text, no checkbox. */
  type?: ChecklistItemType;
  /** Parent item id when nested; null/undefined for top-level rows. */
  parentId?: string | null;
  /** Free text the item carries (at most 280 characters after trimming).
   *  Set only through the item PATCH; omitted by the server when unset. */
  intention?: string | null;
  /** The short summary a note carries (at most 280 characters after trimming).
   *  Only a note has one. Set only through the item PATCH; omitted by the
   *  server when unset (FS-PGG2N R2, R3). */
  summary?: string | null;
  /** The wire always carries it; live lists hold only false. Read where a
   *  handler must not be offered on an archived item (FS-F6AEE R15). */
  archived?: boolean;
}

export interface CalendarItem {
  id: string;
  description: string;
  scope: string;
  done: boolean;
  /** "" when null on the backend. */
  startDate: string;
  /** "" when null on the backend. */
  dueDate: string;
}

export interface CalendarResponse {
  statusCode: number;
  message: string;
  result: {
    planId: string;
    view: "week" | "month";
    windowStart: string;
    windowEnd: string;
    items: CalendarItem[];
  };
}

export type CalendarView = "week" | "month";

export interface UpdateChecklistDatesRequest {
  /** Omit to leave unchanged; null to clear; "YYYY-MM-DD" to set. */
  startDate?: string | null;
  dueDate?: string | null;
}

export interface ChecklistResponse {
  statusCode: number;
  message: string;
  result: ChecklistItem[];
}

export interface PlanResponse {
  statusCode: number;
  message: string;
  result: {
    items: ChecklistItem[];
    dailyReset: boolean;
  };
}

export interface ChecklistCreateRequest {
  description: string;
}

export interface UpdateChecklistItemRequest {
  description?: string;
  done?: boolean;
  scope?: ScopeEnum;
  type?: ItemType;
  /** Omit to leave parent_id alone; null to outdent; UUID to indent. */
  parentId?: string | null;
  /** Omit to leave it alone; the server trims it, and empty clears it. */
  intention?: string;
  /** A note's summary. Omit to leave it alone; the server trims it, and empty
   *  clears it. A non-empty summary for a task is refused with 400. */
  summary?: string;
}

export interface DeleteChecklistItemResponse {
  result: "success" | "failure";
}

export interface UpdateChecklistItemResponse {
  result: "success" | "failure";
  item?: ChecklistItem;
}

export interface ChecklistSuggestionResponse {
  message: string;
  result: string;
  statusCode: number;
}

export interface PlanDetailResponse {
  statusCode: number;
  message: string;
  result: PlanDetailData;
}

export interface PlanDetailData {
  id: string;
  name: string;
  description: string;
  focus: string;
}

export interface ApiResponse {
  statusCode: number;
  message: string;
  result: "success" | "failure";
}

export interface SearchPlan {
  id: string;
  name: string;
  focus: string;
  description: string;
  planType: string;
  dailyReset: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface SearchPlansResponse {
  statusCode: number;
  message: string;
  result: SearchPlan[];
}





















// --- Checklists ---
//
// SERIALIZED (FS-0004, I-0017). These are thin adapters over @/api/checklists,
// kept at their original names and ARGUMENT ORDER so the ~22 existing call
// sites keep compiling. What they no longer do is invent a response shape:
// each returns the bare resource, because the {statusCode, message, result}
// envelope is gone.
//
// Two parameters the endpoints never honoured were dropped rather than
// forwarded:
//   - `archived` on fetchChecklist — the gateway only read scope and type, so
//     passing true returned NON-archived items. Use fetchArchivedChecklist.
//   - `scope` on update/delete/archive — never read by those handlers.
// They stay in these signatures only where a caller still passes them, and are
// ignored here rather than sent, which is what already happened server-side.

export const fetchChecklist = async (
  planId: string,
  scope: "daily" | "longterm" = "daily",
  _archived: boolean = false,
  type?: ItemType,
): Promise<ApiChecklistItem[]> => listChecklists(planId, scope, type);

export const fetchArchivedChecklist = async (
  planId: string,
  _scope: "daily" | "longterm" = "daily",
): Promise<ApiChecklistItem[]> => listArchivedChecklists(planId);

export const createChecklistItem = async (
  description: string,
  planId: string,
  scope: "daily" | "longterm" = "daily",
  opts?: { type?: ItemType; parentId?: string | null },
): Promise<ApiChecklistItem> =>
  createItem(planId, {
    description,
    scope,
    ...(opts?.type ? { type: opts.type } : {}),
    // parentId is a plain optional string on CREATE, not three-state: there is
    // nothing to clear on an item that does not exist yet. null and undefined
    // both mean "top level", so only a real id is sent.
    ...(typeof opts?.parentId === "string" ? { parentId: opts.parentId } : {}),
  });

export const updateChecklistItem = async (
  id: string,
  updates: UpdateChecklistItemRequest,
  planId: string,
  _scope: "daily" | "longterm" = "daily",
): Promise<ApiChecklistItem> => updateItem(planId, id, updates);

export const deleteChecklistItem = async (
  id: string,
  planId: string,
  _scope: "daily" | "longterm" = "daily",
): Promise<void> => deleteItem(planId, id);

export const archiveChecklistItem = async (
  id: string,
  planId: string,
  _scope: "daily" | "longterm" = "daily",
): Promise<ApiChecklistItem> => archiveItem(planId, id, true);

export const updateChecklistDates = async (
  planId: string,
  checklistId: string,
  body: UpdateChecklistDatesRequest,
): Promise<ApiChecklistItem> => updateDates(planId, checklistId, body);

/**
 * Writes the order of one whole sibling set (FS-0009 R2.1).
 *
 * `ids` is the COMPLETE set in its new order, including members a view's type
 * filter is hiding: the client holds every item, so it can always name the
 * whole set, and a request carrying only the visible ones is refused (R7.2).
 */
export const reorderChecklistItems = async (
  planId: string,
  order: {
    scope: "daily" | "longterm";
    parentId: string | null;
    ids: string[];
  },
): Promise<ApiChecklistItem[]> => reorderItems(planId, order);

export const scheduleChecklistItem = async (
  id: string,
  planId: string,
  scheduleTime: Date,
  _scope: "daily" | "longterm" = "daily",
): Promise<ApiChecklistItem> =>
  updateDates(planId, id, { startDate: scheduleTime.toISOString().slice(0, 10) });

// --- Auth ---
//
// SERIALIZED (FS-0004, I-0015). The hand-written fetch versions of signIn and
// signUp are gone; these re-export the generated-client versions from
// @/api/users so existing import sites keep working.
//
// The response SHAPE changed with them: the {statusCode, message, result}
// envelope is removed, so signIn resolves with the token pair directly and
// signUp resolves with nothing. AuthUser is no longer restated here either —
// it comes from the contract as UserResponse, which also fixes its date fields,
// which were declared snake_case by hand and were never what the API returned.

export type { AuthResponse, UserResponse } from "@/api/users";
export { signIn, signUp, getUser, listUsers } from "@/api/users";

/** @deprecated Use UserResponse from the generated contract. */
export type AuthUser = import("@/api/users").UserResponse;

// --- User Profile ---

// Profile types come from the generated schema now — not restated by hand.
export type { UserProfile, UpdateProfileRequest } from "@/api/profile";

export { getProfile, updateProfile } from "@/api/profile";


