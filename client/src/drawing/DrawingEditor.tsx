'use client'

import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type FocusEvent } from 'react'
import { CanvasSurface, type CanvasAction } from './canvas/CanvasSurface'
import { canvasTextMeasurer } from './canvas/canvasTextMeasurer'
import { useFireLook } from './canvas/fireLook'
import { useFontFamilies } from './canvas/fonts'
import { applyView, paintGrid, paintGround, paintScene } from './canvas/paint'
import { chosenLook, papersOf } from './canvas/papers'
import type { Size } from './canvas/canvasSize'
import { useFitView } from './canvas/useFitView'
import { START_VIEW, visibleArea, type View } from './canvas/view'
import { inMemoryClipboard } from './clipboard/inMemoryClipboard'
import {
  draftPreview,
  editOpen as isEditOpen,
  editorReducer,
  handleShape,
  initialEditorState,
  marqueeBox,
  sceneShapes,
  snapTarget,
  unreportedChange,
  type Tool,
} from './editor/editorState'
import { canRedo, canUndo } from './editor/history'
import { useClipboardKeys } from './input/useClipboardKeys'
import { useDeleteKey } from './input/useDeleteKey'
import { useEnterKey } from './input/useEnterKey'
import { useEscapeKey } from './input/useEscapeKey'
import { useSelectAllKey } from './input/useSelectAllKey'
import { useSpaceKey } from './input/useSpaceKey'
import { useToolKeys } from './input/useToolKeys'
import { useUndoRedoKey } from './input/useUndoRedoKey'
import type { Point } from './model/geometry'
import { boxLabelEditorLayout, isLabelled, lineLabelEditorLayout } from './model/label'
import { handleAt, handleCursor, shapeHandles } from './model/resize'
import type { Corners } from './model/corners'
import { selectionArrowheads, selectionCorners, selectionStyle, selectsOnlyLabelled, toolPanel } from './model/restyle'
import { selectionBoxes } from './model/selection'
import type { Drawing } from './model/shape'
import type { Arrowheads, Style } from './model/style'
import { fontOf, type Font } from './model/text'
import { LabelEditor } from './ui/LabelEditor'
import { PaperPicker } from './ui/PaperPicker'
import { readRememberedFont, rememberFont } from './ui/rememberedFont'
import { StylePanel, type StylePanelProps } from './ui/StylePanel'
import { TextEditor } from './ui/TextEditor'
import { Toolbar } from './ui/Toolbar'
import { usePaper } from './ui/usePaper'
import { ZoomControl } from './ui/ZoomControl'

export interface DrawingEditorProps {
  /** The shapes the editor opens on, with the Select tool and an empty History. Read once, at mount. */
  initial: Drawing
  /** Told the shapes after every committed change: never at mount, never mid-gesture or mid-typing. */
  onChange: (next: Drawing) => void
  /** Shows the drawing only: no tools, no style panel, no selection, no keys, so nothing changes. */
  readOnly?: boolean
  /**
   * The signed-in user, for the records kept per account in this browser: the finish hint's (R149)
   * and the chosen paper's (R159), read-only included (R163). The host reads it; the editor knows
   * nothing of auth (R6).
   */
  userId?: string
}

/** Measures text as the canvas paints it. One for every editor; it makes its context on first use. */
const measurer = canvasTextMeasurer()

/** The editor's own clipboard, never the system's: one per page load, so a copy pastes into any editor. */
const clipboard = inMemoryClipboard()

/**
 * The drawing editor (FS-KP5R3 R1–R3, R6–R8): the canvas, the toolbar, the style panel and the
 * text and Label editors, over the shapes it was given. It knows nothing of boards, plans or
 * versions: whatever hosts it saves what `onChange` reports. It fills its positioned container.
 *
 * A client component that touches the canvas and the document: hosts load it with `next/dynamic`
 * and `ssr: false`. Remount it (a new `key`) to open other shapes.
 */
export function DrawingEditor({ initial, onChange, readOnly = false, userId }: DrawingEditorProps) {
  return readOnly ? <DrawingViewer drawing={initial} userId={userId} /> : <Editor initial={initial} onChange={onChange} userId={userId} />
}

/**
 * The shown theme's fire look on the account's chosen paper (FS-KP5R3 R158), and the choice. A pick
 * repaints at once, as a theme switch does, and is never a change to the drawing.
 */
function useChosenLook(userId: string | undefined) {
  const themeLook = useFireLook()
  const choice = usePaper(userId)
  const look = useMemo(() => chosenLook(choice.theme, themeLook, choice.paper), [choice.theme, themeLook, choice.paper])
  return { themeLook, look, ...choice }
}

/**
 * The drawing, to look at only: the canvas painted with the shapes and nothing else, on the chosen
 * paper (R163), fitted as the editor opens (R88). No view input, so a wheel over it scrolls the page.
 */
function DrawingViewer({ drawing, userId }: { drawing: Drawing; userId?: string }) {
  const { look } = useChosenLook(userId)
  const [view, setView] = useState<View>(START_VIEW)
  const { onResize } = useFitView(drawing, measurer, setView)
  const families = useFontFamilies()
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, extent: Size) => {
      paintGround(ctx, extent, look)
      applyView(ctx, view)
      paintGrid(ctx, visibleArea(view, extent), view.zoom, look.grid)
      paintScene(ctx, { shapes: drawing, preview: null, selection: [], marquee: null, measurer, families, look })
    },
    [drawing, look, view, families],
  )
  return (
    <div className="relative h-full w-full overflow-hidden">
      <CanvasSurface paint={paint} view={view} onResize={onResize} />
    </div>
  )
}

function Editor({ initial, onChange, userId }: Pick<DrawingEditorProps, 'initial' | 'onChange' | 'userId'>) {
  // Tool and Selection always start fresh.
  // The Current font starts as the account's last pick, in every drawing (§Change: The font follows you).
  const [state, dispatch] = useReducer(editorReducer, initial, (shapes) => initialEditorState(shapes, readRememberedFont(userId)))
  const { tool, shapes, draft, selectedIds, move, marquee, resize, editing, labelEdit, currentStyle, currentArrowheads, currentCorners, remeasured } = state
  // Everything the look goes to paints and decides its halo on the chosen paper (R158).
  const { themeLook, look, theme, paper, pick: pickPaper } = useChosenLook(userId)
  const papers = useMemo(() => papersOf(theme, themeLook), [theme, themeLook])
  // Each face's family, as the measurer resolves it, so text paints in the face it was measured in.
  // A face arriving repaints, and its texts are measured again in it (R109).
  const remeasure = useCallback((font: Font) => dispatch({ type: 'remeasureFont', font, measurer }), [])
  const families = useFontFamilies(remeasure)
  const rootRef = useRef<HTMLDivElement>(null)
  // What the canvas shows (R78): editor state of its own, never the drawing's, so a pan or zoom is
  // never a change, an undo step or a save (R90). Fitted to the shapes once the canvas has a size
  // (R83); `fit` and `zoomTo` are the zoom control's (R82).
  const [view, setView] = useState<View>(START_VIEW)
  const { onResize, fit, zoomTo } = useFitView(shapes, measurer, setView)

  // Every committed change, compared by identity: the reducer keeps the same array until one is
  // committed. The shapes it opened on are not a change, nor is a font re-measure of shapes already
  // reported: its boxes go out with the next change (R109). `reported` moves only with a report, so
  // a re-measure left unreported still starts from it, however many renders its faces arrive over.
  const reported = useRef(shapes)
  useEffect(() => {
    if (!unreportedChange({ shapes, remeasured }, reported.current)) return
    reported.current = shapes
    onChange(shapes)
  }, [shapes, remeasured, onChange])

  // The keys are the editor's only while focus is inside it (R3): on the canvas, a toolbar or panel
  // button, or the text or Label editor (whose own keys the hooks leave alone). Focus on a page
  // input beside it, or on the page itself, leaves every key to the page: no listener exists then.
  const [focused, setFocused] = useState(false)
  const onFocus = useCallback(() => setFocused(true), [])
  const onBlur = useCallback((event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false)
  }, [])

  useDeleteKey(state, dispatch, focused)
  useEscapeKey(state, dispatch, focused)
  useSelectAllKey(state, dispatch, focused)
  // Enter edits the one selected shape, as a double-click on it would.
  useEnterKey(state, dispatch, focused)
  useUndoRedoKey(state, dispatch, focused)
  useClipboardKeys(state, dispatch, clipboard, focused)
  // Space held makes a primary drag on the canvas pan the view (R80, R81).
  const panKeyHeld = useSpaceKey(state, focused)

  // The editor opens with the canvas focused, so the first key on a fresh load or arrival is its own
  // without a click first. Only from nowhere: focus the page already put somewhere stays there. No
  // ring: nothing was reached by keyboard.
  useEffect(() => {
    if (document.activeElement !== null && document.activeElement !== document.body) return
    rootRef.current?.querySelector('canvas')?.focus({ preventScroll: true, focusVisible: false } as FocusOptions)
  }, [])

  // A text or Label edit that closes with focus nowhere (its textarea gone, as at Enter or Escape)
  // hands focus back to the canvas, so the keys go on working. One closed by focus moving
  // elsewhere leaves it there.
  const editIsOpen = isEditOpen(state)
  const wasEditing = useRef(editIsOpen)
  useEffect(() => {
    const closed = wasEditing.current && !editIsOpen
    wasEditing.current = editIsOpen
    if (closed && (document.activeElement === null || document.activeElement === document.body)) {
      rootRef.current?.querySelector('canvas')?.focus()
    }
  }, [editIsOpen])

  // Stable while the scene is unchanged, so the canvas repaints only when it must.
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, size: Size) => {
      // An in-progress move is painted in place but not committed. A text under edit is left out;
      // a shape under a Label edit paints without its Label, which the Label editor shows.
      const visible = sceneShapes({ shapes, move, resize, editing, labelEdit })
      const shape = draftPreview(draft)
      const owner = handleShape({ tool, selectedIds, editing, labelEdit }, visible)
      // The paper and glow in screen space, fixed to the canvas; then, through the view, the grid
      // and the scene in drawing space (R78, R87).
      paintGround(ctx, size, look)
      applyView(ctx, view)
      paintGrid(ctx, visibleArea(view, size), view.zoom, look.grid)
      paintScene(ctx, {
        shapes: visible,
        // In the style the shape will be made with, so a pick mid-draw shows at once.
        preview: shape && { shape, style: currentStyle },
        selection: selectionBoxes(visible, selectedIds),
        // A bound line's end handles sit on its painted ends, found in the scene's shapes (R174).
        handles: owner ? shapeHandles(owner, visible) : undefined,
        marquee: marqueeBox(marquee),
        // The box a line end being drawn or dragged snaps to (R175).
        snap: snapTarget(draft, visible, resize),
        measurer,
        families,
        labelEdit,
        look,
        zoom: view.zoom,
      })
    },
    [tool, shapes, move, resize, editing, labelEdit, draft, selectedIds, marquee, currentStyle, look, view, families],
  )
  // Over a handle of the lone selected shape, the pointer shows that handle's resize cursor.
  const cursorAt = useCallback(
    (point: Point) => {
      const owner = handleShape({ tool, selectedIds, editing, labelEdit }, shapes)
      const handle = owner && handleAt(owner, point, view.zoom, shapes)
      return handle ? handleCursor(handle) : null
    },
    [tool, selectedIds, editing, labelEdit, shapes, view.zoom],
  )
  // A toolbar choice, a style pick, an undo or a redo commits any open edit first, for browsers
  // whose click never blurs the overlay. The id is minted only when an edit is open.
  const commitId = useCallback(() => (editIsOpen ? crypto.randomUUID() : ''), [editIsOpen])
  const chooseTool = useCallback(
    (next: Tool) => dispatch({ type: 'chooseTool', tool: next, id: commitId(), measurer }),
    [commitId],
  )
  // Keys 1–7 choose a tool exactly as its toolbar button does (R117).
  useToolKeys(state, chooseTool, focused)
  const pickStyle = useCallback(
    (style: Partial<Style>) => {
      // A font pick, with or without a selection, becomes the default for every drawing.
      if (style.font) rememberFont(userId, style.font)
      dispatch({ type: 'pickStyle', style, id: commitId(), measurer })
    },
    [commitId, userId],
  )
  const pickArrowheads = useCallback(
    (arrowheads: Arrowheads) => dispatch({ type: 'pickArrowheads', arrowheads, id: commitId(), measurer }),
    [commitId],
  )
  const pickCorners = useCallback(
    (corners: Corners) => dispatch({ type: 'pickCorners', corners, id: commitId(), measurer }),
    [commitId],
  )
  const undo = useCallback(
    () => dispatch({ type: 'undo', commit: editIsOpen ? { id: crypto.randomUUID(), measurer } : undefined }),
    [editIsOpen],
  )
  const redo = useCallback(
    () => dispatch({ type: 'redo', commit: editIsOpen ? { id: crypto.randomUUID(), measurer } : undefined }),
    [editIsOpen],
  )
  // The Selection's values: its shapes' style, the selected lines' heads (R92) and rectangles'
  // corners (R132), each hidden when no selected shape has it; with nothing selected, what the
  // Tool shows (R186). Undefined (hidden) is not null (nothing selected), so no `??` for the groups.
  const panel = useMemo((): Pick<StylePanelProps, 'style' | 'arrowheads' | 'corners'> => {
    const empty = toolPanel(tool, currentStyle, currentArrowheads, currentCorners)
    const arrowheads = selectionArrowheads(shapes, selectedIds)
    const corners = selectionCorners(shapes, selectedIds)
    return {
      style: selectionStyle(shapes, selectedIds) ?? empty.style,
      arrowheads: arrowheads === null ? empty.arrowheads : arrowheads,
      corners: corners === null ? empty.corners : corners,
    }
  }, [tool, shapes, selectedIds, currentStyle, currentArrowheads, currentCorners])
  // The drawing changes only at a commit, never while typing.
  const commitText = useCallback(() => dispatch({ type: 'commitText', id: crypto.randomUUID(), measurer }), [])
  const editText = useCallback((text: string) => dispatch({ type: 'editText', text }), [])
  const editLabel = useCallback((text: string) => dispatch({ type: 'editLabel', text }), [])
  const commitLabel = useCallback(() => dispatch({ type: 'commitLabel' }), [])
  const cancelLabel = useCallback(() => dispatch({ type: 'cancelLabel' }), [])
  // A press hits a line's label box as laid out with the painter's measurer; a press, move or
  // release reads its screen-size tolerances at the view's zoom (R85), and a draw its snap reach (R169).
  const { zoom } = view
  const canvasDispatch = useCallback(
    (action: CanvasAction) => {
      switch (action.type) {
        case 'pressAt':
        case 'textPress':
        case 'doubleClickAt':
          return dispatch({ ...action, measurer, zoom })
        case 'moveUpdate':
        case 'moveEnd':
        case 'drawStart':
        case 'drawMove':
        case 'drawEnd':
        case 'drawLost':
        case 'setShift':
          return dispatch({ ...action, zoom })
        default:
          return dispatch(action)
      }
    },
    [zoom],
  )
  const labelled = labelEdit && shapes.find((shape) => shape.id === labelEdit.id)
  // Where the Label editor sits and how it wraps, as the finished Label will paint: fitted in a box,
  // or centred on a line's midpoint, unwrapped.
  const labelLayout =
    !labelEdit || !labelled || !isLabelled(labelled)
      ? null
      : {
          layout:
            labelled.type === 'line'
              ? lineLabelEditorLayout(labelEdit.text, labelled, measurer)
              : boxLabelEditorLayout(labelEdit.text, labelled, measurer),
          font: fontOf(labelled),
          stroke: labelled.stroke,
          // A line has no fill: its Label reads against the paper.
          fill: labelled.type === 'line' ? null : labelled.fill,
        }

  return (
    <div ref={rootRef} className="relative h-full w-full overflow-hidden" onFocus={onFocus} onBlur={onBlur}>
      <CanvasSurface
        paint={paint}
        view={view}
        onViewChange={setView}
        onResize={onResize}
        panKeyHeld={panKeyHeld}
        focusable
        tool={tool}
        dispatch={canvasDispatch}
        // A press on the canvas while either edit is open only finishes it.
        onFinishEdit={labelEdit ? commitLabel : editing ? commitText : undefined}
        cursorAt={cursorAt}
      />
      {editing && (
        // One overlay per edit, so its focus and caret reset never rely on an unmount between edits.
        <TextEditor
          key={editing.id ?? 'new'}
          edit={editing}
          measurer={measurer}
          backdrop={look}
          onChange={editText}
          onCommit={commitText}
          userId={userId}
          view={view}
        />
      )}
      {labelEdit && labelLayout && (
        <LabelEditor
          key={labelEdit.id}
          layout={labelLayout.layout}
          font={labelLayout.font}
          text={labelEdit.text}
          stroke={labelLayout.stroke}
          fill={labelLayout.fill}
          backdrop={look}
          onChange={editLabel}
          onCommit={commitLabel}
          onCancel={cancelLabel}
          userId={userId}
          view={view}
        />
      )}
      {/* The toolbar centred along the top, the style panel down the left edge below it, as sketch
          lays them out; both fit a 375px screen. A host with its own islands along the top sets
          `--editor-top` to drop all three below them. */}
      <div className="absolute left-1/2 top-[calc(var(--editor-top,0px)+0.5rem)] max-w-[calc(100%-1rem)] -translate-x-1/2">
        <Toolbar
          tool={tool}
          onChoose={chooseTool}
          canUndo={canUndo(state.history)}
          canRedo={canRedo(state.history)}
          onUndo={undo}
          onRedo={redo}
        />
      </div>
      <div className="absolute left-2 top-[calc(var(--editor-top,0px)+4rem)]">
        <StylePanel
          style={panel.style}
          onPick={pickStyle}
          sizeCaption={selectsOnlyLabelled(shapes, selectedIds) ? 'Label size' : 'Text size'}
          arrowheads={panel.arrowheads}
          onPickArrowheads={pickArrowheads}
          corners={panel.corners}
          onPickCorners={pickCorners}
          backdrop={look}
        />
      </div>
      {/* The zoom control in the top-right corner, opposite the style panel (R82), and the paper
          picker in its own tile directly below it (R161). */}
      <div className="absolute right-2 top-[calc(var(--editor-top,0px)+4rem)] flex flex-col items-end gap-2">
        <ZoomControl zoom={view.zoom} onZoom={zoomTo} onFit={fit} />
        <PaperPicker papers={papers} current={paper} onPick={pickPaper} />
      </div>
    </div>
  )
}
