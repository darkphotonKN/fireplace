import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { cssFontFamily } from '../canvas/fonts'
import { TEXT_FONT_FAMILY } from '../model/text'
import { fakeTextMeasurer } from '../test/fakeTextMeasurer'
import { TextEditor } from './TextEditor'
import type { TextEdit } from '../editor/editorState'
import type { Backdrop } from '../canvas/ink'
import { DARK_FALLBACK_LOOK, FALLBACK_LOOK } from '../canvas/fireLook'

// A dark paper that halos too-dark ink, as the canvas paints on in the dark theme.
const DARK: Backdrop = { paper: '#0b0d17', halo: '#cfd3e3', inkPainted: '#eadfcf' }

describe('TextEditor', () => {
  const edit: TextEdit = { id: null, at: { x: 40, y: 50 }, text: '', fontSize: 24, stroke: '#1e1e1e' }

  function renderEditor(overrides: Partial<TextEdit> = {}, backdrop: Backdrop = DARK) {
    const onChange = vi.fn()
    const onCommit = vi.fn()
    render(<TextEditor edit={{ ...edit, ...overrides }} measurer={fakeTextMeasurer()} backdrop={backdrop} onChange={onChange} onCommit={onCommit} />)
    return { textarea: screen.getByRole('textbox', { name: 'Text' }) as HTMLTextAreaElement, onChange, onCommit }
  }

  it('should open focused at the edit point in the text font, size, line height and its own ink', () => {
    const { textarea } = renderEditor()

    expect(document.activeElement).toBe(textarea)
    expect(textarea.value).toBe('')
    // Over the canvas, in the editor's own coordinates.
    expect(textarea.style.position).toBe('absolute')
    expect(textarea.style.left).toBe('40px')
    expect(textarea.style.top).toBe('50px')
    expect(textarea.style.fontFamily).toBe(TEXT_FONT_FAMILY)
    expect(textarea.style.fontSize).toBe('24px')
    expect(textarea.style.lineHeight).toBe('30px')
    expect(textarea.style.color).toBe('rgb(30, 30, 30)')
  })

  it('should type in the edit\'s face, sized as that face measures (FS-KP5R3 R108)', () => {
    const { textarea } = renderEditor({ font: 'hand', text: 'abcd' })

    expect(textarea.style.fontFamily).toBe(cssFontFamily('hand'))
    // 'abcd' at 24px in the fake Hand (0.4 of the size per character): 38.4, rounded up, plus 24.
    expect(textarea.style.width).toBe(`${39 + 24}px`)
  })

  it('should set a too-dark ink on the soft halo the canvas paints: three 0 0 6px silver shadows', () => {
    const { textarea } = renderEditor()

    const shadows = textarea.style.textShadow.split(/,(?![^(]*\))/).map((s) => s.trim())
    // Each one zero-offset, blurred 6px, in the halo colour, in whichever order jsdom serialises it.
    const halo = '(rgb\\(207, 211, 227\\)|#cfd3e3)'
    const soft = '0(px)? 0(px)? 6px'
    expect(shadows).toHaveLength(3)
    for (const shadow of shadows) expect(shadow).toMatch(new RegExp(`^${halo} ${soft}$|^${soft} ${halo}$`))
  })

  it('should give a too-dark ink no halo on a paper that has none', () => {
    expect(renderEditor({}, { paper: '#fbf7f0', halo: null, inkPainted: '#2B211C' }).textarea.style.textShadow).toBe('')
  })

  it('should show an ink text off-white with no halo on the dark paper, and repaint on a theme switch, still open (FS-KP5R3 R139)', () => {
    const props = { edit: { ...edit, stroke: '#2B211C' }, measurer: fakeTextMeasurer(), onChange: vi.fn(), onCommit: vi.fn() }
    const { rerender } = render(<TextEditor {...props} backdrop={DARK_FALLBACK_LOOK} />)
    const textarea = screen.getByRole('textbox', { name: 'Text' }) as HTMLTextAreaElement

    expect(textarea.style.color).toBe('rgb(234, 223, 207)')
    expect(textarea.style.textShadow).toBe('')

    rerender(<TextEditor {...props} backdrop={FALLBACK_LOOK} />)

    expect(screen.getByRole('textbox', { name: 'Text' })).toBe(textarea)
    expect(document.activeElement).toBe(textarea)
    expect(textarea.style.color).toBe('rgb(43, 33, 28)')
    expect(textarea.style.textShadow).toBe('')
    expect(props.onCommit).not.toHaveBeenCalled()
  })

  it('should give a readable ink no halo', () => {
    const { textarea } = renderEditor({ stroke: '#e03131' })

    expect(textarea.style.color).toBe('rgb(224, 49, 49)')
    expect(textarea.style.textShadow).toBe('')
  })

  it('should sit over its paint at the view zoom, font size × zoom, and follow a pan while staying open and focused', () => {
    const onCommit = vi.fn()
    const props = { edit: { ...edit, text: 'ab' }, measurer: fakeTextMeasurer(), backdrop: DARK, onChange: vi.fn(), onCommit }
    const { rerender } = render(<TextEditor {...props} view={{ x: 10, y: -20, zoom: 2 }} />)
    const textarea = screen.getByRole('textbox', { name: 'Text' }) as HTMLTextAreaElement

    // (40, 50) drawing is ((40 − 10) × 2, (50 + 20) × 2) on screen.
    expect(textarea.style).toMatchObject({ left: '60px', top: '140px', fontSize: '48px', lineHeight: '60px', height: '60px', width: `${(24 + 24) * 2}px` })
    // The halo scales with the text, as the canvas paints it.
    expect(textarea.style.textShadow).toContain('12px')

    rerender(<TextEditor {...props} view={{ x: 0, y: -20, zoom: 2 }} />)

    expect(screen.getByRole('textbox', { name: 'Text' })).toBe(textarea)
    expect(textarea.style.left).toBe('80px')
    expect(document.activeElement).toBe(textarea)
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('should have no border, padding, background, resize handle or wrapping', () => {
    const { textarea } = renderEditor()

    expect(textarea.getAttribute('wrap')).toBe('off')
    expect(textarea.style.whiteSpace).toBe('pre')
    // jsdom drops `border-style: none`, so the zero width is what is checked.
    expect(textarea.style.borderWidth).toBe('0px')
    expect(textarea.style.padding).toBe('0px')
    expect(textarea.style.background).toBe('transparent')
    expect(textarea.style.resize).toBe('none')
    expect(textarea.style.overflow).toBe('hidden')
  })

  it('should grow with its content: lines × line height tall, widest line plus a caret allowance wide', () => {
    // Fake measurer: half the font size per character; 'abcd' at 24 px is 48 px.
    const { textarea } = renderEditor({ text: 'ab\nabcd\n' })

    expect(textarea.style.height).toBe('90px')
    expect(textarea.style.width).toBe(`${48 + 24}px`)
  })

  it('should report every change, newlines included', () => {
    const { textarea, onChange } = renderEditor()

    fireEvent.change(textarea, { target: { value: 'a\nb' } })

    expect(onChange).toHaveBeenCalledWith('a\nb')
  })

  it('should commit on Escape, preventDefault it and keep it from the page', () => {
    const { textarea, onCommit } = renderEditor()
    const onDocument = vi.fn()
    document.addEventListener('keydown', onDocument)

    const notCancelled = fireEvent.keyDown(textarea, { key: 'Escape' })

    document.removeEventListener('keydown', onDocument)
    expect(onCommit).toHaveBeenCalledTimes(1)
    expect(notCancelled).toBe(false)
    expect(onDocument).not.toHaveBeenCalled()
  })

  it('should leave Escape to an IME composition: no commit, not prevented', () => {
    const { textarea, onCommit } = renderEditor()

    const notCancelled = fireEvent.keyDown(textarea, { key: 'Escape', isComposing: true })

    expect(onCommit).not.toHaveBeenCalled()
    expect(notCancelled).toBe(true)
  })

  it('should leave Escape to an IME composition Safari reports only as keyCode 229', () => {
    const { textarea, onCommit } = renderEditor()

    const notCancelled = fireEvent.keyDown(textarea, { key: 'Escape', isComposing: false, keyCode: 229 })

    expect(onCommit).not.toHaveBeenCalled()
    expect(notCancelled).toBe(true)
  })

  it('should commit once when focus moves to another element of the page', () => {
    const { onCommit } = renderEditor()
    const other = document.createElement('button')
    document.body.appendChild(other)

    other.focus()

    other.remove()
    expect(onCommit).toHaveBeenCalledTimes(1)
  })

  it('should stay open when the window loses focus and the overlay is still the active element', () => {
    const { textarea, onCommit } = renderEditor()

    // Switching apps or tabs: the textarea gets a blur, but stays the document's active element.
    fireEvent.blur(textarea)

    expect(document.activeElement).toBe(textarea)
    expect(onCommit).not.toHaveBeenCalled()
  })

  for (const key of ['Delete', 'Backspace']) {
    it(`should keep ${key} for itself: not cancelled, never reaching the page`, () => {
      const { textarea, onCommit } = renderEditor({ text: 'abc' })
      const onDocument = vi.fn()
      document.addEventListener('keydown', onDocument)

      const notCancelled = fireEvent.keyDown(textarea, { key })

      document.removeEventListener('keydown', onDocument)
      expect(notCancelled).toBe(true)
      expect(onDocument).not.toHaveBeenCalled()
      expect(onCommit).not.toHaveBeenCalled()
    })
  }

  it('should type four spaces at the caret on Tab, the edit staying open and the page never seeing it (FS-KP5R3 R206)', () => {
    const { textarea, onChange, onCommit } = renderEditor({ text: 'ab' })
    textarea.setSelectionRange(1, 1)
    const onDocument = vi.fn()
    document.addEventListener('keydown', onDocument)

    const notCancelled = fireEvent.keyDown(textarea, { key: 'Tab' })

    document.removeEventListener('keydown', onDocument)
    expect(notCancelled).toBe(false)
    expect(onDocument).not.toHaveBeenCalled()
    expect(onChange).toHaveBeenCalledWith('a    b')
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('should leave Shift+Tab to the browser (R206)', () => {
    const { textarea, onChange } = renderEditor({ text: 'ab' })

    expect(fireEvent.keyDown(textarea, { key: 'Tab', shiftKey: true })).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('should leave plain Enter to the textarea, as a new line, the edit staying open (FS-KP5R3 R127)', () => {
    const { textarea, onCommit } = renderEditor()

    expect(fireEvent.keyDown(textarea, { key: 'Enter' })).toBe(true)
    expect(onCommit).not.toHaveBeenCalled()
  })

  for (const modifier of ['metaKey', 'ctrlKey', 'altKey', 'shiftKey']) {
    it(`should commit on Enter with ${modifier}, preventDefault it and keep it from the page (R128)`, () => {
      const { textarea, onCommit } = renderEditor({ text: 'ab' })
      const onDocument = vi.fn()
      document.addEventListener('keydown', onDocument)

      const notCancelled = fireEvent.keyDown(textarea, { key: 'Enter', [modifier]: true })

      document.removeEventListener('keydown', onDocument)
      expect(onCommit).toHaveBeenCalledTimes(1)
      expect(notCancelled).toBe(false)
      expect(onDocument).not.toHaveBeenCalled()
    })
  }

  it('should leave a modified Enter to an IME composition: no commit, not prevented', () => {
    const { textarea, onCommit } = renderEditor()

    expect(fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true, isComposing: true })).toBe(true)
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('should show the finish hint below itself as its description, its size not scaled by the zoom (R130)', () => {
    render(<TextEditor edit={{ ...edit, text: 'ab' }} measurer={fakeTextMeasurer()} backdrop={DARK} onChange={vi.fn()} onCommit={vi.fn()} view={{ x: 0, y: 0, zoom: 2 }} />)
    const textarea = screen.getByRole('textbox', { name: 'Text' })
    const hint = screen.getByText(/↵ to finish$/)

    expect(textarea).toHaveAccessibleDescription(hint.textContent!)
    // Left-aligned with the text at (80, 100) on screen, below its one 30px line at 2×.
    expect(hint.style.left).toBe('80px')
    expect(parseFloat(hint.style.top)).toBeGreaterThanOrEqual(100 + 30 * 2)
    expect(hint.style.fontSize).toBe('')
  })

  describe('the finish hint, shown on a first edit or when stuck (FS-KP5R3 R148–R150)', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it('should describe itself by the hint only while it shows, and show it again at three plain Enters, typing each', () => {
      vi.useFakeTimers()
      const { textarea } = renderEditor()
      const hint = screen.getByText(/↵ to finish$/)
      expect(textarea).toHaveAttribute('aria-describedby', hint.id)

      act(() => vi.advanceTimersByTime(3000))
      expect(screen.queryByText(/↵ to finish$/)).toBeNull()
      expect(textarea).not.toHaveAttribute('aria-describedby')

      // Each plain Enter left to the textarea, as its new line.
      for (let i = 0; i < 3; i++) expect(fireEvent.keyDown(textarea, { key: 'Enter' })).toBe(true)
      expect(textarea).toHaveAccessibleDescription(screen.getByText(/↵ to finish$/).textContent!)
    })

    it("should read the user's own record: none on open once the account has seen it", () => {
      window.localStorage.setItem('drawingFinishHintSeen:u1', '1')
      render(<TextEditor edit={edit} measurer={fakeTextMeasurer()} backdrop={DARK} onChange={vi.fn()} onCommit={vi.fn()} userId="u1" />)

      expect(screen.queryByText(/↵ to finish$/)).toBeNull()
      expect(screen.getByRole('textbox', { name: 'Text' })).not.toHaveAttribute('aria-describedby')
    })
  })
})
