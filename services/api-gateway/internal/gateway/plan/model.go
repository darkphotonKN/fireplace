package plangw

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"
)

// Relation is the caller's relation to one plan, as plan-service answers it
// (ADR-0015 §1). The gateway decides what each relation may do.
type Relation string

const (
	RelationNone   Relation = "none"
	RelationOwner  Relation = "owner"
	RelationMember Relation = "member"
)

// --- HTTP request shapes (kept 1:1 with the monolith API the FE expects) ---

// CreatePlanReq is the body for POST /plans.
//
// The omitempty on Description is CONTRACT, not formatting. Huma derives
// "required" from the absence of omitempty, while gin derives it from
// binding:"required" — two independent mechanisms. Description was never
// required by gin but carried no omitempty, so serializing it as-is would have
// published it as required and returned 422 to anyone who trusted the document.
type CreatePlanReq struct {
	Name        string `json:"name" binding:"required"`
	Focus       string `json:"focus" binding:"required"`
	Description string `json:"description,omitempty"`
	PlanType    string `json:"planType" binding:"required"`
}

type UpdatePlanReq struct {
	Name        *string `json:"name,omitempty"`
	Focus       *string `json:"focus,omitempty"`
	Description *string `json:"description,omitempty"`
	DailyReset  *bool   `json:"dailyReset,omitempty"`
}

type SearchParam struct {
	Term   string `form:"term" binding:"required"`
	Limit  string `form:"limit"`
	Offset string `form:"offset"`
}

// CreateChecklistReq is the body for POST /plans/{id}/checklists.
//
// Validation at this edge is shape-only (gin binding). The conditional/domain
// rules below are enforced downstream by plan-service and are described here in
// prose — they are deliberately NOT encoded in the schema (see
// docs/api-conventions.md):
//   - A parent referenced by parentId must be a top-level item in the SAME plan
//     (two-tier maximum) — see plan-service checklistitem.validateParent.
type CreateChecklistReq struct {
	// Free-text item description.
	Description string `json:"description" example:"Write the integration test plan"`
	// Item scope. Optional; plan-service defaults it to "longterm". "daily" is
	// retired (FS-02JBZ R51): still a legal value, refused downstream with
	// 400 DAILY_SCOPE_RETIRED.
	Scope *string `json:"scope,omitempty" enums:"daily,longterm" example:"longterm"`
	// Item type. Optional; plan-service defaults it to "task".
	Type *string `json:"type,omitempty" enums:"task,note" example:"task"`
	// Optional parent item id for nesting. Must reference a top-level item in the
	// same plan (enforced downstream).
	ParentID *uuid.UUID `json:"parentId,omitempty" format:"uuid" example:"550e8400-e29b-41d4-a716-446655440000"`
}

// UpdateChecklistReq is the body for PATCH /plans/{id}/checklists/{checklist_id}.
// Every field is optional (partial update). parentId uses three-state JSON
// semantics (omit = leave, null = clear, value = set).
//
// Conditional/domain rules enforced downstream (prose, not schema):
//   - Converting a parent item to type "note" is rejected if it has children.
//   - Re-parenting is rejected unless the target is a top-level item in the same
//     plan and this item has no children of its own (two-tier maximum).
type UpdateChecklistReq struct {
	Description *string `json:"description,omitempty" example:"Updated description"`
	Done        *bool   `json:"done,omitempty" example:"true"`
	Scope       *string `json:"scope,omitempty" enums:"daily,longterm" example:"longterm"`
	Archived    *bool   `json:"archived,omitempty" example:"false"`
	Type        *string `json:"type,omitempty" enums:"task,note" example:"task"`
	// Parent item id: send a UUID to re-parent, null to clear, or omit to leave
	// unchanged.
	//
	// No `example` tag: huma parses example as JSON for a non-string Go kind, and
	// OptUUID is a struct, so a bare uuid string there PANICS the generator. The
	// example belongs in the schema hook, where it is emitted against the
	// published type rather than the Go one.
	ParentID OptUUID `json:"parentId,omitempty"`
	// Free text the item carries. Omit to leave it unchanged; send a string to
	// set it. plan-service trims it and stores an empty result as null, and
	// rejects a trimmed value over 280 characters with 400 (a domain rule, so
	// deliberately not a schema maxLength — ADR-0005).
	Intention *string `json:"intention,omitempty" doc:"Free text the item carries. Omit to leave it unchanged; send a string to set it. The server trims it, an empty result clears it, and more than 280 characters after trimming is rejected with 400." example:"Prove the plan works end to end"`
	// The short summary a note carries (FS-PGG2N R2, R3). Omit to leave it
	// unchanged; send a string to set it. plan-service trims it and stores an
	// empty result as null. A trimmed value over 280 characters, or a non-empty
	// value for an item that is or becomes a task, is 400. Both are domain
	// rules, so deliberately not a schema maxLength (ADR-0005).
	Summary *string `json:"summary,omitempty" doc:"The short summary a note carries. Omit to leave it unchanged; send a string to set it. The server trims it and an empty result clears it. More than 280 characters after trimming, or a non-empty summary for an item that is or becomes a task, is rejected with 400." example:"Three ideas for the launch, ranked"`
}

// UpdateDatesReq is the body for PATCH /plans/{id}/checklists/{checklist_id}/dates.
//
// Both fields are OPTIONAL and use three-state JSON semantics: omit the key to
// leave a date unchanged, send null to clear it, or send a "YYYY-MM-DD" string
// to set it.
//
// Conditional domain rule (enforced downstream by plan-service, NOT in this
// schema): when both dates are present, startDate must be on or before dueDate.
// This rule is intentionally expressed in prose rather than as a schema
// constraint — the spec is a shape contract, not a validator. See
// docs/api-conventions.md.
type UpdateDatesReq struct {
	// New start date "YYYY-MM-DD", null to clear, or omit to leave unchanged.
	// Format and example come from the schema hook — see ParentID above for why
	// they cannot be struct tags on a three-state type.
	StartDate OptDate `json:"startDate,omitempty"`
	// New due date "YYYY-MM-DD", null to clear, or omit to leave unchanged. Must
	// be on or after startDate when both are present (enforced downstream).
	DueDate OptDate `json:"dueDate,omitempty"`
}

type ArchiveReq struct {
	Archived bool `json:"archived" example:"true"`
}

// ReorderChecklistReq is the body for PATCH /plans/{id}/checklists/order.
//
// It carries the COMPLETE, final order of ONE sibling set (FS-0009 R2.1), which
// is why none of its fields is optional: a partial order would have to be merged
// with what the server holds, and merging is exactly what this design refuses.
//
// parentId is required AND nullable — null addresses the plan's top-level set
// for the scope, a uuid addresses that parent's children. It is a plain pointer
// rather than an OptUUID because there is no third "omitted" state to express:
// leaving it out is a 422, not "leave unchanged".
//
// Conditional/domain rules enforced downstream (prose, not schema, per ADR-0005):
//   - ids must be exactly a permutation of the addressed set — no missing member,
//     no id from another parent, scope or plan.
type ReorderChecklistReq struct {
	// Which of the plan's two lists the set belongs to.
	Scope string `json:"scope" enum:"daily,longterm" example:"daily"`
	// The parent whose children are being ordered, or null for the top-level set.
	// nullable is explicit: huma publishes a *uuid.UUID as a plain string, so
	// without the tag the document would forbid the null that addresses the
	// top-level set — and a generated client would be right to refuse to send it.
	ParentID *uuid.UUID `json:"parentId" format:"uuid" nullable:"true" example:"550e8400-e29b-41d4-a716-446655440000"`
	// Every member of the set, in the order it should be stored. The server
	// writes dense positions 1..N over them.
	// format applies to the ITEMS of an array field in huma, which is what makes
	// the document say uuid[] rather than string[].
	IDs []uuid.UUID `json:"ids" format:"uuid" minItems:"1" uniqueItems:"true" nullable:"false"`
}

// OptUUID distinguishes absent / null / value in JSON. Ported from the
// monolith's checklistitems.optUUID so FE indent/outdent semantics survive.
type OptUUID struct {
	Present bool
	Valid   bool
	Value   uuid.UUID
}

func (o *OptUUID) UnmarshalJSON(data []byte) error {
	o.Present = true
	if string(data) == "null" {
		o.Valid = false
		return nil
	}
	var s string
	if err := json.Unmarshal(data, &s); err != nil {
		return fmt.Errorf("parentId must be a UUID string or null: %w", err)
	}
	id, err := uuid.Parse(s)
	if err != nil {
		return fmt.Errorf("parentId is not a valid UUID: %w", err)
	}
	o.Valid = true
	o.Value = id
	return nil
}

// OptDate likewise distinguishes the three JSON states for date fields.
type OptDate struct {
	Present bool
	Valid   bool
	Value   time.Time
}

func (o *OptDate) UnmarshalJSON(data []byte) error {
	o.Present = true
	if string(data) == "null" {
		o.Valid = false
		return nil
	}
	var s string
	if err := json.Unmarshal(data, &s); err != nil {
		return fmt.Errorf("date must be a string or null: %w", err)
	}
	if i := strings.Index(s, "T"); i > 0 {
		s = s[:i]
	}
	t, err := time.ParseInLocation("2006-01-02", s, time.UTC)
	if err != nil {
		return fmt.Errorf("date must be YYYY-MM-DD: %w", err)
	}
	o.Valid = true
	o.Value = t
	return nil
}

// --- HTTP response shapes (match monolith JSON field names exactly) ---

type PlanResp struct {
	ID          uuid.UUID `json:"id"`
	UserID      uuid.UUID `json:"userId"`
	Name        string    `json:"name"`
	Focus       string    `json:"focus"`
	Description string    `json:"description"`
	PlanType    string    `json:"planType"`
	DailyReset  bool      `json:"dailyReset"`
	// Relation is the caller's relation to this plan (FS-12ZMF R23, D14), so the
	// client picks its controls without a second call. Never "none": a plan the
	// caller has no relation to is never returned. Set by the handler, which
	// knows the caller; plan-service's Plan message does not carry it.
	Relation Relation `json:"relation" enum:"owner,member" doc:"The caller's relation to this plan: owner, or member of a plan shared with them."`
	// camelCase, matching UserResponse, ProfileResponse and ChecklistResp's own
	// startDate/dueDate. These were the last snake_case keys on the surface —
	// publishing one entity under two spellings is a defect the retrofit would
	// introduce rather than preserve, so it is corrected here (FS-0004 R6's
	// exception, same as the users group). The frontend reads neither field.
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

type ChecklistResp struct {
	ID          uuid.UUID  `json:"id" format:"uuid" example:"3f1a2b3c-4d5e-6f70-8192-a3b4c5d6e7f8"`
	Description string     `json:"description" example:"Write the integration test plan"`
	Done        bool       `json:"done" example:"false"`
	Sequence    string     `json:"sequence" example:"1"`
	Type        string     `json:"type" enum:"task,note,drawing" example:"task" doc:"task, note or drawing. A drawing is never created or retyped through the item routes"`
	ParentID    *uuid.UUID `json:"parentId,omitempty" format:"uuid"`
	StartDate   *time.Time `json:"startDate,omitempty" format:"date-time"`
	DueDate     *time.Time `json:"dueDate,omitempty" format:"date-time"`
	Intention   *string    `json:"intention,omitempty" doc:"Free text the item carries; omitted when unset." example:"Prove the plan works end to end"`
	Summary     *string    `json:"summary,omitempty" doc:"The short summary a note carries; omitted when unset. Only a note has one." example:"Three ideas for the launch, ranked"`
	Scope       string     `json:"scope" enum:"daily,longterm" example:"daily"`
	Archived    bool       `json:"archived" example:"false"`
	// camelCase, matching every other published entity. This type already spelled
	// startDate/dueDate in camelCase, so its own timestamps were the outlier.
	// Nothing in the client reads either field.
	CreatedAt time.Time `json:"createdAt" format:"date-time"`
	UpdatedAt time.Time `json:"updatedAt" format:"date-time"`
	PlanID    uuid.UUID `json:"planId" format:"uuid" example:"550e8400-e29b-41d4-a716-446655440000"`
}

// --- Published schemas for the three-state types -------------------------
//
// OptUUID and OptDate are {Present, Valid, Value} in Go so a handler can tell
// "omitted" from "explicitly null". That is an IMPLEMENTATION detail; on the
// wire these have always been a string or null.
//
// Huma derives schemas from struct SHAPE, so without these hooks it publishes
// an object requiring Present/Valid/Value — a document from which a generated
// client would send {"parentId":{"Present":true,"Valid":true,"Value":"…"}},
// and every real request would fail strict validation. Implementing
// huma.SchemaProvider is what keeps the published contract equal to the wire
// format that already shipped.
//
// What the schema CANNOT express: JSON Schema distinguishes null from a value,
// but "omitted" is only the absence of the field from `required`. The third
// state therefore lives in prose on each field, which is why these types are
// never listed as required.

// Schema publishes OptUUID as a nullable uuid string.
func (OptUUID) Schema(huma.Registry) *huma.Schema {
	return &huma.Schema{
		Type:        "string",
		Format:      "uuid",
		Nullable:    true,
		Description: "Send a UUID to set it, null to clear it, or omit the field to leave it unchanged.",
		Examples:    []any{"550e8400-e29b-41d4-a716-446655440000"},
	}
}

// Schema publishes OptDate as a nullable date string.
func (OptDate) Schema(huma.Registry) *huma.Schema {
	return &huma.Schema{
		Type:        "string",
		Format:      "date",
		Nullable:    true,
		Description: "Send a \"YYYY-MM-DD\" date to set it, null to clear it, or omit the field to leave it unchanged.",
		Examples:    []any{"2026-06-01"},
	}
}
