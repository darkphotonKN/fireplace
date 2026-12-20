package dayplan

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/darkphotonKN/fireplace/services/insights-service/internal/ai"
	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
	"github.com/google/uuid"
)

// today is the fixed server clock of every service test.
var today = time.Date(2026, 10, 25, 15, 0, 0, 0, time.UTC)

const todayDate = "2026-10-25"

type fakePlans struct {
	mu      sync.Mutex
	profile PlanProfile
	items   []guided.PlanItem
	err     error
	reads   int
}

func (f *fakePlans) GetPlanProfile(ctx context.Context, planID, userID uuid.UUID) (PlanProfile, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.reads++
	return f.profile, f.err
}

func (f *fakePlans) ListPlanItems(ctx context.Context, planID, userID uuid.UUID) ([]guided.PlanItem, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.reads++
	return f.items, f.err
}

func (f *fakePlans) setItems(items []guided.PlanItem) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.items = items
}

// fakeGenerator answers every call with content, judged by the request's
// Accept as the metered generator does, and records one attempt per call.
type fakeGenerator struct {
	mu       sync.Mutex
	content  string
	err      error
	requests []ai.StructuredRequest
	attempts []ai.Attempt
	// barrier, when set, holds each call until that many calls have arrived,
	// so concurrent draws are forced to race past the store.
	barrier *sync.WaitGroup
	// during, when set, runs inside each call, after the store was read and
	// before the draw is saved: what happens while a generation is in flight.
	during func()
}

func (f *fakeGenerator) Generate(ctx context.Context, req ai.StructuredRequest) (ai.Completion, error) {
	f.mu.Lock()
	f.requests = append(f.requests, req)
	content, err := f.content, f.err
	f.mu.Unlock()
	if f.barrier != nil {
		f.barrier.Done()
		f.barrier.Wait()
	}
	if f.during != nil {
		f.during()
	}
	if err == nil && req.Accept != nil {
		err = req.Accept(content)
	}
	f.mu.Lock()
	f.attempts = append(f.attempts, ai.Attempt{Call: req.Call, Model: "gpt-5-mini", Succeeded: err == nil})
	f.mu.Unlock()
	return ai.Completion{Content: content, Model: "gpt-5-mini"}, err
}

func (f *fakeGenerator) calls() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.requests)
}

func (f *fakeGenerator) answer(content string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.content, f.err = content, nil
}

func (f *fakeGenerator) fail(err error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.err = err
}

// memStore keeps one plan per key and applies Save's draw condition under a
// lock, as the Postgres conditional update does. Ticks are kept per key and
// item, and read onto entries as the repository's join does.
type memStore struct {
	mu    sync.Mutex
	plans map[guided.DayKey]DayPlan
	ticks map[guided.DayKey]map[uuid.UUID]uuid.UUID // item -> entry
	saves int
	// rungs and switches are the revision ladder per (plan, user, item), as
	// the revisions and revision_switches tables hold it.
	rungs    map[ladderKey][]rung
	switches map[ladderKey]bool
	// applyFailures is how many of the next ApplyLadder calls fail, writing
	// nothing.
	applyFailures int
	// settings are the day plan settings per (plan, user), as
	// day_plan_settings holds them: a row is asked, its minutes may be nil.
	settings map[settingsKey]*int
	// custom are the custom day plans per key, beside the generated ones in
	// plans, as day_plans' kind keeps them apart (FS-QVWTD R1).
	custom map[guided.DayKey]CustomDayPlan
	// resets are the daily resets per (plan, user), as day_plan_resets holds
	// them (FS-KK5FT R2); no entry is the default.
	resets map[settingsKey]Reset
	// carried marks the ticks a carry copied, per key and item, as
	// day_ticks.carried does (FS-KK5FT R20).
	carried map[guided.DayKey]map[uuid.UUID]bool
	// ordersUsed are the Order my day presses spent per key, as the custom
	// row's orders_used holds them (FS-BQ6GA R12).
	ordersUsed map[guided.DayKey]int
	// focusStyles are the focus styles per user, as day_plan_focus_styles
	// holds them (FS-BQ6GA R23); no entry is the default.
	focusStyles map[uuid.UUID]FocusStyle
	// skips counts SkipEntry stamps, the fake's clock for skipped_at
	// (FS-BQ6GA R16).
	skips int
	// removes counts the generated entries RemoveEntry deleted (FS-9UZD3).
	removes int
}

type settingsKey struct{ planID, userID uuid.UUID }

var errLadderWrite = errors.New("ladder write failed")

// failApplies makes the next n ladder writes fail.
func (m *memStore) failApplies(n int) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.applyFailures = n
}

// rungsOf is a copy of the item's ladder.
func (m *memStore) rungsOf(planID, userID, itemID uuid.UUID) []rung {
	m.mu.Lock()
	defer m.mu.Unlock()
	return slices.Clone(m.rungs[ladderKey{planID, userID, itemID}])
}

type ladderKey struct{ planID, userID, itemID uuid.UUID }

func newMemStore() *memStore {
	return &memStore{
		plans: map[guided.DayKey]DayPlan{}, ticks: map[guided.DayKey]map[uuid.UUID]uuid.UUID{},
		rungs: map[ladderKey][]rung{}, switches: map[ladderKey]bool{},
		settings: map[settingsKey]*int{},
		custom:   map[guided.DayKey]CustomDayPlan{},
		resets:   map[settingsKey]Reset{},
		carried:  map[guided.DayKey]map[uuid.UUID]bool{},

		ordersUsed:  map[guided.DayKey]int{},
		focusStyles: map[uuid.UUID]FocusStyle{},
	}
}

func (m *memStore) Find(ctx context.Context, key guided.DayKey) (DayPlan, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.plans[key]
	return m.withTicks(p), ok, nil
}

// withTicks is a copy of p with each entry's tick read in.
func (m *memStore) withTicks(p DayPlan) DayPlan {
	groups := make([]Group, len(p.Groups))
	for gi, g := range p.Groups {
		groups[gi] = Group{Label: g.Label, Entries: make([]Entry, len(g.Entries))}
		for ei, e := range g.Entries {
			_, e.Ticked = m.ticks[p.Key][derefID(e.ItemID)]
			groups[gi].Entries[ei] = e
		}
	}
	if p.Groups == nil {
		groups = nil
	}
	p.Groups = groups
	return p
}

func derefID(id *uuid.UUID) uuid.UUID {
	if id == nil {
		return uuid.Nil
	}
	return *id
}

func (m *memStore) Save(ctx context.Context, p DayPlan, prev DrawRef) (DayPlan, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.saves++
	current, ok := m.plans[p.Key]
	if (ok && current.Ref() != prev) || (!ok && prev != DrawRef{}) {
		return m.withTicks(current), false, nil
	}
	p.TickVersion = current.TickVersion
	m.plans[p.Key] = p
	return p, true, nil
}

func (m *memStore) FindByEntry(ctx context.Context, entryID, userID uuid.UUID) (DayPlan, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for key, p := range m.plans {
		if key.UserID != userID {
			continue
		}
		if _, ok := p.entry(entryID); ok {
			return m.withTicks(p), true, nil
		}
	}
	// A custom plan reads as one group under its draw, as the repository
	// reads it.
	for key, c := range m.custom {
		if key.UserID != userID {
			continue
		}
		p := DayPlan{Key: key, Planned: true, Source: SourceCustom, DrawID: c.DrawID, Groups: []Group{{Label: customGroupLabel, Entries: c.Entries}}}
		if _, ok := p.entry(entryID); ok {
			return m.withTicks(p), true, nil
		}
	}
	return DayPlan{}, false, nil
}

func (m *memStore) FindCustom(ctx context.Context, key guided.DayKey) (CustomDayPlan, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.custom[key]
	return m.customWithTicks(c), ok, nil
}

// customWithTicks is a copy of c with each entry's tick read in, and its
// orders left read from the key's spend, as the repository reads its row.
func (m *memStore) customWithTicks(c CustomDayPlan) CustomDayPlan {
	entries := make([]Entry, len(c.Entries))
	for i, e := range c.Entries {
		_, e.Ticked = m.ticks[c.Key][derefID(e.ItemID)]
		entries[i] = e
	}
	c.Entries = entries
	if c.Planned {
		c.OrdersRemaining = MaxOrders - m.ordersUsed[c.Key]
	}
	return c
}

// SpendOrder applies the repository's conditional spend under the lock.
func (m *memStore) SpendOrder(ctx context.Context, key guided.DayKey) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.custom[key]; !ok || m.ordersUsed[key] >= MaxOrders {
		return ErrOrderLimitReached
	}
	m.ordersUsed[key]++
	return nil
}

// ReturnOrder fails on a done context, as the database round trip would.
func (m *memStore) ReturnOrder(ctx context.Context, key guided.DayKey) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.ordersUsed[key] > 0 {
		m.ordersUsed[key]--
	}
	return nil
}

// ApplyOrder applies the repository's R7 sequence under the lock, refusing
// an Order that fails validate first, as the repository does.
func (m *memStore) ApplyOrder(ctx context.Context, key guided.DayKey, o Order) error {
	if err := o.validate(); err != nil {
		return err
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.custom[key]
	if !ok {
		return fmt.Errorf("no custom plan for %v", key)
	}
	byID := make(map[uuid.UUID]Entry, len(c.Entries))
	current := make([]uuid.UUID, len(c.Entries))
	for i, e := range c.Entries {
		byID[e.ID], current[i] = e, e.ID
	}
	ids, whys := o.sequence(current)
	out := make([]Entry, len(ids))
	for i, id := range ids {
		out[i] = byID[id]
		if whys[i] != "" {
			out[i].Reason, out[i].SkippedAt = whys[i], nil
		}
	}
	c.Entries = out
	m.custom[key] = c
	return nil
}

// AddCustomEntry applies the repository's rules under the lock: create on
// the first add, unchanged when the item is there, full at the cap.
func (m *memStore) AddCustomEntry(ctx context.Context, key guided.DayKey, e Entry) (CustomDayPlan, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.custom[key]
	if !ok {
		c = CustomDayPlan{Key: key, Planned: true, DrawID: uuid.New()}
	}
	if _, in := findItemEntry(c.Entries, *e.ItemID); in {
		return m.customWithTicks(c), nil
	}
	if len(c.Entries) >= MaxCustomEntries {
		return CustomDayPlan{}, ErrCustomDayPlanFull
	}
	e.Reason, e.Minutes = "", nil
	c.Entries = append(slices.Clone(c.Entries), e)
	m.custom[key] = c
	return m.customWithTicks(c), nil
}

func (m *memStore) FindCustomByEntry(ctx context.Context, entryID, userID uuid.UUID) (guided.DayKey, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for key, c := range m.custom {
		if key.UserID == userID && slices.ContainsFunc(c.Entries, func(e Entry) bool { return e.ID == entryID }) {
			return key, true, nil
		}
	}
	return guided.DayKey{}, false, nil
}

func (m *memStore) RemoveCustomEntry(ctx context.Context, key guided.DayKey, entryID uuid.UUID) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.custom[key]
	if !ok {
		return false, nil
	}
	n := len(c.Entries)
	c.Entries = slices.DeleteFunc(slices.Clone(c.Entries), func(e Entry) bool { return e.ID == entryID })
	m.custom[key] = c
	return len(c.Entries) < n, nil
}

// RemoveEntry deletes the entry from key's generated plan, leaving its draw
// id, tick version and ticks, as the repository's remove does. A group left
// with no entries goes, as the repository's read starts a group only where
// an entry is (FS-9UZD3 R12); removes counts the deletes.
func (m *memStore) RemoveEntry(ctx context.Context, key guided.DayKey, entryID uuid.UUID) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.plans[key]
	if !ok {
		return false, nil
	}
	var groups []Group
	removed := false
	for _, g := range p.Groups {
		entries := slices.DeleteFunc(slices.Clone(g.Entries), func(e Entry) bool { return e.ID == entryID })
		removed = removed || len(entries) < len(g.Entries)
		if len(entries) > 0 {
			groups = append(groups, Group{Label: g.Label, Entries: entries})
		}
	}
	if !removed {
		return false, nil
	}
	if groups == nil {
		groups = []Group{}
	}
	p.Groups = groups
	m.plans[key] = p
	m.removes++
	return true, nil
}

// Tick moves the key's tick version first, as the repository does, then
// binds and ticks.
func (m *memStore) Tick(ctx context.Context, t Tick) (bool, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if p, ok := m.plans[t.Key]; ok {
		p.TickVersion++
		m.plans[t.Key] = p
	}
	if t.Bind {
		if p, ok := m.plans[t.Key]; ok {
			if other, taken := p.entryForItem(t.ItemID); taken && other.ID != t.EntryID {
				return false, false, ErrEntryNotTickable
			}
		}
		p, ok := m.plans[t.Key]
		bound := false
		for gi := range p.Groups {
			for ei := range p.Groups[gi].Entries {
				e := &p.Groups[gi].Entries[ei]
				if ok && p.DrawID == t.DrawID && e.ID == t.EntryID && e.Kind == EntryNewStep {
					item := t.ItemID
					e.Kind, e.ItemID, bound = EntryExistingItem, &item, true
				}
			}
		}
		if !bound {
			return false, false, ErrEntryNotTickable
		}
	}
	if m.ticks[t.Key] == nil {
		m.ticks[t.Key] = map[uuid.UUID]uuid.UUID{}
	}
	if _, ok := m.ticks[t.Key][t.ItemID]; ok {
		return false, m.carried[t.Key][t.ItemID], nil
	}
	m.ticks[t.Key][t.ItemID] = t.EntryID
	return true, false, nil
}

func (m *memStore) Untick(ctx context.Context, key guided.DayKey, itemID uuid.UUID) (bool, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if p, ok := m.plans[key]; ok {
		p.TickVersion++
		m.plans[key] = p
	}
	if _, ok := m.ticks[key][itemID]; !ok {
		return false, false, nil
	}
	carried := m.carried[key][itemID]
	delete(m.ticks[key], itemID)
	delete(m.carried[key], itemID)
	return true, carried, nil
}

// SkipEntry stamps the entry in key's generated or custom plan while that
// plan is still on draw drawID, as the repository's conditional update does,
// leaving the tick version where it is. Each stamp is a minute after the
// last, so a later skip always reads later.
func (m *memStore) SkipEntry(ctx context.Context, key guided.DayKey, drawID, entryID uuid.UUID) (time.Time, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.skips++
	at := today.Add(time.Duration(m.skips) * time.Minute)
	stamp := func(entries []Entry) ([]Entry, bool) {
		i := slices.IndexFunc(entries, func(e Entry) bool { return e.ID == entryID })
		if i < 0 {
			return entries, false
		}
		out := slices.Clone(entries)
		out[i].SkippedAt = &at
		return out, true
	}
	if p, ok := m.plans[key]; ok && p.DrawID == drawID {
		groups := slices.Clone(p.Groups)
		for gi := range groups {
			if entries, found := stamp(groups[gi].Entries); found {
				groups[gi].Entries, p.Groups = entries, groups
				m.plans[key] = p
				return at, true, nil
			}
		}
	}
	if c, ok := m.custom[key]; ok && c.DrawID == drawID {
		if entries, found := stamp(c.Entries); found {
			c.Entries = entries
			m.custom[key] = c
			return at, true, nil
		}
	}
	return time.Time{}, false, nil
}

func (m *memStore) Ladder(ctx context.Context, key guided.DayKey, itemID uuid.UUID) (ladderState, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	lk := ladderKey{key.PlanID, key.UserID, itemID}
	st := ladderState{Rungs: slices.Clone(m.rungs[lk]), FirstTick: true}
	for k, items := range m.ticks {
		if _, ok := items[itemID]; ok && k.PlanID == key.PlanID && k.UserID == key.UserID && !k.Date.Equal(key.Date) {
			st.FirstTick = false
		}
	}
	if enabled, ok := m.switches[lk]; ok {
		st.Off, st.Resume = !enabled, enabled
	}
	return st, nil
}

func (m *memStore) ApplyLadder(ctx context.Context, key guided.DayKey, itemID uuid.UUID, c ladderChange) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.applyFailures > 0 {
		m.applyFailures--
		return errLadderWrite
	}
	lk := ladderKey{key.PlanID, key.UserID, itemID}
	rungs := slices.DeleteFunc(m.rungs[lk], func(r rung) bool { return slices.Contains(c.Remove, r.Rung) })
	for i := range rungs {
		r := &rungs[i]
		if c.Reopen != nil && r.Rung == *c.Reopen && r.CompletedOn != nil && r.CompletedOn.Equal(key.Date) {
			r.CompletedOn = nil
		}
		if c.Complete != nil && r.Rung == *c.Complete && r.CompletedOn == nil {
			date := key.Date
			r.CompletedOn = &date
		}
	}
	if c.Schedule != nil && !slices.ContainsFunc(rungs, func(r rung) bool { return r.Rung == c.Schedule.Rung }) {
		rungs = append(rungs, *c.Schedule)
	}
	m.rungs[lk] = rungs
	return nil
}

func (m *memStore) DueRevisions(ctx context.Context, key guided.DayKey) ([]dueRevision, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []dueRevision
	for lk, rungs := range m.rungs {
		if lk.planID != key.PlanID || lk.userID != key.UserID {
			continue
		}
		if enabled, ok := m.switches[lk]; ok && !enabled {
			continue
		}
		for _, r := range rungs {
			if r.CompletedOn == nil && !r.DueOn.After(key.Date) {
				out = append(out, dueRevision{ItemID: lk.itemID, Rung: r.Rung, DueOn: r.DueOn})
			}
		}
	}
	slices.SortFunc(out, func(a, b dueRevision) int {
		if c := a.DueOn.Compare(b.DueOn); c != 0 {
			return c
		}
		return strings.Compare(a.ItemID.String(), b.ItemID.String())
	})
	return out, nil
}

func (m *memStore) RevisionsOff(ctx context.Context, planID, userID uuid.UUID) (map[uuid.UUID]bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	off := map[uuid.UUID]bool{}
	for lk, enabled := range m.switches {
		if lk.planID == planID && lk.userID == userID && !enabled {
			off[lk.itemID] = true
		}
	}
	return off, nil
}

func (m *memStore) SetRevisions(ctx context.Context, planID, userID, itemID uuid.UUID, enabled bool) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	lk := ladderKey{planID, userID, itemID}
	if enabled {
		if _, ok := m.switches[lk]; ok {
			m.switches[lk] = true
		}
		return nil
	}
	m.switches[lk] = false
	m.rungs[lk] = slices.DeleteFunc(m.rungs[lk], func(r rung) bool { return r.CompletedOn == nil })
	return nil
}

func (m *memStore) DayPlanSettings(ctx context.Context, planID, userID uuid.UUID) (Settings, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	minutes, asked := m.settings[settingsKey{planID, userID}]
	return Settings{DailyMinutes: minutes, Asked: asked}, nil
}

func (m *memStore) SaveDayPlanSettings(ctx context.Context, planID, userID uuid.UUID, dailyMinutes *int) (Settings, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.settings[settingsKey{planID, userID}] = dailyMinutes
	return Settings{DailyMinutes: dailyMinutes, Asked: true}, nil
}

func (m *memStore) DayPlanReset(ctx context.Context, planID, userID uuid.UUID) (Reset, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if r, ok := m.resets[settingsKey{planID, userID}]; ok {
		return r, nil
	}
	return DefaultReset, nil
}

func (m *memStore) SaveDayPlanReset(ctx context.Context, planID, userID uuid.UUID, r Reset) (Reset, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.resets[settingsKey{planID, userID}] = r
	return r, nil
}

func (m *memStore) FocusStyle(ctx context.Context, userID uuid.UUID) (FocusStyle, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if style, ok := m.focusStyles[userID]; ok {
		return style, nil
	}
	return DefaultFocusStyle, nil
}

func (m *memStore) SaveFocusStyle(ctx context.Context, userID uuid.UUID, style FocusStyle) (FocusStyle, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.focusStyles[userID] = style
	return style, nil
}

// CarryForward applies the repository's carry under the lock: nothing when
// key holds a plan of kind or nothing earlier is stored; otherwise the latest
// earlier plan of kind copied with fresh entry ids, unskipped, and, with
// ticks, the source date's ticks on its items copied as carried where key has
// none, and the other kind's tick version moved when a tick was copied.
func (m *memStore) CarryForward(ctx context.Context, key guided.DayKey, kind Kind, ticks bool) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var src guided.DayKey
	var entries []Entry
	found := false
	latest := func(k guided.DayKey) bool {
		return k.PlanID == key.PlanID && k.UserID == key.UserID && k.Date.Before(key.Date) && (!found || k.Date.After(src.Date))
	}
	switch kind {
	case KindGenerated:
		if _, ok := m.plans[key]; ok {
			return false, nil
		}
		for k, p := range m.plans {
			if latest(k) {
				src, found = k, true
				entries = nil
				for _, g := range p.Groups {
					entries = append(entries, g.Entries...)
				}
			}
		}
	case KindCustom:
		if _, ok := m.custom[key]; ok {
			return false, nil
		}
		for k, c := range m.custom {
			if latest(k) {
				src, found, entries = k, true, c.Entries
			}
		}
	}
	if !found {
		return false, nil
	}

	fresh := map[uuid.UUID]uuid.UUID{} // source entry id -> copy's
	// A copy is unskipped, as the repository's copy never selects skipped_at
	// (FS-BQ6GA R22).
	copyEntries := func(in []Entry) []Entry {
		out := slices.Clone(in)
		for i := range out {
			out[i].ID, out[i].SkippedAt = uuid.New(), nil
			fresh[in[i].ID] = out[i].ID
		}
		return out
	}
	if kind == KindGenerated {
		p := m.plans[src]
		groups := make([]Group, len(p.Groups))
		for gi, g := range p.Groups {
			groups[gi] = Group{Label: g.Label, Entries: copyEntries(g.Entries)}
		}
		m.plans[key] = DayPlan{
			Key: key, Planned: true, Source: p.Source, GeneratedAt: p.GeneratedAt, PlanStateHash: p.PlanStateHash,
			DrawID: uuid.New(), Groups: groups,
		}
	} else {
		m.custom[key] = CustomDayPlan{Key: key, Planned: true, DrawID: uuid.New(), Entries: copyEntries(entries)}
	}
	if !ticks {
		return true, nil
	}

	ticked := 0
	for _, e := range entries {
		if e.ItemID == nil {
			continue
		}
		if _, ok := m.ticks[src][*e.ItemID]; !ok {
			continue
		}
		if _, ok := m.ticks[key][*e.ItemID]; ok {
			continue
		}
		if m.ticks[key] == nil {
			m.ticks[key] = map[uuid.UUID]uuid.UUID{}
		}
		if m.carried[key] == nil {
			m.carried[key] = map[uuid.UUID]bool{}
		}
		m.ticks[key][*e.ItemID] = fresh[e.ID]
		m.carried[key][*e.ItemID] = true
		ticked++
	}
	if p, ok := m.plans[key]; ticked > 0 && kind == KindCustom && ok {
		p.TickVersion++
		m.plans[key] = p
	}
	return true, nil
}

// ticksFor is the ticked items of key.
func (m *memStore) ticksFor(key guided.DayKey) []uuid.UUID {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []uuid.UUID
	for item := range m.ticks[key] {
		out = append(out, item)
	}
	return out
}

func (m *memStore) stored(key guided.DayKey) (DayPlan, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.plans[key]
	return m.withTicks(p), ok
}

// memCounter is the refresh counter with the cap, atomic under a lock.
type memCounter struct {
	mu    sync.Mutex
	spent map[guided.DayKey]int
}

func newMemCounter() *memCounter { return &memCounter{spent: map[guided.DayKey]int{}} }

func (c *memCounter) Spend(ctx context.Context, key guided.DayKey) (int, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.spent[key] >= guided.RefreshCap {
		return 0, guided.ErrRefreshLimitReached
	}
	c.spent[key]++
	return guided.RefreshCap - c.spent[key], nil
}

// Return fails on a done context, as the database round trip would.
func (c *memCounter) Return(ctx context.Context, key guided.DayKey) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.spent[key] > 0 {
		c.spent[key]--
	}
	return nil
}

func (c *memCounter) Remaining(ctx context.Context, key guided.DayKey) (int, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return guided.RefreshCap - c.spent[key], nil
}

func (c *memCounter) spentFor(key guided.DayKey) int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.spent[key]
}

type fixture struct {
	planID, userID uuid.UUID
	plans          *fakePlans
	gen            *fakeGenerator
	store          *memStore
	counter        *memCounter
	svc            *Service
}

func newFixture(items []guided.PlanItem) *fixture {
	f := &fixture{
		planID: uuid.New(), userID: uuid.New(),
		plans:   &fakePlans{profile: PlanProfile{Type: "learning", Focus: "Get through the graph chapter"}, items: items},
		gen:     &fakeGenerator{},
		store:   newMemStore(),
		counter: newMemCounter(),
	}
	f.svc = NewService(f.plans, f.gen, guided.NewSnippetSource(guided.NoRetrieval{}, noMemory{}),
		Stores{DayPlans: f.store, Revisions: f.store, Settings: f.store, Resets: f.store, Refreshes: f.counter, Custom: f.store, FocusStyles: f.store})
	f.svc.now = func() time.Time { return today }
	return f
}

func (f *fixture) key() guided.DayKey {
	d, _ := time.Parse(guided.DateLayout, todayDate)
	return guided.DayKey{PlanID: f.planID, UserID: f.userID, Date: d}
}

func (f *fixture) planMyDay() (DayPlan, error) {
	return f.svc.PlanMyDay(context.Background(), f.planID, f.userID, todayDate)
}

func (f *fixture) getDayPlan() (DayPlan, error) {
	return f.svc.GetDayPlan(context.Background(), f.planID, f.userID, todayDate)
}

type noMemory struct{}

func (noMemory) HasPersonalRows(context.Context, uuid.UUID) (bool, error) { return false, nil }

func ptr[T any](v T) *T { return &v }

// treeFixture is a small plan: two open top-level items, one with an open and
// a done child, plus a note and an archived task that are not in the tree.
type treeFixture struct {
	graphs, dp, bfs, dfs, note, archived uuid.UUID
}

func newTreeFixture() treeFixture {
	return treeFixture{graphs: uuid.New(), dp: uuid.New(), bfs: uuid.New(), dfs: uuid.New(), note: uuid.New(), archived: uuid.New()}
}

func (tf treeFixture) items() []guided.PlanItem {
	tomorrow := time.Date(2026, 10, 26, 0, 0, 0, 0, time.UTC)
	return []guided.PlanItem{
		{ID: tf.graphs, Description: "Graphs", Type: "task", Scope: "longterm", DueDate: &tomorrow},
		{ID: tf.bfs, ParentID: &tf.graphs, Description: "Solve 3 BFS problems", Type: "task", Scope: "longterm"},
		{ID: tf.dfs, ParentID: &tf.graphs, Description: "Read the DFS chapter", Type: "task", Scope: "longterm", Done: true},
		{ID: tf.dp, Description: "Dynamic programming", Type: "task", Scope: "longterm"},
		{ID: tf.note, Description: "remember the visited set", Type: "note", Scope: "longterm"},
		{ID: tf.archived, Description: "Old topic", Type: "task", Scope: "longterm", Archived: true},
	}
}

// genEntry is one entry as the model would return it.
type genEntry struct {
	Kind         string  `json:"kind"`
	ItemID       *string `json:"item_id"`
	ParentItemID *string `json:"parent_item_id"`
	Text         string  `json:"text"`
	Reason       string  `json:"reason"`
	Minutes      int     `json:"minutes"`
}

type genGroup struct {
	Label   string     `json:"label"`
	Entries []genEntry `json:"entries"`
}

func modelOutput(groups ...genGroup) string {
	b, err := json.Marshal(map[string]any{"groups": groups})
	if err != nil {
		panic(err)
	}
	return string(b)
}

func existing(id uuid.UUID, text string, minutes int) genEntry {
	s := id.String()
	return genEntry{Kind: "existing_item", ItemID: &s, Text: text, Reason: "due soon", Minutes: minutes}
}

func newStep(parent uuid.UUID, text string, minutes int) genEntry {
	s := parent.String()
	return genEntry{Kind: "new_step", ParentItemID: &s, Text: text, Reason: "gets it started", Minutes: minutes}
}
