import { describe, expect, it } from 'vitest'
import { INDENT, isIndentKey, typeIndent } from './tabIndent'

const plain = { key: 'Tab', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false, keyCode: 9 }

describe('isIndentKey (FS-KP5R3 R206)', () => {
  it('should take a plain Tab', () => {
    expect(isIndentKey(plain)).toBe(true)
  })

  for (const modifier of ['metaKey', 'ctrlKey', 'altKey', 'shiftKey'] as const) {
    it(`should leave Tab with ${modifier} to the browser`, () => {
      expect(isIndentKey({ ...plain, [modifier]: true })).toBe(false)
    })
  }

  it('should leave a Tab inside an IME composition to the IME, Safari\'s keyCode 229 included', () => {
    expect(isIndentKey({ ...plain, isComposing: true })).toBe(false)
    expect(isIndentKey({ ...plain, keyCode: 229 })).toBe(false)
  })

  it('should take no other key', () => {
    expect(isIndentKey({ ...plain, key: 'Enter' })).toBe(false)
  })
})

describe('typeIndent', () => {
  it('should be four spaces', () => {
    expect(INDENT).toBe('    ')
  })

  it('should replace the selection with the indent, caret after it, and fire input', () => {
    const textarea = document.createElement('textarea')
    textarea.value = 'abXYcd'
    textarea.setSelectionRange(2, 4)
    const inputs: string[] = []
    textarea.addEventListener('input', () => inputs.push(textarea.value))

    typeIndent(textarea)

    expect(textarea.value).toBe(`ab${INDENT}cd`)
    expect(textarea.selectionStart).toBe(6)
    expect(textarea.selectionEnd).toBe(6)
    expect(inputs).toEqual([`ab${INDENT}cd`])
  })
})
