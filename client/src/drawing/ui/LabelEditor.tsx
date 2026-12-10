import { useLayoutEffect, useRef, type FocusEvent, type KeyboardEvent } from 'react'
import { haloTextShadow, labelInk, type Backdrop } from '../canvas/ink'
import type { LabelEditorLayout } from '../model/label'
import { TEXT_FONT_FAMILY } from '../model/text'

export interface LabelEditorProps {
  /** Where and how the text shows: the layout the finished Label will paint with. */
  layout: LabelEditorLayout
  text: string
  /** The shape's stroke colour and fill (`null` for none, and for a line), which pick its Label's ink. */
  stroke: string
  fill: string | null
  /** The paper the Label shows on, which decides its halo. */
  backdrop: Backdrop
  onChange: (text: string) => void
  /** Finish the edit, keeping what was typed. */
  onCommit: () => void
  /** Close the edit, leaving the Label as it was. */
  onCancel: () => void
}

/**
 * The Label editor: a bare `<textarea>` over the box `layout` gives, in canvas
 * coordinates (it sits in the editor, whose top-left is the canvas's), its
 * lines centred and, when the layout wraps (a box, not a line), wrapped at the layout's size, in the
 * shape's ink and halo. It scrolls only when
 * the layout says so, and never shows past its box. Where it sits is the caller's: this only
 * shows and keys the text. Unlike the text overlay, Enter finishes and Escape cancels.
 */
export function LabelEditor({ layout, text, stroke, fill, backdrop, onChange, onCommit, onCancel }: LabelEditorProps) {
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
    // Delete and Backspace edit the Label; they never reach the page's shape handlers.
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.stopPropagation()
      return
    }
    // Enter and Escape that belong to an IME composition are the IME's. Safari ends a
    // composition with isComposing already false, flagging that keydown only by keyCode 229.
    const composing = event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229
    if (composing) return
    // Shift+Enter is the textarea's own new line.
    const finish = event.key === 'Enter' && !event.shiftKey ? onCommit : event.key === 'Escape' ? onCancel : null
    if (!finish) return
    event.preventDefault()
    event.stopPropagation()
    finish()
  }

  // Focus leaving for another element of the page finishes the edit. The window itself losing
  // focus does not: the editor then stays the document's active element, ready for the user's return.
  const onBlur = (event: FocusEvent<HTMLTextAreaElement>) => {
    if (document.activeElement === event.currentTarget) return
    onCommit()
  }

  const { box, fontSize, lineHeight, scroll, wrap } = layout
  // The ink the canvas paints the finished Label in.
  const ink = labelInk(stroke, fill, backdrop)

  return (
    <textarea
      ref={ref}
      aria-label="Label"
      value={text}
      spellCheck={false}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      style={{
        position: 'absolute',
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        margin: 0,
        padding: 0,
        borderWidth: 0,
        borderStyle: 'none',
        outline: 'none',
        background: 'transparent',
        resize: 'none',
        // A box Label wraps at spaces to the box's width, a too-wide word broken, as the layout wraps
        // it; a line Label never wraps, breaking only at Shift+Enter.
        whiteSpace: wrap ? 'pre-wrap' : 'pre',
        overflowWrap: wrap ? 'break-word' : 'normal',
        textAlign: 'center',
        overflowX: 'hidden',
        overflowY: scroll ? 'auto' : 'hidden',
        // A scrollbar would narrow the text and wrap it differently from the painted Label.
        scrollbarWidth: 'none',
        // The same family, px size and line height the canvas paints the Label in.
        fontFamily: TEXT_FONT_FAMILY,
        fontSize,
        lineHeight: `${lineHeight}px`,
        color: ink.colour,
        textShadow: haloTextShadow(ink.halo),
      }}
    />
  )
}
