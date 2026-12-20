import { bindTarget, boundBox, boxCentre, loosened, reaimed, snappedLineEnd, withBinds, type LineEnd } from '../model/bind'
import { deleteShapes } from '../model/deleteShape'
import {
  constrainedBox,
  meetsMinimum,
  meetsMinimumLength,
  normalizeBox,
  snapLineEnd,
  type Box,
  type Point,
} from '../model/geometry'
import { hitTest } from '../model/hitTest'
import { marqueeRect, passesMarqueeThreshold, shapesInMarquee } from '../model/marquee'
import { moveShapes } from '../model/move'
import { copiedShapes, PASTE_STEP, placeCopies } from '../model/paste'
import { grabHandle, handleAt, reshape, type Grab } from '../model/resize'
import { rearrow, recorner, restyle, withArrowheads } from '../model/restyle'
import { finishStroke, sampleStroke } from '../model/pen'
import { toggleSelection } from '../model/selection'
import {
  createLine,
  createPen,
  createShape,
  NO_ARROWS,
  type ArrowFlags,
  type BoxShape,
  type BoxType,
  type Drawing,
  type Shape,
  type ShapePreview,
  type TextShape,
} from '../model/shape'
import { DEFAULT_CORNERS, withCorners, type Corners } from '../model/corners'
import { DEFAULT_ARROWHEADS, DEFAULT_CURRENT_STYLE, type Arrowheads, type Style } from '../model/style'
import { capLabel, finishedLabel, isLabelled, relabel } from '../model/label'
import { buildText, fontOf, isBlankText, measureTextBox, newTextStyle, withFont, type Font, type TextMeasurer } from '../model/text'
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

/** A tool that makes shapes: a box shape type, a line tool, or Pen, which draws freehand strokes (FS-KP5R3 R184). */
export type DrawTool = BoxType | LineTool | 'pen'

/** Text is placed by a click, not drawn by a drag, so it is not a DrawTool. */
export type Tool = 'select' | DrawTool | 'text'

/**
 * An open text edit: text with its top-left at `at`, in its stroke, size and face, and
 * the overlay's string so far. Kept out of `shapes` until commit, so typing never saves.
 */
export interface TextEdit extends Pick<TextShape, 'stroke' | 'fontSize' | 'font'> {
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

/**
 * Where a line being drawn ends (FS-KP5R3 R171): the pointer, Shift-snapped to 45° when Shift is
 * held, then snapped to the centre of the box it is in reach of, if any, which `bind` names.
 */
export type DraftEnd = LineEnd

/** An in-progress draw. Kept out of `shapes` until release, so `shapes` only changes on commit. */
export interface Draft {
  type: DrawTool
  /** The press; for a line whose start snapped, the centre of the box it is bound to. */
  start: Point
  /** The last pointer position, so a Shift toggle can re-derive the preview without movement. */
  current: Point
  /** Whether Shift is held: constrains a box to a square, snaps a line to 45°; nothing to a stroke (R187). */
  shift: boolean
  /**
   * The arrowheads a line draws with, fixed at the press so a pick mid-draw changes only the
   * Current arrowheads (R95): the Arrow tool's from them, NO_ARROWS for every other tool.
   */
  arrows: Readonly<ArrowFlags>
  /**
   * The corners a rectangle draws with, fixed at the press as `arrows` are, so a pick mid-draw
   * changes only the Current corners (R133). Absent for every other tool.
   */
  corners?: Corners
  /** A line's start's box, when the press was in reach of one (R171). Absent for a free start and for a box. */
  startBind?: string
  /**
   * A line's end as it stands, re-found at every pointer move and Shift toggle (R171); its `bind` is
   * the target being snapped, which shows the snap outline (R175). Absent for a box.
   */
  end?: DraftEnd
  /**
   * A Pen stroke's points sampled so far (R187), flat x then y, from the press: each at least 1 screen
   * px from the last, at most MAX_PEN_POINTS. Absent for every other tool.
   */
  points?: readonly number[]
}

/**
 * An in-progress move of every selected shape. Kept out of `shapes`
 * until release, so a move commits (and autosaves) once, never per pointer-move.
 */
export interface Move {
  /**
   * The selected shapes as the move takes them at the press, in list order: as they were, but with
   * every line end bound to a box outside the move freed where it is painted (R177). A cancel
   * restores the shapes as they were, binds included.
   */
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
  /** The pointer so far, wherever it is (FS-KP5R3 R77). */
  current: Point
  /** Shift at the press: it decides a click; Shift at release decides a Marquee. */
  shift: boolean
  /** Set once the pointer passes the threshold; a Marquee stays one even back near the press. */
  dragged: boolean
}

/**
 * An in-progress resize of the lone selected box or Pen stroke, or drag of the lone selected line's
 * end or bend, by one of its handles, grabbed at the press (`Grab`: the shape as it was, the
 * handle, the press and a line end's painted place). Kept out of `shapes` until release, so it
 * commits (and autosaves) once; a cancel shows `start` again.
 */
export interface Resize extends Grab {
  id: string
  /** The shape where the pointer has taken it so far. */
  current: Shape
  /**
   * The box a dragged line end snaps to since the pointer moved, which shows the snap outline
   * (FS-KP5R3 R175). Absent before any movement, out of reach, and for a box or bend handle.
   */
  snap?: string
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
   * The arrowheads the Arrow tool draws with (R94). Like the Current style, editor state only:
   * it starts at One end on every mount and only a pick changes it.
   */
  currentArrowheads: Arrowheads
  /**
   * The corners the Rectangle tool draws with (R133). Like the Current arrowheads, editor state
   * only: it starts at Round on every mount and only a pick changes it.
   */
  currentCorners: Corners
  /**
   * Undo steps: recorded by `editorReducer` whenever `shapes` changes identity.
   * In memory only; the loaded Drawing is its starting point.
   */
  history: History
  /**
   * A font re-measure's own change to `shapes` (FS-KP5R3 R109): from the shapes it found to the ones
   * it left, until the next other change to them. Not a user change, so the host is not told of it
   * when it started from shapes the host already has (`unreportedChange`). Absent otherwise.
   */
  remeasured?: { from: Drawing; to: Drawing }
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

/**
 * The view's zoom at a pointer action, so the tolerances that are screen sizes (a handle's grab, a
 * line's hit, the Marquee threshold) keep their size on screen (FS-KP5R3 R85). Every point is in
 * drawing space; absent means 100%.
 */
export interface ViewZoom {
  zoom?: number
}

export type EditorAction =
  /** A toolbar choice; it commits an open edit first, hence the TextCommit. */
  | ({ type: 'chooseTool'; tool: Tool } & TextCommit)
  /**
   * `shift` is the pointer event's `shiftKey`. A line's ends snap to the centre of a box they are
   * over or within a reach of its outline that is a screen size, hence the zoom on every draw action
   * (R169, R182).
   */
  | ({ type: 'drawStart'; point: Point; shift: boolean } & ViewZoom)
  /**
   * `points` are the move's coalesced positions in order, ending at `point`, where the browser gives
   * them (R187); absent is `point` alone. Only a Pen stroke takes them all.
   */
  | ({ type: 'drawMove'; point: Point; points?: readonly Point[]; shift: boolean } & ViewZoom)
  /** `id` is the new shape's id, generated by the caller so the reducer stays pure. */
  | ({ type: 'drawEnd'; point: Point; id: string; shift: boolean } & ViewZoom)
  /**
   * The draw ended with no release: the browser cancelled the pointer, its capture was lost, or its
   * release never arrived (a buttonless move, a fresh press). A Pen stroke is kept as drawn, so
   * `id` names it; any other draft is discarded (FS-KP5R3 R207, R210). The caller sends `id` with
   * every draft, as with `drawEnd`: only the reducer knows which draft is open.
   */
  | ({ type: 'drawLost'; id: string } & ViewZoom)
  /** Shift pressed or released with no pointer movement. */
  | ({ type: 'setShift'; shift: boolean } & ViewZoom)
  /**
   * A press under Select on the topmost shape at `point`: plain, it selects that shape (or keeps
   * the Selection it is part of) and starts moving every selected shape in the same gesture; with
   * `shift`, it only toggles that shape. On empty canvas it starts a click or Marquee that settles
   * the Selection at release. `shift` is the pointer event's `shiftKey`.
   *
   * The move actions below drive whichever Select gesture the press started: a move or a Marquee.
   */
  | ({ type: 'pressAt'; point: Point; shift: boolean } & LabelHit & ViewZoom)
  /**
   * The pointer, unclamped: the drawing has no edges (FS-KP5R3 R77).
   * `shift` is the event's `shiftKey`: it squares a resized corner or snaps a line end.
   */
  | ({ type: 'moveUpdate'; point: Point; shift?: boolean } & ViewZoom)
  /**
   * Pointer-up: commits the move if it moved the shapes, or settles a click or Marquee. `shift` is
   * the release event's `shiftKey`: a Shift Marquee adds; a move ignores it.
   */
  | ({ type: 'moveEnd'; point: Point; shift: boolean } & ViewZoom)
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
  | ({ type: 'textPress'; point: Point } & LabelHit & ViewZoom)
  /**
   * A double-click under Select: edits the text that is the topmost hit at `point`, or the
   * Label of a rectangle, ellipse or line that is, narrowing the Selection to it.
   * Without a measurer a line's label box is not hit, so the caller must pass one.
   */
  | ({ type: 'doubleClickAt'; point: Point } & LabelHit & ViewZoom)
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
   * An Arrowheads pick (R93, R94): sets the heads of every selected line in one change and becomes
   * the Current arrowheads. An open edit commits first, as for pickStyle.
   */
  | ({ type: 'pickArrowheads'; arrowheads: Arrowheads } & TextCommit)
  /**
   * A Corners pick (R133): sets the corners of every selected rectangle in one change and becomes
   * the Current corners. An open edit commits first, as for pickStyle.
   */
  | ({ type: 'pickCorners'; corners: Corners } & TextCommit)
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
   * copied, offset `count` × PASTE_STEP right and down, unclamped, in view or not (R77), on top,
   * selected, Tool Select. The caller supplies the shapes, the count and one new id per shape, so
   * the reducer stays pure. Refused mid-gesture and while a text edit is open.
   */
  | { type: 'paste'; shapes: readonly Shape[]; ids: readonly string[]; count: number }
  /**
   * Ctrl/Cmd+D: adds copies of the selected shapes that exist, in list order,
   * one PASTE_STEP right and down from where they are now, unclamped like a paste, on top,
   * selected, Tool Select. `ids` holds one new id per such shape, from the caller. The Clipboard is
   * not involved. Nothing changes with no live shape selected, mid-gesture, with a text edit open,
   * or when `ids` does not match the shapes to copy.
   */
  | { type: 'duplicate'; ids: readonly string[] }
  /**
   * A face has loaded (FS-KP5R3 R109): every text in `font` is measured again with `measurer`, which
   * now measures in it. Not a user change: no undo step, and `remeasured` marks its change to the shapes.
   */
  | { type: 'remeasureFont'; font: Font; measurer: TextMeasurer }

/** The empty Selection, shared so that emptying it again is no change. */
const NO_SELECTION: ReadonlySet<string> = new Set()

/**
 * The drawing's own font (FS-KP5R3 §Change: The drawing keeps its font): the face of its newest
 * shape that has one (a text, box or line, the last drawn sits at the end of the list); Plain when
 * it has none. A Pen stroke has no font and is passed over.
 */
export function drawingFont(shapes: Drawing): Font {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const shape = shapes[i]
    if (shape.type !== 'pen') return fontOf(shape)
  }
  return 'plain'
}

/**
 * The app opens on Select with no selection; `shapes` may be seeded. The Current font starts as
 * `font`, the account's last pick, in every drawing, a new one included (§Change: The font follows
 * you); with none remembered, as the drawing's own (`drawingFont`).
 */
export function initialEditorState(shapes: Drawing = [], font: Font | null = null): EditorState {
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
    currentStyle: { ...DEFAULT_CURRENT_STYLE, font: font ?? drawingFont(shapes) },
    currentArrowheads: DEFAULT_ARROWHEADS,
    currentCorners: DEFAULT_CORNERS,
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
  if (labelEdit) return shapes.map((shape) => (shape.id === labelEdit.id && isLabelled(shape) ? relabel(shape, undefined) : shape))
  // A handle drag shows in its shape's list slot, its Label laid out in its new size, and every line
  // end bound to a moved or resized box follows it live (R176).
  if (resize) return resize.current === resize.start ? shapes : placeShapes(shapes, [resize.current])
  // Back at the press, a move is no change (its release commits nothing), so it shows none: not
  // even the ends it would free (R177).
  if (!move || move.current === move.start) return shapes
  return placeShapes(shapes, move.current)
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

/**
 * The topmost shape at `point`, if any, a line's label box included given a measurer, a line's
 * stroke hit within its tolerance at `zoom`.
 */
function topmostAt(shapes: Drawing, point: Point, measurer: TextMeasurer | undefined, zoom?: number): Shape | undefined {
  const hitId = hitTest(shapes, point, measurer, zoom)
  return hitId === null ? undefined : shapes.find((s) => s.id === hitId)
}

/** The text shape that is the topmost hit at `point`, if the topmost hit is a text. */
function textHitAt(shapes: Drawing, point: Point, measurer: TextMeasurer | undefined, zoom?: number): TextShape | null {
  const shape = topmostAt(shapes, point, measurer, zoom)
  return shape?.type === 'text' ? shape : null
}

/**
 * The shapes after finishing `labelEdit`: a blank string removes the Label (the
 * shape is kept), any other is stored exactly as typed; one equal to the Label before keeps
 * `shapes` itself, so nothing saves and no undo step is recorded.
 */
function commitLabelEdit(shapes: Drawing, { id, text }: LabelEdit): Drawing {
  const shape = shapes.find((s) => s.id === id)
  if (!shape || !isLabelled(shape)) return shapes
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
  // A Pen stroke has no Label, so nothing opens on it (R192).
  if (!isLabelled(shape)) return state
  return { ...state, labelEdit: { id: shape.id, text: shape.label ?? '' }, selectedIds: NO_SELECTION }
}

/** An edit for new text, empty, its top-left at `at`, in the Current style. */
function newTextAt(state: EditorState, at: Point): TextEdit {
  return { id: null, at, text: '', ...newTextStyle(state.currentStyle) }
}

/** An edit of existing text, pre-filled in that text's own size, colour and face. */
function editOf({ id, x, y, text, fontSize, stroke, font }: TextShape): TextEdit {
  return withFont({ id, at: { x, y }, text, fontSize, stroke }, font)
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
    return { shapes: [...shapes, buildText(editing.at, text, editing.fontSize, editing.stroke, newId, measurer, editing.font)], selected: newId }
  }
  if (isBlankText(text)) return { shapes: deleteShapes(shapes, new Set([id])), selected: null }
  const original = shapes.find((shape) => shape.id === id)
  if (original?.type !== 'text') return { shapes, selected: null }
  if (original.text === text) return { shapes, selected: id }
  return { shapes: replaceShapes(shapes, [{ ...original, text, ...measureTextBox(text, original.fontSize, measurer, original.font) }]), selected: id }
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
  zoom: number | undefined,
): ReadonlySet<string> {
  if (!marquee.dragged && !passesMarqueeThreshold(marquee.press, end, zoom)) {
    return marquee.shift ? selectedIds : NO_SELECTION
  }
  const inside = shapesInMarquee(shapes, marqueeRect(marquee.press, end))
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

/**
 * `shapes` with `next` in their list slots, as `replaceShapes`, and every line end bound to a box in
 * `next` re-aimed at its centre (R176): what a move or a box resize shows and commits.
 */
function placeShapes(shapes: Drawing, next: readonly Shape[]): Drawing {
  return replaceShapes(shapes, reaimed(shapes, next))
}

/** The heads a draw with `tool` makes: the Current arrowheads for Arrow, none for any other (R94). */
function drawArrows(tool: DrawTool, arrowheads: Arrowheads): Readonly<ArrowFlags> {
  return tool === 'arrow' ? withArrowheads(NO_ARROWS, arrowheads) : NO_ARROWS
}

function isLineTool(tool: DrawTool): tool is LineTool {
  return tool === 'line' || tool === 'arrow'
}

/**
 * The shape the current draft would make, for painting the live preview: a line with its binds, so
 * it paints trimmed as it will be (R171, R173).
 */
export function draftPreview(draft: Draft | null): ShapePreview | null {
  if (!draft) return null
  const { type, start, current, arrows, corners } = draft
  if (type === 'pen') return { type, points: strokePoints(draft) }
  if (isLineTool(type)) {
    const end = draft.end ?? { point: draftLineEnd(start, current, draft.shift) }
    return withBinds({ type: 'line' as const, x1: start.x, y1: start.y, x2: end.point.x, y2: end.point.y, ...arrows }, { startBind: draft.startBind, endBind: end.bind })
  }
  return withCorners({ type, box: draftBox(start, current, draft.shift) }, corners)
}

/**
 * The box a line end being placed snaps to, for the snap outline (R175): the draft's end's target,
 * or the target of a line end dragged by its handle (`resize`), in `shapes`; null with neither
 * snapping.
 */
export function snapTarget(draft: Draft | null, shapes: Drawing, resize: Resize | null = null): BoxShape | null {
  return boundBox(shapes, draft?.end?.bind ?? resize?.snap)
}

/**
 * The shape `draft` makes when released by `release`, in the Current style, or null when it is below
 * the minimum: a box shape needs both sides, a line its length between its final ends, after any
 * snap; a Pen stroke has none, taking the release as its last point (R188). Shift at release decides a box and a line's 45° snap; a line's end then snaps to a box in
 * `shapes` in reach at the release's zoom (R171).
 */
function finishDraft(
  { shapes, currentStyle: style }: Pick<EditorState, 'shapes' | 'currentStyle'>,
  draft: Draft,
  { point, shift, id, zoom }: Extract<EditorAction, { type: 'drawEnd' }>,
): Shape | null {
  const { type, start, arrows, corners } = draft
  const newId = () => id
  // No minimum: a press and release in one place is a dot (R188).
  if (type === 'pen') return createPen(finishStroke(sampleStroke(strokePoints(draft), [point], zoom), zoom), newId, style)
  if (isLineTool(type)) {
    const lineEnd = snappedLineEnd(shapes, start, point, shift, zoom, draft.startBind)
    if (!meetsMinimumLength(start, lineEnd.point)) return null
    return withBinds(createLine(start, lineEnd.point, newId, style, arrows), { startBind: draft.startBind, endBind: lineEnd.bind })
  }
  const box = draftBox(start, point, shift)
  return meetsMinimum(box) ? createShape(type, box, newId, style, corners) : null
}

/** A Pen draft's points so far: from its press, which `newDraft` always records. */
function strokePoints({ points, start }: Draft): readonly number[] {
  return points ?? [start.x, start.y]
}

/** Shift snaps a line's end to the nearest 45° step. */
function draftLineEnd(start: Point, current: Point, shift: boolean): Point {
  return shift ? snapLineEnd(start, current) : current
}

/**
 * `draft` with a line's end re-found for `current` and `shift`; a box draft just takes them. A Pen
 * stroke takes `points` (the move's positions, ending at `current`) as far as sampling keeps them, and
 * ignores Shift (R187); a move that keeps none is no change.
 */
function redraft(shapes: Drawing, draft: Draft, current: Point, shift: boolean, zoom?: number, points: readonly Point[] = [current]): Draft {
  if (draft.type === 'pen') {
    const sampled = sampleStroke(strokePoints(draft), points, zoom)
    return sampled === draft.points ? draft : { ...draft, current, points: sampled }
  }
  if (!isLineTool(draft.type)) return { ...draft, current, shift }
  return { ...draft, current, shift, end: snappedLineEnd(shapes, draft.start, current, shift, zoom, draft.startBind) }
}

/**
 * A fresh draft pressed at `point`. A line's start snaps to the centre of a box in reach at `zoom`
 * (R171), and its end starts there too.
 */
function newDraft(state: EditorState, type: DrawTool, point: Point, shift: boolean, zoom?: number): Draft {
  const draft: Draft = {
    type,
    start: point,
    current: point,
    shift,
    arrows: drawArrows(type, state.currentArrowheads),
    corners: type === 'rectangle' ? state.currentCorners : undefined,
  }
  if (type === 'pen') return { ...draft, shift: false, points: [point.x, point.y] }
  if (!isLineTool(type)) return draft
  const target = bindTarget(state.shapes, point, zoom)
  const bound = target ? { ...draft, start: boxCentre(target), startBind: target.id } : draft
  return redraft(state.shapes, bound, point, shift, zoom)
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
    case 'pickArrowheads':
    case 'pickCorners':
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
  // A re-measure is never recorded: it changes no shape the user made (R109).
  if (action.type === 'remeasureFont') return reduceEditor(state, action)
  const commit = commitFirst(state, action)
  const from = commit ? recordingReducer(state, commit) : state
  const next = recordingReducer(from, action)
  // Any other change to the shapes is the user's, an undo back to the re-measured ones included.
  return next.remeasured && next.shapes !== state.shapes ? { ...next, remeasured: undefined } : next
}

/**
 * Whether `state.shapes` is a change the host has not been told of, `reported` being the shapes it
 * was last told of or opened on. A font re-measure's own change is not one (R109), but only when it
 * started from `reported`: a user change reduced before it is still one, with the corrected boxes.
 */
export function unreportedChange(state: Pick<EditorState, 'shapes' | 'remeasured'>, reported: Drawing): boolean {
  const { shapes, remeasured } = state
  return shapes !== reported && !(remeasured?.to === shapes && remeasured.from === reported)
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
      return { ...state, draft: newDraft(state, state.tool, action.point, action.shift, action.zoom) }

    case 'drawMove':
      if (!state.draft) return state
      return { ...state, draft: redraft(state.shapes, state.draft, action.point, action.shift, action.zoom, action.points) }

    case 'setShift':
      // Shift does nothing to a stroke (R187).
      if (!state.draft || state.draft.type === 'pen' || state.draft.shift === action.shift) return state
      return { ...state, draft: redraft(state.shapes, state.draft, state.draft.current, action.shift, action.zoom) }

    case 'drawEnd': {
      const { draft } = state
      if (!draft) return state
      const shape = finishDraft(state, draft, action)
      // Below the minimum nothing is made and the shape tool stays.
      if (!shape) return { ...state, draft: null }
      // Pen stays Pen with nothing selected, so the next press starts the next stroke (R185).
      if (shape.type === 'pen') return { ...state, shapes: [...state.shapes, shape], draft: null }
      // Decision 2A: switch to Select with the new shape selected.
      return { ...state, tool: 'select', shapes: [...state.shapes, shape], selectedIds: new Set([shape.id]), draft: null }
    }

    case 'drawLost': {
      const { draft } = state
      if (!draft) return state
      // Ink the user put down is never dropped: a stroke ends at its last point, with no release.
      if (draft.type !== 'pen') return { ...state, draft: null }
      const stroke = createPen(finishStroke(strokePoints(draft), action.zoom), () => action.id, state.currentStyle)
      return { ...state, shapes: [...state.shapes, stroke], draft: null }
    }

    case 'pressAt': {
      // A selection exists only under Select.
      if (state.tool !== 'select') return state
      // A lone selected box's, stroke's or line's handle is grabbed before any shape is hit, so one over
      // another shape still grabs; the grab neither moves nor reselects. Shift
      // is read during the drag, so a Shift-press grabs too.
      const owner = handleShape(state, state.shapes)
      const handle = owner && handleAt(owner, action.point, action.zoom, state.shapes)
      if (owner && handle) {
        // A line end's drag starts from where it is painted now, found once here (R172).
        const grab = grabHandle(owner, handle, action.point, state.shapes)
        return { ...state, move: null, marquee: null, resize: { ...grab, id: owner.id, current: owner } }
      }
      const shape = topmostAt(state.shapes, action.point, action.measurer, action.zoom)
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
      // The move takes each line's ends bound to a box outside it loose where they are painted (R177);
      // nothing shows or commits that until the pointer moves.
      const from = loosened(state.shapes, members)
      return { ...state, selectedIds, move: { start: from, press: action.point, current: members }, marquee: null, resize: null }
    }

    case 'moveUpdate': {
      const { move, marquee, resize } = state
      if (resize) {
        // Shown live, never committed until release.
        // A line end snaps to, and binds on, the boxes of the committed drawing (R172).
        const { shape: current, snap } = reshape(resize, action.point, action.shift ?? false, action.zoom, state.shapes)
        return { ...state, resize: { ...resize, current, snap } }
      }
      if (marquee) {
        // Only the rectangle follows the pointer; no live highlight.
        const current = action.point
        const dragged = marquee.dragged || passesMarqueeThreshold(marquee.press, current, action.zoom)
        return { ...state, marquee: { ...marquee, current, dragged } }
      }
      if (!move) return state
      return { ...state, move: { ...move, current: moveShapes(move.start, move.press, action.point) } }
    }

    case 'moveEnd': {
      const { move, marquee, resize } = state
      if (resize) {
        const done = reshape(resize, action.point, action.shift, action.zoom, state.shapes).shape
        // No change, or a line left too short to keep, saves nothing and is no step.
        const kept = done !== resize.start && (done.type !== 'line' || meetsMinimumLength({ x: done.x1, y: done.y1 }, { x: done.x2, y: done.y2 }))
        // The shape stays the Selection under Select.
        // A resized box takes the ends bound to it along, in the same change (R176).
        return { ...state, shapes: kept ? placeShapes(state.shapes, [done]) : state.shapes, resize: null }
      }
      if (marquee) {
        // `shapes` is never touched, so a Marquee never saves.
        const selectedIds = releasedSelection(state, marquee, action.point, action.shift, action.zoom)
        return { ...state, selectedIds, marquee: null }
      }
      if (!move) return state
      const moved = moveShapes(move.start, move.press, action.point)
      // A move that ends where it started is no change: `shapes` keeps its identity, so no save.
      // moveShapes returns `start` itself then.
      if (moved === move.start) return { ...state, move: null }
      // One new list for the whole group and the ends that follow it, so one save (R176).
      return { ...state, shapes: placeShapes(state.shapes, moved), move: null }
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
      const hit = textHitAt(state.shapes, action.point, action.measurer, action.zoom)
      return { ...state, editing: hit ? editOf(hit) : newTextAt(state, action.point) }
    }

    case 'doubleClickAt': {
      // The double-click's presses already selected and maybe moved the shape; a gesture still open
      // means its release was lost, and an edit open means a press should have finished it.
      if (state.tool !== 'select' || editOpen(state) || gestureInProgress(state)) return state
      // A double-click on a handle is on its shape, whatever lies under it.
      const owner = handleShape(state, state.shapes)
      const hit = owner && handleAt(owner, action.point, action.zoom, state.shapes) ? owner : topmostAt(state.shapes, action.point, action.measurer, action.zoom)
      // A rectangle, ellipse or line, hit near its stroke or in its label box.
      if (hit) return openEditorOn(state, hit)
      // Empty space: new text there, as a Text-tool press makes, with the tool still Select.
      return { ...state, editing: newTextAt(state, action.point), selectedIds: NO_SELECTION }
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

    case 'pickArrowheads': {
      // As pickStyle: an open edit was committed first, and mid-gesture the pick only becomes
      // the Current arrowheads; a draft keeps the heads it started with (R95).
      const shapes = gestureInProgress(state) ? state.shapes : rearrow(state.shapes, state.selectedIds, action.arrowheads)
      return { ...state, shapes, currentArrowheads: action.arrowheads }
    }

    case 'pickCorners': {
      // As pickArrowheads: an open edit was committed first, and mid-gesture the pick only becomes
      // the Current corners; a draft keeps the corners it started with.
      const shapes = gestureInProgress(state) ? state.shapes : recorner(state.shapes, state.selectedIds, action.corners)
      return { ...state, shapes, currentCorners: action.corners }
    }

    case 'paste': {
      if (gestureInProgress(state) || editOpen(state)) return state
      if (action.shapes.length === 0 || action.shapes.length !== action.ids.length) return state
      const pasted = placeCopies(action.shapes, action.ids, action.count * PASTE_STEP)
      // One new list for the whole group: one save and one undo step.
      return { ...state, tool: 'select', shapes: [...state.shapes, ...pasted], selectedIds: new Set(action.ids) }
    }

    case 'duplicate': {
      if (gestureInProgress(state) || editOpen(state)) return state
      const selected = copiedShapes(state.shapes, state.selectedIds)
      if (selected.length === 0 || selected.length !== action.ids.length) return state
      const copies = placeCopies(selected, action.ids, PASTE_STEP)
      // One new list for the whole group: one save and one undo step.
      return { ...state, tool: 'select', shapes: [...state.shapes, ...copies], selectedIds: new Set(action.ids) }
    }

    case 'remeasureFont':
      return remeasureFont(state, action.font, action.measurer)
  }
}

/**
 * `state` with every text in `font` measured again: in `shapes`, in the History and in a move under
 * way, so no Drawing the editor shows, lands on or commits keeps a box measured in the fallback.
 * A text that already measures right, or a face no text has, changes nothing.
 */
function remeasureFont(state: EditorState, font: Font, measurer: TextMeasurer): EditorState {
  // One result per shape object, so a shape shared between Drawings stays shared, as `touchedIds` needs.
  const done = new Map<Shape, Shape>()
  const remeasure = (shape: Shape): Shape => {
    if (shape.type !== 'text' || fontOf(shape) !== font) return shape
    let next = done.get(shape)
    if (!next) {
      const box = measureTextBox(shape.text, shape.fontSize, measurer, font)
      next = box.width === shape.width && box.height === shape.height ? shape : { ...shape, ...box }
      done.set(shape, next)
    }
    return next
  }
  // The same list when nothing in it changed.
  const all = <D extends readonly Shape[]>(drawing: D): D => {
    const next = drawing.map(remeasure)
    return next.some((shape, i) => shape !== drawing[i]) ? (next as readonly Shape[] as D) : drawing
  }
  const shapes = all(state.shapes)
  const history = { past: state.history.past.map(all), future: state.history.future.map(all) }
  const move = state.move && { ...state.move, start: all(state.move.start), current: all(state.move.current) }
  if ([...done].every(([before, after]) => before === after)) return state
  // Only the History or a move changed: the shapes, and whatever marks them, stay as they were.
  if (shapes === state.shapes) return { ...state, history, move }
  // Re-measures back to back are one change, from the shapes the first one found.
  const from = state.remeasured?.to === state.shapes ? state.remeasured.from : state.shapes
  return { ...state, shapes, history, move, remeasured: { from, to: shapes } }
}
