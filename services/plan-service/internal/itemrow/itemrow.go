// Package itemrow is a checklist item's row and its one wire form. Every
// package that answers a ChecklistItem (checklistitem, drawing) maps it here,
// so an item reads the same whichever RPC returns it. It depends on nothing
// in this service, so those packages share it without depending on each
// other.
package itemrow

import (
	"strconv"
	"time"

	pb "github.com/darkphotonKN/fireplace/common/api/proto/plan"
	"github.com/google/uuid"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// Item mirrors the checklist_items table.
type Item struct {
	ID          uuid.UUID  `db:"id" json:"id"`
	PlanID      uuid.UUID  `db:"plan_id" json:"plan_id"`
	Description string     `db:"description" json:"description"`
	Done        bool       `db:"done" json:"done"`
	Sequence    int        `db:"sequence" json:"sequence"`
	Type        string     `db:"type" json:"type"`
	ParentID    *uuid.UUID `db:"parent_id" json:"parent_id,omitempty"`
	StartDate   *time.Time `db:"start_date" json:"start_date,omitempty"`
	DueDate     *time.Time `db:"due_date" json:"due_date,omitempty"`
	Intention   *string    `db:"intention" json:"intention,omitempty"`
	Summary     *string    `db:"summary" json:"summary,omitempty"`
	Scope       string     `db:"scope" json:"scope"`
	Archived    bool       `db:"archived" json:"archived"`
	CreatedAt   time.Time  `db:"created_at" json:"created_at"`
	UpdatedAt   time.Time  `db:"updated_at" json:"updated_at"`
}

// ToProto answers i as a ChecklistItem. Unset optional fields stay unset.
func ToProto(i *Item) *pb.ChecklistItem {
	out := &pb.ChecklistItem{
		Id:          i.ID.String(),
		PlanId:      i.PlanID.String(),
		Description: i.Description,
		Done:        i.Done,
		Sequence:    fmtSequence(i.Sequence),
		Type:        i.Type,
		Scope:       i.Scope,
		Archived:    i.Archived,
		CreatedAt:   timestamppb.New(i.CreatedAt),
		UpdatedAt:   timestamppb.New(i.UpdatedAt),
		Intention:   i.Intention,
		Summary:     i.Summary,
	}
	if i.ParentID != nil {
		s := i.ParentID.String()
		out.ParentId = &s
	}
	if i.StartDate != nil {
		out.StartDate = timestamppb.New(*i.StartDate)
	}
	if i.DueDate != nil {
		out.DueDate = timestamppb.New(*i.DueDate)
	}
	return out
}

// fmtSequence converts the int sequence to a string for the proto field, 0
// (unset) as "". The monolith stored sequences as ints in the DB; the proto is
// a string so the client can carry alphanumeric ordering keys in the future
// without breaking.
func fmtSequence(seq int) string {
	if seq == 0 {
		return ""
	}
	return strconv.Itoa(seq)
}
