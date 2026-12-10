package drawing

import (
	"context"
	"fmt"

	pb "github.com/darkphotonKN/fireplace/common/api/proto/plan"
	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	commongrpc "github.com/darkphotonKN/fireplace/common/grpcerror"
	"github.com/darkphotonKN/fireplace/services/plan-service/internal/itemrow"
	"github.com/google/uuid"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// Service is the drawing rules the handler serves.
type Service interface {
	Create(ctx context.Context, in CreateInput) (*Created, error)
	Get(ctx context.Context, ref Ref) (*Document, error)
	Save(ctx context.Context, in SaveInput) (*Saved, error)
	GetThumbnail(ctx context.Context, ref Ref) (*StoredThumbnail, error)
}

// Handler serves ChecklistService's drawing RPCs. Like notecomment's, it
// deliberately does not embed pb.UnimplementedChecklistServiceServer: the
// composition root joins it with checklistitem's handler, which does, into
// one ChecklistService server.
type Handler struct {
	service Service
}

func NewHandler(s Service) *Handler {
	return &Handler{service: s}
}

func (h *Handler) CreateDrawing(ctx context.Context, req *pb.CreateDrawingRequest) (*pb.CreateDrawingResponse, error) {
	const op = "drawing: create"
	planID, err := parseID("plan_id", req.GetPlanId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	if _, err := parseID("user_id", req.GetUserId()); err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	created, err := h.service.Create(ctx, CreateInput{
		PlanID:    planID,
		Title:     req.GetTitle(),
		Document:  req.GetDocument(),
		Thumbnail: Thumbnail{Image: req.GetThumbnail(), ContentType: req.GetThumbnailType()},
	})
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	return &pb.CreateDrawingResponse{Item: itemrow.ToProto(created.Item), Version: created.Version}, nil
}

func (h *Handler) GetDrawing(ctx context.Context, req *pb.GetDrawingRequest) (*pb.GetDrawingResponse, error) {
	const op = "drawing: get"
	ref, err := parseRef(req.GetPlanId(), req.GetItemId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	doc, err := h.service.Get(ctx, ref)
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	return &pb.GetDrawingResponse{
		ItemId:    doc.ItemID.String(),
		Document:  doc.Document,
		Version:   doc.Version,
		UpdatedAt: timestamppb.New(doc.UpdatedAt),
	}, nil
}

func (h *Handler) SaveDrawing(ctx context.Context, req *pb.SaveDrawingRequest) (*pb.SaveDrawingResponse, error) {
	const op = "drawing: save"
	ref, err := parseRef(req.GetPlanId(), req.GetItemId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	saved, err := h.service.Save(ctx, SaveInput{
		Ref:             ref,
		Document:        req.GetDocument(),
		Thumbnail:       Thumbnail{Image: req.GetThumbnail(), ContentType: req.GetThumbnailType()},
		ExpectedVersion: req.GetExpectedVersion(),
	})
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	return &pb.SaveDrawingResponse{Version: saved.Version, UpdatedAt: timestamppb.New(saved.UpdatedAt)}, nil
}

func (h *Handler) GetDrawingThumbnail(ctx context.Context, req *pb.GetDrawingThumbnailRequest) (*pb.GetDrawingThumbnailResponse, error) {
	const op = "drawing: get thumbnail"
	ref, err := parseRef(req.GetPlanId(), req.GetItemId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	thumb, err := h.service.GetThumbnail(ctx, ref)
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	return &pb.GetDrawingThumbnailResponse{Image: thumb.Image, ContentType: thumb.ContentType, Version: thumb.Version}, nil
}

// parseRef parses the (plan, item) a drawing RPC addresses, and checks the
// caller it carries (R45) is a uuid.
func parseRef(rawPlan, rawItem, rawUser string) (Ref, error) {
	planID, err := parseID("plan_id", rawPlan)
	if err != nil {
		return Ref{}, err
	}
	itemID, err := parseID("item_id", rawItem)
	if err != nil {
		return Ref{}, err
	}
	if _, err := parseID("user_id", rawUser); err != nil {
		return Ref{}, err
	}
	return Ref{PlanID: planID, ItemID: itemID}, nil
}

func parseID(field, raw string) (uuid.UUID, error) {
	id, err := uuid.Parse(raw)
	if err != nil {
		return uuid.Nil, fmt.Errorf("%w: %s %q", commonconstants.ErrUUIDCouldNotBeParsed, field, raw)
	}
	return id, nil
}
