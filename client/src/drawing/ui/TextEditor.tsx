import { useLayoutEffect, useRef, type FocusEvent, type KeyboardEvent } from 'react'
import { haloTextShadow, inkHalo, type Backdrop } from '../canvas/ink'
import type { TextEdit } from '../editor/editorState'
import { measureTextBox, TEXT_FONT_FAMILY, textLineHeight, type TextMeasurer } from '../model/text'

export interface TextEditorProps {
  edit: TextEdit
  /** Sizes the overlay to its content, with the same measurer a commit uses. */
  measurer: TextMeasurer
  /** The paper the text shows on, which decides its halo. */
  backdrop: Backdrop
  onChange: (text: string) => void
  /** Finish the edit. */
  onCommit: () => void
}

/**
 * The text-editing overlay: a bare `<textarea>` at the text's canvas coordinates
 * (it sits in the editor, whose top-left is the canvas's), in the text's
 * font and colour, sized to its content so it never scrolls. The caret, selection, IME and paste
 * are the browser's.
 */
export function TextEditor({ edit, measurer, backdrop, onChange, onCommit }: TextEditorProps) {
  const ref = useRef<HTMLTextAreaElement>(null)

  // Focused on open, caret at the end.
  useLayoutEffect(() => {
    const textarea = ref.current
    if (!textarea) return
    textarea.focus()
    const end = textarea.value.length
    textarea.setSelectionRange(end, end)
  }, [])

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Delete and Backspace edit the text; they never reach the page's shape handlers.
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.stopPropagation()
      return
    }
    // Escape finishes the edit, unless it belongs to an IME composition. Safari ends a
    // composition with isComposing already false, flagging that keydown only by keyCode 229.
    const composing = event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229
    if (event.key === 'Escape' && !composing) {
      event.preventDefault()
      event.stopPropagation()
      onCommit()
    }
  }

  // Focus leaving for another element of the page finishes the edit, whatever that element is
  // (the toolbar, the style panel). The window itself losing focus does not: the
  // overlay then stays the document's active element, ready for the user's return.
  const onBlur = (event: FocusEvent<HTMLTextAreaElement>) => {
    if (document.activeElement === event.currentTarget) return
    onCommit()
  }

  const { at, text, fontSize, stroke } = edit
  const { width, height } = measureTextBox(text, fontSize, measurer)

  return (
    <textarea
      ref={ref}
      aria-label="Text"
      value={text}
      wrap="off"
      spellCheck={false}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      style={{
        position: 'absolute',
        left: at.x,
        top: at.y,
        // Room for the caret past the widest line, so the textarea never scrolls sideways.
        width: Math.ceil(width) + fontSize,
        height,
        margin: 0,
        padding: 0,
        borderWidth: 0,
        borderStyle: 'none',
        outline: 'none',
        background: 'transparent',
        resize: 'none',
        overflow: 'hidden',
        whiteSpace: 'pre',
        // The same family and px size the canvas font string uses (textFont).
        fontFamily: TEXT_FONT_FAMILY,
        fontSize,
        lineHeight: `${textLineHeight(fontSize)}px`,
        // The text's own ink and, when too dark, its halo, as the canvas paints it after the edit.
        color: stroke,
        textShadow: haloTextShadow(inkHalo(stroke, backdrop)),
      }}
    />
  )
}
