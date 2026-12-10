package insights

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	commonhelpers "github.com/darkphotonKN/fireplace/common/utils"
	"github.com/darkphotonKN/fireplace/services/insights-service/internal/ai"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

// searchTermCount is how many video search terms buildVideoSearchPrompt asks
// for; it sizes the parsed slice.
const searchTermCount = 3

// ContentGenerator is the LLM seam: anything that turns a prompt into text.
// Implemented by ai.Generator, which pairs a fixed system prompt with a client
// and is metered: it refuses with ai.ErrBudgetExhausted over the global token
// budget and records each attempt's usage under call (FS-02JBZ R31–R33).
type ContentGenerator interface {
	Generate(ctx context.Context, call ai.Call, prompt string) (string, error)
}

// VideoFinder resolves generated search terms into concrete videos. Implemented
// by the ported YouTube finder; the composition root supplies the concrete.
type VideoFinder interface {
	FindVideos(ctx context.Context, searchTerms []string) ([]Video, error)
}

// VideoRefreshCap is how many Refresh videos presses one person gets per
// server UTC day, across all their plans. It bounds what one account can spend
// of the platform's token budget on videos.
const VideoRefreshCap = 5

// ErrVideoRefreshLimitReached: the person's VideoRefreshCap refreshes for the
// day are spent. Nothing is generated and the stored videos are untouched.
var ErrVideoRefreshLimitReached = errors.New("insights: video refresh limit reached")

// VideoStore keeps the videos the last refresh found, one set per plan, and
// counts each person's refreshes per day. A plan with nothing stored has no
// videos (nil). The concrete is NewVideoStore.
type VideoStore interface {
	GetVideos(ctx context.Context, planID uuid.UUID) ([]Video, error)
	SaveVideos(ctx context.Context, planID uuid.UUID, videos []Video) error
	// SpendRefresh takes one of userID's refreshes for day's date. The check
	// and the increment are one atomic step: with VideoRefreshCap spent it
	// fails with ErrVideoRefreshLimitReached and counts nothing.
	SpendRefresh(ctx context.Context, userID uuid.UUID, day time.Time) error
	// ReturnRefresh gives back one spent refresh, for a refresh that stored
	// nothing. With nothing spent it does nothing.
	ReturnRefresh(ctx context.Context, userID uuid.UUID, day time.Time) error
}

// PlanGateway is the slice of plan-service this package depends on. Tests can
// substitute a fake.
type PlanGateway interface {
	GetPlanContext(ctx context.Context, planID, userID uuid.UUID) (*PlanContext, error)
}

// Repository is the persistence seam for insights. The consumer owns the
// abstraction (DIP); the concrete *repository is injected at SetupServices.
type Repository interface {
	Create(ctx context.Context, param CreateInsightParam) error
	CreateTx(ctx context.Context, tx *sqlx.Tx, param CreateInsightParam) error
}

type Service struct {
	plans PlanGateway
	// Two generators, one per system prompt — mirroring the gateway, which built
	// a separate insights service around each. checklistGen backs the suggestion
	// RPCs; searchTermGen backs the video search-term step.
	checklistGen  ContentGenerator
	searchTermGen ContentGenerator
	videos        VideoFinder
	videoStore    VideoStore
	inboxService  InboxService
	cache         Cache
	repo          Repository
	db            *sqlx.DB
}

func NewService(plans PlanGateway, checklistGen, searchTermGen ContentGenerator, videos VideoFinder, videoStore VideoStore, cache Cache, repo Repository, db *sqlx.DB) *Service {
	return &Service{
		plans:         plans,
		checklistGen:  checklistGen,
		searchTermGen: searchTermGen,
		videos:        videos,
		videoStore:    videoStore,
		cache:         cache,
		repo:          repo,
		db:            db,
	}
}

type InboxService interface {
	CreateTx(ctx context.Context, tx *sqlx.Tx, eventID uuid.UUID) error
}

const (
	inProgressMarker   = "in-progress"
	inboxWriteComplete = "inbox write complete"
)

var (
	ErrEventAlreadyProcessed = errors.New("event was already processed")
	ErrUnexpectedError       = errors.New("unexpected error")
)

// TODO: temp, need to solve the source of truth of this
type InsightType string

var (
	InsightTypeSuggestion InsightType = "suggestion"
)

func (s *Service) Create(ctx context.Context, param CreateInsightFromPlanParam) error {
	// dedup with cache for best-effort, effeciency
	key := fmt.Sprintf("dedup:insights:%s", param.EventID)
	// shorter ttl before DB write, expires and prevents holding the lock for too
	// long if crash happens and subsequent requests are actually allowed to write
	// best effort so we don't care about error at this point, omit
	acquired, _ := s.cache.SetNX(ctx, key, inProgressMarker, time.Second*5).Result()

	if !acquired {
		return ErrEventAlreadyProcessed
	}

	// safe and not duplicate
	if err := commonhelpers.ExecTx(ctx, s.db, func(tx *sqlx.Tx) error {
		// attempt to create dedup table first, rollback on conflict, true authority here
		err := s.inboxService.CreateTx(ctx, tx, param.EventID)

		// rollback if duplicate attempted
		if err != nil {
			// duplicate caught, reject but return sentinel error so boundary can Ack
			// (message handled, event was ALREADY processed, no need to retry)
			if errors.Is(err, commonconstants.ErrDuplicateResource) {
				// use domain specific error to prevent nacks, let boundary ack
				return fmt.Errorf("service attempted to write insights inbox for eventID %s: %w", param.EventID, ErrEventAlreadyProcessed)
			}

			if errors.Is(err, commonconstants.ErrTransient) {
				return fmt.Errorf("service attempted to write insights inbox for eventID %s: %w", param.EventID, err)
			}

			// other types of errors, identify so boundary can log
			return fmt.Errorf("service attempted to write insights inbox for eventID %s: %w: %w", param.EventID, ErrUnexpectedError, err)
		}

		err = s.repo.CreateTx(ctx, tx, CreateInsightParam{
			PlanID:      param.PlanID,
			UserID:      param.UserID,
			InsightType: string(InsightTypeSuggestion),
			Content:     "", // TODO: need to acquire and fill
		})

		// rollback on error, wrapping context
		if err != nil {
			// retry on transient, propogate with context
			if errors.Is(err, commonconstants.ErrTransient) {
				return fmt.Errorf("service attempted to write generated_insights for planID %s, eventID %s: %w", param.PlanID, param.EventID, err)
			}

			// all other errors mean request error, execption, or duplicate, just reject

			return fmt.Errorf("service attempted to write generated_insights for planID %s, eventID %s: %w", param.PlanID, param.EventID, ErrUnexpectedError)
		}

		return nil
	}); err != nil {
		// delete cache early
		s.cache.Del(ctx, key)

		// propogate error
		return err
	}

	// succes, both inbox and business effect

	// update redis key with longer ttl and complete marker
	s.cache.Set(ctx, key, inboxWriteComplete, time.Hour*24)

	return nil
}

// basePrompt is the shared instruction block for single-task suggestions.
// Ported from the api-gateway insights service.
const basePrompt = `
Please suggest ONE specific, actionable task that would be the most valuable next step to add to my checklist.

Your suggestion should:
- Be a single, concrete task (not multiple tasks)
- Start with a verb
- Be specific enough to complete in a single sitting
- Be directly relevant to the project focus
- Use technical terminology accurately if applicable
- Be 4-20 words in length

Format your response as a single task item with no additional commentary, explanation or punctuation at the end.`

// GenerateSuggestion returns a single, actionable next checklist item for the
// plan, derived from its focus + current checklist.
func (s *Service) GenerateSuggestion(ctx context.Context, planID, userID uuid.UUID) (string, error) {
	pc, err := s.plans.GetPlanContext(ctx, planID, userID)
	if err != nil {
		return "", fmt.Errorf("insights: generate suggestion: %w", err)
	}

	call := ai.Call{Kind: ai.KindChecklistSuggestion, PlanID: planID, UserID: userID}
	res, err := s.checklistGen.Generate(ctx, call, buildChecklistPrompt(pc, ""))
	if err != nil {
		return "", fmt.Errorf("insights: generate suggestion: %w", err)
	}
	return res, nil
}

// GetSuggestedVideos returns the plan's stored videos: the set the last
// RefreshSuggestedVideos found, or an empty list. It is the plan page's read,
// so it never builds a prompt, calls the model or asks the finder (ADR-0019
// clause 2). The caller's access is checked by the gateway before it asks.
func (s *Service) GetSuggestedVideos(ctx context.Context, planID, userID uuid.UUID) ([]Video, error) {
	videos, err := s.videoStore.GetVideos(ctx, planID)
	if err != nil {
		return nil, fmt.Errorf("insights: get suggested videos: %w", err)
	}
	if videos == nil {
		return []Video{}, nil
	}
	return videos, nil
}

// RefreshSuggestedVideos is the user's Refresh videos press (ADR-0019 clause
// 1): it asks the model for search terms from the plan's focus and checklist,
// turns them into videos, and stores them as the plan's set in place of the
// last one. A refused or failed generation stores nothing, so the last set
// stays.
//
// Each person gets VideoRefreshCap refreshes per server UTC day across all
// their plans. One is spent once the plan is read, before the model is asked;
// over the cap it is ErrVideoRefreshLimitReached and nothing else happens. A
// refresh that stores nothing gives its spend back.
func (s *Service) RefreshSuggestedVideos(ctx context.Context, planID, userID uuid.UUID) ([]Video, error) {
	pc, err := s.plans.GetPlanContext(ctx, planID, userID)
	if err != nil {
		return nil, fmt.Errorf("insights: refresh suggested videos: %w", err)
	}

	day := time.Now().UTC()
	if err := s.videoStore.SpendRefresh(ctx, userID, day); err != nil {
		return nil, fmt.Errorf("insights: refresh suggested videos: %w", err)
	}
	videos, err := s.findVideos(ctx, planID, userID, pc)
	if err == nil {
		err = s.videoStore.SaveVideos(ctx, planID, videos)
	}
	if err != nil {
		if rerr := s.videoStore.ReturnRefresh(ctx, userID, day); rerr != nil {
			slog.WarnContext(ctx, "insights: could not give back a failed video refresh",
				"err", rerr, "user_id", userID)
		}
		return nil, fmt.Errorf("insights: refresh suggested videos: %w", err)
	}
	return videos, nil
}

// findVideos asks the model for search terms from pc and turns them into
// videos. It stores nothing.
func (s *Service) findVideos(ctx context.Context, planID, userID uuid.UUID, pc *PlanContext) ([]Video, error) {

	call := ai.Call{Kind: ai.KindVideoTerms, PlanID: planID, UserID: userID}
	raw, err := s.searchTermGen.Generate(ctx, call, buildVideoSearchPrompt(pc))
	if err != nil {
		return nil, fmt.Errorf("generate search terms: %w", err)
	}

	// The prompt asks for one search term per line. Blank lines are dropped: a
	// trailing newline is common in LLM output and an empty term would otherwise
	// become an empty search query whose results are returned as recommendations.
	searchTerms := make([]string, 0, searchTermCount)
	for _, term := range strings.Split(raw, "\n") {
		if t := strings.TrimSpace(term); t != "" {
			searchTerms = append(searchTerms, t)
		}
	}

	if len(searchTerms) == 0 {
		return []Video{}, nil
	}
	videos, err := s.videos.FindVideos(ctx, searchTerms)
	if err != nil {
		return nil, fmt.Errorf("find videos: %w", err)
	}
	if videos == nil {
		videos = []Video{}
	}
	return videos, nil
}

// buildChecklistPrompt assembles the checklist-suggestion prompt from plan
// context plus any extra instruction.
func buildChecklistPrompt(pc *PlanContext, additional string) string {
	return fmt.Sprintf(`Based on this project focus: "%s"
%s
So far the checklist already has these items, so either add one that follows the current progress or don't suggest one that's already present.
This is the current existing checklist:
%s
%s`, pc.Focus, basePrompt, formatChecklist(pc), additional)
}

// buildVideoSearchPrompt assembles the prompt that asks for video search terms.
func buildVideoSearchPrompt(pc *PlanContext) string {
	return fmt.Sprintf(`The user's focus for this task: %s
Current checklist items for this task:
%s

Please use this information to now provide exactly 3 relevant search terms.`, pc.Focus, formatChecklist(pc))
}

// NotePromptCap is how many characters of a note's body a prompt carries
// when the note has no summary (FS-PGG2N R45, C20): a long note must not grow
// what a suggestion spends.
const NotePromptCap = 280

// The item types a prompt carries, as plan-service reports them.
const (
	itemTypeTask = "task"
	itemTypeNote = "note"
)

// formatChecklist flattens checklist items into prompt lines: tasks and notes
// only. Any other type, a drawing or one added later, is left out rather than
// written as a task (FS-KP5R3 R62, D11).
func formatChecklist(pc *PlanContext) string {
	var b strings.Builder
	for _, item := range pc.ChecklistItems {
		if item.Type != itemTypeTask && item.Type != itemTypeNote {
			continue
		}
		b.WriteString(promptLine(item))
		b.WriteByte('\n')
	}
	return b.String()
}

// promptLine is one task's or note's line in a prompt. A task is its full
// description. A note is its summary, else the first NotePromptCap characters
// of its body (R45). A note's text has its whitespace collapsed to single
// spaces first, so a multi-line body or summary stays on the item's one line.
func promptLine(item ChecklistItem) string {
	if item.Type == itemTypeTask {
		return fmt.Sprintf("A %s task: %s", item.Scope, item.Description)
	}
	text := item.Description
	if item.Summary != nil && strings.TrimSpace(*item.Summary) != "" {
		text = *item.Summary
	}
	text = strings.Join(strings.Fields(text), " ")
	if r := []rune(text); len(r) > NotePromptCap {
		text = string(r[:NotePromptCap])
	}
	return fmt.Sprintf("A %s note: %s", item.Scope, text)
}
