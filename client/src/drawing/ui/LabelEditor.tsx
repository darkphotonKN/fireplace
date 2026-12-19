import { useId, useLayoutEffect, useRef, type FocusEvent, type KeyboardEvent } from 'react'
import { cssFontFamily } from '../canvas/fonts'
import { haloTextShadow, labelInk, type Backdrop } from '../canvas/ink'
import { START_VIEW, toScreen, type View } from '../canvas/view'
import type { LabelEditorLayout } from '../model/label'
import { faceSize, type Font } from '../model/text'
import { FinishHint } from './FinishHint'
import { isComposing, isFinishKey } from './finishKey'
import { isIndentKey, typeIndent } from './tabIndent'
import { useFinishHint } from './useFinishHint'

export interface LabelEditorProps {
  /** Where and how the text shows: the layout the finished Label will paint with. */
  layout: LabelEditorLayout
  /** The shape's face, which its Label is laid out and painted in. Absent is Plain. */
  font?: Font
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
  /** The signed-in user, whose record says whether the finish hint shows on open (R149). Absent is no user known. */
  userId?: string
  /** The view the canvas paints through: the editor sits on the Label's paint and follows it (R86). */
  view?: View
}

/**
 * The Label editor: a bare `<textarea>` over the box `layout` gives, in drawing space, shown where
 * it paints through `view` at the zoom's size (it sits in the editor, whose top-left is the
 * canvas's; a pan or zoom only moves it, FS-KP5R3 R86), its lines centred and, when the layout wraps (a box, not a line), wrapped at the layout's size, in the
 * shape's ink and halo. It scrolls only when
 * the layout says so, and never shows past its box. Where it sits is the caller's: this only
 * shows and keys the text. Enter is a new line, Tab four spaces (R206), and Enter with ⌘, Ctrl,
 * Alt or Shift finishes, as in
 * the text overlay, but Escape cancels (FS-KP5R3 R127–R129); a hint below the box says so on a first edit or when
 * the user seems stuck (R130, R147–R151).
 */
export function LabelEditor({
  layout,
  font = 'plain',
  text,
  stroke,
  fill,
  backdrop,
  onChange,
  onCommit,
  onCancel,
  userId,
  view = START_VIEW,
}: LabelEditorProps) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const hintId = useId()
  const hint = useFinishHint(userId)

  // Focused on open, caret at the end.
  useLayoutEffect(() => {
    const textarea = ref.current
    if (!textarea) return
    textarea.focus()
    const end = textarea.value.length
    textarea.setSelectionRange(end, end)
  }, [])

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Counted for the finish hint (R150) before anything else sees it; never prevented or stopped there.
    hint.keyDown(event.nativeEvent)
    // Delete and Backspace edit the Label; they never reach the page's shape handlers.
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.stopPropagation()
      return
    }
    // Keys that belong to an IME composition are the IME's; plain Enter is the textarea's new line.
    if (isComposing(event.nativeEvent)) return
    // Tab indents and keeps the edit open, rather than moving focus away and finishing it (R206).
    if (isIndentKey(event.nativeEvent)) {
      event.preventDefault()
      event.stopPropagation()
      typeIndent(event.currentTarget)
      return
    }
    const finish = isFinishKey(event.nativeEvent) ? onCommit : event.key === 'Escape' ? onCancel : null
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
  const { zoom } = view
  const at = toScreen(view, box)

  return (
    <>
      <textarea
        ref={ref}
        aria-label="Label"
        aria-describedby={hint.phase ? hintId : undefined}
        value={text}
        spellCheck={false}
        onChange={(event) => {
          hint.changed()
          onChange(event.target.value)
        }}
        onPaste={hint.interrupted}
        onCut={hint.interrupted}
        onCompositionStart={hint.interrupted}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        style={{
          position: 'absolute',
          left: at.x,
          top: at.y,
          width: box.width * zoom,
          height: box.height * zoom,
          margin: 0,
          padding: 0,
          borderWidth: 0,
          borderStyle: 'none',
          outline: 'none',
          background: 'transparent',
          resize: 'none',
          // A box Label wraps at spaces to the box's width, a too-wide word broken, as the layout wraps
          // it; a line Label never wraps, breaking only at Enter.
          whiteSpace: wrap ? 'pre-wrap' : 'pre',
          overflowWrap: wrap ? 'break-word' : 'normal',
          textAlign: 'center',
          overflowX: 'hidden',
          overflowY: scroll ? 'auto' : 'hidden',
          // A scrollbar would narrow the text and wrap it differently from the painted Label.
          scrollbarWidth: 'none',
          // The same face, px size and line height the canvas paints the Label in.
          fontFamily: cssFontFamily(font),
          fontSize: faceSize(fontSize, font) * zoom,
          lineHeight: `${lineHeight * zoom}px`,
          color: ink.colour,
          textShadow: haloTextShadow(ink.halo, zoom),
        }}
      />
      {/* Centred under the box, as its lines are, while it shows (R148). */}
      {hint.phase && (
        <FinishHint id={hintId} left={at.x + (box.width * zoom) / 2} top={at.y + box.height * zoom} centred fading={hint.phase === 'fading'} />
      )}
    </>
  )
}
