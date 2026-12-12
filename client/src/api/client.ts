import createClient from "openapi-fetch";
import { config } from "@/config/environment";
import type { paths, components } from "./generated/schema";
import { sessionFetch } from "./session";

/**
 * The typed client for the SERIALIZED gateway surface (ADR-0002).
 *
 * This is the ONLY import path allowed for endpoints that appear in
 * openapi.yaml, with one stated exception: `session.ts` holds its own generated
 * client for `POST /api/users/refresh`, because that call must not pass through
 * `sessionFetch` (FS-ZESEF R18). Hand-written fetch against a serialized endpoint
 * is a HIGH code-review finding. Endpoints NOT yet serialized keep using
 * `services/api.ts` and the legacy `{statusCode, message, result}` envelope —
 * that is the grandfather clause, not an inconsistency to clean up.
 *
 * `paths` is generated from openapi.yaml. Nothing in this file restates a
 * request or response shape by hand; if the backend contract moves, this fails
 * at `tsc` instead of at runtime.
 *
 * The baseUrl carries NO `/api`, and that changed. The document used to declare
 * `servers: [{url: /api}]` with paths written relative to it (`/users/profile`),
 * and since openapi-fetch never reads `servers` — it joins `baseUrl` + the
 * literal path and nothing else — the prefix had to live here.
 *
 * Mounting huma on the engine removed that indirection: operations now declare
 * their full path (`/api/users/profile`), so the document describes the real
 * URL. Keeping `/api` here would send every call to `/api/api/...`.
 *
 * That refactor left this file stale and nothing caught it, because the two
 * errors cancelled — a relative path in a stale `schema.d.ts` plus this prefix
 * produced the correct URL by accident. `make gates` has no client-staleness
 * check; adding one is I-0020's job. Until then, a contract change not followed
 * by `make client` is caught by nothing.
 */
export const api = createClient<paths>({
  baseUrl: config.apiBaseUrl,
  // Attaching the bearer, renewing an expired token and signing out all live in
  // `session.ts`, which `authFetch` shares, so the two paths cannot drift apart.
  fetch: sessionFetch,
});

/**
 * Who hears that a call was refused as not in the caller's role (FS-Y3QMN R31).
 * A `403 · FEATURE_NOT_IN_ROLE` means the client's entitlements are stale (the
 * role or the policy moved), so the entitlements provider listens here and
 * reads them again. Any serialized call can be the one that finds out, which is
 * why this lives on the client and not in each caller.
 */
const notInRoleListeners = new Set<() => void>();

/** Calls `listener` on every `403 · FEATURE_NOT_IN_ROLE`; returns the unsubscribe. */
export function onFeatureNotInRole(listener: () => void): () => void {
  notInRoleListeners.add(listener);
  return () => notInRoleListeners.delete(listener);
}

api.use({
  async onResponse({ response }) {
    if (response.status !== 403 || notInRoleListeners.size === 0) return undefined;
    // Read a copy: the caller still reads the body through openapi-fetch.
    const code = await response
      .clone()
      .json()
      .then((body: Problem | undefined) => body?.code)
      .catch(() => undefined);
    if (code === "FEATURE_NOT_IN_ROLE") notInRoleListeners.forEach((listener) => listener());
    return undefined;
  },
});

/** RFC 9457 problem, exactly as the contract publishes it. */
export type Problem = components["schemas"]["Problem"];

/**
 * Domain error codes (ADR-0004). Branch on THESE, never on `detail` — detail is
 * prose and is explicitly allowed to change between releases.
 */
export type ErrorCode =
  | "UNAUTHENTICATED"
  | "VALIDATION_FAILED"
  | "NOT_FOUND"
  | "ALREADY_EXISTS"
  | "FORBIDDEN"
  | "INTERNAL_ERROR"
  | "SERVICE_UNAVAILABLE"
  | "PROFILE_NAME_EMPTY"
  | "NO_ACCOUNT_FOR_EMAIL"
  | "MEMBER_IS_OWNER"
  | "ITEM_NOT_A_NOTE"
  | "NOTE_HAS_COMMENTS"
  | "DAY_PLAN_ORDER_LIMIT"
  | "VERSION_CONFLICT"
  | "DRAWING_TOO_LARGE"
  | "DRAWING_COPY_CHANGED"
  | "DRAWING_COPY_GONE"
  | "DRAWING_COPY_UNLINKED"
  | "ITEM_IS_A_DRAWING"
  | "FEATURE_NOT_IN_ROLE"
  | "ALLOWANCE_EXHAUSTED"
  | "GUEST_LIMIT_REACHED";

/**
 * Why a note with comments stays a note when asked to become a task
 * (FS-65B3N R31). Every place that offers Make a task says it in these words.
 */
export const NOTE_HAS_COMMENTS_MESSAGE =
  "This note has comments. Delete them to make it a task.";

/**
 * User-facing message per domain code.
 *
 * NOTE: `errors[]` is empty for downstream failures — gRPC statuses carry no
 * structured field detail — which is exactly why PROFILE_NAME_EMPTY exists as
 * its own code rather than a generic VALIDATION_FAILED with a field pointer.
 * The code has to carry the precision, so this map is the whole UX contract.
 */
const MESSAGES: Record<ErrorCode, string> = {
  UNAUTHENTICATED: "Your session has expired. Please sign in again.",
  VALIDATION_FAILED: "Some of the details you entered aren't valid.",
  NOT_FOUND: "We couldn't find that.",
  ALREADY_EXISTS: "That already exists.",
  FORBIDDEN: "You don't have access to that.",
  INTERNAL_ERROR: "Something went wrong on our end. Please try again.",
  // Distinct from INTERNAL_ERROR on purpose: this one is worth retrying, and
  // saying so is the entire reason FS-0004 R13 stopped mapping a downstream
  // outage to 500.
  SERVICE_UNAVAILABLE: "That service is temporarily unavailable. Please try again in a moment.",
  PROFILE_NAME_EMPTY: "Name can't be empty.",
  // Adding a person to a plan (FS-12ZMF R29). Both are 400s the owner can act
  // on, so each gets its own words rather than VALIDATION_FAILED's.
  NO_ACCOUNT_FOR_EMAIL: "No Fireplace account uses that email.",
  MEMBER_IS_OWNER: "That's you. You already own this plan.",
  // A note-only operation (comments, summarize) on an item that is a task now.
  ITEM_NOT_A_NOTE: "That's a task now, not a note.",
  NOTE_HAS_COMMENTS: NOTE_HAS_COMMENTS_MESSAGE,
  // Order my day's cap (FS-BQ6GA R13, R37): 5 orders per plan and date.
  DAY_PLAN_ORDER_LIMIT: "No more orders today.",
  // An optimistic write that started from an older version (FS-7VZMC R26).
  // Nothing was lost: the caller reads again and decides.
  VERSION_CONFLICT: "Someone else changed this in the meantime.",
  // A drawing save over the 2 MiB cap (FS-KP5R3 R10, G23). Nothing was saved.
  DRAWING_TOO_LARGE: "This drawing is too large to save.",
  // Updating the board's linked copy, refused with nothing written (FS-KP5R3
  // R31). The save dialog names the plan; these are the plan-less fallbacks.
  DRAWING_COPY_CHANGED: "The copy was edited in its plan since. Save a new copy?",
  DRAWING_COPY_GONE: "The copy is gone. Save a new copy?",
  // The copy was written in its plan but the board's link wasn't written or
  // advanced (FS-KP5R3 R33, D21). The problem's `copy` names it; the save
  // flow words it per case. This is the plan-less fallback.
  DRAWING_COPY_UNLINKED: "Saved to the plan, but the board isn't linked to the copy.",
  // A drawing is never done, nested, retyped, dated or duplicated (FS-KP5R3
  // R43). The plan offers none of these on a drawing; this covers a stale view.
  ITEM_IS_A_DRAWING: "A drawing can't do that.",
  // The caller's role doesn't include this (FS-Y3QMN R41, D4): a guest asking
  // for a members' feature. The UI hides or disables these; this covers a
  // stale view, and the 403 also refreshes the entitlements (R31).
  FEATURE_NOT_IN_ROLE: "Members only. Sign up free to use it.",
  // Today's allowance for the role is spent (R41, D6). Places that know which
  // allowance (the Day plan card, R35) word it themselves.
  ALLOWANCE_EXHAUSTED: "Today's free allowance is used. Sign up free for more.",
  // Creating a guest refused by the per-IP or per-day bound (R30, D7).
  GUEST_LIMIT_REACHED: "The free trial is busy right now. Sign up free, or try again later.",
};

export function messageFor(problem: Problem | undefined): string {
  const code = problem?.code as ErrorCode | undefined;
  return (code && MESSAGES[code]) || MESSAGES.INTERNAL_ERROR;
}

/**
 * Thrown with the domain code intact so callers can branch on it.
 *
 * Lives here rather than in profile.ts because every serialized module throws
 * it — profile.ts owned it when profile was the only serialized surface, and
 * it re-exports it now for the callers that already import it from there.
 */
export class ApiError extends Error {
  constructor(
    readonly problem: Problem | undefined,
    readonly status: number,
  ) {
    super(messageFor(problem));
    this.name = "ApiError";
  }
  get code() {
    return this.problem?.code;
  }
}

/**
 * An error's domain code, typed, for callers to branch on (ADR-0004): a
 * comparison against a code the union does not know fails at `tsc`. Anything
 * not an ApiError has none.
 */
export function errorCode(err: unknown): ErrorCode | undefined {
  return err instanceof ApiError ? (err.code as ErrorCode | undefined) : undefined;
}

/** Builds an ApiError from openapi-fetch's untyped `error` channel. */
export function apiErrorFrom(error: unknown, status: number): ApiError {
  return new ApiError(error as Problem, status);
}

/** Which form field a failure belongs to, when the code identifies one. */
export function fieldFor(problem: Problem | undefined): string | undefined {
  return problem?.code === "PROFILE_NAME_EMPTY" ? "name" : undefined;
}
