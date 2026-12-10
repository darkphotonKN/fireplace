package drawing

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/darkphotonKN/fireplace/common/errcode"
	commongrpc "github.com/darkphotonKN/fireplace/common/grpcerror"
	"google.golang.org/grpc/codes"
)

// ErrVersionConflict: the stored version is not the one the save started
// from, so nothing was written (R12). The repository answers it; the service
// gives it its wire form.
var ErrVersionConflict = errors.New("drawing: version conflict")

// Repository is the plan_drawings table plus the item rows it sits beside.
type Repository interface {
	// Create inserts the drawing item, placed last in the plan, and its
	// document at version 1, in one transaction (R38). A missing plan is
	// commonconstants.ErrNotFound.
	Create(ctx context.Context, in CreateInput) (*Created, error)
	// Get answers ref's document. An item that is missing, in another plan,
	// archived or not a drawing is commonconstants.ErrNotFound (R39).
	Get(ctx context.Context, ref Ref) (*Document, error)
	// Save writes the document and thumbnail if the stored version is
	// in.ExpectedVersion, else ErrVersionConflict, and bumps the item's
	// updated_at (R40). The same document at the current version is a no-op
	// (R13). Not found as Get.
	Save(ctx context.Context, in SaveInput) (*Saved, error)
	// GetThumbnail answers ref's thumbnail and version (R41). Not found as
	// Get.
	GetThumbnail(ctx context.Context, ref Ref) (*StoredThumbnail, error)
}

type service struct {
	repo Repository
}

func NewService(repo Repository) *service {
	return &service{repo: repo}
}

// Create makes a drawing with its trimmed title, document and thumbnail
// (R38, R10, R42).
func (s *service) Create(ctx context.Context, in CreateInput) (*Created, error) {
	title, err := normalizeTitle(in.Title)
	if err != nil {
		return nil, err
	}
	if err := checkContent(in.Document, in.Thumbnail); err != nil {
		return nil, err
	}
	in.Title = title
	created, err := s.repo.Create(ctx, in)
	if err != nil {
		return nil, fmt.Errorf("drawing: create: %w", err)
	}
	return created, nil
}

// Get answers a drawing's document, unchanged (R39).
func (s *service) Get(ctx context.Context, ref Ref) (*Document, error) {
	doc, err := s.repo.Get(ctx, ref)
	if err != nil {
		return nil, fmt.Errorf("drawing: get: %w", err)
	}
	return doc, nil
}

// Save replaces a drawing's document and thumbnail under the version check
// (R40, R12, R13).
func (s *service) Save(ctx context.Context, in SaveInput) (*Saved, error) {
	if err := checkContent(in.Document, in.Thumbnail); err != nil {
		return nil, err
	}
	saved, err := s.repo.Save(ctx, in)
	if err != nil {
		return nil, domainError("drawing: save", err)
	}
	return saved, nil
}

// GetThumbnail answers a drawing's thumbnail alone (R41).
func (s *service) GetThumbnail(ctx context.Context, ref Ref) (*StoredThumbnail, error) {
	thumb, err := s.repo.GetThumbnail(ctx, ref)
	if err != nil {
		return nil, fmt.Errorf("drawing: get thumbnail: %w", err)
	}
	return thumb, nil
}

// normalizeTitle trims title and holds it to 1-MaxTitleLen code points (R38).
func normalizeTitle(title string) (string, error) {
	trimmed := strings.TrimSpace(title)
	if trimmed == "" {
		return "", invalid("drawing title must not be empty")
	}
	if n := utf8.RuneCountInString(trimmed); n > MaxTitleLen {
		return "", invalid(fmt.Sprintf("drawing title must be at most %d characters (got %d)", MaxTitleLen, n))
	}
	return trimmed, nil
}

// checkContent holds a document to the 2 MiB cap (R10) and a thumbnail to its
// type's signature and the 100 KiB cap (R42). The document's bytes are never
// read (ADR-0022): only its presence and size are checked.
func checkContent(document []byte, thumb Thumbnail) error {
	if len(document) == 0 {
		return invalid("drawing document must not be empty")
	}
	if len(document) > MaxDocumentBytes {
		return invalid(fmt.Sprintf("drawing document must be at most %d bytes (got %d)", MaxDocumentBytes, len(document)))
	}
	if len(thumb.Image) > MaxThumbnailBytes {
		return invalid(fmt.Sprintf("drawing thumbnail must be at most %d bytes (got %d)", MaxThumbnailBytes, len(thumb.Image)))
	}
	if !hasSignature(thumb) {
		return invalid(fmt.Sprintf("drawing thumbnail must be a WebP or PNG image whose bytes match its type (got type %q)", thumb.ContentType))
	}
	return nil
}

var pngSignature = []byte("\x89PNG\r\n\x1a\n")

// hasSignature reports whether the image starts with its content type's
// signature: RIFF....WEBP for WebP, the eight PNG bytes for PNG.
func hasSignature(t Thumbnail) bool {
	switch t.ContentType {
	case ThumbnailWebP:
		return len(t.Image) >= 12 && string(t.Image[0:4]) == "RIFF" && string(t.Image[8:12]) == "WEBP"
	case ThumbnailPNG:
		return bytes.HasPrefix(t.Image, pngSignature)
	default:
		return false
	}
}

func invalid(msg string) error {
	return fmt.Errorf("%w: %s", commonconstants.ErrInvalidInput, msg)
}

// domainError gives ErrVersionConflict its wire form, Aborted with
// VERSION_CONFLICT (R40); anything else keeps its sentinel for the shared
// mapper.
func domainError(op string, err error) error {
	if errors.Is(err, ErrVersionConflict) {
		return commongrpc.WithCode(codes.Aborted, errcode.VersionConflict, op+": "+err.Error())
	}
	return fmt.Errorf("%s: %w", op, err)
}
