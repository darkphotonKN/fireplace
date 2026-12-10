import { describe, expect, it } from 'vitest'
import type { BoxShape, Drawing } from '../model/shape'
import { DEFAULT_STYLE } from '../model/style'
import {
  canRedo,
  canUndo,
  EMPTY_HISTORY,
  HISTORY_DEPTH,
  recordStep,
  stepBack,
  stepForward,
  touchedIds,
  withHistory,
  type History,
} from './history'

const box = (id: string, x = 0): BoxShape => ({ id, type: 'rectangle', x, y: 0, width: 10, height: 10, ...DEFAULT_STYLE })

describe('recordStep', () => {
  it('should push the Drawing before the step onto the past', () => {
    const before: Drawing = [box('a')]

    expect(recordStep(EMPTY_HISTORY, before)).toEqual({ past: [before], future: [] })
  })

  it('should clear the future', () => {
    const history: History = { past: [], future: [[box('x')]] }

    expect(recordStep(history, []).future).toEqual([])
  })

  it('should drop the oldest step first once past the depth', () => {
    const snapshots: Drawing[] = Array.from({ length: 4 }, (_, i) => [box(`s${i}`)])

    const history = snapshots.reduce((h, s) => recordStep(h, s, 3), EMPTY_HISTORY)

    expect(history.past).toEqual(snapshots.slice(1))
  })

  it('should name the depth as a tunable of 100', () => {
    expect(HISTORY_DEPTH).toBe(100)
  })
})

describe('the history depth on undo and redo', () => {
  it.each([
    { name: 'stepBack keeps the future within the depth', move: () => stepBack({ past: [[box('p')]], future: [[box('f0')], [box('f1')]] }, [box('c')], 2)!.history.future, kept: ['f1', 'c'] },
    { name: 'stepForward keeps the past within the depth', move: () => stepForward({ past: [[box('p0')], [box('p1')]], future: [[box('f')]] }, [box('c')], 2)!.history.past, kept: ['p1', 'c'] },
  ])('should take the same depth on every move: $name', ({ move, kept }) => {
    expect(move().map((drawing) => drawing[0].id)).toEqual(kept)
  })
})

describe('stepBack', () => {
  it('should be null with nothing to undo', () => {
    expect(stepBack(EMPTY_HISTORY, [])).toBeNull()
    expect(canUndo(EMPTY_HISTORY)).toBe(false)
  })

  it('should land on the newest past snapshot, pop it, and push the current Drawing onto the future', () => {
    const first: Drawing = []
    const second: Drawing = [box('a')]
    const current: Drawing = [box('a'), box('b')]
    const later: Drawing = [box('c')]
    const history: History = { past: [first, second], future: [later] }

    expect(canUndo(history)).toBe(true)
    const back = stepBack(history, current)!
    expect(back).toEqual({ history: { past: [first], future: [later, current] }, shapes: second })
    expect(back.shapes).toBe(second)
    expect(back.history.future[1]).toBe(current)
  })
})

describe('stepForward', () => {
  it('should be null with nothing to redo', () => {
    expect(stepForward(EMPTY_HISTORY, [])).toBeNull()
    expect(canRedo(EMPTY_HISTORY)).toBe(false)
  })

  it('should land on the newest future snapshot, pop it, and push the current Drawing onto the past', () => {
    const first: Drawing = []
    const current: Drawing = [box('a')]
    const older: Drawing = [box('c')]
    const newer: Drawing = [box('a'), box('b')]
    const history: History = { past: [first], future: [older, newer] }

    expect(canRedo(history)).toBe(true)
    const forward = stepForward(history, current)!
    expect(forward).toEqual({ history: { past: [first, current], future: [older] }, shapes: newer })
    expect(forward.shapes).toBe(newer)
    expect(forward.history.past[1]).toBe(current)
  })

  it('should walk forward through the same states several undos walked back through', () => {
    const s0: Drawing = []
    const s1: Drawing = [box('a')]
    const s2: Drawing = [box('a'), box('b')]
    const s3: Drawing = [box('b')]
    let history: History = { past: [s0, s1, s2], future: [] }
    let shapes = s3
    const landed: Drawing[] = []
    for (let i = 0; i < 3; i++) {
      const back = stepBack(history, shapes)!
      ;({ history, shapes } = back)
      landed.push(shapes)
    }
    expect(landed).toEqual([s2, s1, s0])
    expect(stepBack(history, shapes)).toBeNull()

    const forwards: Drawing[] = []
    for (let i = 0; i < 3; i++) {
      const forward = stepForward(history, shapes)!
      ;({ history, shapes } = forward)
      forwards.push(shapes)
    }
    expect(forwards[0]).toBe(s1)
    expect(forwards[1]).toBe(s2)
    expect(forwards[2]).toBe(s3)
    expect(stepForward(history, shapes)).toBeNull()
    expect(history).toEqual({ past: [s0, s1, s2], future: [] })
  })

  it('should be cleared by a new step after an undo', () => {
    const back = stepBack({ past: [[]], future: [] }, [box('a')])!

    expect(canRedo(back.history)).toBe(true)
    expect(canRedo(recordStep(back.history, back.shapes))).toBe(false)
  })
})

describe('touchedIds', () => {
  const a = box('a')
  const b = box('b')
  const c = box('c')
  const a2 = box('a', 50)

  const cases: { name: string; from: Drawing; to: Drawing; want: string[] }[] = [
    { name: 'identical Drawings touch nothing', from: [a, b], to: [a, b], want: [] },
    { name: 'an added shape that exists in the landing Drawing', from: [a], to: [a, b], want: ['b'] },
    { name: 'a removed shape is gone from the landing Drawing, so not kept', from: [a, b], to: [a], want: [] },
    { name: 'a replaced shape (same id, new object)', from: [a, b], to: [a2, b], want: ['a'] },
    { name: 'an equal-content copy is still a new object, so replaced', from: [a], to: [{ ...a }], want: ['a'] },
    { name: 'several at once', from: [a, b], to: [a2, c], want: ['a', 'c'] },
    { name: 'from empty', from: [], to: [a, b], want: ['a', 'b'] },
    { name: 'to empty', from: [a, b], to: [], want: [] },
  ]

  it.each(cases)('$name', ({ from, to, want }) => {
    expect(touchedIds(from, to)).toEqual(new Set(want))
  })
})

describe('withHistory', () => {
  interface S { shapes: Drawing; history: History; other: number }
  type A = { type: 'commit'; shapes: Drawing } | { type: 'other' } | { type: 'manage'; history: History; shapes: Drawing }
  const inner = (s: S, a: A): S => {
    if (a.type === 'commit') return { ...s, shapes: a.shapes }
    if (a.type === 'manage') return { ...s, shapes: a.shapes, history: a.history }
    return { ...s, other: s.other + 1 }
  }
  const reducer = withHistory(inner)
  const start: S = { shapes: [box('a')], history: EMPTY_HISTORY, other: 0 }

  it('should record the previous Drawing when shapes identity changes', () => {
    const next = reducer(start, { type: 'commit', shapes: [] })

    expect(next.history.past).toEqual([start.shapes])
    expect(next.history.past[0]).toBe(start.shapes)
  })

  it('should record nothing when shapes keeps its identity', () => {
    const next = reducer(start, { type: 'other' })

    expect(next.history).toBe(EMPTY_HISTORY)
  })

  it('should record nothing for a same-array commit (a no-op)', () => {
    expect(reducer(start, { type: 'commit', shapes: start.shapes }).history).toBe(EMPTY_HISTORY)
  })

  it('should leave an action that sets the history itself alone', () => {
    const managed: History = { past: [], future: [] }

    expect(reducer(start, { type: 'manage', history: managed, shapes: [] }).history).toBe(managed)
  })

  it('should return the very state when nothing changed', () => {
    const same = withHistory((s: S) => s)

    expect(same(start, { type: 'other' })).toBe(start)
  })
})
