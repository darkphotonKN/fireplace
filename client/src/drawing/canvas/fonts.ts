import { useEffect, useRef, useState } from 'react'
import { PLAIN_FAMILIES, TEXT_FONT_FAMILY, TEXT_SIZES, textFont, type Font, type FontFamilies } from '../model/text'

/**
 * Where the faces come from (FS-KP5R3 R107, R108): `layout.tsx` loads Lora and Caveat through
 * `next/font` and puts each family on `<html>` as a CSS variable. Plain is the system stack and needs
 * none. A canvas can't read a CSS variable, so its font string takes the family as the page resolved
 * it, the way `fireLook.ts` reads the colour tokens; an element simply uses the variable.
 *
 * A canvas also can't wait for a face (R109): until one has loaded it paints and measures in the
 * fallback, so the editor asks for the faces at mount and repaints and re-measures as each arrives.
 */
const FONT_VARIABLES: Readonly<Record<Exclude<Font, 'plain'>, string>> = {
  fireplace: '--font-lora',
  hand: '--font-caveat',
  code: '--font-jetbrains-mono',
}

/** What reading the families needs from a computed style. */
type VariableSource = Pick<CSSStyleDeclaration, 'getPropertyValue'>

/** Each face's family from a computed style; a missing or blank variable falls back to the Plain stack. */
export function readFontFamilies(style: VariableSource): FontFamilies {
  const family = (font: Exclude<Font, 'plain'>) => style.getPropertyValue(FONT_VARIABLES[font]).trim() || TEXT_FONT_FAMILY
  return { fireplace: family('fireplace'), plain: TEXT_FONT_FAMILY, hand: family('hand'), code: family('code') }
}

/** The page's families, read from `<html>`'s computed style now; the Plain stack for all where there is no page. */
export function documentFontFamilies(): FontFamilies {
  return typeof document === 'undefined' ? PLAIN_FAMILIES : readFontFamilies(getComputedStyle(document.documentElement))
}

/** What waiting for faces needs from the page's `document.fonts`. */
export type FaceLoader = Pick<FontFaceSet, 'load'>

/** The faces a canvas waits for; Plain is the system's own and always there. */
const WEB_FONTS = Object.keys(FONT_VARIABLES) as Exclude<Font, 'plain'>[]

/**
 * Asks `fonts` to load Fireplace, Hand and Code in their `families`, and calls `onArrive` once for each
 * face that loads (R109). A face that fails to load, or matches no face (its variable missing, so
 * the Plain stack), never arrives and shows nothing: its shapes stay in the fallback. Returns a stop,
 * after which nothing more is reported. No `fonts` (no page) asks for nothing.
 */
export function watchFaces(fonts: FaceLoader | undefined, families: FontFamilies, onArrive: (font: Font) => void): () => void {
  let watching = true
  for (const font of WEB_FONTS) {
    // A face loads whole, whatever the size it is asked for at.
    fonts?.load(textFont(TEXT_SIZES.S, font, families)).then(
      (faces) => watching && faces.length > 0 && onArrive(font),
      () => {},
    )
  }
  return () => {
    watching = false
  }
}

/**
 * The page's families for a canvas to paint with: next/font sets the variables on `<html>` before
 * any script runs, and they never change. The editor's measurer reads the same page
 * (`canvasTextMeasurer`), so paint and measure agree.
 *
 * At mount it asks for the faces (`watchFaces`). Each time one arrives the families come back as a
 * new object with the same values, since the canvas can now paint something it couldn't, so a paint
 * keyed on them repaints, and `onArrive` is told the face: at most once per face per mount.
 */
export function useFontFamilies(onArrive?: (font: Font) => void): FontFamilies {
  const [families, setFamilies] = useState(documentFontFamilies)
  const arrive = useRef(onArrive)
  useEffect(() => {
    arrive.current = onArrive
  }, [onArrive])
  useEffect(
    () =>
      watchFaces(typeof document === 'undefined' ? undefined : document.fonts, documentFontFamilies(), (font) => {
        setFamilies((now) => ({ ...now }))
        arrive.current?.(font)
      }),
    [],
  )
  return families
}

/**
 * The `font-family` an element shows `font` in: the same variable the canvas resolves, falling back
 * to the Plain stack as the canvas does. For the overlays and the panel's own words.
 */
export function cssFontFamily(font: Font): string {
  return font === 'plain' ? TEXT_FONT_FAMILY : `var(${FONT_VARIABLES[font]}, ${TEXT_FONT_FAMILY})`
}
