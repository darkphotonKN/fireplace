package insights

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"

	commonhelpers "github.com/darkphotonKN/fireplace/common/utils"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

// videoStore keeps each plan's recommended videos in plan_video_suggestions:
// one row per plan, the whole set replaced by each refresh.
type videoStore struct {
	db *sqlx.DB
}

func NewVideoStore(db *sqlx.DB) *videoStore {
	return &videoStore{db: db}
}

// storedVideo is a video's shape in the videos JSONB column.
type storedVideo struct {
	Title       string `json:"title"`
	URL         string `json:"url"`
	Source      string `json:"source"`
	Type        string `json:"type"`
	Description string `json:"description"`
}

// GetVideos returns the plan's stored videos, or none when no refresh has
// stored any.
func (s *videoStore) GetVideos(ctx context.Context, planID uuid.UUID) ([]Video, error) {
	var raw []byte
	err := s.db.GetContext(ctx, &raw, `SELECT videos FROM plan_video_suggestions WHERE plan_id = $1`, planID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, commonhelpers.WrapDBErr("plan videos", "get", err)
	}

	var stored []storedVideo
	if err := json.Unmarshal(raw, &stored); err != nil {
		return nil, fmt.Errorf("plan videos: get: decode: %w", err)
	}
	videos := make([]Video, 0, len(stored))
	for _, v := range stored {
		videos = append(videos, Video(v))
	}
	return videos, nil
}

// SaveVideos stores videos as the plan's set, replacing any earlier one.
func (s *videoStore) SaveVideos(ctx context.Context, planID uuid.UUID, videos []Video) error {
	stored := make([]storedVideo, 0, len(videos))
	for _, v := range videos {
		stored = append(stored, storedVideo(v))
	}
	raw, err := json.Marshal(stored)
	if err != nil {
		return fmt.Errorf("plan videos: save: encode: %w", err)
	}

	_, err = s.db.ExecContext(ctx, `
	INSERT INTO plan_video_suggestions (plan_id, videos)
	VALUES ($1, $2)
	ON CONFLICT (plan_id) DO UPDATE SET videos = EXCLUDED.videos
	`, planID, raw)
	if err != nil {
		return commonhelpers.WrapDBErr("plan videos", "save", err)
	}
	return nil
}
