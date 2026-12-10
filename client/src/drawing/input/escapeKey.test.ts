import { describe, expect, it } from 'vitest'
import { classifyEscapeKey, type EscapeKeyInput, type EscapeKeyOutcome } from './escapeKey'

/** A plain Escape on the page with shape `s1` selected and no gesture: the deselect case. */
const base: EscapeKeyInput = {
  key: 'Escape',
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  targetKind: 'other',
  gestureInProgress: false,
  selectedIds: new Set(['s1']),
}

describe('classifyEscapeKey', () => {
  const cases: { name: string; input: Partial<EscapeKeyInput>; want: EscapeKeyOutcome }[] = [
    { name: 'Escape with a shape selected clears it', input: {}, want: 'clearSelection' },
    { name: 'Escape with a stale selection clears it', input: { selectedIds: new Set(['gone']) }, want: 'clearSelection' },
    { name: 'nothing selected is left to the browser', input: { selectedIds: new Set() }, want: 'ignore' },
    { name: 'mid-gesture is consumed but changes nothing', input: { gestureInProgress: true }, want: 'suppress' },
    {
      name: 'mid-gesture with nothing selected is left to the browser',
      input: { gestureInProgress: true, selectedIds: new Set() },
      want: 'ignore',
    },
    { name: 'Meta held', input: { metaKey: true }, want: 'ignore' },
    { name: 'Ctrl held', input: { ctrlKey: true }, want: 'ignore' },
    { name: 'Alt held', input: { altKey: true }, want: 'ignore' },
    { name: 'a text-input target', input: { targetKind: 'text-input' }, want: 'ignore' },
    { name: 'another key', input: { key: 'Delete' }, want: 'ignore' },
    { name: 'the legacy "Esc" key name', input: { key: 'Esc' }, want: 'clearSelection' },
  ]

  it.each(cases)('$name', ({ input, want }) => {
    expect(classifyEscapeKey({ ...base, ...input })).toEqual(want)
  })
})
