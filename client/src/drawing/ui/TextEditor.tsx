import { useId, useLayoutEffect, useRef, type FocusEvent, type KeyboardEvent } from 'react'
import { cssFontFamily } from '../canvas/fonts'
import { haloTextShadow, inkHalo, type Backdrop } from '../canvas/ink'
import { START_VIEW, toScreen, type View } from '../canvas/view'
import type { TextEdit } from '../editor/editorState'
import { fontOf, measureTextBox, textLineHeight, type TextMeasurer } from '../model/text'
import { FinishHint } from './FinishHint'
import { isComposing, isFinishKey } from './finishKey'

export interface TextEditorProps {
  edit: TextEdit
  /** Sizes the overlay to its content, with the same measurer a commit uses. */
  measurer: TextMeasurer
  /** The paper the text shows on, which decides its halo. */
  backdrop: Backdrop
  onChange: (text: string) => void
  /** Finish the edit. */
  onCommit: () => void
  /** The view the canvas paints through: the overlay sits on the text's paint and follows it (R86). */
  view?: View
}

/**
 * The text-editing overlay: a bare `<textarea>` where the text paints through `view` (it sits in
 * the editor, whose top-left is the canvas's), in the text's face at its size times the zoom and
 * its colour, sized to its content so it never scrolls. A pan or zoom only moves it: it stays
 * open and focused (FS-KP5R3 R86). The caret, selection, IME and paste
 * are the browser's. Enter is a new line; Enter with ⌘, Ctrl, Alt or Shift finishes, as Escape does
 * (R127–R129), and a hint below the text says so (R130).
 */
export function TextEditor({ edit, measurer, backdrop, onChange, onCommit, view = START_VIEW }: TextEditorProps) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const hintId = useId()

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
    // Keys that belong to an IME composition are the IME's; plain Enter is the textarea's new line.
    if (isComposing(event.nativeEvent)) return
    // A modified Enter and Escape both finish the edit.
    if (!isFinishKey(event.nativeEvent) && event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    onCommit()
  }

  // Focus leaving for another element of the page finishes the edit, whatever that element is
  // (the toolbar, the style panel). The window itself losing focus does not: the
  // overlay then stays the document's active element, ready for the user's return.
  const onBlur = (event: FocusEvent<HTMLTextAreaElement>) => {
    if (document.activeElement === event.currentTarget) return
    onCommit()
  }

  const { at, text, fontSize, stroke, font } = edit
  const { width, height } = measureTextBox(text, fontSize, measurer, font)
  const { zoom } = view
  const screen = toScreen(view, at)

  return (
    <>
      <textarea
        ref={ref}
        aria-label="Text"
        aria-describedby={hintId}
        value={text}
        wrap="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        style={{
          position: 'absolute',
          left: screen.x,
          top: screen.y,
          // Room for the caret past the widest line, so the textarea never scrolls sideways.
          width: (Math.ceil(width) + fontSize) * zoom,
          height: height * zoom,
          margin: 0,
          padding: 0,
          borderWidth: 0,
          borderStyle: 'none',
          outline: 'none',
          background: 'transparent',
          resize: 'none',
          overflow: 'hidden',
          whiteSpace: 'pre',
          // The same face and px size the canvas font string uses (textFont), from the same variable.
          fontFamily: cssFontFamily(fontOf(edit)),
          fontSize: fontSize * zoom,
          lineHeight: `${textLineHeight(fontSize) * zoom}px`,
          // The text's own ink and, when too dark, its halo, as the canvas paints it after the edit.
          color: stroke,
          textShadow: haloTextShadow(inkHalo(stroke, backdrop), zoom),
        }}
      />
      {/* Left-aligned with the text, just below its last line. */}
      <FinishHint id={hintId} left={screen.x} top={screen.y + height * zoom} />
    </>
  )
}
