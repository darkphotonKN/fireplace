'use client'

import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type FocusEvent } from 'react'
import { CanvasSurface, type CanvasAction } from './canvas/CanvasSurface'
import { canvasTextMeasurer } from './canvas/canvasTextMeasurer'
import { useFireLook } from './canvas/fireLook'
import { paintPaper, paintScene } from './canvas/paint'
import { inMemoryClipboard } from './clipboard/inMemoryClipboard'
import {
  draftPreview,
  editOpen as isEditOpen,
  editorReducer,
  handleShape,
  initialEditorState,
  marqueeBox,
  sceneShapes,
  type Tool,
} from './editor/editorState'
import { canRedo, canUndo } from './editor/history'
import { useClipboardKeys } from './input/useClipboardKeys'
import { useDeleteKey } from './input/useDeleteKey'
import { useEnterKey } from './input/useEnterKey'
import { useEscapeKey } from './input/useEscapeKey'
import { useSelectAllKey } from './input/useSelectAllKey'
import { useUndoRedoKey } from './input/useUndoRedoKey'
import type { CanvasExtent, Point } from './model/geometry'
import { boxLabelEditorLayout, lineLabelEditorLayout } from './model/label'
import { handleAt, handleCursor, shapeHandles } from './model/resize'
import { selectionStyle, selectsOnlyLabelled } from './model/restyle'
import { selectionBoxes } from './model/selection'
import type { Drawing } from './model/shape'
import type { Style } from './model/style'
import { LabelEditor } from './ui/LabelEditor'
import { StylePanel } from './ui/StylePanel'
import { TextEditor } from './ui/TextEditor'
import { Toolbar } from './ui/Toolbar'

export interface DrawingEditorProps {
  /** The shapes the editor opens on, with the Select tool and an empty History. Read once, at mount. */
  initial: Drawing
  /** Told the shapes after every committed change: never at mount, never mid-gesture or mid-typing. */
  onChange: (next: Drawing) => void
  /** Shows the drawing only: no tools, no style panel, no selection, no keys, so nothing changes. */
  readOnly?: boolean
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
export function DrawingEditor({ initial, onChange, readOnly = false }: DrawingEditorProps) {
  return readOnly ? <DrawingViewer drawing={initial} /> : <Editor initial={initial} onChange={onChange} />
}

/** The drawing, to look at only: the canvas painted with the shapes and nothing else. */
function DrawingViewer({ drawing }: { drawing: Drawing }) {
  const look = useFireLook()
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, extent: CanvasExtent) => {
      paintPaper(ctx, extent, look)
      paintScene(ctx, { shapes: drawing, preview: null, selection: [], marquee: null, measurer, look })
    },
    [drawing, look],
  )
  return (
    <div className="relative h-full w-full overflow-hidden">
      <CanvasSurface paint={paint} />
    </div>
  )
}

function Editor({ initial, onChange }: Pick<DrawingEditorProps, 'initial' | 'onChange'>) {
  // Tool and Selection always start fresh.
  const [state, dispatch] = useReducer(editorReducer, initial, initialEditorState)
  const { tool, shapes, draft, selectedIds, move, marquee, resize, editing, labelEdit, currentStyle } = state
  const look = useFireLook()
  const rootRef = useRef<HTMLDivElement>(null)

  // Every committed change, compared by identity: the reducer keeps the same array until one is
  // committed. The shapes it opened on are not a change.
  const reported = useRef(shapes)
  useEffect(() => {
    if (shapes === reported.current) return
    reported.current = shapes
    onChange(shapes)
  }, [shapes, onChange])

  // The keys are the editor's only while focus is inside it (R3): on the canvas, a toolbar or panel
  // button, or the text or Label editor (whose own keys the hooks leave alone). Focus on a page
  // input beside it, or on the page itself, leaves every key to the page: no listener exists then.
  const [focused, setFocused] = useState(false)
  const onFocus = useCallback(() => setFocused(true), [])
  const onBlur = useCallback((event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false)
  }, [])

  // The canvas's size now, which a paste or duplicate is kept inside.
  const extent = useRef<CanvasExtent>({ width: 0, height: 0 })
  const onResize = useCallback((next: CanvasExtent) => {
    extent.current = next
  }, [])
  const canvasExtent = useCallback(() => extent.current, [])

  useDeleteKey(state, dispatch, focused)
  useEscapeKey(state, dispatch, focused)
  useSelectAllKey(state, dispatch, focused)
  // Enter edits the one selected shape, as a double-click on it would.
  useEnterKey(state, dispatch, focused)
  useUndoRedoKey(state, dispatch, focused)
  useClipboardKeys(state, dispatch, clipboard, canvasExtent, focused)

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
    (ctx: CanvasRenderingContext2D, size: CanvasExtent) => {
      // An in-progress move is painted in place but not committed. A text under edit is left out;
      // a shape under a Label edit paints without its Label, which the Label editor shows.
      const visible = sceneShapes({ shapes, move, resize, editing, labelEdit })
      const shape = draftPreview(draft)
      const owner = handleShape({ tool, selectedIds, editing, labelEdit }, visible)
      paintPaper(ctx, size, look)
      paintScene(ctx, {
        shapes: visible,
        // In the style the shape will be made with, so a pick mid-draw shows at once.
        preview: shape && { shape, style: currentStyle },
        selection: selectionBoxes(visible, selectedIds),
        handles: owner ? shapeHandles(owner) : undefined,
        marquee: marqueeBox(marquee),
        measurer,
        labelEdit,
        look,
      })
    },
    [tool, shapes, move, resize, editing, labelEdit, draft, selectedIds, marquee, currentStyle, look],
  )
  // Over a handle of the lone selected shape, the pointer shows that handle's resize cursor.
  const cursorAt = useCallback(
    (point: Point) => {
      const owner = handleShape({ tool, selectedIds, editing, labelEdit }, shapes)
      const handle = owner && handleAt(owner, point)
      return handle ? handleCursor(handle) : null
    },
    [tool, selectedIds, editing, labelEdit, shapes],
  )
  // A toolbar choice, a style pick, an undo or a redo commits any open edit first, for browsers
  // whose click never blurs the overlay. The id is minted only when an edit is open.
  const commitId = useCallback(() => (editIsOpen ? crypto.randomUUID() : ''), [editIsOpen])
  const chooseTool = useCallback(
    (next: Tool) => dispatch({ type: 'chooseTool', tool: next, id: commitId(), measurer }),
    [commitId],
  )
  const pickStyle = useCallback(
    (style: Partial<Style>) => dispatch({ type: 'pickStyle', style, id: commitId(), measurer }),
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
  // The Selection's values, or the Current style with nothing selected.
  const panelStyle = useMemo(() => selectionStyle(shapes, selectedIds) ?? currentStyle, [shapes, selectedIds, currentStyle])
  // The drawing changes only at a commit, never while typing.
  const commitText = useCallback(() => dispatch({ type: 'commitText', id: crypto.randomUUID(), measurer }), [])
  const editText = useCallback((text: string) => dispatch({ type: 'editText', text }), [])
  const editLabel = useCallback((text: string) => dispatch({ type: 'editLabel', text }), [])
  const commitLabel = useCallback(() => dispatch({ type: 'commitLabel' }), [])
  const cancelLabel = useCallback(() => dispatch({ type: 'cancelLabel' }), [])
  // A press hits a line's label box as laid out with the painter's measurer.
  const canvasDispatch = useCallback(
    (action: CanvasAction) =>
      dispatch(action.type === 'pressAt' || action.type === 'textPress' || action.type === 'doubleClickAt' ? { ...action, measurer } : action),
    [],
  )
  const labelled = labelEdit && shapes.find((shape) => shape.id === labelEdit.id)
  // Where the Label editor sits and how it wraps, as the finished Label will paint: fitted in a box,
  // or centred on a line's midpoint, unwrapped.
  const labelLayout =
    !labelEdit || !labelled || labelled.type === 'text'
      ? null
      : {
          layout:
            labelled.type === 'line'
              ? lineLabelEditorLayout(labelEdit.text, labelled, measurer)
              : boxLabelEditorLayout(labelEdit.text, labelled, measurer),
          stroke: labelled.stroke,
          // A line has no fill: its Label reads against the paper.
          fill: labelled.type === 'line' ? null : labelled.fill,
        }

  return (
    <div ref={rootRef} className="relative h-full w-full overflow-hidden" onFocus={onFocus} onBlur={onBlur}>
      <CanvasSurface
        paint={paint}
        onResize={onResize}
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
        />
      )}
      {labelEdit && labelLayout && (
        <LabelEditor
          key={labelEdit.id}
          layout={labelLayout.layout}
          text={labelEdit.text}
          stroke={labelLayout.stroke}
          fill={labelLayout.fill}
          backdrop={look}
          onChange={editLabel}
          onCommit={commitLabel}
          onCancel={cancelLabel}
        />
      )}
      {/* The toolbar centred along the top, the style panel down the left edge below it, as sketch
          lays them out; both fit a 375px screen. */}
      <div className="absolute left-1/2 top-2 max-w-[calc(100%-1rem)] -translate-x-1/2">
        <Toolbar
          tool={tool}
          onChoose={chooseTool}
          canUndo={canUndo(state.history)}
          canRedo={canRedo(state.history)}
          onUndo={undo}
          onRedo={redo}
        />
      </div>
      <div className="absolute left-2 top-16">
        <StylePanel
          style={panelStyle}
          onPick={pickStyle}
          sizeCaption={selectsOnlyLabelled(shapes, selectedIds) ? 'Label size' : 'Text size'}
        />
      </div>
    </div>
  )
}
