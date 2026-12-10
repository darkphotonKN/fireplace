import { describe, expect, it } from 'vitest'
import { classifyClipboardKey, type ClipboardKeyInput, type ClipboardKeyOutcome } from './clipboardKeys'

/** A plain Ctrl+C on the page with no edit open and no gesture: the copy case. */
const base: ClipboardKeyInput = {
  key: 'c',
  metaKey: false,
  ctrlKey: true,
  altKey: false,
  shiftKey: false,
  targetKind: 'other',
  editOpen: false,
  gestureInProgress: false,
}

describe('classifyClipboardKey', () => {
  const cases: { name: string; input: Partial<ClipboardKeyInput>; want: ClipboardKeyOutcome }[] = [
    { name: 'Ctrl+C copies', input: {}, want: 'copy' },
    { name: 'Cmd+C copies', input: { ctrlKey: false, metaKey: true }, want: 'copy' },
    { name: 'Ctrl+C with Caps Lock copies', input: { key: 'C' }, want: 'copy' },
    { name: 'Ctrl+V pastes', input: { key: 'v' }, want: 'paste' },
    { name: 'Cmd+V pastes', input: { key: 'v', ctrlKey: false, metaKey: true }, want: 'paste' },
    { name: 'Ctrl+V with Caps Lock pastes', input: { key: 'V' }, want: 'paste' },
    { name: 'Ctrl+X cuts', input: { key: 'x' }, want: 'cut' },
    { name: 'Cmd+X cuts', input: { key: 'x', ctrlKey: false, metaKey: true }, want: 'cut' },
    { name: 'Ctrl+X with Caps Lock cuts', input: { key: 'X' }, want: 'cut' },
    { name: 'Ctrl+Shift+X is not ours', input: { key: 'X', shiftKey: true }, want: 'ignore' },
    { name: 'Cmd+Alt+X is not ours', input: { key: 'x', ctrlKey: false, metaKey: true, altKey: true }, want: 'ignore' },
    { name: 'cut in a text input is the input’s', input: { key: 'x', targetKind: 'text-input' }, want: 'ignore' },
    { name: 'cut with an edit open is the overlay’s', input: { key: 'x', editOpen: true }, want: 'ignore' },
    { name: 'cut mid-gesture is prevented and does nothing', input: { key: 'x', gestureInProgress: true }, want: 'suppress' },
    { name: 'a plain X is not ours', input: { key: 'x', ctrlKey: false }, want: 'ignore' },
    { name: 'Ctrl+D duplicates', input: { key: 'd' }, want: 'duplicate' },
    { name: 'Cmd+D duplicates', input: { key: 'd', ctrlKey: false, metaKey: true }, want: 'duplicate' },
    { name: 'Ctrl+D with Caps Lock duplicates', input: { key: 'D' }, want: 'duplicate' },
    { name: 'Ctrl+Shift+D is not ours', input: { key: 'D', shiftKey: true }, want: 'ignore' },
    { name: 'Cmd+Alt+D is not ours', input: { key: 'd', ctrlKey: false, metaKey: true, altKey: true }, want: 'ignore' },
    { name: 'duplicate in a text input is the input’s', input: { key: 'd', targetKind: 'text-input' }, want: 'ignore' },
    { name: 'duplicate with an edit open is the overlay’s', input: { key: 'd', editOpen: true }, want: 'ignore' },
    { name: 'duplicate mid-gesture is prevented and does nothing', input: { key: 'd', gestureInProgress: true }, want: 'suppress' },
    { name: 'a plain D is not ours', input: { key: 'd', ctrlKey: false }, want: 'ignore' },
    { name: 'Ctrl+Shift+C is not ours', input: { key: 'C', shiftKey: true }, want: 'ignore' },
    { name: 'Ctrl+Shift+V is not ours', input: { key: 'V', shiftKey: true }, want: 'ignore' },
    { name: 'Cmd+Shift+V is not ours', input: { key: 'v', ctrlKey: false, metaKey: true, shiftKey: true }, want: 'ignore' },
    { name: 'Ctrl+Alt+C is not ours', input: { altKey: true }, want: 'ignore' },
    { name: 'Cmd+Alt+V is not ours', input: { key: 'v', ctrlKey: false, metaKey: true, altKey: true }, want: 'ignore' },
    { name: 'copy in a text input is the input’s', input: { targetKind: 'text-input' }, want: 'ignore' },
    { name: 'paste in a text input is the input’s', input: { key: 'v', targetKind: 'text-input' }, want: 'ignore' },
    { name: 'copy with an edit open is the overlay’s', input: { editOpen: true }, want: 'ignore' },
    { name: 'paste with an edit open is the overlay’s', input: { key: 'v', editOpen: true }, want: 'ignore' },
    { name: 'a text input mid-gesture', input: { targetKind: 'text-input', gestureInProgress: true }, want: 'ignore' },
    { name: 'copy mid-gesture is prevented and does nothing', input: { gestureInProgress: true }, want: 'suppress' },
    { name: 'paste mid-gesture is prevented and does nothing', input: { key: 'v', gestureInProgress: true }, want: 'suppress' },
    { name: 'a plain C is not ours', input: { ctrlKey: false }, want: 'ignore' },
    { name: 'a plain V is not ours', input: { key: 'v', ctrlKey: false }, want: 'ignore' },
    { name: 'another key with Ctrl is not ours', input: { key: 'b' }, want: 'ignore' },
  ]

  it.each(cases)('$name', ({ input, want }) => {
    expect(classifyClipboardKey({ ...base, ...input })).toEqual(want)
  })
})
