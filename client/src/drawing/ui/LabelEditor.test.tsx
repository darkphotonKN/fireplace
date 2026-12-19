import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { LabelEditorLayout } from '../model/label'
import { cssFontFamily } from '../canvas/fonts'
import { TEXT_FONT_FAMILY } from '../model/text'
import { LabelEditor } from './LabelEditor'
import type { Backdrop } from '../canvas/ink'
import { DARK_FALLBACK_LOOK, FALLBACK_LOOK } from '../canvas/fireLook'

// A dark paper that halos too-dark ink, as the canvas paints on in the dark theme.
const DARK: Backdrop = { paper: '#0b0d17', halo: '#cfd3e3', inkPainted: '#eadfcf' }

describe('LabelEditor', () => {
  const layout: LabelEditorLayout = { box: { x: 9, y: 10, width: 82, height: 40 }, fontSize: 16, lineHeight: 20, scroll: false, wrap: true }

  function renderEditor({ text = 'hi', stroke = '#1e1e1e', fill = null as string | null, at = layout, backdrop = DARK } = {}) {
    const onChange = vi.fn()
    const onCommit = vi.fn()
    const onCancel = vi.fn()
    render(<LabelEditor layout={at} text={text} stroke={stroke} fill={fill} backdrop={backdrop} onChange={onChange} onCommit={onCommit} onCancel={onCancel} />)
    return { textarea: screen.getByRole('textbox', { name: 'Label' }) as HTMLTextAreaElement, onChange, onCommit, onCancel }
  }

  /** Fires `init` on the textarea; returns whether it was left un-prevented, and whether the page saw it. */
  function press(textarea: HTMLTextAreaElement, init: Parameters<typeof fireEvent.keyDown>[1]) {
    const onDocument = vi.fn()
    document.addEventListener('keydown', onDocument)
    const notCancelled = fireEvent.keyDown(textarea, init)
    document.removeEventListener('keydown', onDocument)
    return { notCancelled, reachedPage: onDocument.mock.calls.length > 0 }
  }

  it('should open focused, caret at the end, over its layout box, centred, in the text font at the fitted size and its ink', () => {
    const { textarea } = renderEditor({ text: 'hello' })

    expect(document.activeElement).toBe(textarea)
    expect(textarea.selectionStart).toBe(5)
    expect(textarea.value).toBe('hello')
    expect(textarea.style).toMatchObject({
      position: 'absolute', left: '9px', top: '10px', width: '82px', height: '40px',
      fontSize: '16px', lineHeight: '20px', textAlign: 'center', whiteSpace: 'pre-wrap',
      padding: '0px', borderWidth: '0px', background: 'transparent', resize: 'none',
      color: 'rgb(30, 30, 30)', overflowY: 'hidden',
    })
    expect(textarea.style.fontFamily).toBe(TEXT_FONT_FAMILY)
    // Too dark for the dark paper, so on the halo the canvas paints Labels with.
    expect(textarea.style.textShadow).not.toBe('')
  })

  it('should type in the shape\'s face (FS-KP5R3 R108)', () => {
    render(<LabelEditor layout={layout} font="fireplace" text="hi" stroke="#1e1e1e" fill={null} backdrop={DARK} onChange={vi.fn()} onCommit={vi.fn()} onCancel={vi.fn()} />)

    expect((screen.getByRole('textbox', { name: 'Label' }) as HTMLTextAreaElement).style.fontFamily).toBe(cssFontFamily('fireplace'))
  })

  it('should sit over its paint at the view zoom, its box and font × zoom, and follow a pan while staying open and focused', () => {
    const props = { layout, text: 'hi', stroke: '#1e1e1e', fill: null, backdrop: DARK, onChange: vi.fn(), onCommit: vi.fn(), onCancel: vi.fn() }
    const { rerender } = render(<LabelEditor {...props} view={{ x: 0, y: 0, zoom: 2 }} />)
    const textarea = screen.getByRole('textbox', { name: 'Label' }) as HTMLTextAreaElement

    expect(textarea.style).toMatchObject({ left: '18px', top: '20px', width: '164px', height: '80px', fontSize: '32px', lineHeight: '40px' })

    rerender(<LabelEditor {...props} view={{ x: 9, y: 10, zoom: 2 }} />)

    expect(screen.getByRole('textbox', { name: 'Label' })).toBe(textarea)
    expect(textarea.style).toMatchObject({ left: '0px', top: '0px' })
    expect(document.activeElement).toBe(textarea)
    expect(props.onCommit).not.toHaveBeenCalled()
  })

  it('should scroll vertically only when the layout says the text overflows', () => {
    const { textarea } = renderEditor({ at: { ...layout, scroll: true } })

    expect(textarea.style.overflowY).toBe('auto')
    expect(textarea.style.overflowX).toBe('hidden')
  })

  it('should never wrap when the layout says so, as on a line, where only Enter breaks', () => {
    const { textarea } = renderEditor({ at: { ...layout, wrap: false } })

    expect(textarea.style).toMatchObject({ whiteSpace: 'pre', overflowX: 'hidden', overflowY: 'hidden' })
    expect(textarea.style.overflowWrap).not.toBe('break-word')
  })

  it('should give a too-dark ink no halo on a paper that has none', () => {
    expect(renderEditor({ backdrop: { paper: '#fbf7f0', halo: null, inkPainted: '#2B211C' } }).textarea.style.textShadow).toBe('')
  })

  it('should show an unfilled ink Label off-white with no halo on the dark paper, and as stored on the light (FS-KP5R3 R139)', () => {
    const dark = renderEditor({ stroke: '#2b211c', backdrop: DARK_FALLBACK_LOOK }).textarea
    expect(dark.style.color).toBe('rgb(234, 223, 207)')
    expect(dark.style.textShadow).toBe('')
    cleanup()

    const light = renderEditor({ stroke: '#2B211C', backdrop: FALLBACK_LOOK }).textarea
    expect(light.style.color).toBe('rgb(43, 33, 28)')
    expect(light.style.textShadow).toBe('')
  })

  it('should show an ink Label on an ink fill in black on the dark paper, judged on the painted fill', () => {
    expect(renderEditor({ stroke: '#2B211C', fill: '#2B211C', backdrop: DARK_FALLBACK_LOOK }).textarea.style.color).toBe('rgb(0, 0, 0)')
  })

  it('should give a readable ink no halo', () => {
    expect(renderEditor({ stroke: '#e03131' }).textarea.style.textShadow).toBe('')
  })

  it.each([
    // The ink the canvas paints the Label in on that fill.
    ['#2f9e44', '#2f9e44', 'rgb(0, 0, 0)'],
    ['#f08c00', '#ffffff', 'rgb(0, 0, 0)'],
    ['#1e1e1e', '#1e1e1e', 'rgb(255, 255, 255)'],
    ['#e03131', '#ffffff', 'rgb(224, 49, 49)'],
  ])('should show a %s Label on a %s fill in %s with no halo, as the canvas paints it', (stroke, fill, colour) => {
    const { textarea } = renderEditor({ stroke, fill })

    expect(textarea.style.color).toBe(colour)
    expect(textarea.style.textShadow).toBe('')
  })

  it('should report every change', () => {
    const { textarea, onChange } = renderEditor()

    fireEvent.change(textarea, { target: { value: 'a\nb' } })

    expect(onChange).toHaveBeenCalledWith('a\nb')
  })

  it('should type four spaces at the caret on Tab, the edit staying open and the page never seeing it (FS-KP5R3 R206)', () => {
    const { textarea, onChange, onCommit, onCancel } = renderEditor({ text: 'hi' })
    textarea.setSelectionRange(2, 2)

    expect(press(textarea, { key: 'Tab' })).toEqual({ notCancelled: false, reachedPage: false })
    expect(onChange).toHaveBeenCalledWith('hi    ')
    expect(onCommit).not.toHaveBeenCalled()
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('should leave Shift+Tab to the browser (R206)', () => {
    const { textarea, onChange } = renderEditor()

    expect(press(textarea, { key: 'Tab', shiftKey: true }).notCancelled).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('should leave plain Enter to the textarea, as a new line, the edit staying open (FS-KP5R3 R127)', () => {
    const { textarea, onCommit, onCancel } = renderEditor()

    expect(press(textarea, { key: 'Enter' }).notCancelled).toBe(true)
    expect(onCommit).not.toHaveBeenCalled()
    expect(onCancel).not.toHaveBeenCalled()
  })

  for (const modifier of ['metaKey', 'ctrlKey', 'altKey', 'shiftKey']) {
    it(`should finish on Enter with ${modifier}, preventDefault it and keep it from the page (R128)`, () => {
      const { textarea, onCommit, onCancel } = renderEditor()

      expect(press(textarea, { key: 'Enter', [modifier]: true })).toEqual({ notCancelled: false, reachedPage: false })
      expect(onCommit).toHaveBeenCalledTimes(1)
      expect(onCancel).not.toHaveBeenCalled()
    })
  }

  it('should cancel on Escape, preventDefault it and keep it from the page', () => {
    const { textarea, onCommit, onCancel } = renderEditor()

    expect(press(textarea, { key: 'Escape' })).toEqual({ notCancelled: false, reachedPage: false })
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onCommit).not.toHaveBeenCalled()
  })

  const composing = [
    { name: 'isComposing', init: { isComposing: true } },
    { name: 'keyCode 229 (Safari)', init: { isComposing: false, keyCode: 229 } },
  ]
  for (const key of ['Enter', 'Escape']) {
    for (const { name, init } of composing) {
      it(`should leave ${key} to an IME composition flagged by ${name}`, () => {
        const { textarea, onCommit, onCancel } = renderEditor()

        // Held ⌘ too: a composing Enter is the IME's even in its finishing form.
        expect(press(textarea, { key, metaKey: true, ...init }).notCancelled).toBe(true)
        expect(onCommit).not.toHaveBeenCalled()
        expect(onCancel).not.toHaveBeenCalled()
      })
    }
  }

  for (const key of ['Delete', 'Backspace']) {
    it(`should keep ${key} for itself, never reaching the page`, () => {
      const { textarea, onCommit } = renderEditor()

      expect(press(textarea, { key })).toEqual({ notCancelled: true, reachedPage: false })
      expect(onCommit).not.toHaveBeenCalled()
    })
  }

  it('should finish once when focus moves to another element, and stay open when only the window loses focus', () => {
    const { textarea, onCommit } = renderEditor()

    fireEvent.blur(textarea)
    expect(onCommit).not.toHaveBeenCalled()

    const other = document.createElement('button')
    document.body.appendChild(other)
    other.focus()
    other.remove()
    expect(onCommit).toHaveBeenCalledTimes(1)
  })

  it('should show the finish hint centred below its box as its description, its size not scaled by the zoom (R130)', () => {
    render(<LabelEditor layout={layout} text="hi" stroke="#1e1e1e" fill={null} backdrop={DARK} onChange={vi.fn()} onCommit={vi.fn()} onCancel={vi.fn()} view={{ x: 0, y: 0, zoom: 2 }} />)
    const textarea = screen.getByRole('textbox', { name: 'Label' })
    const hint = screen.getByText(/↵ to finish$/)

    expect(textarea).toHaveAccessibleDescription(hint.textContent!)
    // The box (9, 10, 82 × 40) is (18, 20, 164 × 80) on screen at 2×: centred on x 100, below y 100.
    expect(hint.style.left).toBe('100px')
    expect(hint.style.transform).toBe('translateX(-50%)')
    expect(hint.style.top).toBe('100px')
    expect(hint.style.fontSize).toBe('')
  })

  describe('the finish hint, shown on a first edit or when stuck (FS-KP5R3 R148–R151)', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it("should show none on open once the user's account has seen it, and show it again at two combinations that do nothing, neither prevented nor kept from the page", () => {
      vi.useFakeTimers()
      window.localStorage.setItem('drawingFinishHintSeen:u1', '1')
      render(<LabelEditor layout={layout} text="hi" stroke="#1e1e1e" fill={null} backdrop={DARK} onChange={vi.fn()} onCommit={vi.fn()} onCancel={vi.fn()} userId="u1" />)
      const textarea = screen.getByRole('textbox', { name: 'Label' }) as HTMLTextAreaElement
      expect(screen.queryByText(/↵ to finish$/)).toBeNull()
      expect(textarea).not.toHaveAttribute('aria-describedby')

      for (const init of [{ key: 's', metaKey: true }, { key: 'j', ctrlKey: true }]) {
        expect(press(textarea, init)).toEqual({ notCancelled: true, reachedPage: true })
        act(() => vi.advanceTimersByTime(0))
      }
      expect(textarea).toHaveAccessibleDescription(screen.getByText(/↵ to finish$/).textContent!)
    })

    it('should not count a combination that typed into the Label', () => {
      vi.useFakeTimers()
      window.localStorage.setItem('drawingFinishHintSeen', '1')
      const { textarea } = renderEditor()

      press(textarea, { key: 's', metaKey: true })
      act(() => vi.advanceTimersByTime(0))
      press(textarea, { key: 'ß', altKey: true })
      fireEvent.change(textarea, { target: { value: 'hiß' } })
      act(() => vi.advanceTimersByTime(0))

      expect(screen.queryByText(/↵ to finish$/)).toBeNull()
    })
  })
})
