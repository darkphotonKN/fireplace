package apierr

import (
	"errors"
	"fmt"
	"maps"
	"net/http"
	"slices"

	"github.com/danielgtaylor/huma/v2"
	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/darkphotonKN/fireplace/common/errcode"
	commongrpc "github.com/darkphotonKN/fireplace/common/grpcerror"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// RFC 9457 problem+json for the SERIALIZED surface (ADR-0004).
//
// Legacy gin handlers keep using Fail / StatusFor and the {statusCode, message}
// envelope. Serialized handlers return Problem. Both read the SAME mapping —
// there is one error boundary in this gateway, and this file only adds a second
// serialization of it.

// Problem is the wire shape of an error on a serialized endpoint.
//
// It replaces huma.ErrorModel because that type has no extension member for
// `code`. It MUST implement ContentType — that method is what emits
// application/problem+json; omitting it silently degrades to application/json
// while still passing any test that asserts only on status and body.
type Problem struct {
	Type   string       `json:"type,omitempty" doc:"URI reference identifying the problem type"`
	Title  string       `json:"title,omitempty" doc:"Short, stable summary of the problem type"`
	Status int          `json:"status,omitempty" doc:"HTTP status code"`
	Detail string       `json:"detail,omitempty" doc:"Explanation specific to this occurrence"`
	Code   errcode.Code `json:"code" doc:"Stable domain error code — switch on THIS, not on detail" example:"NOT_FOUND"`
	// NOT omitempty: FS-0002 R16 requires errors[] to be PRESENT and empty for
	// downstream failures, so the FE never has to null-check it. omitempty would
	// drop a zero-length slice entirely.
	Errors []*huma.ErrorDetail `json:"errors" doc:"Field-level detail; empty for downstream failures"`
	// Copy is an extension member present only with DRAWING_COPY_UNLINKED
	// (FS-KP5R3 R76). omitempty, so every other problem body is unchanged.
	Copy *UnlinkedCopy `json:"copy,omitempty" doc:"Present only with DRAWING_COPY_UNLINKED: the copy that was written in the plan while the board's link was not"`
}

// UnlinkedCopy names a board copy that stands in its plan unlinked (FS-KP5R3
// R33, R76).
type UnlinkedCopy struct {
	PlanID uuid.UUID `json:"planId" format:"uuid" doc:"The plan the copy stands in"`
	ItemID uuid.UUID `json:"itemId" format:"uuid" doc:"The copy: a new copy's id, or the linked copy's on an update"`
}

func (p *Problem) Error() string  { return p.Detail }
func (p *Problem) GetStatus() int { return p.Status }

// ContentType is what makes this RFC 9457 rather than ordinary JSON.
func (p *Problem) ContentType(ct string) string {
	if ct == "application/json" {
		return "application/problem+json"
	}
	return ct
}

// CodeFor maps an error to its domain code, using the same precedence as
// StatusFor: a gRPC status from downstream is authoritative, then local
// sentinels, then a catch-all.
//
// NOTE (FS-0002 R15): the FS describes StatusFor itself growing a code
// dimension. Implemented as a sibling function instead so the ~20 existing
// legacy call sites keep compiling unchanged — same boundary, same precedence,
// no behavioural difference. Flagged for code-review rather than done silently.
func CodeFor(err error) errcode.Code {
	if err == nil {
		return ""
	}

	if st, ok := status.FromError(err); ok && st.Code() != codes.OK {
		// A domain code the service attached as structured detail is the
		// precise answer, whatever the status class (FS-DF4ZB R52). The class
		// still picks the HTTP status in StatusFor; only the code comes from
		// here. A new domain code therefore needs no case below.
		if code, ok := commongrpc.DomainCode(err); ok {
			return code
		}
		switch st.Code() {
		case codes.NotFound:
			return errcode.NotFound
		case codes.AlreadyExists:
			return errcode.AlreadyExists
		case codes.InvalidArgument:
			// LEGACY: auth-service's only profile validation rule, sent with no
			// detail, so the code is sniffed from the message. Restricted to a
			// detail-free status so it can never capture a status from a
			// service that speaks in details (e.g. insights' "parent item name"
			// failures). Do not extend this rule; new codes go through
			// commongrpc.WithCode.
			if len(st.Proto().GetDetails()) == 0 && containsFold(st.Message(), "name") {
				return errcode.ProfileNameEmpty
			}
			return errcode.ValidationFailed
		case codes.FailedPrecondition:
			return errcode.ValidationFailed
		case codes.ResourceExhausted:
			// Status is 429 (StatusFor), but errcode has no generic limit code
			// and FS-DF4ZB adds none. Every real producer attaches its own code
			// via commongrpc.WithCode, so this arm is reached only by a bare
			// ResourceExhausted, e.g. a gRPC transport limit.
			return errcode.Internal
		case codes.Unauthenticated:
			return errcode.Unauthenticated
		case codes.PermissionDenied:
			return errcode.Forbidden
		case codes.Unavailable:
			return errcode.ServiceUnavailable
		default:
			return errcode.Internal
		}
	}

	switch {
	case errors.Is(err, commonconstants.ErrNotFound):
		return errcode.NotFound
	case errors.Is(err, commonconstants.ErrDuplicateResource):
		return errcode.AlreadyExists
	case errors.Is(err, commonconstants.ErrInvalidInput),
		errors.Is(err, commonconstants.ErrConstraintViolation),
		errors.Is(err, commonconstants.ErrUUIDCouldNotBeParsed):
		return errcode.ValidationFailed
	case errors.Is(err, commonconstants.ErrNotImplemented):
		return errcode.NotImplemented
	case errors.Is(err, commonconstants.ErrUnauthorized):
		return errcode.Unauthenticated
	case errors.Is(err, commonconstants.ErrForbidden):
		return errcode.Forbidden
	default:
		return errcode.Internal
	}
}

// ProblemFor is the single adapter from any gateway error to problem+json.
// It performs NO mapping of its own — StatusFor and CodeFor own that decision
// for the whole gateway; this only re-serializes it.
// ErrNoIdentity is the sentinel for "the identity bridge yielded nothing".
// Unreachable behind the auth middleware, but every serialized operation still
// maps it rather than dereferencing a missing id — the failure mode of an
// identity lookup must be a contract-shaped 401, never a panic.
func ErrNoIdentity() error {
	return fmt.Errorf("%w: no identity in context", commonconstants.ErrUnauthorized)
}

func ProblemFor(op string, err error) *Problem {
	code, msg := StatusFor(err)
	return &Problem{
		Type:   "about:blank",
		Title:  http.StatusText(code),
		Status: code,
		Detail: op + ": " + msg,
		Code:   CodeFor(err),
		Errors: []*huma.ErrorDetail{},
	}
}

// Refusal is a 400 carrying a domain code an operation chose itself, for a
// well-formed request the domain refused (ADR-0005). It bypasses CodeFor on
// purpose: the operation knows which rule refused, and the wire message does
// not carry that reliably.
func Refusal(op string, code errcode.Code, detail string) *Problem {
	return &Problem{
		Type:   "about:blank",
		Title:  http.StatusText(http.StatusBadRequest),
		Status: http.StatusBadRequest,
		Detail: op + ": " + detail,
		Code:   code,
		Errors: []*huma.ErrorDetail{},
	}
}

// Conflict is the 409 counterpart of Refusal: a well-formed write the domain
// refused because it named state that is no longer current, carrying the code
// the operation chose itself (FS-7VZMC R26).
func Conflict(op string, code errcode.Code, detail string) *Problem {
	return &Problem{
		Type:   "about:blank",
		Title:  http.StatusText(http.StatusConflict),
		Status: http.StatusConflict,
		Detail: op + ": " + detail,
		Code:   code,
		Errors: []*huma.ErrorDetail{},
	}
}

// RoleRefusal is a request the role policy refused (FS-Y3QMN R41, ADR-0024),
// decided by the gateway. The code picks the status: FEATURE_NOT_IN_ROLE is
// 403, ALLOWANCE_EXHAUSTED and GUEST_LIMIT_REACHED are 429. Any other code is
// a programming error and leaves as a 500 carrying it, so it is loud.
func RoleRefusal(op string, code errcode.Code, detail string) *Problem {
	status := http.StatusInternalServerError
	switch code {
	case errcode.FeatureNotInRole:
		status = http.StatusForbidden
	case errcode.AllowanceExhausted, errcode.GuestLimitReached:
		status = http.StatusTooManyRequests
	}
	return &Problem{
		Type:   "about:blank",
		Title:  http.StatusText(status),
		Status: status,
		Detail: op + ": " + detail,
		Code:   code,
		Errors: []*huma.ErrorDetail{},
	}
}

// Unlinked is the 503 DRAWING_COPY_UNLINKED of a step that failed after an
// earlier one stood: the copy was written in planID as itemID, but the
// board's link wasn't written or advanced (FS-KP5R3 R33, R63, R76). The
// problem names that copy in its `copy` member, so the caller acts on it
// without re-reading the plan.
func Unlinked(op string, planID, itemID uuid.UUID, detail string) *Problem {
	return &Problem{
		Type:   "about:blank",
		Title:  http.StatusText(http.StatusServiceUnavailable),
		Status: http.StatusServiceUnavailable,
		Detail: op + ": " + detail,
		Code:   errcode.DrawingCopyUnlinked,
		Errors: []*huma.ErrorDetail{},
		Copy:   &UnlinkedCopy{PlanID: planID, ItemID: itemID},
	}
}

func containsFold(s, sub string) bool {
	for i := 0; i+len(sub) <= len(s); i++ {
		match := true
		for j := 0; j < len(sub); j++ {
			a, b := s[i+j], sub[j]
			if a >= 'A' && a <= 'Z' {
				a += 32
			}
			if b >= 'A' && b <= 'Z' {
				b += 32
			}
			if a != b {
				match = false
				break
			}
		}
		if match {
			return true
		}
	}
	return false
}

// CodeForStatus maps a bare HTTP status to a domain code. Used for errors huma
// raises itself (request validation, unmatched routes) where there is no
// underlying error to classify.
func CodeForStatus(status int) errcode.Code {
	switch status {
	case http.StatusBadRequest, http.StatusUnprocessableEntity:
		return errcode.ValidationFailed
	case http.StatusUnauthorized:
		return errcode.Unauthenticated
	case http.StatusForbidden:
		return errcode.Forbidden
	case http.StatusNotFound:
		return errcode.NotFound
	case http.StatusConflict:
		return errcode.AlreadyExists
	case http.StatusNotImplemented:
		return errcode.NotImplemented
	default:
		return errcode.Internal
	}
}

// bodyTooLargeKey is the operation Metadata key LimitBody stores its
// bodyLimit under, read back by CodeForOperation and DetailForOperation.
const bodyTooLargeKey = "apierr.bodyTooLarge"

// bodyLimit is what LimitBody records on an operation: the code a too-large
// body is refused with, and the real cap (MaxBodyBytes is one more).
type bodyLimit struct {
	code  errcode.Code
	limit int64
}

// LimitBody caps op's request body at exactly limit bytes and names the code
// a larger body is refused with (413). It is the one seam for a raised body
// limit (FS-KP5R3 R10, R63): huma's own 413 carries no domain code, so without
// it the refusal would leave as CodeForStatus's INTERNAL_ERROR.
//
// huma refuses a body that reaches MaxBodyBytes, so the cap is stored as
// limit+1: a body of limit bytes is read, one byte more is refused. 413 is
// added to op.Errors so the contract publishes it.
func LimitBody(op huma.Operation, limit int64, code errcode.Code) huma.Operation {
	op.MaxBodyBytes = limit + 1
	op.Metadata = maps.Clone(op.Metadata)
	if op.Metadata == nil {
		op.Metadata = map[string]any{}
	}
	op.Metadata[bodyTooLargeKey] = bodyLimit{code: code, limit: limit}
	if !slices.Contains(op.Errors, http.StatusRequestEntityTooLarge) {
		op.Errors = append(slices.Clone(op.Errors), http.StatusRequestEntityTooLarge)
	}
	return op
}

// opBodyLimit is the bodyLimit LimitBody recorded on op, if it did.
func opBodyLimit(op *huma.Operation) (bodyLimit, bool) {
	if op == nil {
		return bodyLimit{}, false
	}
	l, ok := op.Metadata[bodyTooLargeKey].(bodyLimit)
	return l, ok
}

// CodeForOperation is CodeForStatus for an error huma raised while serving op:
// a 413 on an operation capped through LimitBody carries that operation's
// code. op may be nil when huma has no operation in hand.
func CodeForOperation(op *huma.Operation, status int) errcode.Code {
	if l, ok := opBodyLimit(op); ok && status == http.StatusRequestEntityTooLarge {
		return l.code
	}
	return CodeForStatus(status)
}

// DetailForOperation is the detail for an error huma raised while serving op,
// msg being huma's own: a 413 on an operation capped through LimitBody states
// the real cap, where huma's message names MaxBodyBytes, one byte more.
func DetailForOperation(op *huma.Operation, status int, msg string) string {
	if l, ok := opBodyLimit(op); ok && status == http.StatusRequestEntityTooLarge {
		return fmt.Sprintf("request body is too large limit=%d bytes", l.limit)
	}
	return msg
}
