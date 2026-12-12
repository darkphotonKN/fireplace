// Package errcode is the platform-wide domain error vocabulary (ADR-0004).
//
// HTTP status is the COARSE routing signal; a Code is the precise one. Two
// failures that are both "the request was invalid" share a 400 and differ by
// Code. Frontend code switches on Code, never on the human-readable detail
// string — that string is prose and is explicitly allowed to change.
//
// STABILITY: a Code is contract. Removing or repurposing one is a breaking
// change, reviewed like removing a response field. ADDING one is non-breaking,
// so handlers may become more specific over time without a coordinated release.
package errcode

type Code string

const (
	// Generic — map 1:1 to the gRPC status classes apierr already understands.
	Unauthenticated  Code = "UNAUTHENTICATED"
	ValidationFailed Code = "VALIDATION_FAILED"
	NotFound         Code = "NOT_FOUND"
	AlreadyExists    Code = "ALREADY_EXISTS"
	Forbidden        Code = "FORBIDDEN"
	Internal         Code = "INTERNAL_ERROR"

	// ServiceUnavailable is 503, NOT 500, and that distinction is why it is named
	// separately. 500 says "your request broke us" — a client must not retry,
	// because the same request will break us again. 503 says "we are temporarily
	// down": the request was fine, retry is correct, and the response can carry
	// Retry-After. Collapsing a downstream outage into 500 tells every client to
	// give up on a request that would have succeeded a second later.
	//
	// DEFINED BUT NOT YET WIRED: apierr.StatusFor has no codes.Unavailable case,
	// so an unreachable downstream still falls through to 500 here. Wiring it is a
	// published-contract change (this repo has a live openapi.yaml and gates), so
	// it needs its own slice rather than riding along with a vocabulary update.
	ServiceUnavailable Code = "SERVICE_UNAVAILABLE"

	// NotImplemented is 501 and is a DELIVERY statement, not a failure: the
	// operation is published in the contract with its success shape declared,
	// but its data path has not landed yet. A client can distinguish "this will
	// work later" from "this broke" — which a bare 500 cannot express.
	NotImplemented Code = "NOT_IMPLEMENTED"

	// Domain-specific. This one exists because errors[] cannot be populated
	// from a downstream gRPC failure (the wire carries only a string message),
	// so the field-level precision has to live in the code itself.
	// See FS-0002 §Requirements 16.
	ProfileNameEmpty Code = "PROFILE_NAME_EMPTY"

	// Plan members (FS-12ZMF R17). Both are 400: a well-formed request the
	// domain refused, not a malformed one (ADR-0005; malformed is 422).
	//
	// NoAccountForEmail: no Fireplace account uses the email the owner named.
	// Decided by the gateway, which holds the users table.
	NoAccountForEmail Code = "NO_ACCOUNT_FOR_EMAIL"
	// MemberIsOwner: the email names the plan's own owner. plan-service owns
	// the rule and answers InvalidArgument; the add-member operation attaches
	// this code itself rather than leaving it to message sniffing.
	MemberIsOwner Code = "MEMBER_IS_OWNER"

	// Guided suggestions (FS-DF4ZB R53), kept by the day plan that replaced
	// the daily brief (FS-02JBZ R22, R15). Decided by insights-service and sent
	// as an ErrorInfo detail (commongrpc.WithCode), so the gateway needs no
	// mapping of its own. The BRIEF_ prefix is the wire value clients already
	// switch on, so it stays.
	//
	// BriefDateOutOfRange (400): the day plan's date is more than one day from
	// the server's UTC date. Bounds cap evasion by date-hopping.
	BriefDateOutOfRange Code = "BRIEF_DATE_OUT_OF_RANGE"
	// BriefRefreshLimitReached (429): the 3 counted draws for this plan and
	// date are spent. The stored day plan is untouched; the next date resets.
	BriefRefreshLimitReached Code = "BRIEF_REFRESH_LIMIT_REACHED"
	// DayPlanOrderLimit (429): the 5 Order my day presses for this plan and
	// date are spent (FS-BQ6GA R12, R13). The custom day plan is untouched;
	// the next date resets. Decided by insights-service and sent as an
	// ErrorInfo detail on ResourceExhausted.
	DayPlanOrderLimit Code = "DAY_PLAN_ORDER_LIMIT"
	// VideoRefreshLimitReached (429): the caller has spent their 5 Refresh
	// videos presses for the server's UTC day, across all their plans
	// (ADR-0019). The stored videos are untouched; the next UTC day resets.
	// Decided by insights-service and sent as an ErrorInfo detail on
	// ResourceExhausted.
	VideoRefreshLimitReached Code = "VIDEO_REFRESH_LIMIT_REACHED"

	// DailyScopeRetired (400): an item was created as, or updated to, scope
	// `daily` (FS-02JBZ R51). The enum value stays in the proto and the HTTP
	// contract so the request is well-formed; the refusal is a domain decision
	// (ADR-0005). Decided by plan-service and sent as an ErrorInfo detail.
	DailyScopeRetired Code = "DAILY_SCOPE_RETIRED"

	// LLMBudgetExhausted (429): today's (server UTC) global token budget,
	// LLM_DAILY_TOKEN_BUDGET, is spent, so no model call was made (FS-02JBZ
	// R33, ADR-0019). Retrying after the UTC day rolls over is correct;
	// retrying now is not, which is why it is not 503. Decided by
	// insights-service and sent as an ErrorInfo detail on ResourceExhausted.
	LLMBudgetExhausted Code = "LLM_BUDGET_EXHAUSTED"

	// DayPlanEntryNotTickable (400): the day plan entry cannot carry a day
	// tick (FS-02JBZ R26, D3): an unbound new step without the id of a
	// non-archived task created under its parent in the same plan, an entry
	// whose item is now archived or deleted, or an item id that contradicts
	// the entry's own. Decided by insights-service and sent as an ErrorInfo
	// detail on FailedPrecondition.
	DayPlanEntryNotTickable Code = "DAY_PLAN_ENTRY_NOT_TICKABLE"

	// CustomDayPlanFull (400): the caller's custom day plan for the date
	// already holds its 20 entries, so the item was not added (FS-QVWTD R9,
	// D4). Adding an item already in the plan is never refused with it.
	// Decided by insights-service and sent as an ErrorInfo detail on
	// FailedPrecondition.
	CustomDayPlanFull Code = "CUSTOM_DAY_PLAN_FULL"
	// DayPlanItemNotPickable (400): the item may not be added to a custom day
	// plan: it is not an open, non-archived, long-term task of the plan (done,
	// archived, a note, deleted, or another plan's), a done item with a
	// revision due included (FS-QVWTD R16). Decided by insights-service and
	// sent as an ErrorInfo detail on FailedPrecondition.
	DayPlanItemNotPickable Code = "DAY_PLAN_ITEM_NOT_PICKABLE"

	// ItemNotANote (400): the item is a task, milestones included, and the
	// request needs a note: only a note has a body to summarize (FS-PGG2N R39,
	// decided by insights-service) or comments to list or add (FS-65B3N R3,
	// decided by plan-service). Sent as an ErrorInfo detail on
	// FailedPrecondition.
	ItemNotANote Code = "ITEM_NOT_A_NOTE"

	// NoteSummaryFailed (503): the model call behind a note summary failed,
	// timed out or answered nothing usable, so no summary was written
	// (FS-PGG2N R42). Retrying is correct. Clients tell it from
	// SERVICE_UNAVAILABLE (insights-service unreachable) by code only.
	// Decided by insights-service and sent as an ErrorInfo detail on
	// Unavailable.
	NoteSummaryFailed Code = "NOTE_SUMMARY_FAILED"

	// NoteHasComments (400): an item update asked a note that has comments to
	// become a task, and nothing was written; the comments must be deleted
	// first (FS-65B3N R4). Decided by plan-service and sent as an ErrorInfo
	// detail on FailedPrecondition.
	NoteHasComments Code = "NOTE_HAS_COMMENTS"

	// VersionConflict (409): the write named a version that is no longer
	// current, so nothing was written; read again and retry (FS-7VZMC R22,
	// R26). Named generically so the next optimistic write can reuse it.
	// Decided by the gateway for the plan scratchpad, which attaches it
	// through apierr.Conflict, and by plan-service for a drawing save
	// (FS-KP5R3 R40), sent as an ErrorInfo detail on Aborted.
	VersionConflict Code = "VERSION_CONFLICT"

	// DrawingTooLarge (413): a drawing save body is over the 2 MiB cap, or a
	// board copy's body over its 1 MiB limit, so nothing was read or written
	// (FS-KP5R3 R10, R63). Decided by the gateway before
	// any downstream call: the operation raises its body limit through
	// apierr.LimitBody, which makes huma's own 413 carry this code.
	DrawingTooLarge Code = "DRAWING_TOO_LARGE"

	// DrawingCopyChanged (409): updating the board's linked copy was refused
	// because the copy was edited in its plan since the board last wrote it,
	// so nothing was written; save a new copy instead (FS-KP5R3 R31, G2).
	// Decided by the gateway when plan-service refuses the copy's version
	// (Aborted), attached through apierr.Conflict.
	DrawingCopyChanged Code = "DRAWING_COPY_CHANGED"

	// DrawingCopyGone (409): the board has no linked copy to update, or it is
	// deleted, archived, no longer a drawing, its plan is deleted, or the
	// caller no longer owns or belongs to that plan, so nothing was written;
	// save a new copy instead (FS-KP5R3 R31, R34, G4). Decided by the gateway,
	// attached through apierr.Conflict.
	DrawingCopyGone Code = "DRAWING_COPY_GONE"

	// DrawingCopyUnlinked (503): the copy was written in the plan (a new copy
	// created, or the linked copy updated), but the board's link wasn't
	// written or advanced, so the copy stands and the board keeps its old link
	// (FS-KP5R3 R33, R63, D21). The problem carries `copy` = {planId, itemId},
	// naming that copy. Decided by the gateway, attached through
	// apierr.Unlinked. A plain SERVICE_UNAVAILABLE from the copy operations
	// means nothing was written.
	DrawingCopyUnlinked Code = "DRAWING_COPY_UNLINKED"

	// ItemIsADrawing (400): the item write is one a drawing never takes, so
	// nothing was written (FS-KP5R3 R43, charter default D12): marking it
	// done, nesting it or nesting an item under it, changing its type, dating
	// it, or duplicating it. Renaming, archiving, reordering and deleting a
	// drawing are not refused. Decided by plan-service and sent as an
	// ErrorInfo detail on FailedPrecondition.
	ItemIsADrawing Code = "ITEM_IS_A_DRAWING"

	// Roles and their policy (FS-Y3QMN R41, ADR-0024). All three are decided
	// by the gateway, which holds the users table and the role policy.
	//
	// FeatureNotInRole (403): the operation's feature is off for the caller's
	// role in the role policy, so the handler never ran: nothing was read
	// downstream or written (FS-Y3QMN R12). A guest who signs up is served
	// on its next request.
	FeatureNotInRole Code = "FEATURE_NOT_IN_ROLE"
	// AllowanceExhausted (429): the caller's role allows a number of this
	// generation per server UTC day and today's are spent, so no model call
	// was made (FS-Y3QMN R17). Retrying after 00:00 UTC is correct.
	AllowanceExhausted Code = "ALLOWANCE_EXHAUSTED"
	// GuestLimitReached (429): a new guest was refused because too many were
	// made from this address in the last hour, or across the platform today,
	// so no account was made (FS-Y3QMN R21). Signing up is the way on.
	GuestLimitReached Code = "GUEST_LIMIT_REACHED"
)
