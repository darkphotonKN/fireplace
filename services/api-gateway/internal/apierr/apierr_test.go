package apierr

import (
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"slices"
	"testing"

	"github.com/danielgtaylor/huma/v2"
	"github.com/darkphotonKN/fireplace/common/errcode"
	commongrpc "github.com/darkphotonKN/fireplace/common/grpcerror"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// A downstream service being unreachable is not a bug in the gateway, and a
// caller can do something about it — retry. Mapping it to 500 tells the caller
// "we are broken", which is both wrong and unactionable (FS-0004 R13).
func TestStatusFor_DownstreamUnavailable_Is503(t *testing.T) {
	err := status.Error(codes.Unavailable, "auth-service: connection refused")

	got, msg := StatusFor(err)

	if got != http.StatusServiceUnavailable {
		t.Fatalf("StatusFor(Unavailable) = %d, want %d", got, http.StatusServiceUnavailable)
	}
	if msg == "" {
		t.Fatal("StatusFor(Unavailable) returned an empty message")
	}
}

func TestCodeFor_DownstreamUnavailable_IsServiceUnavailable(t *testing.T) {
	err := status.Error(codes.Unavailable, "auth-service: connection refused")

	if got := CodeFor(err); got != errcode.ServiceUnavailable {
		t.Fatalf("CodeFor(Unavailable) = %q, want %q", got, errcode.ServiceUnavailable)
	}
}

// A wrapped gRPC status must map the same way — status.FromError unwraps %w
// chains, and every gateway client wraps before returning.
func TestStatusFor_WrappedUnavailable_Is503(t *testing.T) {
	err := fmt.Errorf("calling auth-service: %w", status.Error(codes.Unavailable, "down"))

	if got, _ := StatusFor(err); got != http.StatusServiceUnavailable {
		t.Fatalf("StatusFor(wrapped Unavailable) = %d, want %d", got, http.StatusServiceUnavailable)
	}
}

// The mappings that already worked must keep working — this test exists so a
// change to the Unavailable case cannot silently reorder the switch.
func TestStatusFor_ExistingMappingsUnchanged(t *testing.T) {
	tests := []struct {
		name string
		code codes.Code
		want int
	}{
		{"not found", codes.NotFound, http.StatusNotFound},
		{"already exists", codes.AlreadyExists, http.StatusConflict},
		{"invalid argument", codes.InvalidArgument, http.StatusBadRequest},
		{"unauthenticated", codes.Unauthenticated, http.StatusUnauthorized},
		{"permission denied", codes.PermissionDenied, http.StatusForbidden},
		{"unknown falls through", codes.Unknown, http.StatusInternalServerError},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got, _ := StatusFor(status.Error(tt.code, "x")); got != tt.want {
				t.Fatalf("StatusFor(%v) = %d, want %d", tt.code, got, tt.want)
			}
		})
	}
}

// ProblemFor is the single adapter every serialized handler routes through, so
// the status and the code must travel together. A 503 carrying INTERNAL_ERROR
// would pass any test that asserted only on status.
func TestProblemFor_Unavailable_CarriesBothStatusAndCode(t *testing.T) {
	p := ProblemFor("list users", status.Error(codes.Unavailable, "down"))

	if p.Status != http.StatusServiceUnavailable {
		t.Fatalf("Problem.Status = %d, want %d", p.Status, http.StatusServiceUnavailable)
	}
	if p.Code != errcode.ServiceUnavailable {
		t.Fatalf("Problem.Code = %q, want %q", p.Code, errcode.ServiceUnavailable)
	}
	if p.Errors == nil {
		t.Fatal("Problem.Errors is nil; it must be present and empty so clients never null-check")
	}
}

// FS-DF4ZB R52: the seam reads the domain code from the status detail before
// it falls back to the status class. The status itself still comes from the
// class, so a detailed status and an undetailed one of the same class share an
// HTTP status and differ only by code.
func TestProblemFor_ErrorSeam(t *testing.T) {
	const limitCode = errcode.Code("SOME_LIMIT_REACHED") // stands in for a later slice's code

	tests := []struct {
		name       string
		err        error
		wantStatus int
		wantCode   errcode.Code
	}{
		// Detail first, whatever the class.
		{"detail on ResourceExhausted", commongrpc.WithCode(codes.ResourceExhausted, limitCode, "cap reached"),
			http.StatusTooManyRequests, limitCode},
		{"detail on FailedPrecondition", commongrpc.WithCode(codes.FailedPrecondition, errcode.MemberIsOwner, "refused"),
			http.StatusBadRequest, errcode.MemberIsOwner},
		{"detail on NotFound", commongrpc.WithCode(codes.NotFound, limitCode, "gone"),
			http.StatusNotFound, limitCode},
		{"wrapped detail", fmt.Errorf("calling insights: %w", commongrpc.WithCode(codes.ResourceExhausted, limitCode, "x")),
			http.StatusTooManyRequests, limitCode},

		// The "name" rule must not capture a status that carries a detail.
		{"InvalidArgument with detail mentioning name", commongrpc.WithCode(codes.InvalidArgument, errcode.ValidationFailed, "parent item name is invalid"),
			http.StatusBadRequest, errcode.ValidationFailed},
		{"InvalidArgument with empty-reason detail mentioning name", commongrpc.WithCode(codes.InvalidArgument, "", "display name of the owner"),
			http.StatusBadRequest, errcode.ValidationFailed},

		// auth-service's profile-name failure sends no detail: unchanged.
		{"auth profile name, no detail", status.Error(codes.InvalidArgument, "display name must not be empty"),
			http.StatusBadRequest, errcode.ProfileNameEmpty},

		// New class fallbacks (no detail).
		{"ResourceExhausted, no detail", status.Error(codes.ResourceExhausted, "x"),
			http.StatusTooManyRequests, errcode.Internal},
		{"FailedPrecondition, no detail", status.Error(codes.FailedPrecondition, "x"),
			http.StatusBadRequest, errcode.ValidationFailed},

		// Existing class mappings, unchanged.
		{"NotFound", status.Error(codes.NotFound, "x"), http.StatusNotFound, errcode.NotFound},
		{"AlreadyExists", status.Error(codes.AlreadyExists, "x"), http.StatusConflict, errcode.AlreadyExists},
		{"InvalidArgument", status.Error(codes.InvalidArgument, "x"), http.StatusBadRequest, errcode.ValidationFailed},
		{"Unauthenticated", status.Error(codes.Unauthenticated, "x"), http.StatusUnauthorized, errcode.Unauthenticated},
		{"PermissionDenied", status.Error(codes.PermissionDenied, "x"), http.StatusForbidden, errcode.Forbidden},
		{"Unavailable", status.Error(codes.Unavailable, "x"), http.StatusServiceUnavailable, errcode.ServiceUnavailable},
		{"Unknown", status.Error(codes.Unknown, "x"), http.StatusInternalServerError, errcode.Internal},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			p := ProblemFor("op", tt.err)

			if p.Status != tt.wantStatus {
				t.Errorf("Problem.Status = %d, want %d", p.Status, tt.wantStatus)
			}
			if p.Code != tt.wantCode {
				t.Errorf("Problem.Code = %q, want %q", p.Code, tt.wantCode)
			}
		})
	}
}

// FS-KP5R3 R10, R63: an operation that opts into a body cap through LimitBody
// accepts a body of exactly limit bytes (huma refuses at its MaxBodyBytes, so
// the stored limit is one more), publishes 413, and its 413 carries the code
// it chose. Every other status, and a 413 on an operation that did not opt
// in, keeps CodeForStatus's answer.
func TestLimitBody_413CarriesTheOperationsCode(t *testing.T) {
	const limit = 2 << 20
	const tooLarge = errcode.Code("SOME_THING_TOO_LARGE") // stands in for a caller's code

	op := LimitBody(huma.Operation{OperationID: "put", Errors: []int{http.StatusConflict}}, limit, tooLarge)

	if op.MaxBodyBytes != limit+1 {
		t.Errorf("MaxBodyBytes = %d, want %d (huma refuses a body of exactly MaxBodyBytes)", op.MaxBodyBytes, limit+1)
	}
	if !slices.Contains(op.Errors, http.StatusRequestEntityTooLarge) || !slices.Contains(op.Errors, http.StatusConflict) {
		t.Errorf("Errors = %v, want the operation's own plus 413", op.Errors)
	}

	tests := []struct {
		name   string
		op     *huma.Operation
		status int
		want   errcode.Code
	}{
		{"opted in, 413", &op, http.StatusRequestEntityTooLarge, tooLarge},
		{"opted in, 422", &op, http.StatusUnprocessableEntity, errcode.ValidationFailed},
		{"not opted in, 413", &huma.Operation{}, http.StatusRequestEntityTooLarge, errcode.Internal},
		{"no operation, 413", nil, http.StatusRequestEntityTooLarge, errcode.Internal},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := CodeForOperation(tt.op, tt.status); got != tt.want {
				t.Errorf("CodeForOperation(%d) = %q, want %q", tt.status, got, tt.want)
			}
		})
	}
}

// problemKeys is a problem's wire members, as a client parses them.
func problemKeys(t *testing.T, p *Problem) map[string]json.RawMessage {
	t.Helper()
	b, err := json.Marshal(p)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	var m map[string]json.RawMessage
	if err := json.Unmarshal(b, &m); err != nil {
		t.Fatalf("unmarshal %s: %v", b, err)
	}
	return m
}

// FS-KP5R3 R33, R63, R76 (D21): a copy written whose board link wasn't is
// 503 DRAWING_COPY_UNLINKED, and the problem names the copy that stands in
// its camelCase `copy` member, with errors present and empty.
func TestUnlinked_Is503WithTheCopy(t *testing.T) {
	planID, itemID := uuid.New(), uuid.New()

	p := Unlinked("copy", planID, itemID, "saved, not linked")

	if p.Status != http.StatusServiceUnavailable || p.Code != errcode.DrawingCopyUnlinked {
		t.Fatalf("problem = %d %q, want 503 %q", p.Status, p.Code, errcode.DrawingCopyUnlinked)
	}
	m := problemKeys(t, p)
	var copy struct {
		PlanID uuid.UUID `json:"planId"`
		ItemID uuid.UUID `json:"itemId"`
	}
	if err := json.Unmarshal(m["copy"], &copy); err != nil || copy.PlanID != planID || copy.ItemID != itemID {
		t.Fatalf("copy = %s, want {planId: %s, itemId: %s}", m["copy"], planID, itemID)
	}
	if string(m["errors"]) != "[]" {
		t.Fatalf("errors = %s, want []", m["errors"])
	}
}

// R76: `copy` is present only with DRAWING_COPY_UNLINKED. Every other problem
// leaves with exactly the members it had before, so no existing body changes.
func TestProblem_OrdinaryProblemsHaveNoCopyMember(t *testing.T) {
	problems := map[string]*Problem{
		"ProblemFor": ProblemFor("op", status.Error(codes.Unavailable, "down")),
		"Refusal":    Refusal("op", errcode.ValidationFailed, "no"),
		"Conflict":   Conflict("op", errcode.VersionConflict, "stale"),
	}
	want := []string{"code", "detail", "errors", "status", "title", "type"}
	for name, p := range problems {
		t.Run(name, func(t *testing.T) {
			m := problemKeys(t, p)
			got := slices.Sorted(maps.Keys(m))
			if !slices.Equal(got, want) {
				t.Fatalf("members = %v, want %v", got, want)
			}
		})
	}
}

// FS-Y3QMN R41: a refusal of the role policy carries its code, and the code
// decides the status: a feature off for the role is 403, a spent allowance or
// guest bound 429. An unknown code is a programming error, so it is a 500.
func TestRoleRefusal_StatusFollowsTheCode(t *testing.T) {
	tests := []struct {
		code errcode.Code
		want int
	}{
		{errcode.FeatureNotInRole, http.StatusForbidden},
		{errcode.AllowanceExhausted, http.StatusTooManyRequests},
		{errcode.GuestLimitReached, http.StatusTooManyRequests},
		{errcode.NotFound, http.StatusInternalServerError},
	}
	for _, tt := range tests {
		t.Run(string(tt.code), func(t *testing.T) {
			p := RoleRefusal("createPlan", tt.code, "creating plans is for members")
			if p.Status != tt.want || p.Title != http.StatusText(tt.want) {
				t.Errorf("status %d %q, want %d %q", p.Status, p.Title, tt.want, http.StatusText(tt.want))
			}
			if p.Code != tt.code || p.Detail != "createPlan: creating plans is for members" || p.Errors == nil {
				t.Errorf("problem = %+v", p)
			}
		})
	}
}
