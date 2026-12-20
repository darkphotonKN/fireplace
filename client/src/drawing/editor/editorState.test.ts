import { describe, expect, it } from 'vitest'
import type { Point } from '../model/geometry'
import type { Corners } from '../model/corners'
import type { BoxShape, BoxType, LineShape, PenShape, Shape, TextShape } from '../model/shape'
import { curvePoint } from '../model/curve'
import { shapeHandles } from '../model/resize'
import { DEFAULT_CURRENT_STYLE, DEFAULT_STYLE, type Arrowheads, type Style } from '../model/style'
import { buildText, newTextStyle, type Font, type TextMeasurer } from '../model/text'
import { fakeTextMeasurer } from '../test/fakeTextMeasurer'
import {
  draftPreview,
  drawingFont,
  editorReducer,
  gestureInProgress,
  initialEditorState,
  marqueeBox,
  sceneShapes,
  snapTarget,
  type EditorAction,
  type EditorState,
  type Tool,
  unreportedChange,
} from './editorState'
import { canUndo, EMPTY_HISTORY, HISTORY_DEPTH } from './history'

const existing: Shape = { id: 'old', type: 'rectangle', x: 0, y: 0, width: 10, height: 10, ...DEFAULT_STYLE }
/**
 * `existing`, far beyond any line end these tests draw: an end over a box or within 24 px outside its
 * outline would bind to it (FS-KP5R3 R169, R182), and these lines are drawn free.
 */
const existingOutOfReach: Shape = { ...existing, x: -1000, y: -1000 }

/** Every shape tool shares the same draw rules; each case runs once per type. */
const BOX_TYPES: BoxType[] = ['rectangle', 'ellipse']

/** A toolbar choice; its `id` and `measurer` matter only when it commits an open edit. */
function chooseTool(tool: Tool, id = 'unused'): EditorAction {
  return { type: 'chooseTool', tool, id, measurer: fakeTextMeasurer() }
}

function run(state: EditorState, actions: EditorAction[]): EditorState {
  return actions.reduce(editorReducer, state)
}

function drawing(type: BoxType): EditorState {
  return run(initialEditorState([existing]), [chooseTool(type)])
}

describe('initialEditorState', () => {
  it('should start on Select with no selection, no draft and an empty drawing', () => {
    expect(initialEditorState()).toEqual({
      tool: 'select', shapes: [], selectedIds: new Set(), draft: null, move: null, marquee: null, resize: null, editing: null,
      labelEdit: null, currentStyle: DEFAULT_CURRENT_STYLE, currentArrowheads: 'one', currentCorners: 'round', history: EMPTY_HISTORY,
    })
  })

  it('should accept seeded shapes', () => {
    expect(initialEditorState([existing]).shapes).toEqual([existing])
  })
})

describe('editorReducer chooseTool', () => {
  const cases: { name: string; tool: EditorState['tool']; wantSelected: string[] }[] = [
    { name: 'choosing Rectangle clears the selection', tool: 'rectangle', wantSelected: [] },
    { name: 'choosing Ellipse clears the selection', tool: 'ellipse', wantSelected: [] },
    { name: 'choosing Select keeps the selection', tool: 'select', wantSelected: ['old'] },
  ]

  for (const tc of cases) {
    it(`should switch tool; ${tc.name}`, () => {
      const selected: EditorState = { ...initialEditorState([existing]), selectedIds: new Set(['old']) }

      const next = editorReducer(selected, chooseTool(tc.tool))

      expect(next.tool).toBe(tc.tool)
      expect(next.selectedIds).toEqual(new Set(tc.wantSelected))
    })
  }
})

describe.each(BOX_TYPES)('editorReducer drawing with %s', (type) => {
  it('should keep the draft out of shapes and expose it as a normalized preview while dragging', () => {
    const next = run(drawing(type), [
      { type: 'drawStart', point: { x: 50, y: 60 }, shift: false },
      { type: 'drawMove', point: { x: 20, y: 10 }, shift: false },
    ])

    expect(next.shapes).toEqual([existing])
    expect(draftPreview(next.draft)).toEqual({ type, box: { x: 20, y: 10, width: 30, height: 50 } })
  })

  it('should append the shape, switch to Select and select it when released above the minimum', () => {
    const next = run(drawing(type), [
      { type: 'drawStart', point: { x: 10, y: 10 }, shift: false },
      { type: 'drawMove', point: { x: 30, y: 30 }, shift: false },
      { type: 'drawEnd', point: { x: 40, y: 50 }, shift: false, id: 'new' },
    ])

    expect(next.shapes).toEqual([existing, { id: 'new', type, x: 10, y: 10, width: 30, height: 40, ...DEFAULT_STYLE }])
    expect(next.tool).toBe('select')
    expect(next.selectedIds).toEqual(new Set(['new']))
    expect(next.draft).toBeNull()
  })

  const rejected: { name: string; end: { x: number; y: number } }[] = [
    { name: 'a click', end: { x: 10, y: 10 } },
    { name: 'a 3x10 drag', end: { x: 13, y: 20 } },
    { name: 'a 50x2 drag', end: { x: 60, y: 12 } },
  ]

  for (const tc of rejected) {
    it(`should add nothing and keep the shape tool for ${tc.name}`, () => {
      const start = drawing(type)

      const next = run(start, [
        { type: 'drawStart', point: { x: 10, y: 10 }, shift: false },
        { type: 'drawEnd', point: tc.end, shift: false, id: 'new' },
      ])

      expect(next.shapes).toBe(start.shapes)
      expect(next.tool).toBe(type)
      expect(next.selectedIds).toEqual(new Set())
      expect(next.draft).toBeNull()
    })
  }

  it('should discard the draft on drawLost and keep the tool', () => {
    const next = run(drawing(type), [
      { type: 'drawStart', point: { x: 10, y: 10 }, shift: false },
      { type: 'drawMove', point: { x: 90, y: 90 }, shift: false },
      { type: 'drawLost', id: 'x' },
    ])

    expect(next.shapes).toEqual([existing])
    expect(next.tool).toBe(type)
    expect(next.draft).toBeNull()
    expect(draftPreview(next.draft)).toBeNull()
  })

  it('should treat a new drawStart as a fresh gesture, keeping nothing from a lost one', () => {
    const next = run(drawing(type), [
      { type: 'drawStart', point: { x: 0, y: 0 }, shift: false },
      { type: 'drawMove', point: { x: 100, y: 100 }, shift: false },
      { type: 'drawStart', point: { x: 200, y: 200 }, shift: false },
      { type: 'drawEnd', point: { x: 201, y: 201 }, shift: false, id: 'new' },
    ])

    expect(next.shapes).toEqual([existing])
    expect(next.tool).toBe(type)
  })

  it('should ignore move, end and cancel when no draw is in progress', () => {
    const start = drawing(type)

    const next = run(start, [
      { type: 'drawMove', point: { x: 100, y: 100 }, shift: false },
      { type: 'setShift', shift: true },
      { type: 'drawEnd', point: { x: 100, y: 100 }, shift: false, id: 'new' },
      { type: 'drawLost', id: 'x' },
    ])

    expect(next).toBe(start)
  })

  it('should square the preview when Shift is pressed mid-drag, with no pointer movement', () => {
    const next = run(drawing(type), [
      { type: 'drawStart', point: { x: 100, y: 100 }, shift: false },
      { type: 'drawMove', point: { x: 150, y: 120 }, shift: false },
      { type: 'setShift', shift: true },
    ])

    expect(draftPreview(next.draft)).toEqual({ type, box: { x: 100, y: 100, width: 50, height: 50 } })
  })

  it('should unconstrain the preview when Shift is released mid-drag', () => {
    const next = run(drawing(type), [
      { type: 'drawStart', point: { x: 100, y: 100 }, shift: true },
      { type: 'drawMove', point: { x: 150, y: 120 }, shift: true },
      { type: 'setShift', shift: false },
    ])

    expect(draftPreview(next.draft)).toEqual({ type, box: { x: 100, y: 100, width: 50, height: 20 } })
  })

  it('should constrain from the first preview frame when Shift is held before the press', () => {
    const next = run(drawing(type), [
      { type: 'drawStart', point: { x: 100, y: 100 }, shift: true },
      { type: 'drawMove', point: { x: 80, y: 60 }, shift: true },
    ])

    expect(draftPreview(next.draft)).toEqual({ type, box: { x: 60, y: 60, width: 40, height: 40 } })
  })

  it('should follow the shiftKey each pointer move reports', () => {
    const next = run(drawing(type), [
      { type: 'drawStart', point: { x: 100, y: 100 }, shift: false },
      { type: 'drawMove', point: { x: 150, y: 120 }, shift: true },
    ])

    expect(draftPreview(next.draft)).toEqual({ type, box: { x: 100, y: 100, width: 50, height: 50 } })
  })

  const releases: { name: string; shift: boolean; want: { width: number; height: number } | null }[] = [
    { name: 'rejects a 50x2 drag released without Shift', shift: false, want: null },
    { name: 'accepts the same drag as 50x50 released with Shift', shift: true, want: { width: 50, height: 50 } },
  ]

  for (const tc of releases) {
    it(`should check the minimum after the constraint: ${tc.name}`, () => {
      const next = run(drawing(type), [
        { type: 'drawStart', point: { x: 10, y: 10 }, shift: false },
        { type: 'drawEnd', point: { x: 60, y: 12 }, shift: tc.shift, id: 'new' },
      ])

      if (tc.want === null) {
        expect(next.shapes).toEqual([existing])
        expect(next.tool).toBe(type)
      } else {
        expect(next.shapes).toEqual([existing, { id: 'new', type, x: 10, y: 10, ...tc.want, ...DEFAULT_STYLE }])
        expect(next.tool).toBe('select')
      }
    })
  }

  it('should let the Shift state at release decide the shape', () => {
    const next = run(drawing(type), [
      { type: 'drawStart', point: { x: 10, y: 10 }, shift: false },
      { type: 'setShift', shift: true },
      { type: 'drawEnd', point: { x: 60, y: 30 }, shift: false, id: 'new' },
    ])

    expect(next.shapes).toEqual([existing, { id: 'new', type, x: 10, y: 10, width: 50, height: 20, ...DEFAULT_STYLE }])
  })

  it('should not change the committed shapes array when Shift toggles mid-drag', () => {
    const start = run(drawing(type), [{ type: 'drawStart', point: { x: 0, y: 0 }, shift: false }])

    const next = editorReducer(start, { type: 'setShift', shift: true })

    expect(next.shapes).toBe(start.shapes)
  })

  it('should not change the committed shapes array while dragging', () => {
    const start = run(drawing(type), [{ type: 'drawStart', point: { x: 0, y: 0 }, shift: false }])

    const next = editorReducer(start, { type: 'drawMove', point: { x: 50, y: 50 }, shift: false })

    expect(next.shapes).toBe(start.shapes)
  })
})

describe('editorReducer pressAt selection', () => {
  const lower: Shape = { id: 'lower', type: 'rectangle', x: 0, y: 0, width: 100, height: 100, ...DEFAULT_STYLE }
  const upper: Shape = { id: 'upper', type: 'ellipse', x: 50, y: 50, width: 100, height: 100, ...DEFAULT_STYLE }
  const shapes = [lower, upper]

  const cases: { name: string; selected: string[]; point: { x: number; y: number }; want: string[] }[] = [
    { name: 'selects the shape pressed', selected: [], point: { x: 10, y: 10 }, want: ['lower'] },
    { name: 'selects the topmost shape in an overlap', selected: [], point: { x: 90, y: 90 }, want: ['upper'] },
    { name: 'replaces the selection with a different shape', selected: ['lower'], point: { x: 120, y: 120 }, want: ['upper'] },
    { name: 'keeps the already-selected shape selected', selected: ['upper'], point: { x: 100, y: 100 }, want: ['upper'] },
  ]

  for (const tc of cases) {
    it(`should; ${tc.name}`, () => {
      const start: EditorState = { ...initialEditorState(shapes), selectedIds: new Set(tc.selected) }

      const next = editorReducer(start, { type: 'pressAt', shift: false, point: tc.point })

      expect(next.selectedIds).toEqual(new Set(tc.want))
      expect(next.tool).toBe('select')
    })
  }

  it('should never change the shapes array, so selecting never autosaves', () => {
    const start = initialEditorState(shapes)

    const selected = editorReducer(start, { type: 'pressAt', shift: false, point: { x: 10, y: 10 } })
    const cleared = run(selected, [
      { type: 'pressAt', shift: false, point: { x: 300, y: 300 } },
      { type: 'moveEnd', shift: false, point: { x: 300, y: 300 } },
    ])

    expect(selected.shapes).toBe(start.shapes)
    expect(cleared.shapes).toBe(start.shapes)
  })

  it('should end a click of empty canvas with nothing selected as it started', () => {
    const start = initialEditorState(shapes)

    const clicked = run(start, [
      { type: 'pressAt', shift: false, point: { x: 300, y: 300 } },
      { type: 'moveEnd', shift: false, point: { x: 300, y: 300 } },
    ])

    expect(clicked).toEqual(start)
    expect(clicked.selectedIds).toBe(start.selectedIds)
  })

  it('should hit nothing and not throw on an empty drawing', () => {
    const start = initialEditorState()

    const clicked = run(start, [
      { type: 'pressAt', shift: false, point: { x: 0, y: 0 } },
      { type: 'moveEnd', shift: false, point: { x: 0, y: 0 } },
    ])

    expect(clicked).toEqual(start)
  })

  it.each(BOX_TYPES)('should be ignored under %s, so a selection exists only under Select', (type) => {
    const start = run(initialEditorState(shapes), [chooseTool(type)])

    expect(editorReducer(start, { type: 'pressAt', shift: false, point: { x: 10, y: 10 } })).toBe(start)
  })
})

describe('editorReducer Shift-press and plain press with several shapes', () => {
  const rect: Shape = { id: 'rect', type: 'rectangle', x: 0, y: 0, width: 100, height: 100, ...DEFAULT_STYLE }
  const oval: Shape = { id: 'oval', type: 'ellipse', x: 300, y: 150, width: 100, height: 100, ...DEFAULT_STYLE }
  const line: LineShape = {
    id: 'line', type: 'line', x1: 200, y1: 50, x2: 300, y2: 50, startArrow: false, endArrow: false, stroke: '#1e1e1e', strokeWidth: 2, fontSize: 24,
  }
  const text: TextShape = { id: 'text', type: 'text', x: 40, y: 200, text: 'hello', fontSize: 16, width: 40, height: 20, stroke: '#1e1e1e' }
  const shapes: Shape[] = [rect, oval, line, text]
  /** A point on each shape, by id: on the line, off its middle, where a lone selected line has its bend handle. */
  const on: Record<string, Point> = {
    rect: { x: 10, y: 10 },
    oval: { x: 350, y: 200 },
    line: { x: 230, y: 50 },
    text: { x: 50, y: 210 },
  }

  const press = (state: EditorState, id: string, shift: boolean) =>
    editorReducer(state, { type: 'pressAt', shift, point: on[id] })
  const withSelection = (ids: string[]): EditorState => ({ ...initialEditorState(shapes), selectedIds: new Set(ids) })

  describe.each(['rect', 'oval', 'line', 'text'])('Shift-press on the %s', (id) => {
    const others = ['rect', 'oval', 'line', 'text'].filter((other) => other !== id)

    const cases: { name: string; selected: string[]; want: string[] }[] = [
      { name: 'adds it to an empty Selection', selected: [], want: [id] },
      { name: 'adds it to the others', selected: others.slice(0, 2), want: [...others.slice(0, 2), id] },
      { name: 'removes it, keeping the others', selected: [id, ...others], want: others },
      { name: 'removes the only selected shape, leaving the Selection empty', selected: [id], want: [] },
    ]

    for (const tc of cases) {
      it(`should toggle: ${tc.name}`, () => {
        const next = press(withSelection(tc.selected), id, true)

        expect(next.selectedIds).toEqual(new Set(tc.want))
        expect(next.tool).toBe('select')
      })
    }

    it('should start no move, so a following drag moves nothing and the shapes never change', () => {
      const start = withSelection([])

      const pressed = press(start, id, true)
      const dragged = run(pressed, [
        { type: 'moveUpdate', point: { x: 500, y: 400 } },
        { type: 'moveEnd', shift: false, point: { x: 520, y: 420 } },
      ])

      expect(pressed.move).toBeNull()
      expect(dragged.shapes).toBe(start.shapes)
      expect(sceneShapes(dragged)).toBe(start.shapes)
      expect(dragged.selectedIds).toEqual(new Set([id]))
    })
  })

  it('should drop a stale move on a Shift-press, reverting it', () => {
    const start = initialEditorState(shapes)
    const stale = run(start, [
      { type: 'pressAt', shift: false, point: on.rect },
      { type: 'moveUpdate', point: { x: 80, y: 80 } },
    ])

    const pressed = press(stale, 'oval', true)

    expect(pressed.move).toBeNull()
    expect(sceneShapes(pressed)).toBe(start.shapes)
    expect(pressed.selectedIds).toEqual(new Set(['rect', 'oval']))
  })

  it('should ignore a Shift-press under a drawing tool', () => {
    const start = run(withSelection([]), [chooseTool('rectangle')])

    expect(press(start, 'rect', true)).toBe(start)
  })

  it.each(['rect', 'line', 'text'])('should make the Selection exactly the %s on a plain press when it is unselected', (id) => {
    const next = press(withSelection(['oval', ...(id === 'rect' ? ['line'] : ['rect'])]), id, false)

    expect(next.selectedIds).toEqual(new Set([id]))
  })

  it.each(['rect', 'line', 'text'])('should keep the whole Selection on a plain press of the selected %s', (id) => {
    const start = withSelection(['rect', 'oval', 'line', 'text'])

    const pressed = press(start, id, false)

    expect(pressed.selectedIds).toBe(start.selectedIds)
    // The move carries every selected shape, in list order.
    expect(pressed.move?.start).toEqual(shapes)
  })

  it('should leave a multi-shape Selection unchanged after a plain press and release with no movement', () => {
    const start = withSelection(['rect', 'line'])

    const released = run(start, [
      { type: 'pressAt', shift: false, point: on.line },
      { type: 'moveEnd', shift: false, point: on.line },
    ])

    expect(released.selectedIds).toEqual(new Set(['rect', 'line']))
    expect(released.shapes).toBe(start.shapes)
    expect(released.move).toBeNull()
  })

  describe('group move', () => {
    /** `shape` shifted by (dx, dy), per type. */
    const shift = (shape: Shape, dx: number, dy: number): Shape => {
      if (shape.type === 'line') return { ...shape, x1: shape.x1 + dx, y1: shape.y1 + dy, x2: shape.x2 + dx, y2: shape.y2 + dy }
      if (shape.type === 'pen') throw new Error('these fixtures hold no Pen stroke')
      return { ...shape, x: shape.x + dx, y: shape.y + dy }
    }

    it.each(['rect', 'line', 'text'])('should move every selected shape by the same delta when the %s is dragged, committing once', (id) => {
      const start = withSelection(['rect', 'line', 'text'])
      const from = on[id]

      const pressed = press(start, id, false)
      const moving = run(pressed, [
        { type: 'moveUpdate', point: { x: from.x + 10, y: from.y + 5 } },
        { type: 'moveUpdate', point: { x: from.x + 30, y: from.y + 20 } },
      ])
      const ended = editorReducer(moving, { type: 'moveEnd', shift: false, point: { x: from.x + 40, y: from.y + 25 } })

      // Pointer-moves never touch the committed list, so they never save.
      expect(moving.shapes).toBe(start.shapes)
      expect(sceneShapes(moving)).toEqual([shift(rect, 30, 20), oval, shift(line, 30, 20), shift(text, 30, 20)])
      // One new list at pointer-up: ids, types, sizes and order kept; the unselected oval untouched.
      expect(ended.shapes).toEqual([shift(rect, 40, 25), oval, shift(line, 40, 25), shift(text, 40, 25)])
      expect(ended.shapes[1]).toBe(oval)
      expect(ended.move).toBeNull()
      expect(ended.selectedIds).toBe(start.selectedIds)
    })

    it('should follow the pointer past any edge, the whole group into negative coordinates', () => {
      const start = withSelection(['rect', 'oval', 'line', 'text'])

      const ended = run(press(start, 'rect', false), [
        { type: 'moveUpdate', point: { x: 900, y: 900 } },
        { type: 'moveEnd', shift: false, point: { x: -100, y: 900 } },
      ])

      // Pointer (10, 10) → (-100, 900): every member shifts by (-110, 890), unclamped.
      expect(ended.shapes).toEqual(shapes.map((shape) => shift(shape, -110, 890)))
    })

    it('should keep the shapes array identical when a group move ends where it started', () => {
      const start = withSelection(['rect', 'oval', 'text'])
      const pressed = press(start, 'oval', false)

      const plainClick = editorReducer(pressed, { type: 'moveEnd', shift: false, point: on.oval })
      const backToStart = run(pressed, [
        { type: 'moveUpdate', point: { x: 500, y: 400 } },
        { type: 'moveEnd', shift: false, point: on.oval },
      ])

      expect(plainClick.shapes).toBe(start.shapes)
      expect(backToStart.shapes).toBe(start.shapes)
      expect(backToStart.selectedIds).toBe(start.selectedIds)
    })

    it('should restore every member on moveCancel, commit nothing and keep the Selection', () => {
      const start = withSelection(['rect', 'oval', 'line', 'text'])

      const cancelled = run(press(start, 'line', false), [
        { type: 'moveUpdate', point: { x: 500, y: 400 } },
        { type: 'moveCancel' },
      ])

      expect(cancelled.shapes).toBe(start.shapes)
      expect(sceneShapes(cancelled)).toBe(start.shapes)
      expect(cancelled.move).toBeNull()
      expect(cancelled.selectedIds).toBe(start.selectedIds)
    })

    it('should ignore a stale id in the Selection', () => {
      const start = withSelection(['gone', 'rect', 'text'])

      const pressed = press(start, 'text', false)
      const ended = editorReducer(pressed, { type: 'moveEnd', shift: false, point: { x: on.text.x + 5, y: on.text.y + 5 } })

      expect(pressed.move?.start).toEqual([rect, text])
      expect(ended.shapes).toEqual([shift(rect, 5, 5), oval, line, shift(text, 5, 5)])
    })

    it('should drop a stale group move on a fresh press, reverting every member', () => {
      const start = withSelection(['rect', 'line', 'text'])
      const stale = run(start, [
        { type: 'pressAt', shift: false, point: on.rect },
        { type: 'moveUpdate', point: { x: 80, y: 80 } },
      ])

      const onEmpty = editorReducer(stale, { type: 'pressAt', shift: false, point: { x: 700, y: 500 } })
      const onOval = press(stale, 'oval', false)

      expect(onEmpty.move).toBeNull()
      expect(sceneShapes(onEmpty)).toBe(start.shapes)
      expect(onOval.move).toEqual({ start: [oval], press: on.oval, current: [oval] })
      expect(sceneShapes(onOval)).toEqual(shapes)
    })
  })
})

describe('editorReducer drawing under Select', () => {
  it('should ignore draw actions under Select', () => {
    const start = initialEditorState([existing])

    const next = run(start, [
      { type: 'drawStart', point: { x: 0, y: 0 }, shift: false },
      { type: 'drawMove', point: { x: 100, y: 100 }, shift: false },
      { type: 'drawEnd', point: { x: 100, y: 100 }, shift: false, id: 'new' },
    ])

    expect(next).toEqual(start)
  })
})

describe('editorReducer move', () => {
  const lower: Shape = { id: 'lower', type: 'rectangle', x: 0, y: 0, width: 100, height: 100, ...DEFAULT_STYLE }
  const upper: Shape = { id: 'upper', type: 'ellipse', x: 50, y: 50, width: 100, height: 100, ...DEFAULT_STYLE }
  const shapes = [lower, upper]

  /** One Select press, as the canvas dispatches it. */
  function pressAt(state: EditorState, point: { x: number; y: number }): EditorState {
    return editorReducer(state, { type: 'pressAt', shift: false, point })
  }

  it('should select an unselected shape and move it in the same gesture', () => {
    const pressed = pressAt(initialEditorState(shapes), { x: 10, y: 10 })

    const moving = editorReducer(pressed, { type: 'moveUpdate', point: { x: 30, y: 25 } })

    expect(moving.selectedIds).toEqual(new Set(['lower']))
    expect(sceneShapes(moving)).toEqual([{ ...lower, x: 20, y: 15 }, upper])
  })

  it('should start the move on the topmost shape pressed', () => {
    const pressed = pressAt({ ...initialEditorState(shapes), selectedIds: new Set(['lower']) }, { x: 90, y: 90 })

    expect(pressed.selectedIds).toEqual(new Set(['upper']))
    expect(pressed.move).toEqual({ start: [upper], press: { x: 90, y: 90 }, current: [upper] })
  })

  it('should keep the committed shapes untouched during the move, so pointer-moves never save', () => {
    const start = initialEditorState(shapes)
    const pressed = pressAt(start, { x: 10, y: 10 })

    const moving = run(pressed, [
      { type: 'moveUpdate', point: { x: 30, y: 25 } },
      { type: 'moveUpdate', point: { x: 60, y: 45 } },
    ])

    expect(moving.shapes).toBe(start.shapes)
  })

  it('should commit once at moveEnd, keeping size, type, id and list position', () => {
    const pressed = pressAt({ ...initialEditorState(shapes), selectedIds: new Set(['lower']) }, { x: 10, y: 10 })

    const ended = run(pressed, [
      { type: 'moveUpdate', point: { x: 30, y: 25 } },
      { type: 'moveEnd', shift: false, point: { x: 40, y: 35 } },
    ])

    expect(ended.shapes).toEqual([{ ...lower, x: 30, y: 25 }, upper])
    expect(ended.move).toBeNull()
    expect(ended.selectedIds).toEqual(new Set(['lower']))
  })

  it('should drop a shape where the pointer leaves it, however far, negative coordinates included', () => {
    const pressed = pressAt(initialEditorState(shapes), { x: 10, y: 10 })

    const ended = run(pressed, [
      { type: 'moveUpdate', point: { x: 900, y: 900 } },
      { type: 'moveEnd', shift: false, point: { x: -500, y: -40 } },
    ])

    expect(ended.shapes[0]).toEqual({ ...lower, x: lower.x - 510, y: lower.y - 50 })
  })

  it('should leave the shapes array identical when the move ends where it started', () => {
    const start = initialEditorState(shapes)
    const pressed = pressAt(start, { x: 10, y: 10 })

    const plainClick = editorReducer(pressed, { type: 'moveEnd', shift: false, point: { x: 10, y: 10 } })
    const backToStart = run(pressed, [
      { type: 'moveUpdate', point: { x: 80, y: 80 } },
      { type: 'moveEnd', shift: false, point: { x: 10, y: 10 } },
    ])

    expect(plainClick.shapes).toBe(start.shapes)
    expect(backToStart.shapes).toBe(start.shapes)
    expect(plainClick.move).toBeNull()
    expect(plainClick.selectedIds).toEqual(new Set(['lower']))
  })

  it('should leave the shapes array identical when the moved shape is no longer in the drawing', () => {
    const pressed = pressAt(initialEditorState(shapes), { x: 10, y: 10 })
    const vanished: EditorState = { ...pressed, shapes: [upper] }

    const ended = editorReducer(vanished, { type: 'moveEnd', shift: false, point: { x: 40, y: 35 } })

    expect(ended.shapes).toBe(vanished.shapes)
    expect(sceneShapes({ ...vanished, move: { ...vanished.move!, current: [{ ...lower, x: 5 }] } })).toBe(
      vanished.shapes,
    )
  })

  it('should revert to the start position on moveCancel and keep the selection', () => {
    const start = initialEditorState(shapes)
    const pressed = pressAt(start, { x: 10, y: 10 })

    const cancelled = run(pressed, [
      { type: 'moveUpdate', point: { x: 80, y: 80 } },
      { type: 'moveCancel' },
    ])

    expect(cancelled.shapes).toBe(start.shapes)
    expect(sceneShapes(cancelled)).toEqual(shapes)
    expect(cancelled.move).toBeNull()
    expect(cancelled.selectedIds).toEqual(new Set(['lower']))
  })

  it('should start no move on a press of empty canvas', () => {
    const pressed = pressAt(initialEditorState(shapes), { x: 350, y: 250 })

    const dragged = editorReducer(pressed, { type: 'moveUpdate', point: { x: 0, y: 0 } })

    expect(pressed.move).toBeNull()
    expect(dragged.move).toBeNull()
    expect(sceneShapes(dragged)).toBe(pressed.shapes)
  })

  describe('a fresh press after a lost release', () => {
    /** A move whose release never arrived: no pointerup, pointercancel or lostpointercapture. */
    function staleMove(start: EditorState): EditorState {
      return run(start, [
        { type: 'pressAt', shift: false, point: { x: 10, y: 10 } },
        { type: 'moveUpdate', point: { x: 80, y: 80 } },
      ])
    }

    it('should drop the stale move on a press of empty canvas, reverting it', () => {
      const start = initialEditorState(shapes)
      const stale = staleMove(start)

      const pressed = pressAt(stale, { x: 350, y: 250 })

      expect(pressed.move).toBeNull()
      expect(pressed.shapes).toBe(start.shapes)
      expect(sceneShapes(pressed)).toBe(start.shapes)
    })

    it('should never commit the stale move at the next pointer-up', () => {
      const start = initialEditorState(shapes)
      const pressed = pressAt(staleMove(start), { x: 350, y: 250 })

      const released = editorReducer(pressed, { type: 'moveEnd', shift: false, point: { x: 360, y: 260 } })

      expect(released.shapes).toBe(start.shapes)
    })

    it('should replace the stale move with a fresh one from a press on a shape', () => {
      const stale = staleMove(initialEditorState(shapes))

      // Clear of the selected lower box's corner handle at (104, 104).
      const pressed = pressAt(stale, { x: 120, y: 120 })

      expect(pressed.selectedIds).toEqual(new Set(['upper']))
      expect(pressed.move).toEqual({ start: [upper], press: { x: 120, y: 120 }, current: [upper] })
      // The abandoned shape is painted back at its committed spot, not where the lost move left it.
      expect(sceneShapes(pressed)).toEqual(shapes)
    })
  })

  it.each(BOX_TYPES)('should not start a move under %s', (type) => {
    const start = run({ ...initialEditorState(shapes), selectedIds: new Set(['lower']) }, [chooseTool(type)])

    expect(editorReducer(start, { type: 'pressAt', shift: false, point: { x: 10, y: 10 } })).toBe(start)
  })

  it('should ignore moveEnd and moveCancel with no move in progress', () => {
    const start = initialEditorState(shapes)

    expect(editorReducer(start, { type: 'moveEnd', shift: false, point: { x: 10, y: 10 } })).toBe(start)
    expect(editorReducer(start, { type: 'moveCancel' })).toBe(start)
  })

  it('should show the committed shapes when no move is in progress', () => {
    const start = initialEditorState(shapes)

    expect(sceneShapes(start)).toBe(start.shapes)
  })
})

describe('editorReducer Marquee', () => {
  // Inside a 20..220 × 20..220 sweep: rect, line, text. Overlapping its edge: oval.
  const rect: Shape = { id: 'rect', type: 'rectangle', x: 40, y: 40, width: 50, height: 50, ...DEFAULT_STYLE }
  const oval: Shape = { id: 'oval', type: 'ellipse', x: 200, y: 200, width: 60, height: 60, ...DEFAULT_STYLE }
  const line: LineShape = {
    id: 'line', type: 'line', x1: 120, y1: 50, x2: 180, y2: 100, startArrow: false, endArrow: false, stroke: '#1e1e1e', strokeWidth: 2, fontSize: 24,
  }
  const text: TextShape = { id: 'text', type: 'text', x: 40, y: 150, text: 'hi', fontSize: 16, width: 16, height: 20, stroke: '#1e1e1e' }
  const far: Shape = { id: 'far', type: 'rectangle', x: 500, y: 400, width: 40, height: 40, ...DEFAULT_STYLE }
  const shapes: Shape[] = [rect, oval, line, text, far]
  const empty: Point = { x: 20, y: 20 }
  const withSelection = (ids: string[]): EditorState => ({ ...initialEditorState(shapes), selectedIds: new Set(ids) })

  /** Press on empty canvas, drag through `path`, release at the last point. */
  function sweep(
    state: EditorState,
    path: Point[],
    { pressShift = false, releaseShift = pressShift }: { pressShift?: boolean; releaseShift?: boolean } = {},
  ): EditorState {
    const pressed = editorReducer(state, { type: 'pressAt', shift: pressShift, point: empty })
    const dragged = run(pressed, path.map((point): EditorAction => ({ type: 'moveUpdate', point })))
    return editorReducer(dragged, { type: 'moveEnd', shift: releaseShift, point: path[path.length - 1] ?? empty })
  }

  describe('a click (≤ 3 px) on empty canvas', () => {
    it('should not change the Selection at the press', () => {
      const start = withSelection(['far'])

      const pressed = editorReducer(start, { type: 'pressAt', shift: false, point: empty })

      expect(pressed.selectedIds).toBe(start.selectedIds)
      expect(marqueeBox(pressed.marquee)).toBeNull()
    })

    it.each([
      { name: 'no movement', path: [] },
      { name: 'a 3 px jitter', path: [{ x: 22, y: 21 }, { x: 23, y: 20 }] },
    ])('should clear the Selection at release after $name, drawing no Marquee', ({ path }) => {
      const start = withSelection(['far', 'rect'])
      const pressed = editorReducer(start, { type: 'pressAt', shift: false, point: empty })
      const dragged = run(pressed, path.map((point): EditorAction => ({ type: 'moveUpdate', point })))

      const released = editorReducer(dragged, { type: 'moveEnd', shift: false, point: path[path.length - 1] ?? empty })

      expect(marqueeBox(dragged.marquee)).toBeNull()
      expect(released.selectedIds).toEqual(new Set())
      expect(released.marquee).toBeNull()
      expect(gestureInProgress(released)).toBe(false)
    })

    it('should keep the threshold 3 screen px at the view zoom: 25 drawing px is a click at 10%', () => {
      const start = withSelection(['far'])
      const pressed = editorReducer(start, { type: 'pressAt', shift: false, point: empty, zoom: 0.1 })
      const dragged = editorReducer(pressed, { type: 'moveUpdate', point: { x: 45, y: 20 }, zoom: 0.1 })

      const released = editorReducer(dragged, { type: 'moveEnd', shift: false, point: { x: 45, y: 20 }, zoom: 0.1 })

      expect(marqueeBox(dragged.marquee)).toBeNull()
      expect(released.selectedIds).toEqual(new Set())
    })

    it('should leave the Selection unchanged for a Shift-click', () => {
      const start = withSelection(['far'])

      const released = sweep(start, [{ x: 22, y: 22 }], { pressShift: true })

      expect(released.selectedIds).toBe(start.selectedIds)
      expect(released.marquee).toBeNull()
    })

    it('should clear the Selection for a plain press with Shift held only at release', () => {
      const start = withSelection(['far'])

      const released = sweep(start, [{ x: 22, y: 22 }], { pressShift: false, releaseShift: true })

      expect(released.selectedIds).toEqual(new Set())
      expect(released.marquee).toBeNull()
    })
  })

  describe('a drag past 3 px', () => {
    it('should become a Marquee spanning the press and the pointer, in any direction', () => {
      const pressed = editorReducer(initialEditorState(shapes), { type: 'pressAt', shift: false, point: { x: 300, y: 300 } })

      const upLeft = editorReducer(pressed, { type: 'moveUpdate', point: { x: 250, y: 280 } })
      const downRight = editorReducer(pressed, { type: 'moveUpdate', point: { x: 340, y: 360 } })

      expect(marqueeBox(upLeft.marquee)).toEqual({ x: 250, y: 280, width: 50, height: 20 })
      expect(marqueeBox(downRight.marquee)).toEqual({ x: 300, y: 300, width: 40, height: 60 })
    })

    it('should follow the pointer corner past any edge, unclamped', () => {
      const pressed = editorReducer(initialEditorState(shapes), { type: 'pressAt', shift: false, point: { x: 300, y: 300 } })

      const outside = editorReducer(pressed, { type: 'moveUpdate', point: { x: -90, y: 9000 } })

      expect(marqueeBox(outside.marquee)).toEqual({ x: -90, y: 300, width: 390, height: 8700 })
    })

    it('should stay a Marquee once past the threshold, even back near the press', () => {
      const released = sweep(withSelection(['far']), [{ x: 60, y: 60 }, { x: 21, y: 21 }])

      expect(released.selectedIds).toEqual(new Set())
    })

    it('should count a release past the threshold with no move in between', () => {
      const pressed = editorReducer(initialEditorState(shapes), { type: 'pressAt', shift: false, point: empty })

      const released = editorReducer(pressed, { type: 'moveEnd', shift: false, point: { x: 220, y: 220 } })

      expect(released.selectedIds).toEqual(new Set(['rect', 'line', 'text']))
    })

    it('should leave the Selection and shapes untouched while dragging; no live highlight', () => {
      const start = withSelection(['far'])
      const pressed = editorReducer(start, { type: 'pressAt', shift: false, point: empty })

      const dragged = editorReducer(pressed, { type: 'moveUpdate', point: { x: 220, y: 220 } })

      expect(dragged.selectedIds).toBe(start.selectedIds)
      expect(dragged.shapes).toBe(start.shapes)
      expect(gestureInProgress(dragged)).toBe(true)
    })
  })

  describe('release', () => {
    it('should replace the Selection with every shape fully inside; an overlapping one is not picked', () => {
      const released = sweep(withSelection(['far']), [{ x: 220, y: 220 }])

      expect(released.selectedIds).toEqual(new Set(['rect', 'line', 'text']))
      expect(released.marquee).toBeNull()
      expect(released.tool).toBe('select')
    })

    it('should pick the same shapes dragged in the opposite direction', () => {
      const start = initialEditorState(shapes)
      // Up-left from (230, 190), just above the oval, to (20, 20): the same three shapes.
      const pressed = editorReducer(start, { type: 'pressAt', shift: false, point: { x: 230, y: 190 } })

      const released = editorReducer(pressed, { type: 'moveEnd', shift: false, point: empty })

      expect(released.selectedIds).toEqual(new Set(['rect', 'line', 'text']))
    })

    it('should empty the Selection when a plain Marquee encloses nothing', () => {
      const released = sweep(withSelection(['far']), [{ x: 30, y: 30 }])

      expect(released.selectedIds).toEqual(new Set())
    })

    it('should add to the Selection with Shift held at release', () => {
      const released = sweep(withSelection(['far']), [{ x: 100, y: 100 }], { releaseShift: true })

      expect(released.selectedIds).toEqual(new Set(['far', 'rect']))
    })

    it('should leave the Selection unchanged for a Shift Marquee enclosing nothing', () => {
      const start = withSelection(['far'])

      const released = sweep(start, [{ x: 30, y: 30 }], { pressShift: true })

      expect(released.selectedIds).toBe(start.selectedIds)
    })

    it('should replace, not add, when Shift is let go before release', () => {
      const released = sweep(withSelection(['far']), [{ x: 100, y: 100 }], { pressShift: true, releaseShift: false })

      expect(released.selectedIds).toEqual(new Set(['rect']))
    })

    it('should never change the shapes, so a Marquee never saves', () => {
      const start = withSelection(['far'])

      const released = sweep(start, [{ x: 100, y: 100 }, { x: 220, y: 220 }])

      expect(released.shapes).toBe(start.shapes)
    })
  })

  it('should keep the Selection from before the press on moveCancel', () => {
    const start = withSelection(['far'])
    const dragged = run(start, [
      { type: 'pressAt', shift: false, point: empty },
      { type: 'moveUpdate', point: { x: 220, y: 220 } },
    ])

    const cancelled = editorReducer(dragged, { type: 'moveCancel' })

    expect(cancelled.selectedIds).toBe(start.selectedIds)
    expect(cancelled.marquee).toBeNull()
    expect(cancelled.shapes).toBe(start.shapes)
  })

  it('should ignore Delete mid-Marquee', () => {
    const dragged = run(withSelection(['far']), [
      { type: 'pressAt', shift: false, point: empty },
      { type: 'moveUpdate', point: { x: 220, y: 220 } },
    ])

    expect(editorReducer(dragged, { type: 'deleteShapes', ids: new Set(['far']) })).toBe(dragged)
    expect(editorReducer(dragged, { type: 'clearSelection' })).toBe(dragged)
  })

  it('should drop a Marquee whose release was lost on a fresh press of a shape', () => {
    const stale = run(withSelection(['far']), [
      { type: 'pressAt', shift: false, point: empty },
      { type: 'moveUpdate', point: { x: 220, y: 220 } },
    ])

    const pressed = editorReducer(stale, { type: 'pressAt', shift: false, point: { x: 50, y: 50 } })
    const released = editorReducer(pressed, { type: 'moveEnd', shift: false, point: { x: 50, y: 50 } })

    expect(pressed.marquee).toBeNull()
    expect(released.selectedIds).toEqual(new Set(['rect']))
  })

  it('should drop the Marquee on a tool change', () => {
    const dragged = run(initialEditorState(shapes), [
      { type: 'pressAt', shift: false, point: empty },
      { type: 'moveUpdate', point: { x: 220, y: 220 } },
    ])

    expect(editorReducer(dragged, chooseTool('rectangle')).marquee).toBeNull()
  })
})

describe('gestureInProgress', () => {
  const shape: Shape = { id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 100, ...DEFAULT_STYLE }

  const cases: { name: string; state: EditorState; want: boolean }[] = [
    { name: 'idle under Select', state: initialEditorState([shape]), want: false },
    {
      name: 'a draw in progress',
      state: run(drawing('rectangle'), [{ type: 'drawStart', point: { x: 0, y: 0 }, shift: false }]),
      want: true,
    },
    {
      name: 'a move in progress',
      state: editorReducer(initialEditorState([shape]), { type: 'pressAt', shift: false, point: { x: 10, y: 10 } }),
      want: true,
    },
    {
      // Delete, Escape and Ctrl+A are inert from the press on, before the threshold.
      name: 'a press on empty canvas (a click or Marquee)',
      state: editorReducer(initialEditorState([shape]), { type: 'pressAt', shift: false, point: { x: 300, y: 300 } }),
      want: true,
    },
  ]

  for (const tc of cases) {
    it(`should be ${tc.want} for ${tc.name}`, () => {
      expect(gestureInProgress(tc.state)).toBe(tc.want)
    })
  }
})

describe('editorReducer delete', () => {
  const a: Shape = { id: 'a', type: 'rectangle', x: 0, y: 0, width: 10, height: 10, ...DEFAULT_STYLE }
  const b: Shape = { id: 'b', type: 'ellipse', x: 20, y: 0, width: 10, height: 10, ...DEFAULT_STYLE }
  const c: Shape = { id: 'c', type: 'rectangle', x: 40, y: 0, width: 10, height: 10, ...DEFAULT_STYLE }

  const deleteIds = (...ids: string[]): EditorAction => ({ type: 'deleteShapes', ids: new Set(ids) })

  it('should remove the shape, keep the rest in order, empty the Selection and keep the Tool', () => {
    const start = { ...initialEditorState([a, b, c]), selectedIds: new Set(['b']) }

    const next = editorReducer(start, deleteIds('b'))

    expect(next).toEqual({ ...start, shapes: [a, c], selectedIds: new Set(), history: { past: [start.shapes], future: [] } })
    expect(next.tool).toBe('select')
  })

  it('should leave an empty drawing when the only shape is deleted', () => {
    const start = { ...initialEditorState([a]), selectedIds: new Set(['a']) }

    expect(editorReducer(start, deleteIds('a')).shapes).toEqual([])
  })

  it('should remove every given shape in one new list, keep the rest in z-order and empty the Selection', () => {
    const start = { ...initialEditorState([a, b, c]), selectedIds: new Set(['c', 'a']) }

    const next = editorReducer(start, deleteIds('c', 'a'))

    expect(next).toEqual({ ...start, shapes: [b], selectedIds: new Set(), history: { past: [start.shapes], future: [] } })
  })

  it('should delete a zero-length line, which only select-all can reach', () => {
    const dot: LineShape = {
      id: 'dot', type: 'line', x1: 5, y1: 5, x2: 5, y2: 5, startArrow: false, endArrow: false, stroke: '#1e1e1e', strokeWidth: 2, fontSize: 24,
    }
    const start = { ...initialEditorState([a, dot, b]), selectedIds: new Set(['a', 'dot', 'b']) }

    expect(editorReducer(start, deleteIds('a', 'dot', 'b')).shapes).toEqual([])
  })

  it('should keep shapes identity for unknown ids, so nothing autosaves', () => {
    const start = { ...initialEditorState([a, b]), selectedIds: new Set(['zz', 'gone']) }

    const next = editorReducer(start, deleteIds('zz', 'gone'))

    expect(next.shapes).toBe(start.shapes)
    expect(next.selectedIds).toEqual(new Set())
  })

  it('should clear a multi-shape Selection without touching shapes', () => {
    const start = { ...initialEditorState([a, b, c]), selectedIds: new Set(['a', 'b', 'c']) }

    const next = editorReducer(start, { type: 'clearSelection' })

    expect(next.shapes).toBe(start.shapes)
    expect(next.selectedIds).toEqual(new Set())
  })

  it('should clear a stale Selection without touching shapes', () => {
    const start = { ...initialEditorState([a, b]), selectedIds: new Set(['gone']) }

    const next = editorReducer(start, { type: 'clearSelection' })

    expect(next.shapes).toBe(start.shapes)
    expect(next.selectedIds).toEqual(new Set())
  })

  it('should return the same state when clearing an already empty Selection', () => {
    const start = initialEditorState([a])

    expect(editorReducer(start, { type: 'clearSelection' })).toBe(start)
  })

  it('should ignore deleteShapes and clearSelection while a move is in progress', () => {
    const moving = editorReducer(initialEditorState([a, b]), { type: 'pressAt', shift: false, point: { x: 5, y: 5 } })

    expect(editorReducer(moving, deleteIds('a'))).toBe(moving)
    expect(editorReducer(moving, { type: 'clearSelection' })).toBe(moving)
  })
})

describe('editorReducer selectAll', () => {
  const a: Shape = { id: 'a', type: 'rectangle', x: 0, y: 0, width: 10, height: 10, ...DEFAULT_STYLE }
  const dot: LineShape = {
    id: 'dot', type: 'line', x1: 50, y1: 50, x2: 50, y2: 50, startArrow: false, endArrow: false, stroke: '#1e1e1e', strokeWidth: 2, fontSize: 24,
  }
  const words = buildText({ x: 100, y: 100 }, 'hi', 24, DEFAULT_STYLE.stroke, 'words', fakeTextMeasurer())
  const selectAll: EditorAction = { type: 'selectAll' }

  it('should select every shape, zero-length lines and text included, without touching shapes', () => {
    const start = initialEditorState([a, dot, words])

    const next = editorReducer(start, selectAll)

    expect(next.selectedIds).toEqual(new Set(['a', 'dot', 'words']))
    expect(next.shapes).toBe(start.shapes)
  })

  it.each(['rectangle', 'ellipse', 'line', 'arrow', 'text'] as const)('should switch from %s to Select', (tool) => {
    const start = run(initialEditorState([a, dot]), [chooseTool(tool)])

    const next = editorReducer(start, selectAll)

    expect(next.tool).toBe('select')
    expect(next.selectedIds).toEqual(new Set(['a', 'dot']))
  })

  it('should replace a partial Selection with every shape', () => {
    const start = { ...initialEditorState([a, dot]), selectedIds: new Set(['a', 'gone']) }

    expect(editorReducer(start, selectAll).selectedIds).toEqual(new Set(['a', 'dot']))
  })

  it.each(['select', 'rectangle', 'text'] as const)('should change nothing on an empty drawing under %s, Tool included', (tool) => {
    const start = run(initialEditorState([]), [chooseTool(tool)])

    expect(editorReducer(start, selectAll)).toBe(start)
  })

  it('should change nothing mid-move', () => {
    const moving = editorReducer(initialEditorState([a, dot]), { type: 'pressAt', shift: false, point: { x: 5, y: 5 } })

    expect(editorReducer(moving, selectAll)).toBe(moving)
  })

  it('should change nothing mid-Marquee', () => {
    const pressed = editorReducer(initialEditorState([a, dot]), { type: 'pressAt', shift: false, point: { x: 300, y: 300 } })

    expect(editorReducer(pressed, selectAll)).toBe(pressed)
  })

  it('should change nothing mid-draw', () => {
    const drawingRect = run(initialEditorState([a]), [chooseTool('rectangle'), { type: 'drawStart', point: { x: 200, y: 200 }, shift: false }])

    expect(editorReducer(drawingRect, selectAll)).toBe(drawingRect)
  })

  it('should leave an open text edit alone (the overlay keeps its own select-all)', () => {
    const editing = run(initialEditorState([a]), [chooseTool('text'), { type: 'textPress', point: { x: 300, y: 300 } }])

    expect(editorReducer(editing, selectAll)).toBe(editing)
  })
})

describe('editorReducer drawing with line', () => {
  const existing = existingOutOfReach
  const lineTool = () => run(initialEditorState([existing]), [chooseTool('line')])
  const drawLine = (from: Point, to: Point): EditorState =>
    run(lineTool(), [
      { type: 'drawStart', point: from, shift: false },
      { type: 'drawMove', point: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, shift: false },
      { type: 'drawEnd', point: to, shift: false, id: 'new' },
    ])
  const line = (x1: number, y1: number, x2: number, y2: number): LineShape => ({
    id: 'new', type: 'line', x1, y1, x2, y2, startArrow: false, endArrow: false, stroke: DEFAULT_STYLE.stroke, strokeWidth: 1, fontSize: 16,
  })

  it('should clear the Selection when Line is chosen', () => {
    const selected: EditorState = { ...initialEditorState([existing]), selectedIds: new Set(['old']) }

    const next = editorReducer(selected, chooseTool('line'))

    expect(next.tool).toBe('line')
    expect(next.selectedIds).toEqual(new Set())
  })

  it('should keep the draft out of shapes and preview the line from the press to the pointer', () => {
    const next = run(lineTool(), [
      { type: 'drawStart', point: { x: 50, y: 60 }, shift: false },
      { type: 'drawMove', point: { x: 20, y: 10 }, shift: false },
    ])

    expect(next.shapes).toEqual([existing])
    expect(draftPreview(next.draft)).toEqual({
      type: 'line', x1: 50, y1: 60, x2: 20, y2: 10, startArrow: false, endArrow: false,
    })
  })

  it('should append a line released 10px away, as drawn, switch to Select and select it', () => {
    const next = drawLine({ x: 10, y: 10 }, { x: 16, y: 18 })

    expect(next.shapes).toEqual([existing, line(10, 10, 16, 18)])
    expect(next.tool).toBe('select')
    expect(next.selectedIds).toEqual(new Set(['new']))
    expect(next.draft).toBeNull()
    expect(draftPreview(next.draft)).toBeNull()
  })

  it('should keep a right-to-left, bottom-to-top line as drawn', () => {
    expect(drawLine({ x: 90, y: 80 }, { x: 10, y: 20 }).shapes[1]).toEqual(line(90, 80, 10, 20))
  })

  it('should accept a 3x3 diagonal, which a box shape would reject', () => {
    expect(drawLine({ x: 10, y: 10 }, { x: 13, y: 13 }).shapes[1]).toEqual(line(10, 10, 13, 13))
  })

  it('should accept a horizontal line, which has zero height', () => {
    expect(drawLine({ x: 10, y: 10 }, { x: 60, y: 10 }).shapes[1]).toEqual(line(10, 10, 60, 10))
  })

  const rejected: { name: string; end: Point }[] = [
    { name: 'a click', end: { x: 10, y: 10 } },
    { name: 'a 3.9px release', end: { x: 13.9, y: 10 } },
  ]

  for (const tc of rejected) {
    it(`should add nothing and keep the Line tool for ${tc.name}`, () => {
      const start = lineTool()

      const next = run(start, [
        { type: 'drawStart', point: { x: 10, y: 10 }, shift: false },
        { type: 'drawEnd', point: tc.end, shift: false, id: 'new' },
      ])

      expect(next.shapes).toBe(start.shapes)
      expect(next.tool).toBe('line')
      expect(next.selectedIds).toEqual(new Set())
      expect(next.draft).toBeNull()
    })
  }

  it('should discard the line on drawLost and keep the tool', () => {
    const start = lineTool()

    const next = run(start, [
      { type: 'drawStart', point: { x: 10, y: 10 }, shift: false },
      { type: 'drawMove', point: { x: 90, y: 90 }, shift: false },
      { type: 'drawLost', id: 'x' },
    ])

    expect(next.shapes).toBe(start.shapes)
    expect(next.tool).toBe('line')
    expect(draftPreview(next.draft)).toBeNull()
  })

  it('should delete the selected new line, and Escape should deselect it', () => {
    const drawn = drawLine({ x: 10, y: 10 }, { x: 60, y: 40 })

    expect(editorReducer(drawn, { type: 'deleteShapes', ids: new Set(['new']) }).shapes).toEqual([existing])
    const deselected = editorReducer(drawn, { type: 'clearSelection' })
    expect(deselected.selectedIds).toEqual(new Set())
    expect(deselected.shapes).toBe(drawn.shapes)
  })
})

describe('editorReducer drawing with arrow', () => {
  const existing = existingOutOfReach
  const arrowTool = () => run(initialEditorState([existing]), [chooseTool('arrow')])

  it('should clear the Selection when Arrow is chosen', () => {
    const selected: EditorState = { ...initialEditorState([existing]), selectedIds: new Set(['old']) }

    const next = editorReducer(selected, chooseTool('arrow'))

    expect(next.tool).toBe('arrow')
    expect(next.selectedIds).toEqual(new Set())
  })

  it('should preview a line with its end arrowhead', () => {
    const next = run(arrowTool(), [
      { type: 'drawStart', point: { x: 50, y: 60 }, shift: false },
      { type: 'drawMove', point: { x: 20, y: 10 }, shift: false },
    ])

    expect(draftPreview(next.draft)).toEqual({
      type: 'line', x1: 50, y1: 60, x2: 20, y2: 10, startArrow: false, endArrow: true,
    })
  })

  it('should append a line with startArrow false and endArrow true, switch to Select and select it', () => {
    const next = run(arrowTool(), [
      { type: 'drawStart', point: { x: 90, y: 80 }, shift: false },
      { type: 'drawEnd', point: { x: 10, y: 20 }, shift: false, id: 'new' },
    ])

    expect(next.shapes).toEqual([
      existing,
      { id: 'new', type: 'line', x1: 90, y1: 80, x2: 10, y2: 20, startArrow: false, endArrow: true, stroke: DEFAULT_STYLE.stroke, strokeWidth: 1, fontSize: 16 },
    ])
    expect(next.tool).toBe('select')
    expect(next.selectedIds).toEqual(new Set(['new']))
  })

  it('should add nothing and keep the Arrow tool below the minimum length', () => {
    const start = arrowTool()

    const next = run(start, [
      { type: 'drawStart', point: { x: 10, y: 10 }, shift: false },
      { type: 'drawEnd', point: { x: 13, y: 10 }, shift: false, id: 'new' },
    ])

    expect(next.shapes).toBe(start.shapes)
    expect(next.tool).toBe('arrow')
  })
})

describe('editorReducer drawing with pen (FS-KP5R3 R185, R187, R188)', () => {
  const penTool = () => run(initialEditorState([existingOutOfReach]), [chooseTool('pen')])
  const stroke = (start: EditorState, id: string, points: Point[]): EditorState => {
    const [first, ...rest] = points
    const last = rest.pop() ?? first
    return run(start, [
      { type: 'drawStart', point: first, shift: false },
      ...rest.map((point): EditorAction => ({ type: 'drawMove', point, shift: false })),
      { type: 'drawEnd', point: last, shift: false, id },
    ])
  }
  const pen = (id: string, points: number[], style: Pick<Style, 'stroke' | 'strokeWidth'> = DEFAULT_CURRENT_STYLE): PenShape => ({
    id, type: 'pen', points, stroke: style.stroke, strokeWidth: style.strokeWidth,
  })

  it('should add one stroke in the Current style, simplified, and stay on Pen with nothing selected', () => {
    const next = stroke(penTool(), 'p', [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }, { x: 30, y: 0 }])

    expect(next.shapes).toEqual([existingOutOfReach, pen('p', [0, 0, 30, 0])])
    expect(next.tool).toBe('pen')
    expect(next.selectedIds).toEqual(new Set())
    expect(next.draft).toBeNull()
  })

  it('should make three strokes in a row three shapes and three undo steps, undo leaving the Tool Pen', () => {
    let next = penTool()
    for (const id of ['a', 'b', 'c']) next = stroke(next, id, [{ x: 0, y: 0 }, { x: 40, y: 40 }])

    expect(next.shapes.map((s) => s.id)).toEqual(['old', 'a', 'b', 'c'])
    const undone = run(next, [{ type: 'undo' }, { type: 'undo' }, { type: 'undo' }])
    expect(undone.shapes).toEqual([existingOutOfReach])
    expect(undone.tool).toBe('pen')
  })

  it('should make a click with no movement a one-point dot', () => {
    const next = stroke(penTool(), 'dot', [{ x: 5.04, y: 7 }])

    expect(next.shapes[1]).toEqual(pen('dot', [5, 7]))
  })

  it('should preview the points sampled so far, every coalesced position of a move taken in order', () => {
    const next = run(penTool(), [
      { type: 'drawStart', point: { x: 0, y: 0 }, shift: false },
      { type: 'drawMove', point: { x: 30, y: 0 }, points: [{ x: 10, y: 5 }, { x: 20, y: 0 }, { x: 30, y: 0 }], shift: false },
    ])

    expect(next.shapes).toEqual([existingOutOfReach])
    expect(draftPreview(next.draft)).toEqual({ type: 'pen', points: [0, 0, 10, 5, 20, 0, 30, 0] })
  })

  it('should drop a point under 1 screen px from the last kept one: at 200%, under 0.5 drawing px', () => {
    const next = run(penTool(), [
      { type: 'drawStart', point: { x: 0, y: 0 }, shift: false, zoom: 2 },
      { type: 'drawMove', point: { x: 0.4, y: 0 }, shift: false, zoom: 2 },
      { type: 'drawMove', point: { x: 0.5, y: 0 }, shift: false, zoom: 2 },
    ])

    expect(draftPreview(next.draft)).toEqual({ type: 'pen', points: [0, 0, 0.5, 0] })
  })

  it('should let Shift do nothing to a stroke', () => {
    const drawn = run(penTool(), [
      { type: 'drawStart', point: { x: 0, y: 0 }, shift: true },
      { type: 'drawMove', point: { x: 10, y: 0 }, shift: true },
    ])

    expect(editorReducer(drawn, { type: 'setShift', shift: false })).toBe(drawn)
    expect(editorReducer(drawn, { type: 'drawEnd', point: { x: 10, y: 10 }, shift: true, id: 'p' }).shapes[1]).toEqual(pen('p', [0, 0, 10, 0, 10, 10]))
  })

  it('should keep the stroke as drawn, to its last point, when it ends with no release: one shape, one undo step', () => {
    const next = run(penTool(), [
      { type: 'drawStart', point: { x: 0, y: 0 }, shift: false },
      { type: 'drawMove', point: { x: 10, y: 3 }, shift: false },
      { type: 'drawMove', point: { x: 20.04, y: 0 }, shift: false },
      { type: 'drawLost', id: 'lost' },
    ])

    expect(next.shapes).toEqual([existingOutOfReach, pen('lost', [0, 0, 10, 3, 20, 0])])
    expect(next.draft).toBeNull()
    expect(next.tool).toBe('pen')
    expect(next.selectedIds).toEqual(new Set())
    expect(run(next, [{ type: 'undo' }]).shapes).toEqual([existingOutOfReach])
  })

  it('should keep a press with no movement that ends with no release as a dot', () => {
    const next = run(penTool(), [
      { type: 'drawStart', point: { x: 5, y: 7 }, shift: false },
      { type: 'drawLost', id: 'dot' },
    ])

    expect(next.shapes[1]).toEqual(pen('dot', [5, 7]))
  })

  it('should simplify a stroke with no release at the zoom it ends at', () => {
    const next = run(penTool(), [
      { type: 'drawStart', point: { x: 0, y: 0 }, shift: false, zoom: 2 },
      { type: 'drawMove', point: { x: 5, y: 0.2 }, shift: false, zoom: 2 },
      { type: 'drawMove', point: { x: 10, y: 0 }, shift: false, zoom: 2 },
      { type: 'drawLost', id: 'z', zoom: 2 },
    ])

    // 0.2 drawing px off the chord is under 0.5 screen px at 200%: simplified away.
    expect(next.shapes[1]).toEqual(pen('z', [0, 0, 10, 0]))
  })

  it('should keep a stroke of 6,000 moves, grown to 5,000 points and no further', () => {
    const zigzag = Array.from({ length: 6001 }, (_, i) => ({ x: i, y: (i % 2) * 5 }))

    const added = stroke(penTool(), 'long', zigzag).shapes[1]

    expect(added.type === 'pen' && added.points.length).toBe(2 * 5000)
  })

  it('should open nothing on a lone selected stroke by Enter: it has no Label', () => {
    const selected = run(stroke(penTool(), 'p', [{ x: 0, y: 0 }, { x: 40, y: 40 }]), [{ type: 'selectAll' }, chooseTool('select')])
    const only = { ...selected, selectedIds: new Set(['p']) }

    expect(editorReducer(only, { type: 'editSelected' })).toBe(only)
  })

  it('should draw in the Current style a pick set: thick stores strokeWidth 4', () => {
    const picked = run(penTool(), [{ type: 'pickStyle', style: { strokeWidth: 4, stroke: '#E07A5F' }, id: 'unused', measurer: fakeTextMeasurer() }])

    expect(stroke(picked, 'p', [{ x: 0, y: 0 }, { x: 9, y: 9 }]).shapes[1]).toEqual(pen('p', [0, 0, 9, 9], { stroke: '#E07A5F', strokeWidth: 4 }))
  })
})

describe('editorReducer Pen strokes under Select (FS-KP5R3 R191, R192, R193)', () => {
  const stroke: PenShape = { id: 'p', type: 'pen', points: [100, 100, 150, 120, 200, 200], stroke: '#2B211C', strokeWidth: 1 }
  const start = () => initialEditorState([stroke])
  const selected = () => ({ ...start(), selectedIds: new Set(['p']) })

  it('should select a stroke pressed near its path and move every point, one undo step; a press 10 px off selects nothing', () => {
    // 6 px above the stroke's first point; (100, 90) is 10 px above it.
    const moved = run(start(), [
      { type: 'pressAt', point: { x: 100, y: 94 }, shift: false },
      { type: 'moveUpdate', point: { x: 110, y: 104 } },
      { type: 'moveEnd', point: { x: 110, y: 104 }, shift: false },
    ])

    expect(moved.selectedIds).toEqual(new Set(['p']))
    expect(moved.shapes).toEqual([{ ...stroke, points: [110, 110, 160, 130, 210, 210] }])
    expect(editorReducer(moved, { type: 'undo' }).shapes).toEqual([stroke])
    const missed = run(start(), [{ type: 'pressAt', point: { x: 100, y: 90 }, shift: false }, { type: 'moveEnd', point: { x: 100, y: 90 }, shift: false }])
    expect(missed.selectedIds).toEqual(new Set())
  })

  it('should scale a lone selected stroke by its south-east handle, one undo step; a press on it without movement is no step', () => {
    const scaled = run(selected(), [
      { type: 'pressAt', point: { x: 204, y: 204 }, shift: false },
      { type: 'moveUpdate', point: { x: 304, y: 304 } },
      { type: 'moveEnd', point: { x: 304, y: 304 }, shift: false },
    ])

    expect(scaled.shapes).toEqual([{ ...stroke, points: [100, 100, 200, 140, 300, 300] }])
    expect(scaled.selectedIds).toEqual(new Set(['p']))
    expect(editorReducer(scaled, { type: 'undo' }).shapes).toEqual([stroke])
    const before = selected()
    const still = run(before, [{ type: 'pressAt', point: { x: 204, y: 204 }, shift: false }, { type: 'moveEnd', point: { x: 204, y: 204 }, shift: false }])
    expect(still.shapes).toBe(before.shapes)
    expect(canUndo(still.history)).toBe(false)
  })

  it('should revert a scale on cancel', () => {
    const cancelled = run(selected(), [
      { type: 'pressAt', point: { x: 204, y: 204 }, shift: false },
      { type: 'moveUpdate', point: { x: 304, y: 304 } },
      { type: 'moveCancel' },
    ])

    expect(cancelled.shapes).toEqual([stroke])
    expect(sceneShapes(cancelled)).toEqual([stroke])
  })

  it('should toggle a stroke in and out of the Selection by Shift-press', () => {
    const box: BoxShape = { id: 'b', type: 'rectangle', x: 300, y: 300, width: 50, height: 50, ...DEFAULT_STYLE }
    const shiftPress = (state: EditorState) => editorReducer(state, { type: 'pressAt', point: { x: 150, y: 124 }, shift: true })
    const withBox = { ...initialEditorState([stroke, box]), selectedIds: new Set(['b']) }

    const added = shiftPress(withBox)
    expect(added.selectedIds).toEqual(new Set(['b', 'p']))
    expect(shiftPress(added).selectedIds).toEqual(new Set(['b']))
  })

  it('should cut and duplicate a stroke as one undo step each', () => {
    const cut = editorReducer(selected(), { type: 'deleteShapes', ids: new Set(['p']) })
    expect(cut.shapes).toEqual([])
    expect(cut.history.past).toHaveLength(1)
    expect(editorReducer(cut, { type: 'undo' }).shapes).toEqual([stroke])

    const duplicated = editorReducer(selected(), { type: 'duplicate', ids: ['d'] })
    expect(duplicated.shapes).toEqual([stroke, { ...stroke, id: 'd', points: [116, 116, 166, 136, 216, 216] }])
    expect(duplicated.history.past).toHaveLength(1)
    expect(editorReducer(duplicated, { type: 'undo' }).shapes).toEqual([stroke])
  })

  it('should open nothing and make no text on a double-click on a stroke, which stays selected', () => {
    const clicked = selected()

    expect(editorReducer(clicked, { type: 'doubleClickAt', point: { x: 150, y: 124 }, measurer: fakeTextMeasurer() })).toBe(clicked)
  })
})

describe.each(['line', 'arrow'] as const)('editorReducer Shift snap with %s', (tool) => {
  const lineTool = () => run(initialEditorState([existing]), [chooseTool(tool)])
  const arrows = { startArrow: false, endArrow: tool === 'arrow' }
  const start: Point = { x: 100, y: 100 }
  // 50px from the start at about 16°: snaps onto 0°, to (150, 100), keeping the distance.
  const nearRight: Point = { x: 148, y: 114 }
  const preview = (x2: number, y2: number) => ({ type: 'line', x1: 100, y1: 100, x2, y2, ...arrows })

  it('should snap the preview while Shift is held', () => {
    const next = run(lineTool(), [
      { type: 'drawStart', point: start, shift: false },
      { type: 'drawMove', point: nearRight, shift: true },
    ])

    expect(draftPreview(next.draft)).toEqual(preview(150, 100))
  })

  it('should commit the snapped line when Shift is held at release', () => {
    const next = run(lineTool(), [
      { type: 'drawStart', point: start, shift: true },
      { type: 'drawMove', point: { x: 120, y: 140 }, shift: true },
      // About 254° from the start, 50px away: snaps onto 270° (straight up).
      { type: 'drawEnd', point: { x: 86, y: 52 }, shift: true, id: 'new' },
    ])

    expect(next.shapes[1]).toEqual({
      id: 'new', type: 'line', x1: 100, y1: 100, x2: 100, y2: 50, ...arrows, stroke: DEFAULT_STYLE.stroke, strokeWidth: 1, fontSize: 16,
    })
    expect(next.tool).toBe('select')
  })

  it('should snap the preview when Shift is pressed mid-drag, with no pointer movement', () => {
    const next = run(lineTool(), [
      { type: 'drawStart', point: start, shift: false },
      { type: 'drawMove', point: nearRight, shift: false },
      { type: 'setShift', shift: true },
    ])

    expect(draftPreview(next.draft)).toEqual(preview(150, 100))
  })

  it('should unsnap the preview when Shift is released mid-drag, with no pointer movement', () => {
    const next = run(lineTool(), [
      { type: 'drawStart', point: start, shift: true },
      { type: 'drawMove', point: nearRight, shift: true },
      { type: 'setShift', shift: false },
    ])

    expect(draftPreview(next.draft)).toEqual(preview(148, 114))
  })

  it('should snap from the first preview frame when Shift is held before the press', () => {
    const pressed = run(lineTool(), [{ type: 'drawStart', point: start, shift: true }])
    expect(draftPreview(pressed.draft)).toEqual(preview(100, 100))

    const next = editorReducer(pressed, { type: 'drawMove', point: { x: 114, y: 148 }, shift: true })

    expect(draftPreview(next.draft)).toEqual(preview(100, 150))
  })

  it('should let the Shift state at release decide the line', () => {
    const next = run(lineTool(), [
      { type: 'drawStart', point: start, shift: false },
      { type: 'setShift', shift: true },
      { type: 'drawEnd', point: nearRight, shift: false, id: 'new' },
    ])

    expect(next.shapes[1]).toMatchObject({ x2: 148, y2: 114 })
  })

  it('should make nothing and keep the tool for a snapped draw below the minimum length', () => {
    const begun = lineTool()

    const next = run(begun, [
      { type: 'drawStart', point: start, shift: true },
      { type: 'drawEnd', point: { x: 103, y: 101 }, shift: true, id: 'new' },
    ])

    expect(next.shapes).toBe(begun.shapes)
    expect(next.tool).toBe(tool)
    expect(next.draft).toBeNull()
  })
})

describe('editorReducer selecting and moving a line', () => {
  const line: LineShape = {
    id: 'line',
    type: 'line',
    x1: 20,
    y1: 50,
    x2: 120,
    y2: 50,
    startArrow: false,
    endArrow: true,
    stroke: '#ff0000',
    strokeWidth: 4, fontSize: 24,
  }
  const rect: Shape = { id: 'rect', type: 'rectangle', x: 0, y: 0, width: 100, height: 100, ...DEFAULT_STYLE }

  it('should select a line pressed near its stroke and start moving it', () => {
    const pressed = editorReducer(initialEditorState([line]), { type: 'pressAt', shift: false, point: { x: 70, y: 56 } })

    expect(pressed.selectedIds).toEqual(new Set(['line']))
    expect(pressed.move).toEqual({ start: [line], press: { x: 70, y: 56 }, current: [line] })
  })

  it('should hit a line within 6 screen px at the view zoom: a press, a Text press and a double-click', () => {
    // 50 drawing px off the stroke is 5 screen px at 10%, and 20 is 80 at 400%.
    const near = { x: 70, y: 100 }
    const pressed = editorReducer(initialEditorState([line]), { type: 'pressAt', shift: false, point: near, zoom: 0.1 })
    const missed = editorReducer(initialEditorState([line]), { type: 'pressAt', shift: false, point: { x: 70, y: 70 }, zoom: 4 })
    const opened = editorReducer(initialEditorState([line]), { type: 'doubleClickAt', point: near, zoom: 0.1 })

    expect(pressed.selectedIds).toEqual(new Set(['line']))
    expect(missed.selectedIds).toEqual(new Set())
    expect(opened.labelEdit).toEqual({ id: 'line', text: '' })
  })

  it('should not select a line pressed farther than its tolerance', () => {
    const start = initialEditorState([line])

    const pressed = editorReducer(start, { type: 'pressAt', shift: false, point: { x: 70, y: 57 } })

    expect(pressed.selectedIds.size).toBe(0)
    expect(pressed.move).toBeNull()
  })

  it('should pick the line over a rectangle below it, and the rectangle over a line below it', () => {
    const point = { x: 70, y: 52 }

    expect(editorReducer(initialEditorState([rect, line]), { type: 'pressAt', shift: false, point }).selectedIds).toEqual(new Set(['line']))
    expect(editorReducer(initialEditorState([line, rect]), { type: 'pressAt', shift: false, point }).selectedIds).toEqual(new Set(['rect']))
  })

  it('should move both endpoints and commit once at moveEnd, keeping flags, style, id and list position', () => {
    const start = initialEditorState([rect, line])
    const pressed = editorReducer(start, { type: 'pressAt', shift: false, point: { x: 70, y: 50 } })

    const moving = editorReducer(pressed, { type: 'moveUpdate', point: { x: 90, y: 60 } })
    expect(moving.shapes).toBe(start.shapes)
    expect(sceneShapes(moving)).toEqual([rect, { ...line, x1: 40, y1: 60, x2: 140, y2: 60 }])

    const ended = editorReducer(moving, { type: 'moveEnd', shift: false, point: { x: 100, y: 200 } })
    expect(ended.shapes).toEqual([rect, { ...line, x1: 50, y1: 200, x2: 150, y2: 200 }])
    expect(ended.move).toBeNull()
    expect(ended.selectedIds).toEqual(new Set(['line']))
  })

  it('should follow the pointer past any edge when moving a line', () => {
    const pressed = editorReducer(initialEditorState([line]), { type: 'pressAt', shift: false, point: { x: 70, y: 50 } })

    const ended = editorReducer(pressed, { type: 'moveEnd', shift: false, point: { x: 900, y: -900 } })

    expect(ended.shapes).toEqual([{ ...line, x1: line.x1 + 830, y1: line.y1 - 950, x2: line.x2 + 830, y2: line.y2 - 950 }])
  })

  it('should keep the shapes array identical when a line move ends where it started', () => {
    const start = initialEditorState([line])
    const pressed = editorReducer(start, { type: 'pressAt', shift: false, point: { x: 70, y: 50 } })

    const plainClick = editorReducer(pressed, { type: 'moveEnd', shift: false, point: { x: 70, y: 50 } })
    const backToStart = run(pressed, [
      { type: 'moveUpdate', point: { x: 200, y: 200 } },
      { type: 'moveEnd', shift: false, point: { x: 70, y: 50 } },
    ])

    expect(plainClick.shapes).toBe(start.shapes)
    expect(backToStart.shapes).toBe(start.shapes)
    expect(plainClick.selectedIds).toEqual(new Set(['line']))
  })

  it('should restore both endpoints on moveCancel', () => {
    const start = initialEditorState([line])

    const cancelled = run(start, [
      { type: 'pressAt', shift: false, point: { x: 70, y: 50 } },
      { type: 'moveUpdate', point: { x: 200, y: 200 } },
      { type: 'moveCancel' },
    ])

    expect(cancelled.shapes).toBe(start.shapes)
    expect(sceneShapes(cancelled)).toEqual([line])
    expect(cancelled.move).toBeNull()
  })

  it('should never select a zero-length line, and not throw', () => {
    const start = initialEditorState([{ ...line, x2: 20, y2: 50 }])

    const pressed = editorReducer(start, { type: 'pressAt', shift: false, point: { x: 20, y: 50 } })

    expect(pressed.selectedIds.size).toBe(0)
    expect(pressed.move).toBeNull()
  })
})

describe('editorReducer new text', () => {
  const measurer = fakeTextMeasurer()

  function textTool(shapes: Shape[] = [existing]): EditorState {
    return run({ ...initialEditorState(shapes), selectedIds: new Set(['old']) }, [chooseTool('text')])
  }

  function opened(point: Point = { x: 40, y: 50 }, shapes: Shape[] = [existing]): EditorState {
    return editorReducer(textTool(shapes), { type: 'textPress', point })
  }

  it('should clear the Selection when Text is chosen', () => {
    const state = textTool()

    expect(state.tool).toBe('text')
    expect(state.selectedIds).toEqual(new Set())
  })

  it('should open an empty edit at the press point in the new-text style, leaving shapes alone', () => {
    const start = textTool()

    const next = editorReducer(start, { type: 'textPress', point: { x: 40, y: 50 } })

    expect(next.editing).toEqual({ id: null, at: { x: 40, y: 50 }, text: '', ...newTextStyle(DEFAULT_CURRENT_STYLE) })
    expect(next.shapes).toBe(start.shapes)
    expect(next.tool).toBe('text')
  })

  it('should open new text on a press over a rectangle', () => {
    expect(opened({ x: 5, y: 5 }).editing).toMatchObject({ at: { x: 5, y: 5 }, text: '' })
  })

  it('should ignore a text press under any other tool, or while an edit is open', () => {
    const select = initialEditorState([existing])
    expect(editorReducer(select, { type: 'textPress', point: { x: 1, y: 1 } })).toBe(select)

    const open = opened()
    expect(editorReducer(open, { type: 'textPress', point: { x: 1, y: 1 } })).toBe(open)
  })

  it('should track the overlay string without touching shapes (no save per keystroke)', () => {
    const start = opened()

    const typed = run(start, [
      { type: 'editText', text: 'a' },
      { type: 'editText', text: 'ab\nc' },
    ])

    expect(typed.editing?.text).toBe('ab\nc')
    expect(typed.shapes).toBe(start.shapes)
  })

  it('should ignore editText with no open edit', () => {
    const start = textTool()
    expect(editorReducer(start, { type: 'editText', text: 'x' })).toBe(start)
  })

  it('should commit non-empty text as one appended, measured shape, selected, under Select', () => {
    const next = run(opened(), [
      { type: 'editText', text: ' ab\ncde ' },
      { type: 'commitText', id: 't1', measurer },
    ])

    expect(next.shapes).toEqual([existing, buildText({ x: 40, y: 50 }, ' ab\ncde ', 16, DEFAULT_STYLE.stroke, 't1', measurer)])
    expect(next.shapes[1]).toMatchObject({ text: ' ab\ncde ', width: 4 * 16 * 0.5, height: 2 * 16 * 1.25 })
    expect(next.tool).toBe('select')
    expect(next.selectedIds).toEqual(new Set(['t1']))
    expect(next.editing).toBeNull()
  })

  const blanks = ['', '   ', '\n \t\n']
  for (const text of blanks) {
    it(`should discard ${JSON.stringify(text)}: nothing created, Select, nothing selected`, () => {
      const start = run(opened(), [{ type: 'editText', text }])

      const next = editorReducer(start, { type: 'commitText', id: 't1', measurer })

      expect(next.shapes).toBe(start.shapes)
      expect(next.tool).toBe('select')
      expect(next.selectedIds).toEqual(new Set())
      expect(next.editing).toBeNull()
    })
  }

  it('should ignore commitText with no open edit', () => {
    const start = textTool()
    expect(editorReducer(start, { type: 'commitText', id: 't1', measurer })).toBe(start)
  })
})

describe('editorReducer double-click to type (FS-KP5R3 R120–R122)', () => {
  const measurer = fakeTextMeasurer()
  const point = { x: 300, y: 300 }
  const currentStyle = { ...DEFAULT_CURRENT_STYLE, stroke: '#E07A5F', fontSize: 12 }

  /** Select, with the rectangle selected, a red Current style, double-clicked on empty canvas. */
  function opened(): EditorState {
    const start = { ...initialEditorState([existing]), currentStyle, selectedIds: new Set(['old']) }
    return editorReducer(start, { type: 'doubleClickAt', point, measurer })
  }

  it('should open new text at the point in the Current style, clearing the Selection, tool still Select', () => {
    const next = opened()

    expect(next.editing).toEqual({ id: null, at: point, text: '', ...newTextStyle(currentStyle) })
    expect(next.selectedIds).toEqual(new Set())
    expect(next.tool).toBe('select')
    expect(next.shapes).toEqual([existing])
  })

  it('should finish typed text as one undo step, selected, under Select; blank makes no step', () => {
    const typed = run(opened(), [
      { type: 'editText', text: 'hi' },
      { type: 'commitText', id: 'n1', measurer },
    ])
    expect(typed.shapes).toEqual([existing, expect.objectContaining({ id: 'n1', type: 'text', x: 300, y: 300, text: 'hi', stroke: '#E07A5F', fontSize: 12 })])
    expect(typed.selectedIds).toEqual(new Set(['n1']))
    expect(typed.tool).toBe('select')
    expect(editorReducer(typed, { type: 'undo' }).shapes).toEqual([existing])

    const open = opened()
    const blank = editorReducer(open, { type: 'commitText', id: 'n1', measurer })
    // The same Drawing, so no autosave.
    expect(blank.shapes).toBe(open.shapes)
    expect(canUndo(blank.history)).toBe(false)
    expect(blank.editing).toBeNull()
  })

  it('should leave the state as it is on an empty point under any tool but Select (R121)', () => {
    const start = run(initialEditorState([existing]), [chooseTool('rectangle')])

    expect(editorReducer(start, { type: 'doubleClickAt', point, measurer })).toBe(start)
  })
})

describe('editorReducer text and the Current style', () => {
  const measurer = fakeTextMeasurer()
  const current: Style = { stroke: '#e03131', fill: '#ffffff', strokeWidth: 4, fontSize: 36 }
  const own: TextShape = { id: 'own', type: 'text', x: 40, y: 50, text: 'hi', fontSize: 16, width: 16, height: 20, stroke: '#1971c2' }

  function textTool(shapes: Shape[] = []): EditorState {
    return run({ ...initialEditorState(shapes), currentStyle: current }, [chooseTool('text')])
  }

  it('should open new text in the current stroke, at the current font size (L)', () => {
    const next = editorReducer(textTool(), { type: 'textPress', point: { x: 200, y: 200 } })

    expect(next.editing).toEqual({ id: null, at: { x: 200, y: 200 }, text: '', stroke: '#e03131', fontSize: 36 })
  })

  it('should commit new text with the current stroke as its stroke, measured at the current font size', () => {
    const next = run(textTool(), [
      { type: 'textPress', point: { x: 200, y: 200 } },
      { type: 'editText', text: 'hey' },
      { type: 'commitText', id: 't1', measurer },
    ])

    expect(next.shapes).toEqual([buildText({ x: 200, y: 200 }, 'hey', 36, '#e03131', 't1', measurer)])
  })

  it('should open new text at a font size picked just before', () => {
    const next = run(textTool(), [
      { type: 'pickStyle', style: { fontSize: 12 }, id: '', measurer },
      { type: 'textPress', point: { x: 200, y: 200 } },
    ])

    expect(next.editing?.fontSize).toBe(12)
  })

  it('should keep an edited text’s own stroke and fontSize, whatever the Current style', () => {
    const next = run(textTool([own]), [
      { type: 'textPress', point: { x: 45, y: 55 } },
      { type: 'editText', text: 'hello' },
      { type: 'commitText', id: 'unused', measurer },
    ])

    expect(next.shapes).toEqual([{ ...own, text: 'hello', width: 5 * 16 * 0.5, height: 20 }])
  })
})

describe('editorReducer the Current font (FS-KP5R3 R106)', () => {
  const measurer = fakeTextMeasurer()
  const pickFont = (font: Style['font']): EditorAction => ({ type: 'pickStyle', style: { font }, id: '', measurer })
  const hand: TextShape = buildText({ x: 40, y: 50 }, 'hi', 16, '#1971c2', 'h', measurer, 'hand')

  it('should open and commit new text in a font picked with nothing selected', () => {
    const editing = run(initialEditorState(), [pickFont('hand'), chooseTool('text'), { type: 'textPress', point: { x: 200, y: 200 } }])

    expect(editing.editing?.font).toBe('hand')

    const next = run(editing, [{ type: 'editText', text: 'hey' }, { type: 'commitText', id: 't1', measurer }])

    expect(next.shapes).toEqual([buildText({ x: 200, y: 200 }, 'hey', 16, DEFAULT_STYLE.stroke, 't1', measurer, 'hand')])
  })

  it('should draw a box and a line in the Current font, Fireplace stored and Plain not', () => {
    const draw = (tool: 'rectangle' | 'line', font: Style['font']) =>
      run(initialEditorState(), [
        pickFont(font),
        chooseTool(tool),
        { type: 'drawStart', point: { x: 10, y: 10 }, shift: false },
        { type: 'drawEnd', point: { x: 60, y: 60 }, shift: false, id: 'n' },
      ]).shapes[0]

    expect((draw('rectangle', 'fireplace') as BoxShape).font).toBe('fireplace')
    expect((draw('line', 'fireplace') as LineShape).font).toBe('fireplace')
    expect(draw('rectangle', 'plain')).not.toHaveProperty('font')
  })

  it('should keep an edited text in its own face, re-measured in it, whatever the Current font', () => {
    const next = run({ ...initialEditorState([hand]), currentStyle: { ...DEFAULT_CURRENT_STYLE, font: 'fireplace' } }, [
      chooseTool('text'),
      { type: 'textPress', point: { x: 45, y: 55 } },
      { type: 'editText', text: 'hello' },
      { type: 'commitText', id: 'unused', measurer },
    ])

    expect(next.shapes).toEqual([{ ...hand, text: 'hello', width: 5 * 16 * 0.4 }])
  })

  it('should restyle a selected text to Hand, re-measured, as one undo step that restores Plain and its old box', () => {
    const plain = buildText({ x: 0, y: 0 }, 'abc', 24, DEFAULT_STYLE.stroke, 'p', measurer)
    const start = { ...initialEditorState([plain]), selectedIds: new Set(['p']) }

    const picked = editorReducer(start, pickFont('hand'))

    expect(picked.shapes).toEqual([{ ...plain, font: 'hand', width: 3 * 24 * 0.4 }])
    expect(picked.currentStyle.font).toBe('hand')
    expect(editorReducer(picked, { type: 'undo' }).shapes).toEqual([plain])
  })
})

describe('editorReducer a face arriving (FS-KP5R3 R109)', () => {
  const measurer = fakeTextMeasurer()
  // Before a face loads, the canvas measures it in the fallback: here, every face as Plain.
  const fallback: TextMeasurer = { lineWidth: (line, fontSize) => measurer.lineWidth(line, fontSize, 'plain') }
  const hand = buildText({ x: 40, y: 50 }, 'hi', 16, '#1971c2', 'h', fallback, 'hand')
  const lora = buildText({ x: 40, y: 150 }, 'hi', 16, '#1971c2', 'f', fallback, 'fireplace')
  const plain = buildText({ x: 40, y: 250 }, 'hi', 16, '#1971c2', 'p', fallback)
  const handBox: Shape = { id: 'r', type: 'rectangle', x: 300, y: 300, width: 80, height: 40, ...DEFAULT_STYLE, label: 'hi', font: 'hand' }
  const arrived = (font: Font): EditorAction => ({ type: 'remeasureFont', font, measurer })
  const handMeasured = { ...hand, width: 2 * 16 * 0.4 }
  const draw: EditorAction[] = [
    chooseTool('rectangle'),
    { type: 'drawStart', point: { x: 600, y: 400 }, shift: false },
    { type: 'drawEnd', point: { x: 650, y: 450 }, id: 'n', shift: false },
  ]

  it('should re-measure every text in the face that arrived, and nothing else, as no undo step', () => {
    const start = initialEditorState([hand, lora, plain, handBox])

    const next = editorReducer(start, arrived('hand'))

    expect(next.shapes).toEqual([handMeasured, lora, plain, handBox])
    expect(next.history.past).toEqual([])
    // Marked as a re-measure's change, from the shapes it found to the ones it left.
    expect(next.remeasured?.from).toBe(start.shapes)
    expect(next.remeasured?.to).toBe(next.shapes)
  })

  it('should change nothing when no text in the face needs a new box', () => {
    const start = initialEditorState([handMeasured, plain, handBox])

    expect(editorReducer(start, arrived('hand'))).toBe(start)
    expect(editorReducer(start, arrived('fireplace'))).toBe(start)
  })

  it('should re-measure the History and a move under way, so neither brings a fallback box back', () => {
    const changed = run(initialEditorState([hand]), draw)
    const undone = run(changed, [arrived('hand'), { type: 'undo' }])

    expect(undone.shapes).toEqual([handMeasured])

    const moving = run(initialEditorState([hand]), [{ type: 'pressAt', point: { x: 42, y: 52 }, shift: false }])
    const moved = run(moving, [arrived('hand'), { type: 'moveEnd', point: { x: 52, y: 62 }, shift: false }])

    expect(moved.shapes).toEqual([{ ...handMeasured, x: 50, y: 60 }])
  })

  it('should leave every later change to the shapes the user\'s, an undo back to the re-measured ones included', () => {
    const remeasured = editorReducer(initialEditorState([hand]), arrived('hand'))

    const changed = run(remeasured, draw)
    const undone = editorReducer(changed, { type: 'undo' })

    expect(changed.remeasured).toBeUndefined()
    expect(undone.shapes).toBe(remeasured.shapes)
    expect(undone.remeasured).toBeUndefined()
  })

  describe('unreportedChange', () => {
    it('should not count a re-measure from the reported shapes, one face or two back to back, as a change', () => {
      const start = initialEditorState([hand, lora])

      expect(unreportedChange(editorReducer(start, arrived('hand')), start.shapes)).toBe(false)
      expect(unreportedChange(run(start, [arrived('hand'), arrived('fireplace')]), start.shapes)).toBe(false)
    })

    it('should still count a user change a re-measure lands on before it was reported, with the new box', () => {
      const start = initialEditorState([hand])

      const both = run(start, [...draw, arrived('hand')])

      expect(both.shapes[0]).toEqual(handMeasured)
      expect(both.shapes).toHaveLength(2)
      expect(unreportedChange(both, start.shapes)).toBe(true)
    })

    it('should still count a user change when the re-measure after it changes only the History', () => {
      const start = initialEditorState([hand])

      const both = run(start, [{ type: 'deleteShapes', ids: new Set(['h']) }, arrived('hand')])

      expect(both.shapes).toEqual([])
      expect(both.history.past).toEqual([[handMeasured]])
      expect(unreportedChange(both, start.shapes)).toBe(true)
    })
  })
})

describe('editorReducer editing existing text', () => {
  const measurer = fakeTextMeasurer()
  // Size S in red, so a commit visibly keeps the text's own style rather than the new-text one.
  const t1: TextShape = { id: 't1', type: 'text', x: 40, y: 50, text: 'hi', fontSize: 16, width: 16, height: 20, stroke: '#ff0000' }
  const above: Shape = { ...existing, id: 'above', x: 100, y: 100, width: 50, height: 50 }
  const t2: TextShape = { ...t1, id: 't2', x: 110, y: 110 }
  const shapes: Shape[] = [existing, t1, t2, above]

  function textTool(): EditorState {
    return run(initialEditorState(shapes), [chooseTool('text')])
  }

  /** Select, with t1 selected as the double-click's first press leaves it. */
  function selected(): EditorState {
    return { ...initialEditorState(shapes), selectedIds: new Set(['t1']) }
  }

  const editT1 = { id: 't1', at: { x: 40, y: 50 }, text: 'hi', fontSize: 16, stroke: '#ff0000' }

  function editingT1(): EditorState {
    return editorReducer(selected(), { type: 'doubleClickAt', point: { x: 45, y: 55 } })
  }

  describe('opening', () => {
    it('should edit the text a Text-tool press hits, pre-filled in its own size and colour, creating nothing', () => {
      const start = textTool()

      const next = editorReducer(start, { type: 'textPress', point: { x: 45, y: 55 } })

      expect(next.editing).toEqual(editT1)
      expect(next.shapes).toBe(start.shapes)
      expect(next.tool).toBe('text')
    })

    it('should place new text when a non-text shape lies on top of the text (topmost hit decides)', () => {
      const next = editorReducer(textTool(), { type: 'textPress', point: { x: 115, y: 115 } })

      expect(next.editing).toMatchObject({ id: null, at: { x: 115, y: 115 }, text: '' })
    })

    it('should edit the text a double-click under Select hits, and drop its highlight', () => {
      const next = editingT1()

      expect(next.editing).toEqual(editT1)
      expect(next.tool).toBe('select')
      expect(next.selectedIds).toEqual(new Set())
    })

    it('should edit the Label, not the text, of a rectangle on top of a text', () => {
      const next = editorReducer(selected(), { type: 'doubleClickAt', point: { x: 115, y: 115 } })

      expect(next.editing).toBeNull()
      expect(next.labelEdit).toEqual({ id: 'above', text: '' })
    })

    it('should ignore a double-click under another tool, mid-move, or while an edit is open', () => {
      const text = textTool()
      expect(editorReducer(text, { type: 'doubleClickAt', point: { x: 45, y: 55 } })).toBe(text)

      const moving = editorReducer(initialEditorState(shapes), { type: 'pressAt', shift: false, point: { x: 45, y: 55 } })
      expect(editorReducer(moving, { type: 'doubleClickAt', point: { x: 45, y: 55 } })).toBe(moving)

      const open = editingT1()
      expect(editorReducer(open, { type: 'doubleClickAt', point: { x: 115, y: 115 } })).toBe(open)
    })
  })

  describe('painting while open', () => {
    it('should leave the edited text out of the scene, and paint the other shapes', () => {
      expect(sceneShapes(editingT1())).toEqual([existing, t2, above])
    })

    it('should paint every shape when the edit is for new text', () => {
      const open = editorReducer(textTool(), { type: 'textPress', point: { x: 300, y: 300 } })
      expect(sceneShapes(open)).toBe(open.shapes)
    })
  })

  describe('committing', () => {
    it('should change nothing for an unchanged string: same shapes, no re-measure, Select, text selected', () => {
      measurer.lineWidth.mockClear()
      const start = run(editingT1(), [
        { type: 'editText', text: 'hiya' },
        { type: 'editText', text: 'hi' },
      ])

      const next = editorReducer(start, { type: 'commitText', id: 'unused', measurer })

      expect(next.shapes).toBe(start.shapes)
      expect(measurer.lineWidth).not.toHaveBeenCalled()
      expect(next.tool).toBe('select')
      expect(next.selectedIds).toEqual(new Set(['t1']))
      expect(next.editing).toBeNull()
    })

    it('should replace only text, width and height of a changed string, in place, under Select, selected', () => {
      const start = run(editingT1(), [{ type: 'editText', text: 'hello\nyou ' }])

      const next = editorReducer(start, { type: 'commitText', id: 'unused', measurer })

      expect(next.shapes).toEqual([existing, { ...t1, text: 'hello\nyou ', width: 5 * 8, height: 2 * 20 }, t2, above])
      expect(next.tool).toBe('select')
      expect(next.selectedIds).toEqual(new Set(['t1']))
      expect(next.editing).toBeNull()
    })

    for (const text of ['', '  \n\t']) {
      it(`should delete the text edited to ${JSON.stringify(text)}: Select, nothing selected`, () => {
        const start = run(editingT1(), [{ type: 'editText', text }])

        const next = editorReducer(start, { type: 'commitText', id: 'unused', measurer })

        expect(next.shapes).toEqual([existing, t2, above])
        expect(next.tool).toBe('select')
        expect(next.selectedIds).toEqual(new Set())
        expect(next.editing).toBeNull()
      })
    }

    it('should commit from a Text-tool edit the same way, ending under Select', () => {
      const next = run(textTool(), [
        { type: 'textPress', point: { x: 45, y: 55 } },
        { type: 'editText', text: 'yo' },
        { type: 'commitText', id: 'unused', measurer },
      ])

      expect(next.shapes).toEqual([existing, { ...t1, text: 'yo' }, t2, above])
      expect(next.tool).toBe('select')
      expect(next.selectedIds).toEqual(new Set(['t1']))
    })
  })
})

describe('editorReducer editing a Label', () => {
  const measurer = fakeTextMeasurer()
  const box: Shape = { id: 'b', type: 'rectangle', x: 0, y: 0, width: 100, height: 60, ...DEFAULT_STYLE, label: 'hi' }
  const oval: Shape = { id: 'e', type: 'ellipse', x: 200, y: 0, width: 100, height: 60, ...DEFAULT_STYLE }
  const line: LineShape = { id: 'l', type: 'line', x1: 0, y1: 200, x2: 100, y2: 200, startArrow: false, endArrow: false, ...DEFAULT_STYLE }
  const t1: TextShape = { id: 't1', type: 'text', x: 400, y: 0, text: 'hi', fontSize: 16, width: 16, height: 20, stroke: '#ff0000' }
  const shapes: Shape[] = [box, oval, line, t1]
  const onBox = { x: 50, y: 30 }
  const commitLabel: EditorAction = { type: 'commitLabel' }

  /** Select, with `ids` selected as the double-click's first press leaves them. */
  function selected(ids: string[] = ['b']): EditorState {
    return { ...initialEditorState(shapes), selectedIds: new Set(ids) }
  }

  function editingBox(text?: string): EditorState {
    const open = editorReducer(selected(), { type: 'doubleClickAt', point: onBox })
    return text === undefined ? open : editorReducer(open, { type: 'editLabel', text })
  }

  describe('opening', () => {
    const hits = [
      { name: 'a labelled rectangle, pre-filled with its Label', point: onBox, want: { id: 'b', text: 'hi' } },
      { name: 'an unlabelled ellipse, empty', point: { x: 250, y: 30 }, want: { id: 'e', text: '' } },
    ]
    for (const { name, point, want } of hits) {
      it(`should open the Label editor on ${name}, with no highlight and nothing changed`, () => {
        const start = selected([want.id])

        const next = editorReducer(start, { type: 'doubleClickAt', point })

        expect(next.labelEdit).toEqual(want)
        expect(next.editing).toBeNull()
        expect(next.selectedIds).toEqual(new Set())
        expect(next.tool).toBe('select')
        expect(next.shapes).toBe(start.shapes)
      })
    }

    it('should narrow a multi-selection to the double-clicked shape', () => {
      const open = editorReducer(selected(['b', 'e', 't1']), { type: 'doubleClickAt', point: onBox })

      expect(open.labelEdit?.id).toBe('b')
      expect(editorReducer(open, { type: 'cancelLabel' }).selectedIds).toEqual(new Set(['b']))
    })

    it('should still edit the text a double-click hits', () => {
      const next = editorReducer(selected(['t1']), { type: 'doubleClickAt', point: { x: 405, y: 5 } })

      expect(next.editing?.id).toBe('t1')
      expect(next.labelEdit).toBeNull()
    })

    describe('on a line', () => {
      // A zero-length line is hit only inside its label box: 'name' at 24px is 48 × 30 about (500, 300).
      const zero: LineShape = { ...line, id: 'z', x1: 500, y1: 300, x2: 500, y2: 300, fontSize: 24, label: 'name' }
      const cases = [
        { name: 'near its stroke, empty', shapes, point: { x: 50, y: 203 }, want: { id: 'l', text: '' } },
        { name: 'inside its label box, pre-filled', shapes: [{ ...line, label: 'ab' }], point: { x: 55, y: 190 }, want: { id: 'l', text: 'ab' } },
        { name: 'of zero length, inside its label box', shapes: [zero], point: { x: 520, y: 310 }, want: { id: 'z', text: 'name' } },
      ]
      for (const { name, shapes: drawn, point, want } of cases) {
        it(`should open the Label editor on a line ${name}, with no highlight`, () => {
          const start = { ...initialEditorState(drawn), selectedIds: new Set([want.id]) }

          const next = editorReducer(start, { type: 'doubleClickAt', point, measurer })

          expect(next.labelEdit).toEqual(want)
          expect(next.selectedIds).toEqual(new Set())
          expect(next.shapes).toBe(start.shapes)
        })
      }
    })

    it('should ignore a double-click under another tool, mid-move, or with an edit open', () => {
      const drawing = run(initialEditorState(shapes), [chooseTool('rectangle')])
      const moving = editorReducer(initialEditorState(shapes), { type: 'pressAt', shift: false, point: onBox })
      const labelOpen = editingBox()
      const textOpen = editorReducer(selected(['t1']), { type: 'doubleClickAt', point: { x: 405, y: 5 } })
      const cases: [EditorState, Point][] = [
        [drawing, onBox],
        [moving, onBox],
        [labelOpen, { x: 250, y: 30 }],
        [textOpen, onBox],
      ]

      for (const [state, point] of cases) expect(editorReducer(state, { type: 'doubleClickAt', point })).toBe(state)
    })
  })

  it('should keep typing out of the Drawing', () => {
    const open = editingBox()

    const next = editorReducer(open, { type: 'editLabel', text: 'hello' })

    expect(next.labelEdit).toEqual({ id: 'b', text: 'hello' })
    expect(next.shapes).toBe(open.shapes)
  })

  describe('Enter on the one selected shape', () => {
    const editSelected: EditorAction = { type: 'editSelected' }
    const opens = [
      { name: 'a labelled rectangle, pre-filled', id: 'b', want: { id: 'b', text: 'hi' } },
      { name: 'an unlabelled ellipse, empty', id: 'e', want: { id: 'e', text: '' } },
      { name: 'a line, empty', id: 'l', want: { id: 'l', text: '' } },
    ]
    for (const { name, id, want } of opens) {
      it(`should open the Label editor on ${name}, as a double-click does`, () => {
        const start = selected([id])

        const next = editorReducer(start, editSelected)

        expect(next.labelEdit).toEqual(want)
        expect(next.selectedIds).toEqual(new Set())
        expect(next.shapes).toBe(start.shapes)
        expect(editorReducer(next, { type: 'cancelLabel' }).selectedIds).toEqual(new Set([id]))
      })
    }

    it('should open the text editor on a selected text', () => {
      const next = editorReducer(selected(['t1']), editSelected)

      expect(next.editing).toMatchObject({ id: 't1', text: 'hi' })
      expect(next.labelEdit).toBeNull()
    })

    it('should change nothing with none or several selected, a stale id, an edit open, mid-gesture or another tool', () => {
      const moving = editorReducer(selected(), { type: 'pressAt', shift: false, point: onBox })
      const otherTool = { ...selected(), tool: 'rectangle' as const }
      const cases = [selected([]), selected(['b', 'e']), selected(['gone']), editingBox(), moving, otherTool]

      for (const state of cases) expect(editorReducer(state, editSelected)).toBe(state)
    })
  })

  describe('the 200-character cap', () => {
    const cases = [
      { name: 'exactly 200 characters, kept', text: 'x'.repeat(200), want: 'x'.repeat(200) },
      { name: 'a 201st character typed, dropped', text: 'x'.repeat(201), want: 'x'.repeat(200) },
      { name: 'a long paste, cut to its first 200', text: 'ab'.repeat(300), want: 'ab'.repeat(100) },
      { name: '201 emoji, counted as characters not UTF-16 units', text: '😀'.repeat(201), want: '😀'.repeat(200) },
    ]
    for (const { name, text, want } of cases) {
      it(`should hold ${name}`, () => {
        expect(editorReducer(editingBox(), { type: 'editLabel', text }).labelEdit?.text).toBe(want)
      })
    }

    it('should change nothing when a typed character past the cap is dropped', () => {
      const full = editingBox('x'.repeat(200))

      expect(editorReducer(full, { type: 'editLabel', text: 'x'.repeat(201) })).toBe(full)
    })
  })

  it('should paint the edited shape without its Label, and every other shape as it is', () => {
    const labelled: Shape = { ...oval, label: 'keep' }
    const open = editorReducer({ ...initialEditorState([box, labelled]) }, { type: 'doubleClickAt', point: onBox })

    const scene = sceneShapes(open)

    expect(scene).toEqual([{ ...box, label: undefined }, labelled])
    expect('label' in scene[0]).toBe(false)
  })

  describe('finishing', () => {
    const changes = [
      { name: 'a changed Label, stored untrimmed', text: '  two\nlines ', want: { ...box, label: '  two\nlines ' } },
      { name: 'an emptied Label, removing it and keeping the shape', text: '', want: { ...box, label: undefined } },
      { name: 'a whitespace-only Label, removing it', text: ' \n\t', want: { ...box, label: undefined } },
    ]
    for (const { name, text, want } of changes) {
      it(`should commit ${name} as one undo step, under Select, the shape selected`, () => {
        const start = editingBox(text)

        const next = editorReducer(start, commitLabel)

        expect(next.shapes).toEqual([want, oval, line, t1])
        expect(next.labelEdit).toBeNull()
        expect(next.tool).toBe('select')
        expect(next.selectedIds).toEqual(new Set(['b']))
        expect(next.history.past).toHaveLength(start.history.past.length + 1)
        expect(editorReducer(next, { type: 'undo' }).shapes).toBe(start.shapes)
      })
    }

    it('should change nothing for an unchanged Label, or a blank one where there was none', () => {
      const unchanged = editingBox('hi')
      const blankOnNone = editorReducer(editorReducer(selected(['e']), { type: 'doubleClickAt', point: { x: 250, y: 30 } }), {
        type: 'editLabel',
        text: '  ',
      })

      for (const start of [unchanged, blankOnNone]) {
        const next = editorReducer(start, commitLabel)
        expect(next.shapes).toBe(start.shapes)
        expect(next.history.past).toEqual([])
        expect(next.labelEdit).toBeNull()
        expect(next.selectedIds.size).toBe(1)
      }
    })

    it('should cancel without touching the Drawing or the History, selecting the shape', () => {
      const start = editingBox('something else')

      const next = editorReducer(start, { type: 'cancelLabel' })

      expect(next.shapes).toBe(start.shapes)
      expect(next.history.past).toEqual([])
      expect(next.labelEdit).toBeNull()
      expect(next.tool).toBe('select')
      expect(next.selectedIds).toEqual(new Set(['b']))
    })
  })

  describe('an action that commits it first', () => {
    const commit = { id: 'unused', measurer }

    it('should commit, then switch to the chosen tool', () => {
      const next = editorReducer(editingBox('new'), chooseTool('ellipse'))

      expect(next.shapes[0]).toEqual({ ...box, label: 'new' })
      expect(next.labelEdit).toBeNull()
      expect(next.tool).toBe('ellipse')
      expect(next.selectedIds).toEqual(new Set())
    })

    it('should commit, then restyle the now-selected shape: two undo steps', () => {
      const start = editingBox('new')

      const next = editorReducer(start, { type: 'pickStyle', style: { stroke: '#e03131' }, ...commit })

      expect(next.shapes[0]).toEqual({ ...box, label: 'new', stroke: '#e03131' })
      expect(next.history.past).toHaveLength(start.history.past.length + 2)
    })

    it('should commit, then give the now-selected rectangle the picked corners: two undo steps (R133)', () => {
      const start = editingBox('new')

      const next = editorReducer(start, { type: 'pickCorners', corners: 'sharp', ...commit })

      expect(next.labelEdit).toBeNull()
      expect(next.shapes[0]).toEqual({ ...box, label: 'new', corners: 'sharp' })
      expect(next.history.past).toHaveLength(start.history.past.length + 2)
    })

    it('should commit, then undo that commit, from the toolbar; the keys (no commit) are refused', () => {
      const start = editingBox('new')

      expect(editorReducer(start, { type: 'undo' })).toBe(start)
      const undone = editorReducer(start, { type: 'undo', commit })
      expect(undone.labelEdit).toBeNull()
      expect(undone.shapes).toBe(start.shapes)
    })

    it('should refuse Select all, paste, duplicate and a Text press while it is open', () => {
      const start = editingBox('new')
      const refused: EditorAction[] = [
        { type: 'selectAll' },
        { type: 'paste', shapes: [oval], ids: ['p'], count: 1 },
        { type: 'duplicate', ids: ['d'] },
      ]

      for (const action of refused) expect(editorReducer(start, action)).toBe(start)
      const text = { ...start, tool: 'text' as const }
      expect(editorReducer(text, { type: 'textPress', point: { x: 600, y: 600 } })).toBe(text)
    })
  })
})

describe('editorReducer choosing a tool mid-edit', () => {
  const measurer = fakeTextMeasurer()
  const t1: TextShape = { id: 't1', type: 'text', x: 40, y: 50, text: 'hi', fontSize: 16, width: 16, height: 20, stroke: '#ff0000' }

  /** New text typed at (40, 50) with the Text tool. */
  function typingNew(text: string): EditorState {
    return run(initialEditorState([existing]), [
      chooseTool('text'),
      { type: 'textPress', point: { x: 40, y: 50 } },
      { type: 'editText', text },
    ])
  }

  /** t1 opened by a Select double-click, then edited to `text`. */
  function editingT1(text: string): EditorState {
    return run({ ...initialEditorState([existing, t1]), selectedIds: new Set(['t1']) }, [
      { type: 'doubleClickAt', point: { x: 45, y: 55 } },
      { type: 'editText', text },
    ])
  }

  it('should append new text first, then leave the chosen tool active with nothing selected', () => {
    const next = editorReducer(typingNew('ab'), chooseTool('rectangle', 'n1'))

    expect(next.shapes).toEqual([existing, buildText({ x: 40, y: 50 }, 'ab', 16, DEFAULT_STYLE.stroke, 'n1', measurer)])
    expect(next.tool).toBe('rectangle')
    expect(next.selectedIds).toEqual(new Set())
    expect(next.editing).toBeNull()
  })

  it('should leave the committed text selected when Select is chosen', () => {
    const next = editorReducer(typingNew('ab'), chooseTool('select', 'n1'))

    expect(next.shapes.map((s) => s.id)).toEqual(['old', 'n1'])
    expect(next.tool).toBe('select')
    expect(next.selectedIds).toEqual(new Set(['n1']))
  })

  it('should commit a changed existing text in place, then activate the chosen tool', () => {
    const next = editorReducer(editingT1('hey'), chooseTool('ellipse'))

    expect(next.shapes).toEqual([existing, { ...t1, text: 'hey', width: 3 * 8 }])
    expect(next.tool).toBe('ellipse')
    expect(next.selectedIds).toEqual(new Set())
    expect(next.editing).toBeNull()
  })

  it('should keep shapes itself for an unchanged existing text (no save)', () => {
    const start = editingT1('hi')

    const next = editorReducer(start, chooseTool('select'))

    expect(next.shapes).toBe(start.shapes)
    expect(next.selectedIds).toEqual(new Set(['t1']))
  })

  for (const tool of ['select', 'line', 'text'] as const) {
    it(`should create nothing from an empty edit and activate ${tool}, nothing selected`, () => {
      const start = typingNew('  ')

      const next = editorReducer(start, chooseTool(tool))

      expect(next.shapes).toBe(start.shapes)
      expect(next.tool).toBe(tool)
      expect(next.selectedIds).toEqual(new Set())
      expect(next.editing).toBeNull()
    })
  }

  it('should delete an existing text emptied before the switch', () => {
    const next = editorReducer(editingT1(''), chooseTool('arrow'))

    expect(next.shapes).toEqual([existing])
    expect(next.tool).toBe('arrow')
  })
})

describe('editorReducer the Current style', () => {
  const measurer = fakeTextMeasurer()
  const picked = { stroke: '#e03131', fill: '#1971c2', strokeWidth: 4 }

  function pickStyle(style: Partial<Style>, id = 'unused'): EditorAction {
    return { type: 'pickStyle', style, id, measurer }
  }

  it('should start as the default style', () => {
    expect(initialEditorState().currentStyle).toEqual(DEFAULT_CURRENT_STYLE)
    expect(initialEditorState().currentStyle.fontSize).toBe(16)
    expect(initialEditorState().currentStyle.strokeWidth).toBe(1)
  })

  const picks: { name: string; style: Partial<Style>; want: Style }[] = [
    { name: 'a stroke', style: { stroke: '#e03131' }, want: { ...DEFAULT_CURRENT_STYLE, stroke: '#e03131' } },
    { name: 'a fill', style: { fill: '#1971c2' }, want: { ...DEFAULT_CURRENT_STYLE, fill: '#1971c2' } },
    { name: 'fill none', style: { fill: null }, want: { ...DEFAULT_CURRENT_STYLE, fill: null } },
    { name: 'a width', style: { strokeWidth: 4 }, want: { ...DEFAULT_CURRENT_STYLE, strokeWidth: 4 } },
    { name: 'a font size', style: { fontSize: 36 }, want: { ...DEFAULT_CURRENT_STYLE, fontSize: 36 } },
  ]

  for (const tc of picks) {
    it(`should set only that property when ${tc.name} is picked with nothing selected, changing no shape`, () => {
      const start = initialEditorState([existing])

      const next = editorReducer(start, pickStyle(tc.style))

      expect(next.currentStyle).toEqual(tc.want)
      expect(next.shapes).toBe(start.shapes)
      expect(next.tool).toBe('select')
      expect(next.selectedIds).toBe(start.selectedIds)
    })
  }

  it('should keep the Tool when picking under a draw tool', () => {
    const next = editorReducer(drawing('ellipse'), pickStyle({ stroke: '#2f9e44' }))

    expect(next.tool).toBe('ellipse')
    expect(next.currentStyle.stroke).toBe('#2f9e44')
  })

  describe.each(BOX_TYPES)('drawing a %s after picks', (type) => {
    it('should make the shape in the Current style, font size included, with no label', () => {
      const next = run(drawing(type), [
        pickStyle({ stroke: picked.stroke }),
        pickStyle({ fill: picked.fill }),
        pickStyle({ strokeWidth: picked.strokeWidth }),
        pickStyle({ fontSize: 36 }),
        { type: 'drawStart', point: { x: 10, y: 10 }, shift: false },
        { type: 'drawEnd', point: { x: 40, y: 50 }, shift: false, id: 'new' },
      ])

      expect(next.shapes).toStrictEqual([existing, { id: 'new', type, x: 10, y: 10, width: 30, height: 40, ...picked, fontSize: 36 }])
    })
  })

  describe.each(['line', 'arrow'] as const)('drawing with %s after picks', (tool) => {
    it("should make the line in the Current style's stroke, width and font size, with no label", () => {
      const next = run(initialEditorState(), [
        chooseTool(tool),
        pickStyle({ ...picked, fontSize: 12 }),
        { type: 'drawStart', point: { x: 10, y: 10 }, shift: false },
        { type: 'drawEnd', point: { x: 60, y: 10 }, shift: false, id: 'new' },
      ])

      expect(next.shapes[0]).toMatchObject({ type: 'line', stroke: picked.stroke, strokeWidth: picked.strokeWidth, fontSize: 12 })
      expect(next.shapes[0]).not.toHaveProperty('fill')
      expect(next.shapes[0]).not.toHaveProperty('label')
    })
  })

  it('should keep the draft on a pick mid-draw, and the shape takes the style at release', () => {
    const mid = run(drawing('rectangle'), [
      { type: 'drawStart', point: { x: 10, y: 10 }, shift: false },
      { type: 'drawMove', point: { x: 30, y: 30 }, shift: false },
    ])

    const picked1 = editorReducer(mid, pickStyle({ stroke: '#9c36b5' }))
    const next = editorReducer(picked1, { type: 'drawEnd', point: { x: 40, y: 50 }, shift: false, id: 'new' })

    expect(picked1.draft).toBe(mid.draft)
    expect(picked1.shapes).toBe(mid.shapes)
    expect(next.shapes[1]).toMatchObject({ id: 'new', stroke: '#9c36b5' })
  })

  it('should keep a move in progress and restyle no shape on a pick mid-move', () => {
    const moving = run(initialEditorState([existing]), [{ type: 'pressAt', point: { x: 5, y: 5 }, shift: false }])

    const next = editorReducer(moving, pickStyle({ stroke: '#9c36b5' }))

    expect(next.move).toBe(moving.move)
    expect(next.shapes).toBe(moving.shapes)
    expect(next.currentStyle.stroke).toBe('#9c36b5')
  })

  it('should not change the Current style when a shape is selected', () => {
    const styled: Shape = { ...existing, stroke: '#2f9e44' }

    const start = initialEditorState([styled])
    const next = run(start, [
      { type: 'pressAt', point: { x: 5, y: 5 }, shift: false },
      { type: 'moveEnd', point: { x: 5, y: 5 }, shift: false },
    ])

    expect(next.selectedIds).toEqual(new Set(['old']))
    expect(next.currentStyle).toBe(start.currentStyle)
  })

  describe('with a text edit open', () => {
    function typingNew(text: string): EditorState {
      return run(initialEditorState([existing]), [
        chooseTool('text'),
        { type: 'textPress', point: { x: 40, y: 50 } },
        { type: 'editText', text },
      ])
    }

    it('should commit the edit first, selecting the text under Select, then restyle it and set the Current style', () => {
      const next = editorReducer(typingNew('ab'), pickStyle({ stroke: '#e03131' }, 'n1'))

      expect(next.editing).toBeNull()
      expect(next.shapes).toEqual([existing, buildText({ x: 40, y: 50 }, 'ab', 16, '#e03131', 'n1', measurer)])
      expect(next.tool).toBe('select')
      expect(next.selectedIds).toEqual(new Set(['n1']))
      expect(next.currentStyle.stroke).toBe('#e03131')
    })

    it('should commit nothing for a still-empty new edit, and only set the Current style', () => {
      const start = typingNew('')

      const next = editorReducer(start, pickStyle({ fill: '#f08c00' }, 'n1'))

      expect(next.editing).toBeNull()
      expect(next.shapes).toBe(start.shapes)
      expect(next.selectedIds).toEqual(new Set())
      expect(next.currentStyle.fill).toBe('#f08c00')
    })

    it('should commit the edit at its size first, then resize the committed text to a picked font size', () => {
      const next = editorReducer(typingNew('ab'), pickStyle({ fontSize: 36 }, 'n1'))

      expect(next.editing).toBeNull()
      expect(next.shapes).toEqual([existing, buildText({ x: 40, y: 50 }, 'ab', 36, DEFAULT_STYLE.stroke, 'n1', measurer)])
      expect(next.selectedIds).toEqual(new Set(['n1']))
      expect(next.currentStyle.fontSize).toBe(36)
    })

    it('should only set the Current font size for a still-empty new edit', () => {
      const start = typingNew('')

      const next = editorReducer(start, pickStyle({ fontSize: 12 }, 'n1'))

      expect(next.shapes).toBe(start.shapes)
      expect(next.currentStyle.fontSize).toBe(12)
    })
  })

  describe('with text selected', () => {
    const words: TextShape = buildText({ x: 60, y: 60 }, 'hi', 16, '#1e1e1e', 'w', fakeTextMeasurer())

    function selectedAll(): EditorState {
      return { ...initialEditorState([existing, words]), selectedIds: new Set(['old', 'w']) }
    }

    it("should set the text's fontSize and re-measure it, and set the rectangle's fontSize, in one change", () => {
      const start = selectedAll()

      const next = editorReducer(start, pickStyle({ fontSize: 36 }))

      expect(next.shapes).toEqual([{ ...existing, fontSize: 36 }, { ...words, fontSize: 36, width: 2 * 18, height: 36 * 1.25 }])
      expect(next.selectedIds).toBe(start.selectedIds)
      expect(next.currentStyle.fontSize).toBe(36)
    })

    it('should keep the same shapes on a same-size pick (no save)', () => {
      const start = selectedAll()

      expect(editorReducer(start, pickStyle({ fontSize: 16 })).shapes).toBe(start.shapes)
    })

    it('should resize no text mid-move', () => {
      const moving = run(selectedAll(), [{ type: 'pressAt', point: { x: 5, y: 5 }, shift: false }])

      const next = editorReducer(moving, pickStyle({ fontSize: 36 }))

      expect(next.shapes).toBe(moving.shapes)
      expect(next.currentStyle.fontSize).toBe(36)
    })
  })

  describe('with a shape selected', () => {
    const other: Shape = { ...existing, id: 'other', x: 50, y: 50 }

    function selected(): EditorState {
      return run(initialEditorState([existing, other]), [
        { type: 'pressAt', point: { x: 5, y: 5 }, shift: false },
        { type: 'moveEnd', point: { x: 5, y: 5 }, shift: false },
      ])
    }

    it('should set the picked property on the selected shape and make it the Current style', () => {
      const start = selected()

      const next = editorReducer(start, pickStyle({ fill: '#2f9e44' }))

      expect(next.shapes).toEqual([{ ...existing, fill: '#2f9e44' }, other])
      expect(next.shapes[1]).toBe(other)
      expect(next.currentStyle).toEqual({ ...DEFAULT_CURRENT_STYLE, fill: '#2f9e44' })
    })

    it('should keep the Tool and the Selection', () => {
      const start = selected()

      const next = editorReducer(start, pickStyle({ stroke: '#e03131' }))

      expect(next.tool).toBe('select')
      expect(next.selectedIds).toBe(start.selectedIds)
    })

    it('should keep the same shapes on a same-value pick (no save), still setting the Current style', () => {
      const start = { ...selected(), currentStyle: { ...DEFAULT_CURRENT_STYLE, strokeWidth: 4 } }

      const next = editorReducer(start, pickStyle({ strokeWidth: 1 }))

      expect(next.shapes).toBe(start.shapes)
      expect(next.currentStyle.strokeWidth).toBe(1)
    })

    it('should restyle every shape in the Selection set in one change', () => {
      const start = { ...selected(), selectedIds: new Set(['old', 'other']) }

      const next = editorReducer(start, pickStyle({ strokeWidth: 4 }))

      expect(next.shapes).toEqual([
        { ...existing, strokeWidth: 4 },
        { ...other, strokeWidth: 4 },
      ])
    })

    it('should keep a bent line’s bend when it is restyled (FS-KP5R3 R101)', () => {
      const bent: LineShape = {
        id: 'bent', type: 'line', x1: 0, y1: 0, x2: 100, y2: 0, startArrow: false, endArrow: true, bend: 30, stroke: '#1e1e1e', strokeWidth: 2, fontSize: 24,
      }
      const start = { ...initialEditorState([bent]), selectedIds: new Set(['bent']) }

      const next = editorReducer(start, pickStyle({ stroke: '#e03131' }))

      expect(next.shapes).toEqual([{ ...bent, stroke: '#e03131' }])
    })

    it('should restyle nothing mid-move and only set the Current style', () => {
      const moving = run(selected(), [{ type: 'pressAt', point: { x: 5, y: 5 }, shift: false }])

      const next = editorReducer(moving, pickStyle({ fill: '#2f9e44' }))

      expect(next.shapes).toBe(moving.shapes)
      expect(next.move).toBe(moving.move)
      expect(next.currentStyle.fill).toBe('#2f9e44')
    })

    it('should restyle nothing mid-Marquee', () => {
      const marqueeing = run(selected(), [{ type: 'pressAt', point: { x: 90, y: 5 }, shift: true }])

      const next = editorReducer(marqueeing, pickStyle({ fill: '#2f9e44' }))

      expect(next.marquee).not.toBeNull()
      expect(next.shapes).toBe(marqueeing.shapes)
    })
  })
})

describe('editorReducer the Current arrowheads', () => {
  const measurer = fakeTextMeasurer()
  const headless: LineShape = {
    id: 'l', type: 'line', x1: 0, y1: 100, x2: 100, y2: 100, startArrow: false, endArrow: false, stroke: DEFAULT_STYLE.stroke, strokeWidth: 2, fontSize: 24,
  }
  const pickArrowheads = (arrowheads: Arrowheads, id = 'unused'): EditorAction => ({ type: 'pickArrowheads', arrowheads, id, measurer })
  const drawWith = (tool: Tool, arrowheads: Arrowheads): EditorAction[] => [
    pickArrowheads(arrowheads),
    chooseTool(tool),
    { type: 'drawStart', point: { x: 10, y: 10 }, shift: false },
    { type: 'drawMove', point: { x: 90, y: 10 }, shift: false },
  ]
  const release: EditorAction = { type: 'drawEnd', point: { x: 90, y: 10 }, shift: false, id: 'new' }
  const heads = (shape: Shape | undefined) => shape?.type === 'line' && { startArrow: shape.startArrow, endArrow: shape.endArrow }

  it.each<[Arrowheads, boolean, boolean]>([
    ['both', true, true],
    ['one', false, true],
    ['none', false, false],
  ])('should draw and preview the Arrow tool with %s', (arrowheads, startArrow, endArrow) => {
    const drawing = run(initialEditorState(), drawWith('arrow', arrowheads))

    expect(draftPreview(drawing.draft)).toMatchObject({ type: 'line', startArrow, endArrow })
    expect(heads(editorReducer(drawing, release).shapes[0])).toEqual({ startArrow, endArrow })
  })

  it('should draw the Line tool headless whatever the Current arrowheads', () => {
    const drawing = run(initialEditorState(), drawWith('line', 'both'))

    expect(draftPreview(drawing.draft)).toMatchObject({ startArrow: false, endArrow: false })
    expect(heads(editorReducer(drawing, release).shapes[0])).toEqual({ startArrow: false, endArrow: false })
  })

  it('should keep the heads an arrow started with when a pick comes mid-draw, changing only the Current arrowheads', () => {
    const drawing = run(initialEditorState(), drawWith('arrow', 'one'))

    const picked = editorReducer(drawing, pickArrowheads('both'))

    expect(picked.currentArrowheads).toBe('both')
    expect(draftPreview(picked.draft)).toMatchObject({ startArrow: false, endArrow: true })
    expect(heads(editorReducer(picked, release).shapes[0])).toEqual({ startArrow: false, endArrow: true })
  })

  it('should give the selected lines the heads in one undo step, keeping the Selection, and become the Current arrowheads', () => {
    const start: EditorState = { ...initialEditorState([existing, headless]), selectedIds: new Set(['old', 'l']) }

    const next = editorReducer(start, pickArrowheads('both'))

    expect(next.shapes).toEqual([existing, { ...headless, startArrow: true, endArrow: true }])
    expect(next.shapes[0]).toBe(existing)
    expect(next.selectedIds).toBe(start.selectedIds)
    expect(next.currentArrowheads).toBe('both')
    const undone = editorReducer(next, { type: 'undo' })
    expect(undone.shapes).toEqual(start.shapes)
    expect(canUndo(undone.history)).toBe(false)
  })

  it('should keep the same shapes, recording no step, when the pick changes no line', () => {
    const startOnly = { ...headless, startArrow: true }
    const start: EditorState = { ...initialEditorState([startOnly]), selectedIds: new Set(['l']), currentArrowheads: 'none' }

    const next = editorReducer(start, pickArrowheads('one'))

    expect(next.shapes).toBe(start.shapes)
    expect(canUndo(next.history)).toBe(false)
    expect(next.currentArrowheads).toBe('one')
  })

  it('should commit an open text edit first, as every pick does', () => {
    const typing = run(initialEditorState(), [chooseTool('text'), { type: 'textPress', point: { x: 40, y: 50 } }, { type: 'editText', text: 'ab' }])

    const next = editorReducer(typing, pickArrowheads('none', 'n1'))

    expect(next.editing).toBeNull()
    expect(next.shapes).toEqual([buildText({ x: 40, y: 50 }, 'ab', 16, DEFAULT_STYLE.stroke, 'n1', measurer)])
    expect(next.currentArrowheads).toBe('none')
  })
})

describe('editorReducer the Current corners (FS-KP5R3 R133)', () => {
  const measurer = fakeTextMeasurer()
  const sharp: BoxShape = { id: 's', type: 'rectangle', x: 0, y: 100, width: 50, height: 50, ...DEFAULT_STYLE, corners: 'sharp' }
  const round: BoxShape = { id: 'o', type: 'rectangle', x: 100, y: 100, width: 50, height: 50, ...DEFAULT_STYLE }
  const oval: BoxShape = { id: 'e', type: 'ellipse', x: 200, y: 100, width: 50, height: 50, ...DEFAULT_STYLE }
  const pickCorners = (corners: Corners, id = 'unused'): EditorAction => ({ type: 'pickCorners', corners, id, measurer })
  const drawWith = (tool: Tool, corners: Corners): EditorAction[] => [
    pickCorners(corners),
    chooseTool(tool),
    { type: 'drawStart', point: { x: 10, y: 10 }, shift: false },
    { type: 'drawMove', point: { x: 90, y: 60 }, shift: false },
  ]
  const release: EditorAction = { type: 'drawEnd', point: { x: 90, y: 60 }, shift: false, id: 'new' }

  it.each<[Corners, Partial<BoxShape>]>([
    ['sharp', { corners: 'sharp' }],
    ['round', {}],
    ['rounder', { corners: 'rounder' }],
  ])('should draw and preview the Rectangle tool with %s, Round stored as no key', (corners, stored) => {
    const drawing = run(initialEditorState(), drawWith('rectangle', corners))

    // toStrictEqual, so a Round left as `corners: undefined` fails.
    expect(draftPreview(drawing.draft)).toStrictEqual({ type: 'rectangle', box: { x: 10, y: 10, width: 80, height: 50 }, ...stored })
    const [drawn] = editorReducer(drawing, release).shapes
    expect(drawn).toMatchObject({ id: 'new', type: 'rectangle', x: 10, y: 10, width: 80, height: 50, stroke: DEFAULT_CURRENT_STYLE.stroke })
    expect(Object.hasOwn(drawn, 'corners')).toBe('corners' in stored)
    expect(drawn).toMatchObject(stored)
  })

  it('should draw an ellipse with no corners whatever the Current corners', () => {
    const drawn = run(initialEditorState(), [...drawWith('ellipse', 'sharp'), release])

    expect(drawn.shapes[0]).not.toHaveProperty('corners')
  })

  it('should keep the corners a rectangle started with when a pick comes mid-draw, changing only the Current corners', () => {
    const drawing = run(initialEditorState(), drawWith('rectangle', 'sharp'))

    const picked = editorReducer(drawing, pickCorners('rounder'))

    expect(picked.currentCorners).toBe('rounder')
    expect(draftPreview(picked.draft)).toMatchObject({ corners: 'sharp' })
    expect(editorReducer(picked, release).shapes[0]).toMatchObject({ corners: 'sharp' })
  })

  it('should give the selected rectangles the corners in one undo step, leaving the ellipse, and become the Current corners', () => {
    const start: EditorState = { ...initialEditorState([sharp, oval, round]), selectedIds: new Set(['s', 'e', 'o']) }

    const next = editorReducer(start, pickCorners('rounder'))

    expect(next.shapes).toEqual([{ ...sharp, corners: 'rounder' }, oval, { ...round, corners: 'rounder' }])
    expect(next.shapes[1]).toBe(oval)
    expect(next.selectedIds).toBe(start.selectedIds)
    expect(next.currentCorners).toBe('rounder')
    const undone = editorReducer(next, { type: 'undo' })
    expect(undone.shapes).toEqual(start.shapes)
    expect(canUndo(undone.history)).toBe(false)
  })

  it('should keep the same shapes, recording no step, when the pick changes no rectangle', () => {
    const start: EditorState = { ...initialEditorState([round, oval]), selectedIds: new Set(['o', 'e']), currentCorners: 'sharp' }

    const next = editorReducer(start, pickCorners('round'))

    expect(next.shapes).toBe(start.shapes)
    expect(canUndo(next.history)).toBe(false)
    expect(next.currentCorners).toBe('round')
  })

  it('should commit an open text edit first, as every pick does', () => {
    const typing = run(initialEditorState(), [chooseTool('text'), { type: 'textPress', point: { x: 40, y: 50 } }, { type: 'editText', text: 'ab' }])

    const next = editorReducer(typing, pickCorners('sharp', 'n1'))

    expect(next.editing).toBeNull()
    expect(next.shapes).toEqual([buildText({ x: 40, y: 50 }, 'ab', 16, DEFAULT_STYLE.stroke, 'n1', measurer)])
    expect(next.currentCorners).toBe('sharp')
  })
})

describe('editorReducer undo', () => {
  const m = fakeTextMeasurer()
  const a: Shape = { id: 'a', type: 'rectangle', x: 10, y: 10, width: 100, height: 50, ...DEFAULT_STYLE }
  const b: Shape = { id: 'b', type: 'rectangle', x: 300, y: 300, width: 100, height: 50, ...DEFAULT_STYLE }
  const t: TextShape = buildText({ x: 500, y: 100 }, 'hi', 16, '#1e1e1e', 't', m)
  const loaded = () => initialEditorState([a, b, t])
  const withSelection = (...ids: string[]): EditorState => ({ ...loaded(), selectedIds: new Set(ids) })
  const undo: EditorAction = { type: 'undo' }

  const draw = (id: string, at: Point = { x: 600, y: 400 }): EditorAction[] => [
    chooseTool('rectangle'),
    { type: 'drawStart', point: at, shift: false },
    { type: 'drawEnd', point: { x: at.x + 50, y: at.y + 50 }, id, shift: false },
  ]
  const moveBy = (from: Point, to: Point): EditorAction[] => [
    { type: 'pressAt', point: from, shift: false },
    { type: 'moveUpdate', point: to },
    { type: 'moveEnd', point: to, shift: false },
  ]
  const pick = (style: Partial<Style>): EditorAction => ({ type: 'pickStyle', style, id: 'unused', measurer: m })
  const editTextAt = (point: Point, text: string, id = 'nt'): EditorAction[] => [
    chooseTool('text'),
    { type: 'textPress', point },
    { type: 'editText', text },
    { type: 'commitText', id, measurer: m },
  ]
  const onText = { x: t.x + 2, y: t.y + 2 }

  const steps: { name: string; start: () => EditorState; actions: EditorAction[] }[] = [
    { name: 'a draw', start: loaded, actions: draw('n') },
    { name: 'a move', start: loaded, actions: moveBy({ x: 20, y: 20 }, { x: 60, y: 40 }) },
    { name: 'a group move', start: () => withSelection('a', 'b'), actions: moveBy({ x: 20, y: 20 }, { x: 60, y: 40 }) },
    { name: 'a delete', start: loaded, actions: [{ type: 'deleteShapes', ids: new Set(['a']) }] },
    { name: 'a multi-shape delete', start: loaded, actions: [{ type: 'deleteShapes', ids: new Set(['a', 'b']) }] },
    { name: 'a restyle', start: () => withSelection('a'), actions: [pick({ stroke: '#e03131' })] },
    { name: 'a multi-shape restyle', start: () => withSelection('a', 'b'), actions: [pick({ strokeWidth: 4 })] },
    { name: 'a font-size pick on an unlabelled box', start: () => withSelection('a'), actions: [pick({ fontSize: 36 })] },
    { name: 'an XL pick on a text, re-measured', start: () => withSelection('t'), actions: [pick({ fontSize: 36 })] },
    { name: 'a new-text commit', start: loaded, actions: editTextAt({ x: 600, y: 20 }, 'new') },
    { name: 'an edited-text commit', start: loaded, actions: editTextAt(onText, 'changed') },
    { name: 'a blank-text deletion', start: loaded, actions: editTextAt(onText, '   ') },
  ]

  it.each(steps)('should undo $name in one step, restoring the prior Drawing exactly', ({ start, actions }) => {
    const before = start()
    const after = run(before, actions)
    expect(after.shapes).not.toBe(before.shapes)

    const undone = editorReducer(after, undo)

    expect(undone.shapes).toBe(before.shapes)
    expect(editorReducer(undone, undo)).toBe(undone)
  })

  const noOps: { name: string; start: () => EditorState; actions: EditorAction[] }[] = [
    { name: 'a zero-displacement move', start: loaded, actions: moveBy({ x: 20, y: 20 }, { x: 20, y: 20 }) },
    { name: 'a same-value restyle', start: () => withSelection('a'), actions: [pick({ stroke: DEFAULT_STYLE.stroke })] },
    { name: 'an unchanged text commit', start: loaded, actions: editTextAt(onText, 'hi') },
    { name: 'a blank new text', start: loaded, actions: editTextAt({ x: 600, y: 20 }, '  ') },
    { name: 'a stale-id delete', start: loaded, actions: [{ type: 'deleteShapes', ids: new Set(['gone']) }] },
    {
      name: 'Selection changes',
      start: loaded,
      actions: [
        { type: 'pressAt', point: { x: 20, y: 20 }, shift: false },
        { type: 'moveEnd', point: { x: 20, y: 20 }, shift: false },
        { type: 'selectAll' },
        { type: 'clearSelection' },
      ],
    },
    { name: 'Tool changes', start: loaded, actions: [chooseTool('ellipse'), chooseTool('select')] },
    { name: 'a Current style change', start: loaded, actions: [pick({ stroke: '#e03131' })] },
    { name: 'a Marquee', start: loaded, actions: moveBy({ x: 5, y: 5 }, { x: 200, y: 80 }) },
    {
      name: 'opening an edit and typing',
      start: loaded,
      actions: [chooseTool('text'), { type: 'textPress', point: { x: 600, y: 20 } }, { type: 'editText', text: 'typing' }],
    },
  ]

  it.each(noOps)('should record no step for $name', ({ start, actions }) => {
    const before = start()

    expect(run(before, actions).history).toBe(before.history)
  })

  it('should undo the step before a no-op', () => {
    const deleted = run(loaded(), [{ type: 'deleteShapes', ids: new Set(['b']) }])
    const afterNoOps = run(deleted, [...moveBy({ x: 20, y: 20 }, { x: 20, y: 20 }), { type: 'deleteShapes', ids: new Set(['gone']) }])

    expect(editorReducer(afterNoOps, undo).shapes).toEqual([a, b, t])
  })

  it('should leave an empty Selection and the Tool as it is after undoing a draw', () => {
    const drawn = run(loaded(), [...draw('n'), chooseTool('ellipse')])

    const undone = editorReducer(drawn, undo)

    expect(undone.shapes).toEqual([a, b, t])
    expect(undone.selectedIds).toEqual(new Set())
    expect(undone.tool).toBe('ellipse')
  })

  it('should restore deleted shapes in their list slots, select them and switch to Select', () => {
    const deleted = run(loaded(), [{ type: 'deleteShapes', ids: new Set(['a', 't']) }, chooseTool('rectangle')])

    const undone = editorReducer(deleted, undo)

    expect(undone.shapes).toEqual([a, b, t])
    expect(undone.selectedIds).toEqual(new Set(['a', 't']))
    expect(undone.tool).toBe('select')
  })

  it('should select exactly the moved shapes, deselecting the rest', () => {
    const moved = run(loaded(), [...moveBy({ x: 20, y: 20 }, { x: 60, y: 40 }), { type: 'selectAll' }])
    expect(moved.selectedIds.size).toBe(3)

    const undone = editorReducer(moved, undo)

    expect(undone.selectedIds).toEqual(new Set(['a']))
    expect(undone.tool).toBe('select')
  })

  it('should select exactly the restyled shapes and switch to Select', () => {
    const restyled = run(withSelection('a', 'b'), [pick({ fill: '#ffc9c9' }), chooseTool('ellipse')])

    const undone = editorReducer(restyled, undo)

    expect(undone.shapes).toEqual([a, b, t])
    expect(undone.selectedIds).toEqual(new Set(['a', 'b']))
    expect(undone.tool).toBe('select')
  })

  it('should keep the Current style', () => {
    const restyled = run(withSelection('a'), [pick({ stroke: '#e03131' })])

    expect(editorReducer(restyled, undo).currentStyle).toBe(restyled.currentStyle)
  })

  it('should change nothing with nothing to undo, straight after load included', () => {
    const start: EditorState = { ...withSelection('a'), tool: 'rectangle' }

    expect(editorReducer(start, undo)).toBe(start)
  })

  it('should not go past the loaded Drawing', () => {
    const undone = run(loaded(), [{ type: 'deleteShapes', ids: new Set(['a']) }, undo])

    expect(undone.shapes).toEqual([a, b, t])
    expect(editorReducer(undone, undo)).toBe(undone)
  })

  it('should keep the newest HISTORY_DEPTH steps, dropping the oldest first', () => {
    const draws = Array.from({ length: HISTORY_DEPTH + 1 }, (_, i) => draw(`n${i}`, { x: i, y: 0 })).flat()
    const full = run(initialEditorState(), draws)

    const back = run(full, Array.from({ length: HISTORY_DEPTH }, () => undo))

    expect(back.shapes.map((s) => s.id)).toEqual(['n0'])
    expect(editorReducer(back, undo)).toBe(back)
  })

  const refused: { name: string; actions: EditorAction[] }[] = [
    { name: 'mid-draw', actions: [chooseTool('rectangle'), { type: 'drawStart', point: { x: 600, y: 400 }, shift: false }] },
    { name: 'mid-move', actions: [{ type: 'pressAt', point: { x: 20, y: 20 }, shift: false }, { type: 'moveUpdate', point: { x: 40, y: 40 } }] },
    { name: 'mid-Marquee', actions: [{ type: 'pressAt', point: { x: 5, y: 5 }, shift: false }, { type: 'moveUpdate', point: { x: 200, y: 80 } }] },
    { name: 'while a text edit is open and the action carries no commit (the keys)', actions: [chooseTool('text'), { type: 'textPress', point: { x: 600, y: 20 } }, { type: 'editText', text: 'x' }] },
  ]

  it.each(refused)('should refuse undo $name', ({ actions }) => {
    const state = run(loaded(), [{ type: 'deleteShapes', ids: new Set(['b']) }, ...actions])

    expect(editorReducer(state, undo)).toBe(state)
  })

  describe('redo', () => {
    const redo: EditorAction = { type: 'redo' }

    it.each(steps)('should redo $name, restoring the undone Drawing exactly', ({ start, actions }) => {
      const after = run(start(), actions)
      const undone = editorReducer(after, undo)

      const redone = editorReducer(undone, redo)

      expect(redone.shapes).toBe(after.shapes)
      expect(editorReducer(redone, redo)).toBe(redone)
      expect(editorReducer(redone, undo).shapes).toBe(undone.shapes)
    })

    it('should walk several undos then several redos through the same states', () => {
      const s1 = run(loaded(), [{ type: 'deleteShapes', ids: new Set(['a']) }])
      const s2 = run(s1, draw('n'))
      const s3 = run(s2, [{ type: 'deleteShapes', ids: new Set(['b']) }])
      const back = run(s3, [undo, undo, undo])
      expect(back.shapes).toEqual([a, b, t])

      const walked = [redo, redo, redo].reduce<EditorState[]>((states, action) => {
        states.push(editorReducer(states[states.length - 1] ?? back, action))
        return states
      }, [])

      expect(walked.map((s) => s.shapes)).toEqual([s1.shapes, s2.shapes, s3.shapes])
      expect(walked[2].shapes).toBe(s3.shapes)
    })

    it('should select the drawn shape and switch to Select after redoing a draw', () => {
      const undone = run(loaded(), [...draw('n'), undo, chooseTool('ellipse')])
      expect(undone.tool).toBe('ellipse')

      const redone = editorReducer(undone, redo)

      expect(redone.selectedIds).toEqual(new Set(['n']))
      expect(redone.tool).toBe('select')
    })

    it('should leave an empty Selection and the Tool after redoing a delete', () => {
      const undone = run(loaded(), [{ type: 'deleteShapes', ids: new Set(['a']) }, undo, chooseTool('rectangle')])

      const redone = editorReducer(undone, redo)

      expect(redone.shapes).toEqual([b, t])
      expect(redone.selectedIds).toEqual(new Set())
      expect(redone.tool).toBe('rectangle')
    })

    it('should select exactly the moved shapes after redoing a move, deselecting the rest', () => {
      const undone = run(loaded(), [...moveBy({ x: 20, y: 20 }, { x: 60, y: 40 }), undo, { type: 'selectAll' }])

      const redone = editorReducer(undone, redo)

      expect(redone.selectedIds).toEqual(new Set(['a']))
      expect(redone.tool).toBe('select')
    })

    it('should keep the Current style', () => {
      const undone = run(withSelection('a'), [pick({ stroke: '#e03131' }), undo, pick({ fill: '#ffc9c9' })])

      expect(editorReducer(undone, redo).currentStyle).toBe(undone.currentStyle)
    })

    it('should not record redo as a step', () => {
      const undone = run(loaded(), [{ type: 'deleteShapes', ids: new Set(['a']) }, undo])

      const redone = editorReducer(undone, redo)

      expect(redone.history).toEqual({ past: [undone.shapes], future: [] })
    })

    it('should change nothing with nothing to redo', () => {
      const start: EditorState = { ...withSelection('a'), tool: 'rectangle' }
      const afterStep = run(loaded(), [{ type: 'deleteShapes', ids: new Set(['a']) }])

      expect(editorReducer(start, redo)).toBe(start)
      expect(editorReducer(afterStep, redo)).toBe(afterStep)
    })

    it('should be cleared by a new step after an undo', () => {
      const branched = run(loaded(), [{ type: 'deleteShapes', ids: new Set(['a']) }, undo, { type: 'deleteShapes', ids: new Set(['b']) }])

      expect(branched.history.future).toEqual([])
      expect(editorReducer(branched, redo)).toBe(branched)
    })

    it.each(refused)('should refuse redo $name', ({ actions }) => {
      const state = run(loaded(), [{ type: 'deleteShapes', ids: new Set(['b']) }, undo, ...actions])
      expect(state.history.future).toHaveLength(1)

      expect(editorReducer(state, redo)).toBe(state)
    })
  })

  describe('from the toolbar with a text edit open: commit first, in one dispatch', () => {
    const commit = { id: 'nt', measurer: m }
    const toolbarUndo: EditorAction = { type: 'undo', commit }
    const toolbarRedo: EditorAction = { type: 'redo', commit }
    const open = (point: Point, text: string): EditorAction[] => [
      chooseTool('text'),
      { type: 'textPress', point },
      { type: 'editText', text },
    ]
    const deletedB = () => run(loaded(), [{ type: 'deleteShapes', ids: new Set(['b']) }])
    const { fontSize, stroke } = newTextStyle(DEFAULT_CURRENT_STYLE)
    const committedNew = buildText({ x: 600, y: 20 }, 'new', fontSize, stroke, 'nt', m)

    it('should commit new text and undo that commit: the Drawing is as before the edit, and redo restores the text', () => {
      const before = deletedB()
      const editing = run(before, open({ x: 600, y: 20 }, 'new'))

      const undone = editorReducer(editing, toolbarUndo)

      expect(undone.editing).toBeNull()
      expect(undone.shapes).toBe(before.shapes)
      // Nothing touched survives, so the Selection is empty and the Tool stays as the commit left it.
      expect(undone.selectedIds).toEqual(new Set())
      expect(undone.tool).toBe('select')
      expect(undone.history.past).toEqual(before.history.past)

      const redone = editorReducer(undone, { type: 'redo' })

      expect(redone.shapes).toEqual([a, t, committedNew])
      expect(redone.selectedIds).toEqual(new Set(['nt']))
      expect(redone.tool).toBe('select')
      // The delete before the edit is still one undo further back.
      expect(run(redone, [undo, undo]).shapes).toEqual([a, b, t])
    })

    it('should commit an edited text and undo that commit, selecting the restored text', () => {
      const before = loaded()
      const editing = run(before, open(onText, 'changed'))

      const undone = editorReducer(editing, toolbarUndo)

      expect(undone.editing).toBeNull()
      expect(undone.shapes).toBe(before.shapes)
      expect(undone.selectedIds).toEqual(new Set(['t']))
      expect(undone.tool).toBe('select')
      expect(editorReducer(undone, { type: 'redo' }).shapes.find((s) => s.id === 't')).toMatchObject({ text: 'changed' })
    })

    it.each([
      { name: 'unchanged text', point: onText, text: 'hi' },
      { name: 'blank new text', point: { x: 600, y: 20 }, text: '   ' },
    ])('should close a no-op edit ($name) and undo the step before it', ({ point, text }) => {
      const editing = run(deletedB(), open(point, text))

      const undone = editorReducer(editing, toolbarUndo)

      expect(undone.editing).toBeNull()
      expect(undone.shapes).toEqual([a, b, t])
      expect(undone.selectedIds).toEqual(new Set(['b']))
      expect(undone.tool).toBe('select')
      expect(undone.history).toEqual({ past: [], future: [[a, t]] })
    })

    it('should leave the commit on the redo side when it is the only step', () => {
      const before = loaded()
      const editing = run(before, open({ x: 600, y: 20 }, 'new'))
      expect(editing.history.past).toEqual([])

      const undone = editorReducer(editing, toolbarUndo)

      expect(undone.shapes).toBe(before.shapes)
      expect(undone.history.past).toEqual([])
      expect(undone.history.future).toHaveLength(1)
    })

    it('should only close a no-op edit when there is nothing to undo', () => {
      const editing = run(loaded(), open(onText, 'hi'))

      const undone = editorReducer(editing, toolbarUndo)

      expect(undone.editing).toBeNull()
      expect(undone.shapes).toBe(editing.shapes)
      expect(undone.history).toBe(editing.history)
      expect(undone.tool).toBe('select')
    })

    it('should commit first on redo; a commit that changes the Drawing clears redo, so only the commit happens', () => {
      const undone = run(deletedB(), [undo])
      expect(undone.history.future).toHaveLength(1)
      const editing = run(undone, open({ x: 600, y: 20 }, 'new'))

      const redone = editorReducer(editing, toolbarRedo)

      expect(redone.editing).toBeNull()
      expect(redone.shapes).toEqual([a, b, t, committedNew])
      expect(redone.selectedIds).toEqual(new Set(['nt']))
      expect(redone.tool).toBe('select')
      expect(redone.history).toEqual({ past: [undone.shapes], future: [] })
      // The commit is one ordinary step.
      expect(editorReducer(redone, undo).shapes).toBe(undone.shapes)
    })

    it('should commit a no-op edit, then redo the next step', () => {
      const undone = run(deletedB(), [undo])
      const editing = run(undone, open(onText, 'hi'))

      const redone = editorReducer(editing, toolbarRedo)

      expect(redone.editing).toBeNull()
      expect(redone.shapes).toEqual([a, t])
      // The redo touched nothing that survives, so the Tool stays as the commit left it.
      expect(redone.selectedIds).toEqual(new Set())
      expect(redone.tool).toBe('select')
    })

    it('should still refuse mid-gesture, commit included', () => {
      const state = run(deletedB(), [chooseTool('rectangle'), { type: 'drawStart', point: { x: 600, y: 400 }, shift: false }])

      expect(editorReducer(state, toolbarUndo)).toBe(state)
      expect(editorReducer(state, toolbarRedo)).toBe(state)
    })
  })

  describe('a pick or tool choice with a text edit open: the commit is its own step', () => {
    const open = (point: Point, text: string): EditorAction[] => [
      chooseTool('text'),
      { type: 'textPress', point },
      { type: 'editText', text },
    ]
    const pickCommitting = (style: Partial<Style>): EditorAction => ({ type: 'pickStyle', style, id: 'nt', measurer: m })
    const { fontSize, stroke } = newTextStyle(DEFAULT_CURRENT_STYLE)
    const committedNew = buildText({ x: 600, y: 20 }, 'hello', fontSize, stroke, 'nt', m)

    it('should undo only the restyle, then the commit, and redo them back in order (no blur, as in Safari)', () => {
      const before = loaded()
      const picked = run(before, [...open({ x: 600, y: 20 }, 'hello'), pickCommitting({ stroke: '#e03131' })])
      expect(picked.shapes).toEqual([a, b, t, { ...committedNew, stroke: '#e03131' }])

      const once = editorReducer(picked, undo)
      expect(once.shapes).toEqual([a, b, t, committedNew])
      expect(once.selectedIds).toEqual(new Set(['nt']))

      const twice = editorReducer(once, undo)
      expect(twice.shapes).toBe(before.shapes)
      expect(editorReducer(twice, undo)).toBe(twice)

      const redoOnce = editorReducer(twice, { type: 'redo' })
      expect(redoOnce.shapes).toEqual([a, b, t, committedNew])
      expect(editorReducer(redoOnce, { type: 'redo' }).shapes).toEqual(picked.shapes)
    })

    it('should undo only the restyle of an edited text, keeping the new string', () => {
      const picked = run(loaded(), [...open(onText, 'changed'), pickCommitting({ stroke: '#e03131' })])

      const once = editorReducer(picked, undo)

      expect(once.shapes.find((s) => s.id === 't')).toMatchObject({ text: 'changed', stroke: t.stroke })
      expect(editorReducer(once, undo).shapes).toEqual([a, b, t])
    })

    it('should record only the commit when the pick restyles nothing', () => {
      const picked = run(loaded(), [...open({ x: 600, y: 20 }, 'hello'), pickCommitting({ stroke })])

      expect(picked.history.past).toEqual([[a, b, t]])
    })

    it('should record only the restyle when the commit is a no-op', () => {
      const picked = run(loaded(), [...open(onText, 'hi'), pickCommitting({ stroke: '#e03131' })])

      expect(picked.history.past).toEqual([[a, b, t]])
      expect(editorReducer(picked, undo).shapes).toEqual([a, b, t])
    })

    it('should record a tool choice that commits as the commit step alone', () => {
      const chosen = run(loaded(), [...open({ x: 600, y: 20 }, 'hello'), chooseTool('ellipse', 'nt')])

      expect(chosen.shapes).toEqual([a, b, t, committedNew])
      expect(chosen.tool).toBe('ellipse')
      expect(chosen.history.past).toEqual([[a, b, t]])
    })
  })
})

describe('editorReducer paste', () => {
  const a: Shape = { id: 'a', type: 'rectangle', x: 10, y: 10, width: 100, height: 50, ...DEFAULT_STYLE }
  const b: Shape = { id: 'b', type: 'ellipse', x: 300, y: 300, width: 100, height: 50, ...DEFAULT_STYLE }
  const arrow: LineShape = {
    id: 'l', type: 'line', x1: 0, y1: 0, x2: 40, y2: 0, startArrow: true, endArrow: true, stroke: '#e03131', strokeWidth: 4, fontSize: 24,
  }
  const text: TextShape = { id: 't', type: 'text', x: 500, y: 100, text: 'hi', fontSize: 24, width: 61, height: 57, stroke: '#2f9e44' }
  const loaded = () => initialEditorState([a, b])
  const paste = (shapes: Shape[], ids: string[], count = 1): EditorAction => ({
    type: 'paste',
    shapes,
    ids,
    count,
  })

  it('should land at the source plus the offset however far away, unclamped, keeping the layout', () => {
    const far = { ...b, x: -5000, y: 9000 }

    const next = editorReducer(loaded(), paste([a, far], ['p1', 'p2']))
    expect(next.shapes.slice(2)).toEqual([
      { ...a, id: 'p1', x: 26, y: 26 },
      { ...far, id: 'p2', x: -4984, y: 9016 },
    ])
  })

  it.each([
    { name: 'fewer ids than shapes', ids: ['p1'] },
    { name: 'more ids than shapes', ids: ['p1', 'p2', 'p3'] },
  ])('should change nothing when the action carries $name', ({ ids }) => {
    const start = loaded()

    expect(editorReducer(start, paste([a, b], ids))).toBe(start)
  })

  it('should append the copies on top, in copied order, offset count × 16 px, with the given ids', () => {
    const next = editorReducer(loaded(), paste([arrow, text], ['p1', 'p2'], 2))

    expect(next.shapes).toEqual([
      a,
      b,
      { ...arrow, id: 'p1', x1: 32, y1: 32, x2: 72, y2: 32 },
      { ...text, id: 'p2', x: 532, y: 132 },
    ])
  })

  it.each([
    { count: 1, want: 16 },
    { count: 2, want: 32 },
    { count: 3, want: 48 },
  ])('should place paste number $count at +$want px', ({ count, want }) => {
    const next = editorReducer(loaded(), paste([a], ['p'], count))

    expect(next.shapes[2]).toMatchObject({ x: a.x + want, y: (a as { y: number }).y + want })
  })

  it.each<{ tool: Tool }>([{ tool: 'select' }, { tool: 'rectangle' }, { tool: 'arrow' }, { tool: 'text' }])(
    'should select the pasted shapes and switch from $tool to Select',
    ({ tool }) => {
      const start: EditorState = { ...run(loaded(), [chooseTool(tool)]), selectedIds: tool === 'select' ? new Set(['a']) : new Set() }

      const next = editorReducer(start, paste([a, b], ['p1', 'p2']))

      expect(next.selectedIds).toEqual(new Set(['p1', 'p2']))
      expect(next.tool).toBe('select')
    },
  )

  it('should change nothing with nothing to paste', () => {
    const start = loaded()

    expect(editorReducer(start, paste([], []))).toBe(start)
  })

  const refused: { name: string; actions: EditorAction[] }[] = [
    { name: 'mid-draw', actions: [chooseTool('rectangle'), { type: 'drawStart', point: { x: 600, y: 400 }, shift: false }] },
    { name: 'mid-move', actions: [{ type: 'pressAt', point: { x: 20, y: 20 }, shift: false }] },
    { name: 'mid-Marquee', actions: [{ type: 'pressAt', point: { x: 700, y: 500 }, shift: false }, { type: 'moveUpdate', point: { x: 750, y: 550 } }] },
    { name: 'with a text edit open', actions: [chooseTool('text'), { type: 'textPress', point: { x: 700, y: 20 } }] },
  ]

  it.each(refused)('should change nothing $name', ({ actions }) => {
    const start = run(loaded(), actions)

    expect(editorReducer(start, paste([a], ['p']))).toBe(start)
  })

  it('should be one undo step that removes the whole group, and one redo that brings it back', () => {
    const start = loaded()
    const pasted = editorReducer(start, paste([a, b], ['p1', 'p2']))
    expect(pasted.history.past).toEqual([start.shapes])

    const undone = editorReducer(pasted, { type: 'undo' })
    expect(undone.shapes).toBe(start.shapes)

    const redone = editorReducer(undone, { type: 'redo' })
    expect(redone.shapes).toBe(pasted.shapes)
    expect(redone.selectedIds).toEqual(new Set(['p1', 'p2']))
  })
})

describe('editorReducer duplicate', () => {
  const a: Shape = { id: 'a', type: 'rectangle', x: 10, y: 10, width: 100, height: 50, ...DEFAULT_STYLE }
  const b: Shape = { id: 'b', type: 'ellipse', x: 300, y: 300, width: 100, height: 50, ...DEFAULT_STYLE }
  const arrow: LineShape = {
    id: 'l', type: 'line', x1: 0, y1: 0, x2: 40, y2: 0, startArrow: true, endArrow: true, stroke: '#e03131', strokeWidth: 4, fontSize: 24,
  }
  const text: TextShape = { id: 't', type: 'text', x: 500, y: 100, text: 'hi', fontSize: 24, width: 61, height: 57, stroke: '#2f9e44' }
  const selecting = (shapes: Shape[], ids: string[]): EditorState => ({ ...initialEditorState(shapes), selectedIds: new Set(ids) })
  const duplicate = (ids: string[]): EditorAction => ({ type: 'duplicate', ids })

  it('should append copies of the selected shapes in list order, one step out, with the given ids, everything else kept', () => {
    // Selected out of list order: the copies still follow the list.
    const next = editorReducer(selecting([a, arrow, b, text], ['t', 'l']), duplicate(['d1', 'd2']))

    expect(next.shapes).toEqual([
      a,
      arrow,
      b,
      text,
      { ...arrow, id: 'd1', x1: 16, y1: 16, x2: 56, y2: 16 },
      { ...text, id: 'd2', x: 516, y: 116 },
    ])
  })

  it('should fan out by one step each, since each result becomes the Selection', () => {
    const once = editorReducer(selecting([a], ['a']), duplicate(['d1']))
    const twice = editorReducer(once, duplicate(['d2']))
    const thrice = editorReducer(twice, duplicate(['d3']))

    expect(thrice.shapes.map((s) => (s as { x: number }).x)).toEqual([10, 26, 42, 58])
    expect(thrice.selectedIds).toEqual(new Set(['d3']))
  })

  it.each<{ tool: Tool }>([{ tool: 'select' }, { tool: 'rectangle' }])(
    'should select the duplicates and leave the Tool Select from $tool',
    ({ tool }) => {
      const start: EditorState = { ...run(initialEditorState([a, b]), [chooseTool(tool)]), selectedIds: new Set(['a', 'b']) }

      const next = editorReducer(start, duplicate(['d1', 'd2']))

      expect(next.selectedIds).toEqual(new Set(['d1', 'd2']))
      expect(next.tool).toBe('select')
    },
  )

  it('should land one step from where the shapes are however far away, unclamped, keeping the layout', () => {
    const far = { ...b, x: -5000, y: 9000 }

    const group = editorReducer(selecting([a, far], ['a', 'b']), duplicate(['d1', 'd2']))
    expect(group.shapes.slice(2)).toEqual([
      { ...a, id: 'd1', x: 26, y: 26 },
      { ...far, id: 'd2', x: -4984, y: 9016 },
    ])
  })

  it('should skip stale ids, copying only the shapes that exist', () => {
    const next = editorReducer(selecting([a, b], ['gone', 'b']), duplicate(['d']))

    expect(next.shapes).toEqual([a, b, { ...b, id: 'd', x: 316, y: 316 }])
    expect(next.selectedIds).toEqual(new Set(['d']))
  })

  it.each([
    { name: 'an empty Selection', ids: [] as string[] },
    { name: 'an all-stale Selection', ids: ['gone', 'also-gone'] },
  ])('should change nothing with $name', ({ ids }) => {
    const start = selecting([a, b], ids)

    expect(editorReducer(start, duplicate([]))).toBe(start)
  })

  it('should change nothing when the ids do not match the shapes to copy', () => {
    const start = selecting([a, b], ['a', 'b'])

    expect(editorReducer(start, duplicate(['d1']))).toBe(start)
  })

  const refused: { name: string; actions: EditorAction[] }[] = [
    { name: 'mid-draw', actions: [chooseTool('rectangle'), { type: 'drawStart', point: { x: 600, y: 400 }, shift: false }] },
    { name: 'mid-move', actions: [{ type: 'pressAt', point: { x: 20, y: 20 }, shift: false }] },
    { name: 'mid-Marquee', actions: [{ type: 'pressAt', point: { x: 700, y: 500 }, shift: false }, { type: 'moveUpdate', point: { x: 750, y: 550 } }] },
    { name: 'with a text edit open', actions: [chooseTool('text'), { type: 'textPress', point: { x: 700, y: 20 } }] },
  ]

  it.each(refused)('should change nothing $name', ({ actions }) => {
    const start = run(selecting([a, b], ['a']), actions)

    expect(editorReducer(start, duplicate(['d']))).toBe(start)
  })

  it('should be one undo step that removes every duplicate, and one redo that brings them back', () => {
    const start = selecting([a, b], ['a', 'b'])
    const duplicated = editorReducer(start, duplicate(['d1', 'd2']))
    expect(duplicated.history.past).toEqual([start.shapes])

    const undone = editorReducer(duplicated, { type: 'undo' })
    expect(undone.shapes).toBe(start.shapes)

    const redone = editorReducer(undone, { type: 'redo' })
    expect(redone.shapes).toBe(duplicated.shapes)
  })
})

describe('editorReducer resizing and dragging line ends', () => {
  const box: Shape = { id: 'b', type: 'rectangle', x: 100, y: 100, width: 100, height: 60, ...DEFAULT_STYLE, label: 'name' }
  const below: Shape = { id: 'u', type: 'rectangle', x: 190, y: 150, width: 100, height: 100, ...DEFAULT_STYLE }
  const line: LineShape = { id: 'l', type: 'line', x1: 100, y1: 300, x2: 300, y2: 300, startArrow: false, endArrow: true, ...DEFAULT_STYLE }
  const words: TextShape = { id: 't', type: 'text', x: 400, y: 400, text: 'hi', fontSize: 16, width: 16, height: 20, stroke: '#ffffff' }
  const corner = { x: 204, y: 164 }

  function selected(ids: string[], shapes: Shape[] = [below, box, line, words]): EditorState {
    return { ...initialEditorState(shapes), selectedIds: new Set(ids) }
  }
  const press = (point: Point, shift = false): EditorAction => ({ type: 'pressAt', point, shift })
  const moveTo = (point: Point, shift = false): EditorAction => ({ type: 'moveUpdate', point, shift })
  const release = (point: Point, shift = false): EditorAction => ({ type: 'moveEnd', point, shift })

  it('should grab a lone selected box’s handle, even over another shape, without moving or reselecting it', () => {
    const start = selected(['b'])

    const grabbed = editorReducer(start, press(corner))

    expect(grabbed.resize).toMatchObject({ id: 'b', handle: 'se' })
    expect(grabbed.move).toBeNull()
    expect(grabbed.selectedIds).toBe(start.selectedIds)
    expect(grabbed.shapes).toBe(start.shapes)
    expect(gestureInProgress(grabbed)).toBe(true)
  })

  it('should grab a handle within 6 screen px at the view zoom, and not beyond', () => {
    // 50 drawing px off the corner is 5 screen px at 10%; 2 is 8 at 400%.
    const far = editorReducer(selected(['b']), { type: 'pressAt', point: { x: 254, y: 164 }, shift: false, zoom: 0.1 })
    const close = editorReducer(selected(['b']), { type: 'pressAt', point: { x: 206, y: 164 }, shift: false, zoom: 4 })

    expect(far.resize).toMatchObject({ id: 'b', handle: 'se' })
    expect(close.resize).toBeNull()
  })

  it('should show the resize live, keep it out of the Drawing, and commit it once at release, still selected', () => {
    const grabbed = editorReducer(selected(['b']), press(corner))

    const dragging = editorReducer(grabbed, moveTo({ x: 184, y: 144 }))
    expect(dragging.shapes).toBe(grabbed.shapes)
    expect(sceneShapes(dragging)[1]).toEqual({ ...box, width: 80, height: 40 })

    const done = editorReducer(dragging, release({ x: 164, y: 134 }))
    expect(done.resize).toBeNull()
    expect(done.shapes).toEqual([below, { ...box, width: 60, height: 30 }, line, words])
    expect(done.selectedIds).toEqual(new Set(['b']))
    expect(done.tool).toBe('select')

    const undone = editorReducer(done, { type: 'undo' })
    expect(undone.shapes).toBe(grabbed.shapes)
  })

  it('should square a corner with Shift at release', () => {
    const done = run(selected(['b']), [press(corner), moveTo({ x: 224, y: 164 }), release({ x: 224, y: 164 }, true)])

    expect(done.shapes[1]).toMatchObject({ x: 100, y: 100, width: 120, height: 120 })
  })

  it('should save nothing for a release where it was pressed, and put it back on cancel', () => {
    const start = selected(['b'])
    const still = run(start, [press(corner), release(corner)])
    expect(still.shapes).toBe(start.shapes)
    expect(still.history).toBe(start.history)

    const cancelled = run(start, [press(corner), moveTo({ x: 300, y: 300 }), { type: 'moveCancel' }])
    expect(cancelled.resize).toBeNull()
    expect(cancelled.shapes).toBe(start.shapes)
    expect(sceneShapes(cancelled)).toBe(start.shapes)
  })

  it('should offer no handle with several selected or a text selected: the press moves as before', () => {
    const several = editorReducer(selected(['b', 'u']), press(corner))
    expect(several.resize).toBeNull()
    expect(several.move).not.toBeNull()

    const text = editorReducer(selected(['t']), press({ x: 400, y: 400 }))
    expect(text.resize).toBeNull()
  })

  it('should drag a lone selected line’s end, the other fixed, and commit once', () => {
    const done = run(selected(['l']), [press({ x: 300, y: 300 }), moveTo({ x: 320, y: 260 }), release({ x: 330, y: 250 })])

    expect(done.shapes[2]).toEqual({ ...line, x2: 330, y2: 250 })
    expect(done.selectedIds).toEqual(new Set(['l']))
  })

  it('should snap a line end to 45° with Shift at release', () => {
    const done = run(selected(['l']), [press({ x: 300, y: 300 }), release({ x: 300, y: 290 }, true)])

    expect((done.shapes[2] as LineShape).y2).toBe(300)
  })

  it('should revert a release leaving the line under 4 px long', () => {
    const start = selected(['l'])

    const done = run(start, [press({ x: 300, y: 300 }), moveTo({ x: 102, y: 300 }), release({ x: 102, y: 300 })])

    expect(done.shapes).toBe(start.shapes)
    expect(done.resize).toBeNull()
  })

  it('should open the selected shape’s Label editor on a double-click of its handle, not the shape under it', () => {
    const clicked = run(selected(['b']), [press(corner), release(corner), press(corner), release(corner)])

    const open = editorReducer(clicked, { type: 'doubleClickAt', point: corner })

    expect(open.labelEdit).toEqual({ id: 'b', text: 'name' })
  })

  it('should refuse undo, delete and double-click mid-resize', () => {
    const grabbed = run(selected(['b']), [press(corner), moveTo({ x: 300, y: 300 })])

    expect(editorReducer(grabbed, { type: 'undo' })).toBe(grabbed)
    expect(editorReducer(grabbed, { type: 'deleteShapes', ids: new Set(['b']) })).toBe(grabbed)
    expect(editorReducer(grabbed, { type: 'doubleClickAt', point: corner })).toBe(grabbed)
  })

  describe('bending a line by its middle handle', () => {
    const middle = { x: 200, y: 300 }

    it('should bend live, commit once at release, and undo straight and redo bent in one step each', () => {
      const grabbed = editorReducer(selected(['l']), press(middle))
      expect(grabbed.resize).toMatchObject({ id: 'l', handle: 'bend' })

      const dragging = editorReducer(grabbed, moveTo({ x: 230, y: 340 }))
      expect(dragging.shapes).toBe(grabbed.shapes)
      expect(sceneShapes(dragging)[2]).toEqual({ ...line, bend: 40 })

      const done = editorReducer(dragging, release({ x: 180, y: 350 }))
      expect(done.shapes[2]).toEqual({ ...line, bend: 50 })
      expect(done.history.past).toEqual([grabbed.shapes])
      expect(done.selectedIds).toEqual(new Set(['l']))

      const undone = editorReducer(done, { type: 'undo' })
      expect(undone.shapes[2]).toBe(line)
      expect(editorReducer(undone, { type: 'redo' }).shapes[2]).toEqual({ ...line, bend: 50 })
    })

    it('should snap straight within 6 screen px at the view zoom, a straight line left with no step', () => {
      const start = selected(['l'])
      const atZoom = (zoom: number, y: number) =>
        run(start, [
          { type: 'pressAt', point: middle, shift: false, zoom },
          { type: 'moveUpdate', point: { x: 200, y }, zoom },
          { type: 'moveEnd', point: { x: 200, y }, shift: false, zoom },
        ])

      // 10 drawing px is 5 screen px at 50%: straight, nothing saved.
      const snapped = atZoom(0.5, 310)
      expect(snapped.shapes).toBe(start.shapes)
      expect(snapped.history).toBe(start.history)
      // At 100% it is 10 screen px: bent.
      expect(atZoom(1, 310).shapes[2]).toEqual({ ...line, bend: 10 })
    })

    it('should change nothing for a press without movement, and open the Label editor on a double-click', () => {
      const start = selected(['l'], [below, box, { ...line, label: 'go' }, words])

      const clicked = run(start, [press(middle), release(middle), press(middle), release(middle)])
      expect(clicked.shapes).toBe(start.shapes)
      expect(clicked.history).toBe(start.history)

      expect(editorReducer(clicked, { type: 'doubleClickAt', point: middle }).labelEdit).toEqual({ id: 'l', text: 'go' })
    })
  })
})

describe.each(['line', 'arrow'] as const)('editorReducer: a drawn %s’s ends snap to box centres (FS-KP5R3 R171)', (tool) => {
  // Centres (50, 50) and (350, 50); the square spans x 0 to 100, the oval (radius 50) x 300 to 400.
  const square: BoxShape = { id: 'sq', type: 'rectangle', x: 0, y: 0, width: 100, height: 100, ...DEFAULT_STYLE }
  const oval: BoxShape = { id: 'ov', type: 'ellipse', x: 300, y: 0, width: 100, height: 100, ...DEFAULT_STYLE }
  const boxes = () => run(initialEditorState([square, oval]), [chooseTool(tool)])
  const arrows = { startArrow: false, endArrow: tool === 'arrow' }
  const drawn = (state: EditorState) => state.shapes[2] as LineShape

  it('should bind a press 20 screen px from one centre and a release 10 from another, stored on both centres', () => {
    const next = run(boxes(), [
      { type: 'drawStart', point: { x: 70, y: 50 }, shift: false, zoom: 1 },
      { type: 'drawMove', point: { x: 200, y: 50 }, shift: false, zoom: 1 },
      { type: 'drawEnd', point: { x: 350, y: 60 }, shift: false, id: 'new', zoom: 1 },
    ])

    expect(drawn(next)).toEqual({
      id: 'new', type: 'line', x1: 50, y1: 50, x2: 350, y2: 50, ...arrows, startBind: 'sq', endBind: 'ov',
      stroke: DEFAULT_STYLE.stroke, strokeWidth: 1, fontSize: 16,
    })
  })

  it('should keep the reach 24 screen px past the outline at any zoom: 12 drawing px at 200%', () => {
    // The square's right edge is x = 100: 12 drawing px past it is x = 112.
    const near = run(boxes(), [
      { type: 'drawStart', point: { x: 112, y: 50 }, shift: false, zoom: 2 },
      { type: 'drawEnd', point: { x: 200, y: 50 }, shift: false, id: 'new', zoom: 2 },
    ])
    const far = run(boxes(), [
      { type: 'drawStart', point: { x: 113, y: 50 }, shift: false, zoom: 2 },
      { type: 'drawEnd', point: { x: 200, y: 50 }, shift: false, id: 'new', zoom: 2 },
    ])

    expect(drawn(near)).toMatchObject({ x1: 50, y1: 50, startBind: 'sq' })
    expect(drawn(far)).toMatchObject({ x1: 113, y1: 50 })
    expect('startBind' in drawn(far)).toBe(false)
  })

  it('should bind an end 24 screen px outside an outline', () => {
    const next = run(boxes(), [
      { type: 'drawStart', point: { x: 124, y: 50 }, shift: false, zoom: 1 },
      { type: 'drawEnd', point: { x: 276, y: 50 }, shift: false, id: 'new', zoom: 1 },
    ])

    expect(drawn(next)).toMatchObject({ x1: 50, y1: 50, x2: 350, y2: 50, startBind: 'sq', endBind: 'ov' })
  })

  it('should leave an end 25 or 30 screen px outside every outline free where it was', () => {
    const next = run(boxes(), [
      { type: 'drawStart', point: { x: 125, y: 50 }, shift: false, zoom: 1 },
      { type: 'drawEnd', point: { x: 270, y: 50 }, shift: false, id: 'new', zoom: 1 },
    ])

    expect(drawn(next)).toMatchObject({ x1: 125, y1: 50, x2: 270, y2: 50 })
    expect('startBind' in drawn(next) || 'endBind' in drawn(next)).toBe(false)
  })

  it('should never bind the end to the start’s box, measuring the minimum on the final ends', () => {
    // The start binds to the square's centre; the release, 2 px from it, can't bind there too.
    const tooShort = run(boxes(), [
      { type: 'drawStart', point: { x: 52, y: 50 }, shift: false, zoom: 1 },
      { type: 'drawEnd', point: { x: 52, y: 50 }, shift: false, id: 'new', zoom: 1 },
    ])
    const kept = run(boxes(), [
      { type: 'drawStart', point: { x: 70, y: 50 }, shift: false, zoom: 1 },
      { type: 'drawEnd', point: { x: 71, y: 50 }, shift: false, id: 'new', zoom: 1 },
    ])

    expect(tooShort.shapes).toHaveLength(2)
    expect(drawn(kept)).toMatchObject({ x1: 50, y1: 50, x2: 71, y2: 50, startBind: 'sq' })
    expect('endBind' in drawn(kept)).toBe(false)
  })

  it('should apply Shift’s 45° before the snap, the bound end then on the centre', () => {
    // Raw, (300, 140) is 103 px from the oval's centre, 29 outside its outline; snapped to 0° from
    // (50, 50) it is (315.7, 50), over the oval.
    const shifted = run(boxes(), [
      { type: 'drawStart', point: { x: 50, y: 50 }, shift: true, zoom: 1 },
      { type: 'drawEnd', point: { x: 300, y: 140 }, shift: true, id: 'new', zoom: 1 },
    ])
    const raw = run(boxes(), [
      { type: 'drawStart', point: { x: 50, y: 50 }, shift: false, zoom: 1 },
      { type: 'drawEnd', point: { x: 300, y: 140 }, shift: false, id: 'new', zoom: 1 },
    ])

    expect(drawn(shifted)).toMatchObject({ x1: 50, y1: 50, x2: 350, y2: 50, startBind: 'sq', endBind: 'ov' })
    expect(drawn(raw)).toMatchObject({ x1: 50, y1: 50, x2: 300, y2: 140, startBind: 'sq' })
    expect('endBind' in drawn(raw)).toBe(false)
  })

  it('should snap the preview live and show the target, re-found when Shift toggles, gone out of reach, at release and cancel', () => {
    const pressed = run(boxes(), [{ type: 'drawStart', point: { x: 60, y: 50 }, shift: false, zoom: 1 }])
    // The start's own box is never the end's target, so a press shows no outline.
    expect(snapTarget(pressed.draft, pressed.shapes)).toBeNull()

    const snapping = editorReducer(pressed, { type: 'drawMove', point: { x: 340, y: 60 }, shift: false, zoom: 1 })
    expect(draftPreview(snapping.draft)).toEqual({ type: 'line', x1: 50, y1: 50, x2: 350, y2: 50, ...arrows, startBind: 'sq', endBind: 'ov' })
    expect(snapTarget(snapping.draft, snapping.shapes)).toBe(oval)

    // (300, 140) is 29 px outside the oval's outline; Shift's 0° from (50, 50) puts it over the oval.
    const raw = run(pressed, [
      { type: 'drawMove', point: { x: 300, y: 140 }, shift: false, zoom: 1 },
    ])
    expect(snapTarget(raw.draft, raw.shapes)).toBeNull()
    const shifted = editorReducer(raw, { type: 'setShift', shift: true, zoom: 1 })
    expect(snapTarget(shifted.draft, shifted.shapes)).toBe(oval)
    const unshifted = editorReducer(shifted, { type: 'setShift', shift: false, zoom: 1 })
    expect(draftPreview(unshifted.draft)).toEqual({ type: 'line', x1: 50, y1: 50, x2: 300, y2: 140, ...arrows, startBind: 'sq' })

    const left = editorReducer(snapping, { type: 'drawMove', point: { x: 200, y: 200 }, shift: false, zoom: 1 })
    expect(snapTarget(left.draft, left.shapes)).toBeNull()
    expect(snapTarget(editorReducer(snapping, { type: 'drawLost', id: 'x' }).draft, snapping.shapes)).toBeNull()
    const released = editorReducer(snapping, { type: 'drawEnd', point: { x: 340, y: 60 }, shift: false, id: 'new', zoom: 1 })
    expect(snapTarget(released.draft, released.shapes)).toBeNull()
  })

  it('should never snap a box being drawn', () => {
    const next = run(initialEditorState([square]), [
      chooseTool('rectangle'),
      { type: 'drawStart', point: { x: 52, y: 50 }, shift: false, zoom: 1 },
      { type: 'drawEnd', point: { x: 152, y: 150 }, shift: false, id: 'new', zoom: 1 },
    ])

    expect(next.shapes[1]).toMatchObject({ x: 52, y: 50, width: 100, height: 100 })
  })
})

describe('editorReducer: dragging a line’s end binds, rebinds or frees it (FS-KP5R3 R172)', () => {
  // Centres (50, 50), (50, 350) and (350, 350). The line's end is bound to the square, painted where
  // it leaves the square's outline grown by half its stroke: x = 100.5.
  const square: BoxShape = { id: 'sq', type: 'rectangle', x: 0, y: 0, width: 100, height: 100, ...DEFAULT_STYLE }
  const oval: BoxShape = { id: 'ov', type: 'ellipse', x: 0, y: 300, width: 100, height: 100, ...DEFAULT_STYLE }
  const line: LineShape = { id: 'l', type: 'line', x1: 300, y1: 50, x2: 50, y2: 50, startArrow: false, endArrow: true, endBind: 'sq', ...DEFAULT_STYLE }
  const painted = { x: 100.5, y: 50 }
  const start = (shapes: Shape[] = [square, oval, line]): EditorState => ({ ...initialEditorState(shapes), selectedIds: new Set(['l']) })
  const press = (point: Point): EditorAction => ({ type: 'pressAt', point, shift: false, zoom: 1 })
  const moveTo = (point: Point): EditorAction => ({ type: 'moveUpdate', point, shift: false, zoom: 1 })
  const release = (point: Point): EditorAction => ({ type: 'moveEnd', point, shift: false, zoom: 1 })
  const dragged = (state: EditorState) => state.shapes.find((s) => s.id === 'l') as LineShape

  it('should free a bound end dropped beyond reach, where its painted end moved to', () => {
    const done = run(start(), [press(painted), release({ x: 100.5, y: 150 })])

    expect(dragged(done).x2).toBeCloseTo(100.5, 6)
    expect(dragged(done).y2).toBeCloseTo(150, 6)
    expect('endBind' in dragged(done)).toBe(false)
  })

  it('should show the end on a target’s centre and its outline while in reach, gone out of reach, at release and cancel', () => {
    const pressed = run(start(), [press(painted)])
    // A press alone snaps nothing, though the end is bound.
    expect(snapTarget(pressed.draft, pressed.shapes, pressed.resize)).toBeNull()

    const snapping = editorReducer(pressed, moveTo({ x: 60, y: 340 }))
    expect(sceneShapes(snapping)[2]).toMatchObject({ x2: 50, y2: 350, endBind: 'ov' })
    expect(snapTarget(snapping.draft, snapping.shapes, snapping.resize)).toBe(oval)

    const left = editorReducer(snapping, moveTo({ x: 200, y: 200 }))
    expect(snapTarget(left.draft, left.shapes, left.resize)).toBeNull()
    const cancelled = editorReducer(snapping, { type: 'moveCancel' })
    expect(snapTarget(cancelled.draft, cancelled.shapes, cancelled.resize)).toBeNull()
    expect(sceneShapes(cancelled)).toBe(cancelled.shapes)
    const released = editorReducer(snapping, release({ x: 60, y: 340 }))
    expect(snapTarget(released.draft, released.shapes, released.resize)).toBeNull()
    expect(dragged(released)).toMatchObject({ x2: 50, y2: 350, endBind: 'ov' })
  })

  it('should rebind in one undo step, and add no step for a click on the handle', () => {
    const before = start()
    const clicked = run(before, [press(painted), release(painted)])
    expect(clicked.shapes).toBe(before.shapes)
    expect(clicked.history).toBe(before.history)

    const rebound = run(before, [press(painted), moveTo({ x: 120, y: 200 }), release({ x: 60, y: 340 })])
    expect(dragged(rebound)).toMatchObject({ x2: 50, y2: 350, endBind: 'ov' })
    expect(editorReducer(rebound, { type: 'undo' }).shapes).toBe(before.shapes)
  })

  it('should keep the reach 24 screen px past the outline at 200%: an end dropped 30 screen px outside every outline comes free', () => {
    // The oval's top is y = 300. At zoom 2, 24 screen px above it is y = 288 and 30 is y = 285; at
    // 100% y = 285 is 15 px above it, in reach.
    const at = (zoom: number) => (type: 'pressAt' | 'moveEnd', point: Point): EditorAction => ({ type, point, shift: false, zoom })

    const near = run(start(), [at(2)('pressAt', painted), at(2)('moveEnd', { x: 50, y: 288 })])
    const done = run(start(), [at(2)('pressAt', painted), at(2)('moveEnd', { x: 50, y: 285 })])
    const at100 = run(start(), [at(1)('pressAt', painted), at(1)('moveEnd', { x: 50, y: 285 })])

    expect(dragged(near)).toMatchObject({ x2: 50, y2: 350, endBind: 'ov' })
    expect(dragged(done).x2).toBeCloseTo(50, 6)
    expect(dragged(done).y2).toBeCloseTo(285, 6)
    expect('endBind' in dragged(done)).toBe(false)
    expect(dragged(at100)).toMatchObject({ x2: 50, y2: 350, endBind: 'ov' })
  })
})

describe('editorReducer: bound ends follow box edits and come loose (FS-KP5R3 R176–R178, R180)', () => {
  // Centres (50, 50) and (350, 50); the line runs between them, bound at both ends, painted from
  // x = 100.5 to x = 299.5 (each box's outline grown by half its stroke).
  const square: BoxShape = { id: 'sq', type: 'rectangle', x: 0, y: 0, width: 100, height: 100, ...DEFAULT_STYLE }
  const oval: BoxShape = { id: 'ov', type: 'ellipse', x: 300, y: 0, width: 100, height: 100, ...DEFAULT_STYLE }
  const line: LineShape = {
    id: 'l', type: 'line', x1: 50, y1: 50, x2: 350, y2: 50, startArrow: false, endArrow: true, startBind: 'sq', endBind: 'ov', ...DEFAULT_STYLE,
  }
  const start = (ids: string[], shapes: Shape[] = [square, oval, line]): EditorState => ({ ...initialEditorState(shapes), selectedIds: new Set(ids) })
  const press = (point: Point): EditorAction => ({ type: 'pressAt', point, shift: false, zoom: 1 })
  const moveTo = (point: Point): EditorAction => ({ type: 'moveUpdate', point, shift: false, zoom: 1 })
  const release = (point: Point): EditorAction => ({ type: 'moveEnd', point, shift: false, zoom: 1 })
  const lineIn = (shapes: readonly Shape[]) => shapes.find((s) => s.id === 'l') as LineShape

  it('should move a bound end with its box live, the line unselected, and commit box and line as one undo step', () => {
    const before = start(['sq'])

    const dragging = run(before, [press({ x: 20, y: 20 }), moveTo({ x: 70, y: 20 })])
    expect(lineIn(sceneShapes(dragging))).toEqual({ ...line, x1: 100 })

    const done = editorReducer(dragging, release({ x: 70, y: 20 }))
    expect(lineIn(done.shapes)).toEqual({ ...line, x1: 100 })
    expect(done.shapes[0]).toMatchObject({ x: 50 })
    expect(editorReducer(done, { type: 'undo' }).shapes).toBe(before.shapes)
  })

  it('should re-aim a bound end at a resized box’s new centre, live and in one undo step', () => {
    const before = start(['sq'])
    const east = shapeHandles(square, []).find((h) => h.handle === 'e')!

    const dragging = run(before, [press(east), moveTo({ x: east.x + 100, y: east.y })])
    expect(lineIn(sceneShapes(dragging))).toEqual({ ...line, x1: 100 })

    const done = editorReducer(dragging, release({ x: east.x + 100, y: east.y }))
    expect(lineIn(done.shapes)).toEqual({ ...line, x1: 100 })
    expect(editorReducer(done, { type: 'undo' }).shapes).toBe(before.shapes)
  })

  it('should keep a bent line’s bend as it follows its box', () => {
    const bent = { ...line, bend: 40 }

    const done = run(start(['sq'], [square, oval, bent]), [press({ x: 20, y: 20 }), release({ x: 20, y: 60 })])

    expect(lineIn(done.shapes)).toEqual({ ...bent, y1: 90 })
  })

  /** `actual` equals `want`, its ends to within float error. */
  function expectLine(actual: LineShape, want: LineShape) {
    const ends = ({ x1, y1, x2, y2 }: LineShape) => [x1, y1, x2, y2]
    const rest = (shape: LineShape) => ({ ...shape, x1: 0, y1: 0, x2: 0, y2: 0 })
    expect(rest(actual)).toEqual(rest(want))
    ends(actual).forEach((value, i) => expect(value).toBeCloseTo(ends(want)[i], 6))
  }
  const freed = (fields: Partial<LineShape>, binds: Partial<LineShape> = {}): LineShape => {
    const next: LineShape = { ...line, ...fields, ...binds }
    if (!('startBind' in binds)) delete next.startBind
    if (!('endBind' in binds)) delete next.endBind
    return next
  }
  // On the line, off its middle, where a lone selected line's bend handle sits.
  const onLine = { x: 150, y: 50 }

  it('should free both ends of a line moved alone at their painted places, live, and move them with it', () => {
    const before = start(['l'])
    const want = freed({ x1: 100.5, y1: 100, x2: 299.5, y2: 100 })

    const dragging = run(before, [press(onLine), moveTo({ x: 150, y: 100 })])
    expectLine(lineIn(sceneShapes(dragging)), want)

    const done = editorReducer(dragging, release({ x: 150, y: 100 }))
    expectLine(lineIn(done.shapes), want)
    expect(editorReducer(done, { type: 'undo' }).shapes).toBe(before.shapes)
  })

  it('should keep both binds when the line moves with both its boxes, and only the moved box’s with one', () => {
    const both = run(start(['sq', 'ov', 'l']), [press(onLine), release({ x: 150, y: 100 })])
    expect(lineIn(both.shapes)).toEqual({ ...line, y1: 100, y2: 100 })

    const one = run(start(['sq', 'l']), [press(onLine), release({ x: 150, y: 100 })])
    expectLine(lineIn(one.shapes), freed({ y1: 100, x2: 299.5, y2: 100 }, { startBind: 'sq' }))
  })

  it('should keep a bent line’s bend when it comes loose, its ends on the boxes’ outlines where they were painted', () => {
    const bent = { ...line, bend: 20 }
    const grab = curvePoint(bent, 0.3)

    const done = run(start(['l'], [square, oval, bent]), [press(grab), release({ x: grab.x, y: grab.y + 1 })])
    const moved = lineIn(done.shapes)

    expect(moved).toMatchObject({ bend: 20 })
    expect('startBind' in moved || 'endBind' in moved).toBe(false)
    // Moved down 1: the square's grown right side, and the oval's grown outline (radius 50.5).
    expect(moved.x1).toBeCloseTo(100.5, 6)
    expect(Math.hypot(moved.x2 - 350, moved.y2 - 51)).toBeCloseTo(50.5, 6)
    // Off the straight line's y = 50 (+ 1): the curve left the boxes above or below it.
    expect(Math.abs(moved.y1 - 51)).toBeGreaterThan(1)
  })

  it('should show a bound bent line as stored once the pointer comes back to the press, as release commits', () => {
    const bent = { ...line, bend: 20 }
    const grab = curvePoint(bent, 0.3)

    const back = run(start(['l'], [square, oval, bent]), [press(grab), moveTo({ x: grab.x, y: grab.y + 30 }), moveTo(grab)])

    expect(sceneShapes(back)).toBe(back.shapes)
    expect(editorReducer(back, release(grab)).shapes).toBe(back.shapes)
  })

 it('should keep both binds when the bend handle of a bound line is dragged', () => {
    // A lone selected line's bend handle sits at its stored curve's middle, (200, 50).
    const done = run(start(['l']), [press({ x: 200, y: 50 }), moveTo({ x: 200, y: 90 }), release({ x: 200, y: 90 })])

    expect(lineIn(done.shapes)).toEqual({ ...line, bend: 40 })
  })

  it('should put a pressed and moved bound line back as it was on cancel, binds included', () => {
    const before = start(['l'])

    const cancelled = run(before, [press(onLine), moveTo({ x: 150, y: 100 }), { type: 'moveCancel' }])

    expect(cancelled.shapes).toBe(before.shapes)
    expect(sceneShapes(cancelled)).toBe(before.shapes)
    expect(lineIn(cancelled.shapes)).toBe(line)
  })

  it('should change nothing and add no step for a click on a bound line', () => {
    const before = start([])

    const clicked = run(before, [press({ x: 200, y: 50 }), release({ x: 200, y: 50 })])

    expect(clicked.shapes).toBe(before.shapes)
    expect(clicked.history).toBe(before.history)
  })

  it('should free a deleted box’s bound end at its painted place in one undo step, Undo restoring both', () => {
    const before = start(['sq'])

    const deleted = editorReducer(before, { type: 'deleteShapes', ids: new Set(['sq']) })

    expectLine(lineIn(deleted.shapes), freed({ x1: 100.5 }, { endBind: 'ov' }))
    expect(editorReducer(deleted, { type: 'undo' }).shapes).toBe(before.shapes)
  })

  it('should duplicate a box and its bound arrow as a copy bound to the copy box, the arrow alone as a free copy at its painted end', () => {
    const withBox = editorReducer(start(['sq', 'l']), { type: 'duplicate', ids: ['sq2', 'l2'] })
    expectLine(withBox.shapes[4] as LineShape, freed({ id: 'l2', x1: 66, y1: 66, x2: 315.5, y2: 66 }, { startBind: 'sq2' }))
    expect(lineIn(withBox.shapes)).toBe(line)

    const alone = editorReducer(start(['l']), { type: 'duplicate', ids: ['l2'] })
    expectLine(alone.shapes[3] as LineShape, freed({ id: 'l2', x1: 116.5, y1: 66, x2: 315.5, y2: 66 }))
  })

  it('should paste a box and its bound arrow as an arrow bound to the new box, in one undo step', () => {
    const before = start([])

    const pasted = editorReducer(before, { type: 'paste', shapes: [square, line], ids: ['sq2', 'l2'], count: 1 })

    expectLine(pasted.shapes[4] as LineShape, freed({ id: 'l2', x1: 66, y1: 66, x2: 366, y2: 66 }, { startBind: 'sq2' }))
    expect(editorReducer(pasted, { type: 'undo' }).shapes).toBe(before.shapes)
  })
})


describe('the drawing keeps its font (FS-KP5R3 §Change: The drawing keeps its font)', () => {
  const pen: PenShape = { id: 'p', type: 'pen', points: [0, 0, 10, 10], stroke: '#1e1e1e', strokeWidth: 2 }

  it('should start the Current font as the newest text, box or line\'s, passing over Pen strokes', () => {
    const hand: Shape = { ...existing, id: 'h', font: 'hand' }
    const code: Shape = { ...existing, id: 'c', font: 'code' }

    expect(drawingFont([code, hand, pen])).toBe('hand')
    expect(initialEditorState([code, hand, pen]).currentStyle).toEqual({ ...DEFAULT_CURRENT_STYLE, font: 'hand' })
  })

  it('should start the Current font as the remembered pick, over the drawing\'s own, a new drawing included', () => {
    expect(initialEditorState([], 'code').currentStyle).toEqual({ ...DEFAULT_CURRENT_STYLE, font: 'code' })
    expect(initialEditorState([{ ...existing, id: 'h', font: 'hand' }], 'code').currentStyle.font).toBe('code')
    expect(initialEditorState([{ ...existing, id: 'h', font: 'hand' }], null).currentStyle.font).toBe('hand')
  })

  it('should start Plain on an empty drawing, one of Pen strokes only, or one whose newest shape is Plain', () => {
    expect(initialEditorState().currentStyle).toEqual(DEFAULT_CURRENT_STYLE)
    expect(drawingFont([pen])).toBe('plain')
    expect(drawingFont([{ ...existing, id: 'h', font: 'hand' }, existing])).toBe('plain')
  })
})
