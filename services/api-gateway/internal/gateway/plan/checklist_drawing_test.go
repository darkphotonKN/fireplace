package plangw

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/darkphotonKN/fireplace/common/errcode"
	commongrpc "github.com/darkphotonKN/fireplace/common/grpcerror"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// FS-KP5R3 R43. plan-service refuses what a drawing never takes with
// ITEM_IS_A_DRAWING as an ErrorInfo detail on FailedPrecondition; the gateway
// adds no mapping, the detail alone surfaces as 400 · ITEM_IS_A_DRAWING. The
// request `type` stays an open string in the contract (narrowing it is a
// breaking change, charter D20), so `type: "drawing"` passes the edge and
// plan-service refuses it as invalid input: 400 · VALIDATION_FAILED.

type drawingItems struct {
	ChecklistsClient

	reached bool
}

func (f *drawingItems) CreateChecklist(ctx context.Context, planID, userID uuid.UUID, req CreateChecklistReq) (*ChecklistResp, error) {
	f.reached = true
	return nil, status.Error(codes.InvalidArgument, "invalid input: a drawing is not created through the item routes")
}

func (f *drawingItems) UpdateChecklist(ctx context.Context, planID, id, userID uuid.UUID, req UpdateChecklistReq) (*ChecklistResp, error) {
	f.reached = true
	return nil, commongrpc.WithCode(codes.FailedPrecondition, errcode.ItemIsADrawing, "a drawing is never done")
}

func TestUpdateChecklist_DoneOnADrawing_Is400ItemIsADrawing(t *testing.T) {
	resp := newDailyAPI(t, &drawingItems{}).Patch(itemURL(), map[string]any{"done": true})

	if resp.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400: %s", resp.Code, resp.Body.String())
	}
	if ct := resp.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/problem+json") {
		t.Errorf("content type = %q, want application/problem+json", ct)
	}
	if code := problemCode(t, resp); code != string(errcode.ItemIsADrawing) {
		t.Errorf("code = %q, want %q", code, errcode.ItemIsADrawing)
	}
}

func TestCreateChecklist_TypeDrawing_Is400ValidationFailedFromPlanService(t *testing.T) {
	f := &drawingItems{}

	resp := newDailyAPI(t, f).Post("/api/plans/"+uuid.NewString()+"/checklists",
		map[string]any{"description": "sketch", "type": "drawing"})

	if !f.reached {
		t.Fatal("the request never reached plan-service; the contract must leave type open")
	}
	if resp.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400: %s", resp.Code, resp.Body.String())
	}
	if code := problemCode(t, resp); code != string(errcode.ValidationFailed) {
		t.Errorf("code = %q, want %q", code, errcode.ValidationFailed)
	}
}
