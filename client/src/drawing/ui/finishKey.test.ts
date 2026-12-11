import { describe, expect, it } from 'vitest'
import { finishHint, isComposing, isFinishKey, type EditorKey } from './finishKey'

describe('finishKey', () => {
  const plain: EditorKey = { key: 'Enter', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false, keyCode: 13 }

  describe('isFinishKey (FS-KP5R3 R127, R128)', () => {
    it.each([
      ['⌘+Enter', { metaKey: true }, true],
      ['Ctrl+Enter', { ctrlKey: true }, true],
      ['Alt+Enter', { altKey: true }, true],
      ['Shift+Enter', { shiftKey: true }, true],
      ['plain Enter, a new line', {}, false],
      ['⌘ with another key', { key: 'a', metaKey: true }, false],
      ['⌘+Enter in an IME composition', { metaKey: true, isComposing: true }, false],
      ['⌘+Enter Safari flags only by keyCode 229', { metaKey: true, keyCode: 229 }, false],
    ])('%s → %s', (_, change, finishes) => {
      expect(isFinishKey({ ...plain, ...change })).toBe(finishes)
    })
  })

  describe('isComposing', () => {
    it.each([
      [{}, false],
      [{ isComposing: true }, true],
      [{ keyCode: 229 }, true],
    ])('%o → %s', (change, composing) => {
      expect(isComposing({ ...plain, ...change })).toBe(composing)
    })
  })

  describe('finishHint (R130)', () => {
    it.each([
      ['MacIntel', '⌘↵ to finish'],
      ['iPhone', '⌘↵ to finish'],
      ['iPad', '⌘↵ to finish'],
      ['Win32', 'Alt↵ to finish'],
      ['Linux x86_64', 'Alt↵ to finish'],
      ['', 'Alt↵ to finish'],
    ])('%o reads %o', (platform, hint) => {
      expect(finishHint(platform)).toBe(hint)
    })
  })
})
