import { api, apiErrorFrom, errorCode } from "./client";
import type { components } from "./generated/schema";

/**
 * Guest accounts through the generated client (FS-Y3QMN R29).
 *
 * A guest's session carries tokens and its one plan's id, and no `userInfo`:
 * unlike sign-in's `AuthResponse`, the caller reads the user with the new
 * bearer (`getProfile`) before treating the session as signed in.
 */
export type GuestSession = components["schemas"]["GuestSession"];

export const createGuest = async (): Promise<GuestSession> => {
  const { data, error, response } = await api.POST("/api/guest");
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/**
 * The trial's bounds (per IP per hour, per UTC day) were reached: no guest was
 * made (FS-Y3QMN R30). Read from the problem's `code`, never its `detail`.
 */
export function isGuestLimitReached(err: unknown): boolean {
  return errorCode(err) === "GUEST_LIMIT_REACHED";
}

export type ClaimGuestRequest = components["schemas"]["ClaimGuestRequest"];
export type AuthResponse = components["schemas"]["AuthResponse"];

/**
 * Makes the calling guest a member, in place (FS-Y3QMN R24, charter D9): the
 * same user id, so its plan, items, notes and day plans carry over. Resolves
 * as sign-in does, with a fresh token pair and the new `userInfo`.
 *
 * THROWS an `ApiError`. Callers switch on its `code` (ADR-0004):
 * `ALREADY_EXISTS` (the email has an account; still a guest, see
 * `isEmailTaken`), `VALIDATION_FAILED`, `FORBIDDEN` (not a guest), and
 * `UNAUTHENTICATED`.
 */
export const claimGuest = async (claim: ClaimGuestRequest): Promise<AuthResponse> => {
  const { data, error, response } = await api.POST("/api/guest/claim", { body: claim });
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};

/** A claim refused because the email already has an account (R25). Read from `code`, never `detail`. */
export function isEmailTaken(err: unknown): boolean {
  return errorCode(err) === "ALREADY_EXISTS";
}
