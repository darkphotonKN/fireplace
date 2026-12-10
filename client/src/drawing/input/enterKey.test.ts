import { describe, expect, it } from 'vitest'
import { classifyEnterKey, focusKind, type EnterKeyInput, type EnterKeyOutcome } from './enterKey'

/** A plain Enter on the page with one shape selected, no gesture and no edit: the edit case. */
const base: EnterKeyInput = {
  key: 'Enter',
  shiftKey: false,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  composing: false,
  focus: 'page',
  gestureInProgress: false,
  editOpen: false,
  selectedCount: 1,
}

describe('classifyEnterKey', () => {
  const cases: { name: string; input: Partial<EnterKeyInput>; want: EnterKeyOutcome }[] = [
    { name: 'Enter with one shape selected edits it', input: {}, want: 'editSelected' },
    { name: 'nothing selected is left to the browser', input: { selectedCount: 0 }, want: 'ignore' },
    { name: 'several selected are left to the browser', input: { selectedCount: 2 }, want: 'ignore' },
    { name: 'Shift held', input: { shiftKey: true }, want: 'ignore' },
    { name: 'Meta held', input: { metaKey: true }, want: 'ignore' },
    { name: 'Ctrl held', input: { ctrlKey: true }, want: 'ignore' },
    { name: 'Alt held', input: { altKey: true }, want: 'ignore' },
    { name: 'part of an IME composition', input: { composing: true }, want: 'ignore' },
    { name: 'in a text input', input: { focus: 'text-input' }, want: 'ignore' },
    { name: 'on a focused button or other control, which keeps its own Enter', input: { focus: 'control' }, want: 'ignore' },
    { name: 'mid-gesture', input: { gestureInProgress: true }, want: 'ignore' },
    { name: 'with an edit open', input: { editOpen: true }, want: 'ignore' },
    { name: 'another key', input: { key: 'a' }, want: 'ignore' },
  ]

  it.each(cases)('$name', ({ input, want }) => {
    expect(classifyEnterKey({ ...base, ...input })).toEqual(want)
  })
})

describe('focusKind', () => {
  const make = (html: string) => {
    document.body.innerHTML = html
    return document.body.firstElementChild
  }

  it.each<[string, string, ReturnType<typeof focusKind>]>([
    ['a textarea', '<textarea></textarea>', 'text-input'],
    ['an input', '<input />', 'text-input'],
    ['a button', '<button>Undo</button>', 'control'],
    ['a link', '<a href="#x">x</a>', 'control'],
    ['a select', '<select></select>', 'text-input'],
    ['an element with a button role', '<div role="button" tabindex="0"></div>', 'control'],
    ['a span inside a button', '<button><span>S</span></button>', 'control'],
    ['a canvas', '<canvas></canvas>', 'page'],
    ['a plain div', '<div></div>', 'page'],
  ])('should read %s', (_, html, want) => {
    const element = make(html)!
    const target = element.firstElementChild ?? element
    expect(focusKind(target, document.body)).toBe(want)
  })

  it('should read the focused element when the target is the body', () => {
    const button = make('<button>Undo</button>') as HTMLButtonElement
    button.focus()

    expect(focusKind(document.body, document.activeElement)).toBe('control')
  })

  it('should read the page with nothing focused', () => {
    expect(focusKind(document.body, document.body)).toBe('page')
    expect(focusKind(null, null)).toBe('page')
  })
})
