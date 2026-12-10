// Package itemtype names a checklist item's type, the values of the
// checklist_items.type column. It imports nothing, so checklistitem,
// notecomment and drawing can all depend on it without depending on each
// other.
package itemtype

const (
	Task = "task"
	Note = "note"
	// Drawing is an item whose document and thumbnail live beside it in
	// plan_drawings (FS-KP5R3 R36). Only the drawing package creates one.
	Drawing = "drawing"
)
