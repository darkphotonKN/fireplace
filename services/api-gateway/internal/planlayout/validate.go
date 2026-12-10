package planlayout

import (
	"errors"
	"fmt"
)

// One sentinel per clause of the row rule (FS-QMRB1 R4). Validate wraps the
// first one broken with the row or id that broke it.
var (
	ErrRowShape        = errors.New("rule (a): a row is a section alone, a section with one or two widgets beside it, or one or two widgets")
	ErrTwoSections     = errors.New("rule (b): two sections never share a row")
	ErrDuplicateID     = errors.New("rule (c): each id appears at most once across the rows and hidden")
	ErrAlwaysOnMissing = errors.New("rule (d): day_plan, items and schedule each appear in a row")
	ErrNotHideable     = errors.New("rule (d, e): day_plan, items and schedule cannot be hidden")
	ErrUnknownID       = errors.New("rule (f): unknown id")
)

// maxBeside is the most widgets a row holds, beside a section or on their own.
const maxBeside = 2

// Validate is the one place the row rule lives (R4, R9). It is pure and
// returns an error naming the first broken clause, or nil.
func Validate(l Layout) error {
	seen := map[string]bool{}
	see := func(id string) error {
		if seen[id] {
			return fmt.Errorf("%w: %q", ErrDuplicateID, id)
		}
		seen[id] = true
		return nil
	}

	for i, r := range l.Rows {
		if err := validateRow(i, r); err != nil {
			return err
		}
		if r.Section != "" {
			if err := see(r.Section); err != nil {
				return err
			}
		}
		for _, w := range r.Widgets {
			if err := see(w); err != nil {
				return err
			}
		}
	}

	for _, id := range l.Hidden {
		switch {
		case alwaysOn[id]:
			return fmt.Errorf("%w: %q is in hidden", ErrNotHideable, id)
		case !isSection(id) && !isWidget(id):
			return fmt.Errorf("%w: %q in hidden", ErrUnknownID, id)
		}
		if err := see(id); err != nil {
			return err
		}
	}

	for _, s := range sections {
		if alwaysOn[s] && !seen[s] {
			return fmt.Errorf("%w: %q is missing", ErrAlwaysOnMissing, s)
		}
	}
	return nil
}

// validateRow checks one row on its own: its ids are known and in the right
// slot, and it holds a legal number of widgets (R4 a, b, f).
func validateRow(i int, r Row) error {
	if r.Section != "" {
		switch {
		case isWidget(r.Section):
			return fmt.Errorf("%w: row %d has widget %q in the section slot", ErrRowShape, i, r.Section)
		case !isSection(r.Section):
			return fmt.Errorf("%w: %q in row %d", ErrUnknownID, r.Section, i)
		}
	}
	for _, w := range r.Widgets {
		switch {
		case isSection(w):
			return fmt.Errorf("%w: row %d has section %q among its widgets", ErrTwoSections, i, w)
		case !isWidget(w):
			return fmt.Errorf("%w: %q in row %d", ErrUnknownID, w, i)
		}
	}
	switch n := len(r.Widgets); {
	case r.Section == "" && n == 0:
		return fmt.Errorf("%w: row %d is empty", ErrRowShape, i)
	case n > maxBeside:
		return fmt.Errorf("%w: row %d has %d widgets", ErrRowShape, i, n)
	}
	return nil
}
