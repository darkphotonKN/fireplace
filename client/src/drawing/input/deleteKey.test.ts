import { afterEach, describe, expect, it } from 'vitest'
import { classifyDeleteKey, targetKind, type DeleteKeyInput, type DeleteKeyOutcome } from './deleteKey'

/** A plain Backspace on the canvas with shape `s1` selected and no gesture: the delete case. */
const base: DeleteKeyInput = {
  key: 'Backspace',
  shiftKey: false,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  targetKind: 'other',
  gestureInProgress: false,
  selectedIds: new Set(['s1']),
  shapeIds: new Set(['s1', 's2', 's3']),
}

const ids = (...members: string[]): ReadonlySet<string> => new Set(members)

describe('classifyDeleteKey', () => {
  const cases: { name: string; input: Partial<DeleteKeyInput>; want: DeleteKeyOutcome }[] = [
    // Delete candidates
    { name: 'Backspace with a shape selected deletes it', input: {}, want: { delete: ids('s1') } },
    { name: 'Delete with a shape selected deletes it', input: { key: 'Delete' }, want: { delete: ids('s1') } },
    { name: 'Shift+Backspace deletes like a plain press', input: { shiftKey: true }, want: { delete: ids('s1') } },
    { name: 'Shift+Delete deletes like a plain press', input: { key: 'Delete', shiftKey: true }, want: { delete: ids('s1') } },
    { name: 'several shapes selected deletes them all', input: { selectedIds: ids('s3', 's1') }, want: { delete: ids('s3', 's1') } },
    { name: 'every shape selected deletes them all', input: { selectedIds: ids('s1', 's2', 's3') }, want: { delete: ids('s1', 's2', 's3') } },
    {
      name: 'a mix of live and stale ids deletes only the live ones',
      input: { selectedIds: ids('gone', 's2', 'zz') },
      want: { delete: ids('s2') },
    },

    // Suppress only: preventDefault, nothing deleted
    { name: 'nothing selected', input: { selectedIds: ids() }, want: 'suppress' },
    { name: 'nothing selected, Delete', input: { key: 'Delete', selectedIds: ids() }, want: 'suppress' },
    { name: 'nothing selected on an empty drawing', input: { selectedIds: ids(), shapeIds: ids() }, want: 'suppress' },
    { name: 'a gesture in progress', input: { gestureInProgress: true }, want: 'suppress' },
    { name: 'a gesture in progress with Shift', input: { gestureInProgress: true, shiftKey: true }, want: 'suppress' },
    { name: 'several selected during a gesture', input: { gestureInProgress: true, selectedIds: ids('s1', 's2') }, want: 'suppress' },
    { name: 'a stale id during a gesture', input: { gestureInProgress: true, selectedIds: ids('gone') }, want: 'suppress' },

    // Stale selection: suppress, and clear the Selection
    { name: 'a stale selected id', input: { selectedIds: ids('gone') }, want: 'clearSelection' },
    { name: 'only stale selected ids', input: { selectedIds: ids('gone', 'zz') }, want: 'clearSelection' },
    { name: 'a stale id on an empty drawing', input: { selectedIds: ids('s1'), shapeIds: ids() }, want: 'clearSelection' },

    // Ignore: no preventDefault
    { name: 'another key', input: { key: 'a' }, want: 'ignore' },
    { name: 'Escape', input: { key: 'Escape' }, want: 'ignore' },
    { name: 'Meta (Cmd) held', input: { metaKey: true }, want: 'ignore' },
    { name: 'Ctrl held', input: { ctrlKey: true }, want: 'ignore' },
    { name: 'Alt held', input: { altKey: true }, want: 'ignore' },
    { name: 'Meta+Shift held', input: { metaKey: true, shiftKey: true }, want: 'ignore' },
    { name: 'Ctrl+Alt held on Delete', input: { key: 'Delete', ctrlKey: true, altKey: true }, want: 'ignore' },
    { name: 'Meta held, nothing selected', input: { metaKey: true, selectedIds: ids() }, want: 'ignore' },
    { name: 'Ctrl held, several selected', input: { ctrlKey: true, selectedIds: ids('s1', 's2') }, want: 'ignore' },
    { name: 'a text-input target, several selected', input: { targetKind: 'text-input', selectedIds: ids('s1', 's2') }, want: 'ignore' },
    { name: 'Alt held mid-gesture', input: { altKey: true, gestureInProgress: true }, want: 'ignore' },
    { name: 'a text-input target', input: { targetKind: 'text-input' }, want: 'ignore' },
    { name: 'a text-input target with Delete', input: { key: 'Delete', targetKind: 'text-input' }, want: 'ignore' },
    {
      name: 'a text-input target, nothing selected',
      input: { targetKind: 'text-input', selectedIds: ids() },
      want: 'ignore',
    },
  ]

  it.each(cases)('$name → $want', ({ input, want }) => {
    expect(classifyDeleteKey({ ...base, ...input })).toEqual(want)
  })
})

describe('targetKind', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mount<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}) {
    const el = document.createElement(tag)
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value)
    document.body.append(el)
    return el
  }

  it.each([
    { name: 'an input', make: () => mount('input') },
    { name: 'a textarea', make: () => mount('textarea') },
    { name: 'a select', make: () => mount('select') },
    { name: 'a contentEditable element', make: () => mount('div', { contenteditable: 'true' }) },
    { name: 'an empty contenteditable attribute', make: () => mount('div', { contenteditable: '' }) },
    { name: 'a plaintext-only contentEditable', make: () => mount('div', { contenteditable: 'plaintext-only' }) },
    {
      name: 'a child of a contentEditable element',
      make: () => mount('div', { contenteditable: 'true' }).appendChild(document.createElement('span')),
    },
  ])('is text-input for $name', ({ make }) => {
    expect(targetKind(make())).toBe('text-input')
  })

  it.each([
    { name: 'the body', make: () => document.body },
    { name: 'the document', make: () => document },
    { name: 'a canvas', make: () => mount('canvas') },
    { name: 'a button', make: () => mount('button') },
    { name: 'contenteditable="false"', make: () => mount('div', { contenteditable: 'false' }) },
    { name: 'the window', make: () => window },
    { name: 'null', make: () => null },
  ])('is other for $name', ({ make }) => {
    expect(targetKind(make())).toBe('other')
  })
})
