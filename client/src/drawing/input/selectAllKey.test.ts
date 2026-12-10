import { describe, expect, it } from 'vitest'
import { classifySelectAllKey, type SelectAllKeyInput, type SelectAllKeyOutcome } from './selectAllKey'

/** A plain Ctrl+A on the page over a non-empty drawing with no gesture: the select-all case. */
const base: SelectAllKeyInput = {
  key: 'a',
  metaKey: false,
  ctrlKey: true,
  altKey: false,
  targetKind: 'other',
  gestureInProgress: false,
  shapeCount: 2,
}

describe('classifySelectAllKey', () => {
  const cases: { name: string; input: Partial<SelectAllKeyInput>; want: SelectAllKeyOutcome }[] = [
    { name: 'Ctrl+A selects all', input: {}, want: 'selectAll' },
    { name: 'Cmd+A selects all', input: { ctrlKey: false, metaKey: true }, want: 'selectAll' },
    { name: 'Ctrl+Meta+A selects all', input: { metaKey: true }, want: 'selectAll' },
    { name: 'Shift does not change it: Ctrl+Shift+A', input: { key: 'A' }, want: 'selectAll' },
    { name: 'Shift does not change it: Cmd+Shift+A', input: { key: 'A', ctrlKey: false, metaKey: true }, want: 'selectAll' },
    { name: 'an empty drawing is prevented but changes nothing', input: { shapeCount: 0 }, want: 'suppress' },
    { name: 'mid-gesture is prevented but changes nothing', input: { gestureInProgress: true }, want: 'suppress' },
    { name: 'mid-gesture on an empty drawing is prevented', input: { gestureInProgress: true, shapeCount: 0 }, want: 'suppress' },
    { name: 'a text input keeps its own select-all', input: { targetKind: 'text-input' }, want: 'ignore' },
    { name: 'a text input on an empty drawing', input: { targetKind: 'text-input', shapeCount: 0 }, want: 'ignore' },
    { name: 'a text input mid-gesture', input: { targetKind: 'text-input', gestureInProgress: true }, want: 'ignore' },
    { name: 'Alt held is not ours', input: { altKey: true }, want: 'ignore' },
    { name: 'Cmd+Alt+A is not ours', input: { ctrlKey: false, metaKey: true, altKey: true }, want: 'ignore' },
    { name: 'a plain A is not ours', input: { ctrlKey: false }, want: 'ignore' },
    { name: 'another key with Ctrl', input: { key: 'c' }, want: 'ignore' },
  ]

  it.each(cases)('$name', ({ input, want }) => {
    expect(classifySelectAllKey({ ...base, ...input })).toEqual(want)
  })
})
