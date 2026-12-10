import { deleteShapes } from '../model/deleteShape'
import {
  clampToCanvas,
  constrainedBox,
  meetsMinimum,
  meetsMinimumLength,
  normalizeBox,
  snapLineEnd,
  type Box,
  type CanvasExtent,
  type Point,
} from '../model/geometry'
import { hitTest } from '../model/hitTest'
import { marqueeRect, passesMarqueeThreshold, shapesInMarquee } from '../model/marquee'
import { moveShapes } from '../model/move'
import { copiedShapes, PASTE_STEP, placeCopies } from '../model/paste'
import { handleAt, reshape, type Handle } from '../model/resize'
import { restyle } from '../model/restyle'
import { toggleSelection } from '../model/selection'
import {
  createLine,
  createShape,
  NO_ARROWS,
  type ArrowFlags,
  type BoxType,
  type Drawing,
  type Shape,
  type ShapePreview,
  type TextShape,
} from '../model/shape'
import { DEFAULT_CURRENT_STYLE, type Style } from '../model/style'
import { capLabel, finishedLabel, relabel } from '../model/label'
import { buildText, isBlankText, measureTextBox, newTextStyle, type TextMeasurer } from '../model/text'
import {
  EMPTY_HISTORY,
  stepBack,
  stepForward,
  touchedIds,
  withHistory,
  type History,
  type Landing,
} from './history'

/**
 * Pure editor state: select and move, delete, the Line and Arrow tools, text, labels, styles,
 * clipboard and history. The host seeds `shapes` and saves on change (FS-KP5R3 R6).
 */

/** A tool that makes Lines; Line and Arrow differ only in the arrowheads they create with. */
export type LineTool = 'line' | 'arrow'

/** A tool that makes shapes: a box shape type, or a line tool. */
export type DrawTool = BoxType | LineTool

/** Text is placed by a click, not drawn by a drag, so it is not a DrawTool. */
export type Tool = 'select' | DrawTool | 'text'

/**
 * An open text edit: text with its top-left at `at`, in its stroke and size, and
 * the overlay's string so far. Kept out of `shapes` until commit, so typing never saves.
 */
export interface TextEdit extends Pick<TextShape, 'stroke' | 'fontSize'> {
  /** The existing text shape being edited, or null for new text. */
  id: string | null
  at: Point
  text: string
}

/**
 * An open Label edit: the shape whose Label it is and the editor's string so far.
 * Kept out of `shapes` until finish, so typing never saves and a cancel leaves no trace.
 */
export interface LabelEdit {
  id: string
  text: string
}

/** An in-progress draw. Kept out of `shapes` until release, so `shapes` only changes on commit. */
export interface Draft {
  type: DrawTool
  start: Point
  /** The last pointer position, so a Shift toggle can re-derive the preview without movement. */
  current: Point
  /** Whether Shift is held: constrains a box to a square, snaps a line to 45°. */
  shift: boolean
}

/**
 * An in-progress move of every selected shape. Kept out of `shapes`
 * until release, so a move commits (and autosaves) once, never per pointer-move.
 */
export interface Move {
  /** The selected shapes as they were at the press, in list order; a cancel restores them. */
  start: readonly Shape[]
  press: Point
  /** The same shapes where the pointer has taken them so far. */
  current: readonly Shape[]
}

/**
 * A Select press on empty canvas, until release or cancel: a click while the
 * pointer stays within the threshold, a Marquee once it passes. The Selection is untouched until
 * release, so a cancel keeps it.
 */
export interface MarqueeGesture {
  press: Point
  /** The pointer so far, clamped to the canvas. */
  current: Point
  /** Shift at the press: it decides a click; Shift at release decides a Marquee. */
  shift: boolean
  /** Set once the pointer passes the threshold; a Marquee stays one even back near the press. */
  dragged: boolean
}

/**
 * An in-progress resize of the lone selected box, or drag of the lone selected line's end, by one
 * of its handles. Kept out of `shapes` until release, so it commits (and
 * autosaves) once; a cancel shows `start` again.
 */
export interface Resize {
  id: string
  handle: Handle
  press: Point
  /** The shape as it was at the press. */
  start: Shape
  /** The shape where the pointer has taken it so far. */
  current: Shape
}

export interface EditorState {
  tool: Tool
  shapes: Drawing
  /**
   * The Selection: ids of zero or more shapes. Never mutated; every change is a new
   * set. Order has no meaning, and an id that names no shape is ignored.
   */
  selectedIds: ReadonlySet<string>
  draft: Draft | null
  move: Move | null
  marquee: MarqueeGesture | null
  /** A handle drag under way, if any. */
  resize: Resize | null
  /** The text edit the overlay shows, if one is open. */
  editing: TextEdit | null
  /** The Label edit the Label editor shows, if one is open; never open with `editing`. */
  labelEdit: LabelEdit | null
  /**
   * The style new shapes are drawn with. Editor state only: it starts at the
   * default and is never saved, so a reload resets it. Only a pick changes it.
   */
  currentStyle: Readonly<Style>
  /**
   * Undo steps: recorded by `editorReducer` whenever `shapes` changes identity.
   * In memory only; the loaded Drawing is its starting point.
   */
  history: History
}

/**
 * What finishing an edit needs from the caller, so the reducer stays pure: the id a new text gets
 * and the measurer that sizes it. Both are read only when an edit is open.
 */
export interface TextCommit {
  id: string
  measurer: TextMeasurer
}

/**
 * What a press needs to hit a line's Label: the measurer the Label is laid out
 * with. Without it a press hits only shapes and line strokes.
 */
export interface LabelHit {
  measurer?: TextMeasurer
}

export type EditorAction =
  /** A toolbar choice; it commits an open edit first, hence the TextCommit. */
  | ({ type: 'chooseTool'; tool: Tool } & TextCommit)
  /** `shift` is the pointer event's `shiftKey`. */
  | { type: 'drawStart'; point: Point; shift: boolean }
  | { type: 'drawMove'; point: Point; shift: boolean }
  /** `id` is the new shape's id, generated by the caller so the reducer stays pure. */
  | { type: 'drawEnd'; point: Point; id: string; shift: boolean }
  | { type: 'drawCancel' }
  /** Shift pressed or released with no pointer movement. */
  | { type: 'setShift'; shift: boolean }
  /**
   * A press under Select on the topmost shape at `point`: plain, it selects that shape (or keeps
   * the Selection it is part of) and starts moving every selected shape in the same gesture; with
   * `shift`, it only toggles that shape. On empty canvas it starts a click or Marquee that settles
   * the Selection at release. `shift` is the pointer event's `shiftKey`.
   *
   * The move actions below drive whichever Select gesture the press started: a move or a Marquee.
   */
  | ({ type: 'pressAt'; point: Point; shift: boolean } & LabelHit)
  /**
   * `canvas` is the canvas's current CSS size; the pointer is clamped to it.
   * `shift` is the event's `shiftKey`: it squares a resized corner or snaps a line end.
   */
  | { type: 'moveUpdate'; point: Point; canvas: CanvasExtent; shift?: boolean }
  /**
   * Pointer-up: commits the move if it moved the shapes, or settles a click or Marquee. `shift` is
   * the release event's `shiftKey`: a Shift Marquee adds; a move ignores it.
   */
  | { type: 'moveEnd'; point: Point; canvas: CanvasExtent; shift: boolean }
  /**
   * Pointer cancel: every moved shape returns to its start position, nothing is committed;
   * a Marquee is discarded, keeping the Selection.
   */
  | { type: 'moveCancel' }
  /**
   * Removes every shape in `ids` (stale ids ignored) and empties the Selection; the Tool is
   * unchanged.
   */
  | { type: 'deleteShapes'; ids: ReadonlySet<string> }
  /** Empties the Selection without touching `shapes`, e.g. for a stale id. */
  | { type: 'clearSelection' }
  /**
   * Ctrl/Cmd+A: switches to Select with every shape selected; `shapes` is untouched, so nothing
   * saves. An empty drawing changes nothing, Tool included.
   */
  | { type: 'selectAll' }
  /**
   * A press under Text: edits the text that is the topmost hit at `point`, else
   * opens an edit for new text there.
   */
  | ({ type: 'textPress'; point: Point } & LabelHit)
  /**
   * A double-click under Select: edits the text that is the topmost hit at `point`, or the
   * Label of a rectangle, ellipse or line that is, narrowing the Selection to it.
   * Without a measurer a line's label box is not hit, so the caller must pass one.
   */
  | ({ type: 'doubleClickAt'; point: Point } & LabelHit)
  /**
   * Enter on the page: with exactly one shape selected under Select, no
   * gesture and no edit, opens the editor on it as a double-click on it would.
   */
  | { type: 'editSelected' }
  /** The Label editor's string changed; `shapes` is untouched. */
  | { type: 'editLabel'; text: string }
  /** Finishes the open Label edit, keeping what was typed. */
  | { type: 'commitLabel' }
  /** Closes the open Label edit, leaving the Label as it was. */
  | { type: 'cancelLabel' }
  /** The overlay's string changed; `shapes` is untouched. */
  | { type: 'editText'; text: string }
  /** Finishes the open edit. */
  | ({ type: 'commitText' } & TextCommit)
  /**
   * A style panel pick: sets those properties of the Current style. An open edit
   * commits first, hence the TextCommit, as the panel click may not blur the overlay.
   */
  | ({ type: 'pickStyle'; style: Partial<Style> } & TextCommit)
  /**
   * Restores the Drawing before the last step, selecting the shapes it touched.
   * Refused mid-gesture; nothing to undo changes nothing. `commit` comes only from the toolbar: an
   * open edit is committed first, in this one dispatch, as its own step. Without it (the keys,
   * which leave an open edit to the overlay) an open edit refuses the undo.
   */
  | { type: 'undo'; commit?: TextCommit }
  /**
   * Restores the Drawing the last undo stepped back from, under the same rules as undo;
   * nothing to redo changes nothing.
   */
  | { type: 'redo'; commit?: TextCommit }
  /**
   * Ctrl/Cmd+V: adds copies of `shapes`, the `count`th paste since they were
   * copied, offset `count` × PASTE_STEP right and down with the group's top-left clamped to
   * `canvas` like a move, on top, selected, Tool Select. The caller supplies the shapes, the
   * count, one new id per shape and the canvas's current CSS size, so the reducer stays pure.
   * Refused mid-gesture and while a text edit is open.
   */
  | { type: 'paste'; shapes: readonly Shape[]; ids: readonly string[]; count: number; canvas: CanvasExtent }
  /**
   * Ctrl/Cmd+D: adds copies of the selected shapes that exist, in list order,
   * one PASTE_STEP right and down from where they are now, clamped like a paste, on top,
   * selected, Tool Select. `ids` holds one new id per such shape and `canvas` the canvas's current
   * CSS size, both from the caller. The Clipboard is not involved. Nothing changes with
   * no live shape selected, mid-gesture, with a text edit open, or when `ids` does
   * not match the shapes to copy.
   */
  | { type: 'duplicate'; ids: readonly string[]; canvas: CanvasExtent }

/** The empty Selection, shared so that emptying it again is no change. */
const NO_SELECTION: ReadonlySet<string> = new Set()

/** The app opens on Select with no selection; `shapes` may be seeded. */
export function initialEditorState(shapes: Drawing = []): EditorState {
  return {
    tool: 'select',
    shapes,
    selectedIds: NO_SELECTION,
    draft: null,
    move: null,
    marquee: null,
    resize: null,
    editing: null,
    labelEdit: null,
    currentStyle: DEFAULT_CURRENT_STYLE,
    history: EMPTY_HISTORY,
  }
}

/**
 * The shapes to paint: the committed list with an in-progress move shown in its list slots,
 * minus a text under edit, which the overlay shows instead, and
 * minus the Label of a shape under a Label edit, which the Label editor shows instead.
 */
export function sceneShapes({
  shapes,
  move,
  resize,
  editing,
  labelEdit,
}: Pick<EditorState, 'shapes' | 'move' | 'editing' | 'labelEdit'> & Partial<Pick<EditorState, 'resize'>>): Drawing {
  const editedId = editing?.id
  if (editedId) return shapes.filter((shape) => shape.id !== editedId)
  if (labelEdit) return shapes.map((shape) => (shape.id === labelEdit.id && shape.type !== 'text' ? relabel(shape, undefined) : shape))
  // A handle drag shows in its shape's list slot, its Label laid out in its new size.
  if (resize) return resize.current === resize.start ? shapes : replaceShapes(shapes, [resize.current])
  if (!move) return shapes
  return replaceShapes(shapes, move.current)
}

/**
 * The lone selected shape whose handles show: under Select, with no edit open and
 * exactly one selected shape that exists in `shapes` (the scene's, so they follow a drag). Null
 * otherwise, and for a text, which has none.
 */
export function handleShape(
  { tool, selectedIds, editing, labelEdit }: Pick<EditorState, 'tool' | 'selectedIds' | 'editing' | 'labelEdit'>,
  shapes: Drawing,
): Shape | null {
  if (tool !== 'select' || editing !== null || labelEdit !== null || selectedIds.size !== 1) return null
  const [id] = selectedIds
  const shape = shapes.find((s) => s.id === id)
  return shape && shape.type !== 'text' ? shape : null
}

/** Whether a text or Label edit is open: either one owns the keyboard until it finishes. */
export function editOpen({ editing, labelEdit }: Pick<EditorState, 'editing' | 'labelEdit'>): boolean {
  return editing !== null || labelEdit !== null
}

/** The topmost shape at `point`, if any, a line's label box included given a measurer. */
function topmostAt(shapes: Drawing, point: Point, measurer: TextMeasurer | undefined): Shape | undefined {
  const hitId = hitTest(shapes, point, measurer)
  return hitId === null ? undefined : shapes.find((s) => s.id === hitId)
}

/** The text shape that is the topmost hit at `point`, if the topmost hit is a text. */
function textHitAt(shapes: Drawing, point: Point, measurer: TextMeasurer | undefined): TextShape | null {
  const shape = topmostAt(shapes, point, measurer)
  return shape?.type === 'text' ? shape : null
}

/**
 * The shapes after finishing `labelEdit`: a blank string removes the Label (the
 * shape is kept), any other is stored exactly as typed; one equal to the Label before keeps
 * `shapes` itself, so nothing saves and no undo step is recorded.
 */
function commitLabelEdit(shapes: Drawing, { id, text }: LabelEdit): Drawing {
  const shape = shapes.find((s) => s.id === id)
  if (!shape || shape.type === 'text') return shapes
  const label = finishedLabel(text)
  if (label === shape.label) return shapes
  return replaceShapes(shapes, [relabel(shape, label)])
}

/**
 * `state` with the editor open on `shape`: the text overlay on a text, else the
 * Label editor, pre-filled. No highlight while the overlay shows the text, or
 * the Label editor the Label; the finish selects that one shape, narrowing any
 * multi-selection.
 */
function openEditorOn(state: EditorState, shape: Shape): EditorState {
  if (shape.type === 'text') return { ...state, editing: editOf(shape), selectedIds: NO_SELECTION }
  return { ...state, labelEdit: { id: shape.id, text: shape.label ?? '' }, selectedIds: NO_SELECTION }
}

/** An edit of existing text, pre-filled in that text's own size and colour. */
function editOf({ id, x, y, text, fontSize, stroke }: TextShape): TextEdit {
  return { id, at: { x, y }, text, fontSize, stroke }
}

/**
 * The shapes after committing `editing`, and the id to select, if any. Blank text makes or
 * keeps nothing; an unchanged string keeps `shapes` itself (no save); a changed one is re-measured
 * in place, keeping id, position, style and list slot.
 */
function commitEdit(
  shapes: Drawing,
  editing: TextEdit,
  newId: string,
  measurer: TextMeasurer,
): { shapes: Drawing; selected: string | null } {
  const { id, text } = editing
  if (id === null) {
    if (isBlankText(text)) return { shapes, selected: null }
    // Like a drawn shape: appended on top.
    return { shapes: [...shapes, buildText(editing.at, text, editing.fontSize, editing.stroke, newId, measurer)], selected: newId }
  }
  if (isBlankText(text)) return { shapes: deleteShapes(shapes, new Set([id])), selected: null }
  const original = shapes.find((shape) => shape.id === id)
  if (original?.type !== 'text') return { shapes, selected: null }
  if (original.text === text) return { shapes, selected: id }
  return { shapes: replaceShapes(shapes, [{ ...original, text, ...measureTextBox(text, original.fontSize, measurer) }]), selected: id }
}

/**
 * `state` with its open edit committed: the edit closed, and the committed text (if any) as
 * the Selection. The tool is the caller's: Select after a commit, or a toolbar choice.
 */
function finishEdit(state: EditorState, { id, measurer }: TextCommit): EditorState {
  if (!state.editing) return state
  const { shapes, selected } = commitEdit(state.shapes, state.editing, id, measurer)
  return { ...state, shapes, selectedIds: selected === null ? NO_SELECTION : new Set([selected]), editing: null }
}

/**
 * A draw, move or empty-canvas press (click or Marquee) holds uncommitted state until pointer-up or
 * cancel.
 */
export function gestureInProgress({ draft, move, marquee, resize }: GestureState): boolean {
  return draft !== null || move !== null || marquee !== null || (resize ?? null) !== null
}

/** The gesture fields: `resize` may be absent for callers from before handles. */
export type GestureState = Pick<EditorState, 'draft' | 'move' | 'marquee'> & Partial<Pick<EditorState, 'resize'>>

/**
 * Whether a `deleteShapes` is applied rather than refused: never mid-gesture, since a draw or move
 * holds uncommitted state. A cut asks this before it stores.
 */
export function canDeleteShapes(state: GestureState): boolean {
  return !gestureInProgress(state)
}

/** The Marquee rectangle to paint, once the press has become a Marquee. */
export function marqueeBox(marquee: MarqueeGesture | null): Box | null {
  return marquee?.dragged ? normalizeBox(marquee.press, marquee.current) : null
}

/**
 * The Selection after an empty-canvas press is released at `end`. A click
 * clears it, or with Shift leaves it. A Marquee picks every shape fully inside: plain replaces,
 * Shift at release adds. "Unchanged" returns `selectedIds` itself.
 */
function releasedSelection(
  { shapes, selectedIds }: Pick<EditorState, 'shapes' | 'selectedIds'>,
  marquee: MarqueeGesture,
  end: Point,
  shift: boolean,
  canvas: CanvasExtent,
): ReadonlySet<string> {
  if (!marquee.dragged && !passesMarqueeThreshold(marquee.press, clampToCanvas(end, canvas))) {
    return marquee.shift ? selectedIds : NO_SELECTION
  }
  const inside = shapesInMarquee(shapes, marqueeRect(marquee.press, end, canvas))
  if (!shift) return inside.length === 0 ? NO_SELECTION : new Set(inside)
  if (inside.every((id) => selectedIds.has(id))) return selectedIds
  return new Set([...selectedIds, ...inside])
}

/**
 * Each shape swapped, in its list slot, for the one in `next` with its id. The same array when none
 * match, so a no-op never looks like a change (no save).
 */
function replaceShapes(shapes: Drawing, next: readonly Shape[]): Drawing {
  const byId = new Map(next.map((shape) => [shape.id, shape]))
  if (!shapes.some((shape) => byId.has(shape.id))) return shapes
  return shapes.map((shape) => byId.get(shape.id) ?? shape)
}

/** The arrowheads each line tool creates with. No other way sets them this round. */
const LINE_TOOL_ARROWS: Readonly<Record<LineTool, Readonly<ArrowFlags>>> = {
  line: NO_ARROWS,
  arrow: { startArrow: false, endArrow: true },
}

function isLineTool(tool: DrawTool): tool is LineTool {
  return tool === 'line' || tool === 'arrow'
}

/** The shape the current draft would make, for painting the live preview. */
export function draftPreview(draft: Draft | null): ShapePreview | null {
  if (!draft) return null
  const { type, start, current } = draft
  if (isLineTool(type)) {
    const end = draftLineEnd(start, current, draft.shift)
    return { type: 'line', x1: start.x, y1: start.y, x2: end.x, y2: end.y, ...LINE_TOOL_ARROWS[type] }
  }
  return { type, box: draftBox(start, current, draft.shift) }
}

/**
 * The shape a draft released at `end` makes, or null when it is below the minimum: a box
 * shape needs both sides, a line its length after any snap. Shift at release decides
 * a box and a line's snap.
 */
function finishDraft({ type, start }: Draft, end: Point, shift: boolean, id: string, style: Readonly<Style>): Shape | null {
  const newId = () => id
  if (isLineTool(type)) {
    const lineEnd = draftLineEnd(start, end, shift)
    return meetsMinimumLength(start, lineEnd) ? createLine(start, lineEnd, newId, style, LINE_TOOL_ARROWS[type]) : null
  }
  const box = draftBox(start, end, shift)
  return meetsMinimum(box) ? createShape(type, box, newId, style) : null
}

/** Shift snaps a line's end to the nearest 45° step. */
function draftLineEnd(start: Point, current: Point, shift: boolean): Point {
  return shift ? snapLineEnd(start, current) : current
}

function draftBox(start: Point, current: Point, shift: boolean): Box {
  return shift ? constrainedBox(start, current) : normalizeBox(start, current)
}

/**
 * The state after one undo (`stepBack`) or redo (`stepForward`), or `state`
 * itself when it is refused or has nothing to do. Only the touched shapes stay selected;
 * the Current style is left alone. It sets `history` itself, so it is never recorded as a step.
 * An open edit refuses: the toolbar's commit has already closed it (see `editorReducer`).
 */
function travel(state: EditorState, step: (history: History, current: Drawing) => Landing | null): EditorState {
  if (gestureInProgress(state) || editOpen(state)) return state
  const landing = step(state.history, state.shapes)
  if (!landing) return state
  const touched = touchedIds(state.shapes, landing.shapes)
  const selectedIds = touched.size === 0 ? NO_SELECTION : touched
  // A Selection exists only under Select, so only a non-empty one switches the Tool.
  const tool = touched.size === 0 ? state.tool : 'select'
  return { ...state, shapes: landing.shapes, history: landing.history, selectedIds, tool }
}

/**
 * The commit to run before an action's own effect, closing an open text or Label edit,
 * or null when there is no edit or the action brings
 * no TextCommit. Undo and redo are refused whole mid-gesture, commit included, and the
 * keys bring none. A Label commit needs nothing from the TextCommit; it only signals the toolbar.
 */
function commitFirst(state: EditorState, action: EditorAction): EditorAction | null {
  if (!editOpen(state)) return null
  const commit = ({ id, measurer }: TextCommit): EditorAction =>
    state.labelEdit ? { type: 'commitLabel' } : { type: 'commitText', id, measurer }
  switch (action.type) {
    case 'chooseTool':
    case 'pickStyle':
      return commit(action)
    case 'undo':
    case 'redo':
      return action.commit && !gestureInProgress(state) ? commit(action.commit) : null
    default:
      return null
  }
}

/** Each pass records a step when it changes `shapes`; `withHistory` is the only recorder. */
const recordingReducer = withHistory(reduceEditor)

/**
 * The pure editor reducer. Every action that changes `shapes` by identity records one History
 * step, so features never report their own steps. An action that commits an open edit first runs
 * as two passes, `commitText` (or `commitLabel`) then itself, so the commit and the action's own
 * change are two steps: one undo reverts only the action. It is still one dispatch, as a
 * clicked button may never blur the overlay (Safari).
 */
export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const commit = commitFirst(state, action)
  const from = commit ? recordingReducer(state, commit) : state
  return recordingReducer(from, action)
}

function reduceEditor(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'undo':
      return travel(state, stepBack)

    case 'redo':
      return travel(state, stepForward)

    case 'chooseTool':
      // Any open edit was committed first, making the committed text the Selection;
      // the chosen tool then wins over "becomes Select", and keeps that Selection only if it
      // is Select.
      return {
        ...state,
        tool: action.tool,
        draft: null,
        // A move, Marquee or handle drag belongs to a Select gesture; it never outlives a tool change.
        move: null,
        marquee: null,
        resize: null,
        // A selection exists only under Select.
        selectedIds: action.tool === 'select' ? state.selectedIds : NO_SELECTION,
      }

    case 'drawStart':
      if (state.tool === 'select' || state.tool === 'text') return state
      // Replaces any draft whose release was never delivered: a fresh gesture.
      // Shift held before the press applies from the first preview frame.
      return {
        ...state,
        draft: { type: state.tool, start: action.point, current: action.point, shift: action.shift },
      }

    case 'drawMove':
      if (!state.draft) return state
      return { ...state, draft: { ...state.draft, current: action.point, shift: action.shift } }

    case 'setShift':
      if (!state.draft || state.draft.shift === action.shift) return state
      return { ...state, draft: { ...state.draft, shift: action.shift } }

    case 'drawEnd': {
      const { draft } = state
      if (!draft) return state
      const shape = finishDraft(draft, action.point, action.shift, action.id, state.currentStyle)
      // Below the minimum nothing is made and the shape tool stays.
      if (!shape) return { ...state, draft: null }
      // Decision 2A: switch to Select with the new shape selected.
      return { ...state, tool: 'select', shapes: [...state.shapes, shape], selectedIds: new Set([shape.id]), draft: null }
    }

    case 'drawCancel':
      if (!state.draft) return state
      return { ...state, draft: null }

    case 'pressAt': {
      // A selection exists only under Select.
      if (state.tool !== 'select') return state
      // A lone selected box's or line's handle is grabbed before any shape is hit, so one over
      // another shape still grabs; the grab neither moves nor reselects. Shift
      // is read during the drag, so a Shift-press grabs too.
      const owner = handleShape(state, state.shapes)
      const handle = owner && handleAt(owner, action.point)
      if (owner && handle) {
        return { ...state, move: null, marquee: null, resize: { id: owner.id, handle, press: action.point, start: owner, current: owner } }
      }
      const shape = topmostAt(state.shapes, action.point, action.measurer)
      // A press is always a fresh gesture: any move whose release was lost is dropped, never
      // committed, which reverts it. Hit-testing reads the
      // committed `shapes`, so the stale move's painted position is not pressable.
      // `shapes` is never touched, so a selection change never triggers an autosave.
      // On empty canvas the Selection waits for release: a click or a Marquee.
      // A stale Marquee is replaced the same way, never committed.
      if (!shape) {
        const marquee = { press: action.point, current: action.point, shift: action.shift, dragged: false }
        return { ...state, move: null, marquee, resize: null }
      }
      // A Shift-press only toggles; it never starts a move, even if the pointer then drags.
      // Any stale move or Marquee is still dropped.
      if (action.shift) {
        return { ...state, selectedIds: toggleSelection(state.selectedIds, shape.id), move: null, marquee: null, resize: null }
      }
      // A selected shape keeps the whole Selection; an unselected one replaces it.
      // Every selected shape moves in the same gesture, in list order;
      // stale ids find no shape. The new move replaces any stale one and starts from the
      // committed shapes, not the stale positions.
      const selectedIds = state.selectedIds.has(shape.id) ? state.selectedIds : new Set([shape.id])
      const members = state.shapes.filter((s) => selectedIds.has(s.id))
      return { ...state, selectedIds, move: { start: members, press: action.point, current: members }, marquee: null, resize: null }
    }

    case 'moveUpdate': {
      const { move, marquee, resize } = state
      if (resize) {
        // Shown live, never committed until release.
        const current = reshape(resize.start, resize.handle, resize.press, action.point, action.canvas, action.shift ?? false)
        return { ...state, resize: { ...resize, current } }
      }
      if (marquee) {
        // Only the rectangle follows the pointer; no live highlight.
        const current = clampToCanvas(action.point, action.canvas)
        const dragged = marquee.dragged || passesMarqueeThreshold(marquee.press, current)
        return { ...state, marquee: { ...marquee, current, dragged } }
      }
      if (!move) return state
      return { ...state, move: { ...move, current: moveShapes(move.start, move.press, action.point, action.canvas) } }
    }

    case 'moveEnd': {
      const { move, marquee, resize } = state
      if (resize) {
        const done = reshape(resize.start, resize.handle, resize.press, action.point, action.canvas, action.shift)
        // No change, or a line left too short to keep, saves nothing and is no step.
        const kept = done !== resize.start && (done.type !== 'line' || meetsMinimumLength({ x: done.x1, y: done.y1 }, { x: done.x2, y: done.y2 }))
        // The shape stays the Selection under Select.
        return { ...state, shapes: kept ? replaceShapes(state.shapes, [done]) : state.shapes, resize: null }
      }
      if (marquee) {
        // `shapes` is never touched, so a Marquee never saves.
        const selectedIds = releasedSelection(state, marquee, action.point, action.shift, action.canvas)
        return { ...state, selectedIds, marquee: null }
      }
      if (!move) return state
      const moved = moveShapes(move.start, move.press, action.point, action.canvas)
      // A move that ends where it started is no change: `shapes` keeps its identity, so no save.
      // moveShapes returns `start` itself then.
      if (moved === move.start) return { ...state, move: null }
      // One new list for the whole group, so one save.
      return { ...state, shapes: replaceShapes(state.shapes, moved), move: null }
    }

    case 'moveCancel':
      // A cancelled Marquee keeps the Selection from before the press.
      // A cancelled handle drag puts the shape back as it was.
      if (!state.move && !state.marquee && !state.resize) return state
      return { ...state, move: null, marquee: null, resize: null }

    case 'deleteShapes':
      if (!canDeleteShapes(state)) return state
      // One new list for the whole set, so one save; unknown ids keep `shapes` identity, so only a
      // real deletion autosaves.
      return { ...state, shapes: deleteShapes(state.shapes, action.ids), selectedIds: NO_SELECTION }

    case 'clearSelection':
      if (gestureInProgress(state) || state.selectedIds.size === 0) return state
      return { ...state, selectedIds: NO_SELECTION }

    case 'selectAll':
      // Never mid-gesture; an open edit owns the key through its overlay.
      if (gestureInProgress(state) || editOpen(state) || state.shapes.length === 0) return state
      // Every shape by id, zero-length lines included.
      return { ...state, tool: 'select', selectedIds: new Set(state.shapes.map((shape) => shape.id)) }

    case 'textPress': {
      // One edit at a time: a press while editing commits instead, never reaches here.
      if (state.tool !== 'text' || editOpen(state)) return state
      const hit = textHitAt(state.shapes, action.point, action.measurer)
      return { ...state, editing: hit ? editOf(hit) : { id: null, at: action.point, text: '', ...newTextStyle(state.currentStyle) } }
    }

    case 'doubleClickAt': {
      // The double-click's presses already selected and maybe moved the shape; a gesture still open
      // means its release was lost, and an edit open means a press should have finished it.
      if (state.tool !== 'select' || editOpen(state) || gestureInProgress(state)) return state
      // A double-click on a handle is on its shape, whatever lies under it.
      const owner = handleShape(state, state.shapes)
      const hit = owner && handleAt(owner, action.point) ? owner : topmostAt(state.shapes, action.point, action.measurer)
      // A rectangle, ellipse or line, hit near its stroke or in its label box.
      return hit ? openEditorOn(state, hit) : state
    }

    case 'editSelected': {
      // Only the one selected shape, never mid-gesture or over an open edit.
      if (state.tool !== 'select' || editOpen(state) || gestureInProgress(state) || state.selectedIds.size !== 1) return state
      const [id] = state.selectedIds
      const shape = state.shapes.find((s) => s.id === id)
      return shape ? openEditorOn(state, shape) : state
    }

    case 'editLabel': {
      if (!state.labelEdit) return state
      // The editor never holds more than the cap: a character past it is dropped, a paste cut.
      // A drop that leaves the text as it was changes nothing.
      const text = capLabel(action.text)
      if (text === state.labelEdit.text) return state
      return { ...state, labelEdit: { ...state.labelEdit, text } }
    }

    case 'commitLabel':
    case 'cancelLabel': {
      const { labelEdit } = state
      if (!labelEdit) return state
      const shapes = action.type === 'commitLabel' ? commitLabelEdit(state.shapes, labelEdit) : state.shapes
      // Select, with the shape selected, Label or not.
      return { ...state, shapes, tool: 'select', selectedIds: new Set([labelEdit.id]), labelEdit: null }
    }

    case 'editText':
      if (!state.editing) return state
      return { ...state, editing: { ...state.editing, text: action.text } }

    case 'commitText':
      if (!state.editing) return state
      // Select, with the text selected, or nothing when it finished empty.
      return { ...finishEdit(state, action), tool: 'select' }

    case 'pickStyle': {
      // Any open edit was committed first, as commitText would and as its own step:
      // the blur that usually does it is not guaranteed (Safari never focuses a
      // clicked button). The pick never changes the Tool, the Selection or a gesture.
      // It restyles the Selection as one committed change, then (or, mid-gesture, only)
      // becomes the Current style. An unchanged Drawing keeps `shapes`: no save.
      const shapes = gestureInProgress(state) ? state.shapes : restyle(state.shapes, state.selectedIds, action.style, action.measurer)
      return { ...state, shapes, currentStyle: { ...state.currentStyle, ...action.style } }
    }

    case 'paste': {
      if (gestureInProgress(state) || editOpen(state)) return state
      if (action.shapes.length === 0 || action.shapes.length !== action.ids.length) return state
      const pasted = placeCopies(action.shapes, action.ids, action.count * PASTE_STEP, action.canvas)
      // One new list for the whole group: one save and one undo step.
      return { ...state, tool: 'select', shapes: [...state.shapes, ...pasted], selectedIds: new Set(action.ids) }
    }

    case 'duplicate': {
      if (gestureInProgress(state) || editOpen(state)) return state
      const selected = copiedShapes(state.shapes, state.selectedIds)
      if (selected.length === 0 || selected.length !== action.ids.length) return state
      const copies = placeCopies(selected, action.ids, PASTE_STEP, action.canvas)
      // One new list for the whole group: one save and one undo step.
      return { ...state, tool: 'select', shapes: [...state.shapes, ...copies], selectedIds: new Set(action.ids) }
    }
  }
}
