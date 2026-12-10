import { describe, expect, it } from 'vitest'
import { classifyUndoRedoKey, type UndoRedoKeyInput, type UndoRedoKeyOutcome } from './undoRedoKey'

/** A plain Ctrl+Z on the page, no edit open, no gesture, something to undo and to redo: the undo case. */
const base: UndoRedoKeyInput = {
  key: 'z',
  metaKey: false,
  ctrlKey: true,
  altKey: false,
  shiftKey: false,
  targetKind: 'other',
  editOpen: false,
  gestureInProgress: false,
  canUndo: true,
  canRedo: true,
}

describe('classifyUndoRedoKey', () => {
  const cases: { name: string; input: Partial<UndoRedoKeyInput>; want: UndoRedoKeyOutcome }[] = [
    { name: 'Ctrl+Z undoes', input: {}, want: 'undo' },
    { name: 'Cmd+Z undoes', input: { ctrlKey: false, metaKey: true }, want: 'undo' },
    { name: 'Ctrl+Meta+Z undoes', input: { metaKey: true }, want: 'undo' },
    { name: 'Caps Lock (key Z, no Shift) still undoes', input: { key: 'Z' }, want: 'undo' },
    { name: 'Cmd+Z with Caps Lock still undoes', input: { key: 'Z', ctrlKey: false, metaKey: true }, want: 'undo' },
    { name: 'nothing to undo is prevented but changes nothing', input: { canUndo: false }, want: 'suppress' },
    { name: 'mid-gesture is prevented but changes nothing', input: { gestureInProgress: true }, want: 'suppress' },
    { name: 'mid-gesture with nothing to undo is prevented', input: { gestureInProgress: true, canUndo: false }, want: 'suppress' },
    { name: 'Ctrl+Shift+Z redoes', input: { key: 'Z', shiftKey: true }, want: 'redo' },
    { name: 'Cmd+Shift+Z redoes', input: { key: 'Z', shiftKey: true, ctrlKey: false, metaKey: true }, want: 'redo' },
    { name: 'Shift is the modifier, not the case: Shift with key z redoes', input: { shiftKey: true }, want: 'redo' },
    { name: 'Ctrl+Y redoes', input: { key: 'y' }, want: 'redo' },
    { name: 'Ctrl+Y with Caps Lock redoes', input: { key: 'Y' }, want: 'redo' },
    { name: 'Ctrl+Shift+Y redoes', input: { key: 'Y', shiftKey: true }, want: 'redo' },
    { name: 'Ctrl+Meta+Y redoes (Ctrl is held)', input: { key: 'y', metaKey: true }, want: 'redo' },
    { name: 'Cmd+Y is the browser\'s', input: { key: 'y', ctrlKey: false, metaKey: true }, want: 'ignore' },
    { name: 'Cmd+Shift+Y is the browser\'s', input: { key: 'Y', shiftKey: true, ctrlKey: false, metaKey: true }, want: 'ignore' },
    { name: 'Cmd+Y with nothing to redo is still the browser\'s', input: { key: 'y', ctrlKey: false, metaKey: true, canRedo: false }, want: 'ignore' },
    { name: 'a plain Y is not ours', input: { key: 'y', ctrlKey: false }, want: 'ignore' },
    { name: 'nothing to redo is prevented but changes nothing', input: { shiftKey: true, canRedo: false }, want: 'suppress' },
    { name: 'Ctrl+Y with nothing to redo is prevented', input: { key: 'y', canRedo: false }, want: 'suppress' },
    { name: 'redo mid-gesture is prevented but changes nothing', input: { shiftKey: true, gestureInProgress: true }, want: 'suppress' },
    { name: 'Ctrl+Y mid-gesture is prevented', input: { key: 'y', gestureInProgress: true }, want: 'suppress' },
    { name: 'redo does not need anything to undo', input: { shiftKey: true, canUndo: false }, want: 'redo' },
    { name: 'undo does not need anything to redo', input: { canRedo: false }, want: 'undo' },
    { name: 'Alt held is not ours', input: { altKey: true }, want: 'ignore' },
    { name: 'Cmd+Alt+Z is not ours', input: { ctrlKey: false, metaKey: true, altKey: true }, want: 'ignore' },
    { name: 'Alt held with nothing to undo is still not ours', input: { altKey: true, canUndo: false }, want: 'ignore' },
    { name: 'Ctrl+Alt+Shift+Z is not ours', input: { key: 'Z', shiftKey: true, altKey: true }, want: 'ignore' },
    { name: 'Ctrl+Alt+Y is not ours', input: { key: 'y', altKey: true }, want: 'ignore' },
    { name: 'a text input keeps its own undo', input: { targetKind: 'text-input' }, want: 'ignore' },
    { name: 'a text input keeps its own redo', input: { targetKind: 'text-input', shiftKey: true }, want: 'ignore' },
    { name: 'a text input keeps Ctrl+Y', input: { targetKind: 'text-input', key: 'y' }, want: 'ignore' },
    { name: 'a text input mid-gesture', input: { targetKind: 'text-input', gestureInProgress: true }, want: 'ignore' },
    { name: 'an open edit keeps the key, focus elsewhere', input: { editOpen: true }, want: 'ignore' },
    { name: 'an open edit keeps redo, focus elsewhere', input: { editOpen: true, shiftKey: true }, want: 'ignore' },
    { name: 'an open edit keeps Ctrl+Y', input: { editOpen: true, key: 'y' }, want: 'ignore' },
    { name: 'an open edit with nothing to undo', input: { editOpen: true, canUndo: false }, want: 'ignore' },
    { name: 'a plain Z is not ours', input: { ctrlKey: false }, want: 'ignore' },
    { name: 'another key with Ctrl', input: { key: 'x' }, want: 'ignore' },
  ]

  it.each(cases)('$name', ({ input, want }) => {
    expect(classifyUndoRedoKey({ ...base, ...input })).toEqual(want)
  })
})
