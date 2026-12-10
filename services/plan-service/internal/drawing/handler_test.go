package drawing

import (
	"bytes"
	"context"
	"net"
	"testing"

	pb "github.com/darkphotonKN/fireplace/common/api/proto/plan"
	"github.com/google/uuid"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/status"
	"google.golang.org/grpc/test/bufconn"
)

// R38, R45: CreateDrawing hands the service the request's plan, title and
// content, and answers the drawing as a ChecklistItem with its version.
func TestCreateDrawing_MapsTheRequestAndTheItem(t *testing.T) {
	repo := &fakeRepo{}
	planID := uuid.New()

	got, err := NewHandler(NewService(repo)).CreateDrawing(context.Background(), &pb.CreateDrawingRequest{
		PlanId: planID.String(), UserId: uuid.NewString(), Title: "Sketch",
		Document: []byte(`{}`), Thumbnail: pngOf(16), ThumbnailType: ThumbnailPNG,
	})

	if err != nil {
		t.Fatalf("CreateDrawing: %v", err)
	}
	if repo.created.PlanID != planID || repo.created.Title != "Sketch" || repo.created.Thumbnail.ContentType != ThumbnailPNG {
		t.Fatalf("service got %+v", repo.created)
	}
	if got.GetVersion() != 1 || got.GetItem().GetType() != "drawing" || got.GetItem().GetPlanId() != planID.String() {
		t.Fatalf("response = %+v", got)
	}
}

// R37: CreateDrawing answers its item exactly as every item read does, down
// to an unset sequence (0) answered as "", not "0".
func TestCreateDrawing_AnswersTheItemAsEveryItemReadDoes(t *testing.T) {
	got, err := NewHandler(NewService(&fakeRepo{})).CreateDrawing(context.Background(), &pb.CreateDrawingRequest{
		PlanId: uuid.NewString(), UserId: uuid.NewString(), Title: "Sketch",
		Document: []byte(`{}`), Thumbnail: pngOf(16), ThumbnailType: ThumbnailPNG,
	})

	if err != nil {
		t.Fatalf("CreateDrawing: %v", err)
	}
	if seq := got.GetItem().GetSequence(); seq != "" {
		t.Fatalf("sequence 0 answered as %q, want \"\"", seq)
	}
}

// Every drawing RPC refuses a malformed id before touching the service.
func TestDrawingRPCs_MalformedIDs_AreInvalidArgument(t *testing.T) {
	repo := &fakeRepo{}
	h := NewHandler(NewService(repo))
	ctx := context.Background()
	plan, user := uuid.NewString(), uuid.NewString()

	_, createErr := h.CreateDrawing(ctx, &pb.CreateDrawingRequest{PlanId: "x", UserId: user})
	_, getErr := h.GetDrawing(ctx, &pb.GetDrawingRequest{PlanId: plan, UserId: user, ItemId: "x"})
	_, saveErr := h.SaveDrawing(ctx, &pb.SaveDrawingRequest{PlanId: plan, UserId: "x", ItemId: uuid.NewString()})
	_, thumbErr := h.GetDrawingThumbnail(ctx, &pb.GetDrawingThumbnailRequest{PlanId: "x", UserId: user, ItemId: uuid.NewString()})

	for name, err := range map[string]error{"create": createErr, "get": getErr, "save": saveErr, "thumbnail": thumbErr} {
		if status.Code(err) != codes.InvalidArgument {
			t.Errorf("%s: class = %v (%v), want InvalidArgument", name, status.Code(err), err)
		}
	}
	if repo.created != nil || repo.saved != nil {
		t.Fatal("a malformed request reached the repository")
	}
}

// drawingServer serves the drawing RPCs over a real gRPC server. The
// Unimplemented stub sits one level deeper than Handler, so Handler's
// methods win, as in plan-service's composition root.
type drawingServer struct {
	*Handler
	unimplemented
}

type unimplemented struct {
	pb.UnimplementedChecklistServiceServer
}

// R11, ADR-0022 Decision 4: a document at the 2 MiB cap with a thumbnail at
// the 100 KiB cap goes in, and the document comes back out, through a server
// and client with gRPC's default message size options.
func TestDrawingRPCs_CapSizedPayload_FitsDefaultGRPCOptions(t *testing.T) {
	repo := &fakeRepo{}
	lis := bufconn.Listen(1 << 20)
	srv := grpc.NewServer()
	pb.RegisterChecklistServiceServer(srv, drawingServer{Handler: NewHandler(NewService(repo))})
	go srv.Serve(lis) //nolint:errcheck // stopped below
	t.Cleanup(srv.Stop)
	conn, err := grpc.NewClient("passthrough:///bufnet",
		grpc.WithContextDialer(func(ctx context.Context, _ string) (net.Conn, error) { return lis.DialContext(ctx) }),
		grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	t.Cleanup(func() {
		if err := conn.Close(); err != nil {
			t.Errorf("close conn: %v", err)
		}
	})
	client := pb.NewChecklistServiceClient(conn)
	ref := &pb.GetDrawingRequest{PlanId: uuid.NewString(), UserId: uuid.NewString(), ItemId: uuid.NewString()}
	document := bytes.Repeat([]byte("x"), MaxDocumentBytes)

	_, saveErr := client.SaveDrawing(context.Background(), &pb.SaveDrawingRequest{
		PlanId: ref.PlanId, UserId: ref.UserId, ItemId: ref.ItemId,
		Document: document, Thumbnail: webpOf(MaxThumbnailBytes), ThumbnailType: ThumbnailWebP,
		ExpectedVersion: 1,
	})
	got, getErr := client.GetDrawing(context.Background(), ref)

	if saveErr != nil || getErr != nil {
		t.Fatalf("save = %v, get = %v; want both through", saveErr, getErr)
	}
	if !bytes.Equal(got.GetDocument(), document) || got.GetVersion() != 2 {
		t.Fatalf("got %d bytes at v%d, want the 2 MiB document at v2", len(got.GetDocument()), got.GetVersion())
	}
}
