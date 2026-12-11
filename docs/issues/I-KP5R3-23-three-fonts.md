---
id: I-KP5R3-23
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 23: a Font group (Fireplace, Plain, Hand) stored per shape and used everywhere text is drawn or measured"
---
Implements FS-KP5R3 §Change: Three fonts

## What to Build

Pick a face for text and Labels; it paints, measures, edits, saves and reloads in that face.

- **The group (R103).** A Font segmented group after the size group: Fireplace, Plain, Hand,
  buttons "Font Fireplace/Plain/Hand", each word set in its own face, `aria-pressed`.
- **What has a font (R104).** Text, rectangles, ellipses and lines, exactly where `STYLE_KEYS`
  has `fontSize`; shows for any non-empty selection (`MIXED` when they differ) and the Current
  font with nothing selected.
- **Stored (R105).** Optional `font: "fireplace" | "hand"` per shape; Plain is no key; on read a
  present `font` must be `fireplace`, `plain` or `hand` (else unreadable); `plain` is written as
  absent. v3 stays.
- **Current font (R106).** New text, boxes and lines take it; it starts Plain each mount; a pick
  restyles the selection in one change and becomes the Current font.
- **Faces (R107).** Fireplace = the Lora `layout.tsx` already loads (`--font-lora`), 400,
  upright. Hand = Caveat added in `src/app/layout.tsx` via `next/font/google`: latin,
  `display: 'swap'`, `preload: false`, `variable: '--font-caveat'`, the variable on `<html>`
  beside Lora's. Plain = `TEXT_FONT_FAMILY`. Same S/M/L px.
- **One font string (R108).** Resolve each family from the root's computed style
  (`--font-lora`, `--font-caveat`) like `fireLook.ts` reads tokens, falling back to the Plain
  stack. `textFont(fontSize, font)` and `TextMeasurer.lineWidth(line, fontSize, font)` take the
  face; the painter, measurer, Label layout (`label.ts`) and both overlays use it. A font pick on
  text re-measures it in the same change (`resizeText`).
- **Thumbnails (R110).** Paint with whatever faces have loaded.

Waiting for faces to load and re-measuring is I-KP5R3-24. Until then, a face that isn't loaded
paints in the fallback until the next repaint.

## Acceptance Criteria

- [ ] Nothing selected: Font shows Fireplace, Plain, Hand in their own faces, Plain pressed.
- [ ] A selected text, box or line shows its face; a Plain text with a Hand box presses none.
- [ ] Hand on a text repaints it in Caveat and re-measures its box, one undo step; Undo restores.
- [ ] Fireplace on a labelled rectangle wraps and paints its Label in Lora; the Label editor is
      in Lora.
- [ ] After Hand with nothing selected, new text types and paints in Caveat, overlay matching.
- [ ] Plain stores no `font`; a Plain-only drawing serializes as before; old drawings unchanged.
- [ ] `"font": "comic"` is unreadable; `"font": "plain"` reads Plain and is written without it.
- [ ] `layout.tsx` declares Caveat with `preload: false` and `--font-caveat`; `package.json` gains
      nothing.
- [ ] A missing `--font-caveat` falls back to the Plain stack without throwing.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None

## Spec Reference

FS-KP5R3 §Change: Three fonts: R103–R108, R110.

## Files Expected

- `client/src/app/layout.tsx`
- `client/src/drawing/canvas/fonts.ts` (new: resolve families), `fonts.test.ts` (new)
- `client/src/drawing/model/text.ts`, `text.test.ts`
- `client/src/drawing/model/style.ts`, `style.test.ts`
- `client/src/drawing/model/shape.ts`
- `client/src/drawing/model/restyle.ts`, `restyle.test.ts`
- `client/src/drawing/model/label.ts`, `label.test.ts`
- `client/src/drawing/document/drawingDocument.ts`, `drawingDocument.test.ts`
- `client/src/drawing/canvas/canvasTextMeasurer.ts`, `canvasTextMeasurer.test.ts`
- `client/src/drawing/canvas/paint.ts`, `paint.test.ts`
- `client/src/drawing/editor/editorState.ts`, `editorState.test.ts`
- `client/src/drawing/ui/StylePanel.tsx`, `TextEditor.tsx`, `LabelEditor.tsx` and their tests
- `client/src/drawing/DrawingEditor.tsx`
- `client/src/drawing/test/fakeTextMeasurer.ts`, `thumbnail.ts` (measurer signature)

## TDD Approach

- RED: `parseDrawing` of a text with `"font": "comic"` is `unreadable`; `serializeDrawing` of a
  Plain text has no `font` key.
- GREEN: the document rules, then `textFont` and the measurer take the face.
