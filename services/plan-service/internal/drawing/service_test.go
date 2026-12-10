package drawing

import (
	"bytes"
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/darkphotonKN/fireplace/common/errcode"
	commongrpc "github.com/darkphotonKN/fireplace/common/grpcerror"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// fakeRepo plays the tables: it answers err when set, else records what it
// is asked to store.
type fakeRepo struct {
	err error

	created *CreateInput
	saved   *SaveInput
}

func (f *fakeRepo) Create(_ context.Context, in CreateInput) (*Created, error) {
	if f.err != nil {
		return nil, f.err
	}
	f.created = &in
	return &Created{Item: &Item{ID: uuid.New(), PlanID: in.PlanID, Description: in.Title, Type: "drawing"}, Version: 1}, nil
}

func (f *fakeRepo) Get(_ context.Context, ref Ref) (*Document, error) {
	if f.err != nil {
		return nil, f.err
	}
	if f.saved != nil {
		return &Document{ItemID: ref.ItemID, Document: f.saved.Document, Version: f.saved.ExpectedVersion + 1, UpdatedAt: time.Now()}, nil
	}
	return &Document{ItemID: ref.ItemID, Document: []byte(`{}`), Version: 1, UpdatedAt: time.Now()}, nil
}

func (f *fakeRepo) Save(_ context.Context, in SaveInput) (*Saved, error) {
	if f.err != nil {
		return nil, f.err
	}
	f.saved = &in
	return &Saved{Version: in.ExpectedVersion + 1, UpdatedAt: time.Now()}, nil
}

func (f *fakeRepo) GetThumbnail(_ context.Context, ref Ref) (*StoredThumbnail, error) {
	if f.err != nil {
		return nil, f.err
	}
	return &StoredThumbnail{Thumbnail: Thumbnail{Image: pngOf(10), ContentType: ThumbnailPNG}, Version: 1}, nil
}

// pngOf is n bytes that start with the PNG signature.
func pngOf(n int) []byte {
	sig := []byte("\x89PNG\r\n\x1a\n")
	return append(sig, bytes.Repeat([]byte{0}, n-len(sig))...)
}

// webpOf is n bytes that start with a RIFF....WEBP header.
func webpOf(n int) []byte {
	sig := []byte("RIFF\x00\x00\x00\x00WEBP")
	return append(sig, bytes.Repeat([]byte{0}, n-len(sig))...)
}

func validCreate() CreateInput {
	return CreateInput{
		PlanID:    uuid.New(),
		Title:     "Sketch",
		Document:  []byte(`{"shapes":[]}`),
		Thumbnail: Thumbnail{Image: webpOf(64), ContentType: ThumbnailWebP},
	}
}

func wireCode(err error) codes.Code { return status.Code(commongrpc.Status(err)) }

// R38, R10, R42: the title, document and thumbnail rules. Each refusal is
// InvalidArgument and stores nothing; each boundary is accepted.
func TestCreate_Rules(t *testing.T) {
	tests := []struct {
		name   string
		change func(*CreateInput)
		ok     bool
	}{
		{"valid webp", func(*CreateInput) {}, true},
		{"valid png", func(in *CreateInput) { in.Thumbnail = Thumbnail{Image: pngOf(64), ContentType: ThumbnailPNG} }, true},
		{"title of 200 characters", func(in *CreateInput) { in.Title = strings.Repeat("é", MaxTitleLen) }, true},
		{"document of exactly 2 MiB", func(in *CreateInput) { in.Document = bytes.Repeat([]byte("a"), MaxDocumentBytes) }, true},
		{"thumbnail of exactly 100 KiB", func(in *CreateInput) { in.Thumbnail.Image = webpOf(MaxThumbnailBytes) }, true},

		{"blank title", func(in *CreateInput) { in.Title = "   " }, false},
		{"title of 201 characters", func(in *CreateInput) { in.Title = strings.Repeat("é", MaxTitleLen+1) }, false},
		{"document over 2 MiB", func(in *CreateInput) { in.Document = bytes.Repeat([]byte("a"), MaxDocumentBytes+1) }, false},
		{"empty document", func(in *CreateInput) { in.Document = nil }, false},
		{"thumbnail over 100 KiB", func(in *CreateInput) { in.Thumbnail.Image = webpOf(MaxThumbnailBytes + 1) }, false},
		{"thumbnail with no signature", func(in *CreateInput) { in.Thumbnail.Image = []byte("GIF89a not an image") }, false},
		{"png bytes declared webp", func(in *CreateInput) { in.Thumbnail.Image = pngOf(64) }, false},
		{"riff that is not webp", func(in *CreateInput) { in.Thumbnail.Image = []byte("RIFF\x00\x00\x00\x00WAVEfmt ") }, false},
		{"unsupported content type", func(in *CreateInput) { in.Thumbnail.ContentType = "image/gif" }, false},
		{"empty thumbnail", func(in *CreateInput) { in.Thumbnail.Image = nil }, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			repo := &fakeRepo{}
			in := validCreate()
			tt.change(&in)

			_, err := NewService(repo).Create(context.Background(), in)

			if tt.ok {
				if err != nil || repo.created == nil {
					t.Fatalf("Create = %v, stored %v; want accepted", err, repo.created != nil)
				}
				return
			}
			if wireCode(err) != codes.InvalidArgument {
				t.Fatalf("class = %v (%v), want InvalidArgument", wireCode(err), err)
			}
			if repo.created != nil {
				t.Fatal("a refused create reached the repository")
			}
		})
	}
}

// R38: the title is stored trimmed.
func TestCreate_TrimsTheTitle(t *testing.T) {
	repo := &fakeRepo{}
	in := validCreate()
	in.Title = "  Floor plan \n"

	if _, err := NewService(repo).Create(context.Background(), in); err != nil {
		t.Fatalf("Create: %v", err)
	}
	if repo.created.Title != "Floor plan" {
		t.Fatalf("stored title %q, want %q", repo.created.Title, "Floor plan")
	}
}

// R40: a save holds to the create's document and thumbnail rules.
func TestSave_RefusesWhatCreateRefuses(t *testing.T) {
	repo := &fakeRepo{}
	in := SaveInput{
		Ref:             Ref{PlanID: uuid.New(), ItemID: uuid.New()},
		Document:        []byte(`{}`),
		Thumbnail:       Thumbnail{Image: []byte("not an image"), ContentType: ThumbnailPNG},
		ExpectedVersion: 1,
	}

	_, err := NewService(repo).Save(context.Background(), in)

	if wireCode(err) != codes.InvalidArgument || repo.saved != nil {
		t.Fatalf("class = %v, stored %v; want InvalidArgument and nothing stored", wireCode(err), repo.saved != nil)
	}
}

// R12, R40: a version mismatch is Aborted with VERSION_CONFLICT.
func TestSave_VersionConflict_IsAbortedWithItsCode(t *testing.T) {
	repo := &fakeRepo{err: fmt.Errorf("drawing repo: %w", ErrVersionConflict)}
	in := SaveInput{
		Ref:             Ref{PlanID: uuid.New(), ItemID: uuid.New()},
		Document:        []byte(`{}`),
		Thumbnail:       Thumbnail{Image: pngOf(16), ContentType: ThumbnailPNG},
		ExpectedVersion: 3,
	}

	_, err := NewService(repo).Save(context.Background(), in)

	st := commongrpc.Status(err)
	if status.Code(st) != codes.Aborted {
		t.Fatalf("class = %v (%v), want Aborted", status.Code(st), err)
	}
	if code, ok := commongrpc.DomainCode(st); !ok || code != errcode.VersionConflict {
		t.Fatalf("DomainCode = (%q, %v), want VERSION_CONFLICT", code, ok)
	}
}

// R39: the repository's not found keeps its sentinel, so it reaches the wire
// as NotFound.
func TestReads_NotFoundStaysNotFound(t *testing.T) {
	svc := NewService(&fakeRepo{err: commonconstants.ErrNotFound})
	ref := Ref{PlanID: uuid.New(), ItemID: uuid.New()}

	_, getErr := svc.Get(context.Background(), ref)
	_, thumbErr := svc.GetThumbnail(context.Background(), ref)

	if wireCode(getErr) != codes.NotFound || wireCode(thumbErr) != codes.NotFound {
		t.Fatalf("get = %v, thumbnail = %v; want NotFound for both", wireCode(getErr), wireCode(thumbErr))
	}
}
