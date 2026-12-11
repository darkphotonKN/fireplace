import { describe, expect, it } from 'vitest'
import { countStuck, finishHint, isComposing, isFinishKey, NOT_STUCK, stuckPress, type EditorKey, type StuckCount, type StuckPress } from './finishKey'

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

  describe('stuckPress (FS-KP5R3 R150)', () => {
    const press = { ...plain, code: 'Enter', repeat: false }

    it.each<[string, Partial<typeof press>, StuckPress]>([
      ['plain Enter', {}, 'enter'],
      ['a held Enter repeating', { repeat: true }, 'none'],
      ['Enter in a composition', { isComposing: true }, 'other'],
      ['Shift+Enter, a finish', { shiftKey: true }, 'other'],
      ['⌘+Enter, a finish', { metaKey: true }, 'other'],
      ['a letter', { key: 'a' }, 'other'],
      ['a lone ⌘', { key: 'Meta', metaKey: true }, 'none'],
      ['a lone Ctrl', { key: 'Control', ctrlKey: true }, 'none'],
      ['a lone Alt', { key: 'Alt', altKey: true }, 'none'],
      ['a lone Shift', { key: 'Shift', shiftKey: true }, 'none'],
      ['⌘S', { key: 's', metaKey: true }, 'combo'],
      ['Ctrl+S', { key: 's', ctrlKey: true }, 'combo'],
      ['⌘K', { key: 'k', metaKey: true }, 'combo'],
      ['Ctrl+J', { key: 'j', ctrlKey: true }, 'combo'],
      ['Alt+ß, a character Option typed', { key: 'ß', altKey: true }, 'combo'],
      ['⌘S held, repeating', { key: 's', metaKey: true, repeat: true }, 'none'],
      ['⌘S in a composition', { key: 's', metaKey: true, isComposing: true }, 'other'],
      ['⌘A', { key: 'a', metaKey: true }, 'other'],
      ['⌘C', { key: 'c', metaKey: true }, 'other'],
      ['⌘X', { key: 'x', metaKey: true }, 'other'],
      ['⌘V', { key: 'v', metaKey: true }, 'other'],
      ['⌘Z', { key: 'z', metaKey: true }, 'other'],
      ['⌘⇧Z', { key: 'Z', metaKey: true, shiftKey: true }, 'other'],
      ['Ctrl+Y', { key: 'y', ctrlKey: true }, 'other'],
      ['Alt+Left', { key: 'ArrowLeft', altKey: true }, 'other'],
      ['⌘Right', { key: 'ArrowRight', metaKey: true }, 'other'],
      ['Ctrl+Home', { key: 'Home', ctrlKey: true }, 'other'],
      ['Ctrl+PageDown', { key: 'PageDown', ctrlKey: true }, 'other'],
      ['Alt+Backspace', { key: 'Backspace', altKey: true }, 'other'],
      ['⌘Delete', { key: 'Delete', metaKey: true }, 'other'],
      // A non-Latin layout reports the letter it types; the physical key is still A, C, X, V, Z or Y.
      ['Ctrl+A on a Russian layout', { key: 'ф', code: 'KeyA', ctrlKey: true }, 'other'],
      ['Ctrl+C on a Russian layout', { key: 'с', code: 'KeyC', ctrlKey: true }, 'other'],
      ['Ctrl+X on a Russian layout', { key: 'ч', code: 'KeyX', ctrlKey: true }, 'other'],
      ['Ctrl+V on a Russian layout', { key: 'м', code: 'KeyV', ctrlKey: true }, 'other'],
      ['⌘Z on a Greek layout', { key: 'ζ', code: 'KeyZ', metaKey: true }, 'other'],
      ['Ctrl+Y on a Russian layout', { key: 'н', code: 'KeyY', ctrlKey: true }, 'other'],
      ['Ctrl+S on a Russian layout', { key: 'ы', code: 'KeyS', ctrlKey: true }, 'combo'],
      // A Latin layout's letter is the shortcut, wherever its physical key sits.
      ['Ctrl+J on Dvorak', { key: 'j', code: 'KeyC', ctrlKey: true }, 'combo'],
      ['⌘K on Dvorak', { key: 'k', code: 'KeyV', metaKey: true }, 'combo'],
      ['Ctrl+Q on AZERTY', { key: 'q', code: 'KeyA', ctrlKey: true }, 'combo'],
      ['⌘C on Dvorak', { key: 'c', code: 'KeyI', metaKey: true }, 'other'],
    ])('%s → %s', (_, change, kind) => {
      expect(stuckPress({ ...press, ...change })).toBe(kind)
    })
  })

  describe('countStuck (R150)', () => {
    function run(presses: StuckPress[], from: StuckCount = NOT_STUCK) {
      let count = from
      const stuck: boolean[] = []
      for (const press of presses) {
        const next = countStuck(count, press)
        count = next.count
        stuck.push(next.stuck)
      }
      return { count, stuck }
    }

    it('should be stuck at the third plain Enter in a row, and start both counts again', () => {
      expect(run(['enter', 'enter', 'enter'])).toEqual({ stuck: [false, false, true], count: NOT_STUCK })
    })

    it('should start the Enters again on any other press, and not on a lone modifier or a repeat', () => {
      expect(run(['enter', 'other', 'enter', 'enter']).stuck).toEqual([false, false, false, false])
      expect(run(['enter', 'none', 'enter', 'enter']).stuck).toEqual([false, false, false, true])
    })

    it('should be stuck at the second combination that did nothing, not necessarily in a row', () => {
      expect(run(['combo', 'other', 'enter', 'combo'])).toEqual({ stuck: [false, false, false, true], count: NOT_STUCK })
    })

    it('should start the Enters again on a combination', () => {
      expect(run(['enter', 'enter', 'combo', 'enter']).stuck).toEqual([false, false, false, false])
    })
  })
})
