import { describe, expect, it } from 'vitest'
import { classifySpaceKey, type SpaceKeyInput, type SpaceKeyOutcome } from './spaceKey'

/** A plain Space on the canvas with no gesture: the pan case. */
const base: SpaceKeyInput = {
  key: ' ',
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  targetKind: 'other',
  gestureInProgress: false,
}

describe('classifySpaceKey', () => {
  const cases: { name: string; input: Partial<SpaceKeyInput>; want: SpaceKeyOutcome }[] = [
    { name: 'Space with the editor’s keys holds the pan', input: {}, want: 'pan' },
    { name: 'another key is not ours', input: { key: 'a' }, want: 'ignore' },
    { name: 'a text field, the text editor or the Label editor types the space', input: { targetKind: 'text-input' }, want: 'ignore' },
    { name: 'Ctrl+Space is the OS’s (input source)', input: { ctrlKey: true }, want: 'ignore' },
    { name: '⌘+Space is the OS’s (Spotlight)', input: { metaKey: true }, want: 'ignore' },
    { name: 'Alt+Space is the OS’s', input: { altKey: true }, want: 'ignore' },
    { name: 'mid-gesture it does nothing, but never scrolls the page', input: { gestureInProgress: true }, want: 'suppress' },
    { name: 'typing wins over a gesture', input: { gestureInProgress: true, targetKind: 'text-input' }, want: 'ignore' },
  ]

  it.each(cases)('$name', ({ input, want }) => {
    expect(classifySpaceKey({ ...base, ...input })).toEqual(want)
  })
})
