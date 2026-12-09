package dayplan

import (
	"context"
	"fmt"
	"strings"

	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
	"github.com/google/uuid"
)

// PickableItem is an item that may be added to a custom day plan, as offered
// to the picker (FS-QVWTD R16, R17; CONTEXT.md "Pickable Item"): its id and
// description, and for a child its parent's id and description, whatever the
// parent's state. Not the rules draw's candidate (rules.go): that is the
// model's input and excludes done items without a revision due; a pickable
// item is any item of the plan tree, done or not.
type PickableItem struct {
	ItemID       uuid.UUID
	Text         string
	ParentItemID *uuid.UUID
	ParentText   string
}

// ListPickableItems returns every pickable item of the plan in tree
// order (FS-QVWTD R16, R17): each top-level item in plan order, itself first
// when it is pickable, then its pickable children in stored order. q, trimmed,
// keeps only the items whose text or parent text contains it, case
// ignored; a blank q keeps all. It takes no date (S2), checks plan access as
// the caller and never generates.
func (s *Service) ListPickableItems(ctx context.Context, planID, userID uuid.UUID, q string) ([]PickableItem, error) {
	if _, err := s.plans.GetPlanProfile(ctx, planID, userID); err != nil {
		return nil, fmt.Errorf("dayplan: read plan: %w", err)
	}
	items, err := s.plans.ListPlanItems(ctx, planID, userID)
	if err != nil {
		return nil, fmt.Errorf("dayplan: read plan items: %w", err)
	}
	return filterPickableItems(pickableItems(items), q), nil
}

// pickableItems is items' pickable ones in tree order. A child whose parent is
// not a top-level item of items (a deeper or orphaned item) comes last, in
// stored order, so every pickable item is offered once.
func pickableItems(items []guided.PlanItem) []PickableItem {
	byID := make(map[uuid.UUID]guided.PlanItem, len(items))
	children := map[uuid.UUID][]guided.PlanItem{}
	var tops []guided.PlanItem
	for _, it := range items {
		byID[it.ID] = it
		if it.ParentID == nil {
			tops = append(tops, it)
		} else {
			children[*it.ParentID] = append(children[*it.ParentID], it)
		}
	}
	out := []PickableItem{}
	placed := map[uuid.UUID]bool{}
	add := func(it guided.PlanItem) {
		placed[it.ID] = true
		if !pickable(it) {
			return
		}
		c := PickableItem{ItemID: it.ID, Text: it.Description}
		if it.ParentID != nil {
			c.ParentItemID = it.ParentID
			c.ParentText = byID[*it.ParentID].Description
		}
		out = append(out, c)
	}
	for _, top := range tops {
		add(top)
		for _, child := range children[top.ID] {
			add(child)
		}
	}
	for _, it := range items {
		if !placed[it.ID] {
			add(it)
		}
	}
	return out
}

// filterPickableItems keeps the items whose text or parent text contains
// q, trimmed, case ignored; a blank q keeps all.
func filterPickableItems(ps []PickableItem, q string) []PickableItem {
	q = strings.ToLower(strings.TrimSpace(q))
	if q == "" {
		return ps
	}
	out := []PickableItem{}
	for _, p := range ps {
		if strings.Contains(strings.ToLower(p.Text), q) || strings.Contains(strings.ToLower(p.ParentText), q) {
			out = append(out, p)
		}
	}
	return out
}
