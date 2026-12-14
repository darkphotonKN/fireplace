import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PLAIN_FAMILIES, TEXT_FONT_FAMILY, type Font } from '../model/text'
import { styleOf } from '../test/browserTokens'
import { cssFontFamily, documentFontFamilies, readFontFamilies, useFontFamilies, watchFaces, type FaceLoader } from './fonts'

const app = resolve(dirname(fileURLToPath(import.meta.url)), '../../app')

/** As a browser's computed style reports next/font's variables: the hashed family, then its fallback. */
const LORA = "'__Lora_5c4a1e', '__Lora_Fallback_5c4a1e'"
const CAVEAT = "'__Caveat_9b1d3f', '__Caveat_Fallback_9b1d3f'"
const MONO = "'__JetBrains_Mono_2e8c7a', '__JetBrains_Mono_Fallback_2e8c7a'"

describe('readFontFamilies', () => {
  it('should read Fireplace from --font-lora, Hand from --font-caveat and Code from --font-jetbrains-mono, Plain always the Plain stack', () => {
    expect(readFontFamilies(styleOf({ '--font-lora': ` ${LORA}`, '--font-caveat': CAVEAT, '--font-jetbrains-mono': MONO }))).toEqual({
      fireplace: LORA,
      plain: TEXT_FONT_FAMILY,
      hand: CAVEAT,
      code: MONO,
    })
  })

  it('should fall back to the Plain stack, without throwing, where a variable is missing or blank', () => {
    expect(readFontFamilies(styleOf({ '--font-lora': LORA }))).toEqual({ ...PLAIN_FAMILIES, fireplace: LORA })
    expect(readFontFamilies(styleOf({ '--font-caveat': '  ' }))).toEqual(PLAIN_FAMILIES)
  })
})

describe('documentFontFamilies', () => {
  afterEach(() => {
    document.documentElement.style.removeProperty('--font-lora')
    document.documentElement.style.removeProperty('--font-caveat')
  })

  it('should read the page root, so a page without the layout gets the Plain stack', () => {
    expect(documentFontFamilies()).toEqual(PLAIN_FAMILIES)

    document.documentElement.style.setProperty('--font-caveat', CAVEAT)

    expect(documentFontFamilies().hand).toBe(CAVEAT)
  })
})

/**
 * A page's FontFaceSet whose loads settle when the test says: each `load` waits on its family's
 * promise, resolving with one face (it loaded), none (nothing matched) or rejecting (it failed).
 */
function fakeFaceLoader() {
  const pending = new Map<string, { resolve: (faces: FontFace[]) => void; reject: (error: Error) => void }>()
  const loader = {
    load: vi.fn((font: string) => new Promise<FontFace[]>((resolve, reject) => pending.set(font, { resolve, reject }))),
  } satisfies FaceLoader
  const settle = async (family: string, outcome: 'loaded' | 'nothing' | 'failed') => {
    const [, load] = [...pending].find(([font]) => font.includes(family)) ?? []
    if (outcome === 'failed') load?.reject(new Error('NetworkError'))
    else load?.resolve(outcome === 'loaded' ? [{} as FontFace] : [])
    // Let the load's handlers run.
    await act(async () => {})
  }
  return { loader, settle }
}

const FAMILIES = { ...PLAIN_FAMILIES, fireplace: LORA, hand: CAVEAT, code: MONO }

describe('watchFaces (R109)', () => {
  it('should ask the page for Fireplace, Hand and Code once each, in their resolved families, and Plain never', () => {
    const { loader } = fakeFaceLoader()

    watchFaces(loader, FAMILIES, () => {})

    expect(loader.load.mock.calls.map(([font]) => font).sort()).toEqual([`12px ${MONO}`, `12px ${LORA}`, `14.4px ${CAVEAT}`].sort())
  })

  it('should report each face that loads, once, and never one that fails or matches nothing', async () => {
    const { loader, settle } = fakeFaceLoader()
    const arrived = vi.fn<(font: Font) => void>()
    const errors = vi.spyOn(console, 'error')

    watchFaces(loader, FAMILIES, arrived)
    await settle('Caveat', 'loaded')
    await settle('Lora', 'failed')

    expect(arrived.mock.calls).toEqual([['hand']])
    expect(errors).not.toHaveBeenCalled()

    const nothing = fakeFaceLoader()
    watchFaces(nothing.loader, FAMILIES, arrived)
    await nothing.settle('Lora', 'nothing')

    expect(arrived).toHaveBeenCalledTimes(1)
  })

  it('should report nothing once stopped, and ask nothing of a page with no FontFaceSet', async () => {
    const { loader, settle } = fakeFaceLoader()
    const arrived = vi.fn()

    watchFaces(loader, FAMILIES, arrived)()
    await settle('Caveat', 'loaded')

    expect(arrived).not.toHaveBeenCalled()
    expect(() => watchFaces(undefined, FAMILIES, arrived)()).not.toThrow()
  })
})

describe('useFontFamilies (R109)', () => {
  afterEach(() => {
    Reflect.deleteProperty(document, 'fonts')
    document.documentElement.style.removeProperty('--font-caveat')
  })

  it('should hand back new families when a face arrives, so a paint keyed on them repaints, and tell onArrive once', async () => {
    const { loader, settle } = fakeFaceLoader()
    Object.defineProperty(document, 'fonts', { configurable: true, value: loader })
    document.documentElement.style.setProperty('--font-caveat', CAVEAT)
    const arrived = vi.fn<(font: Font) => void>()

    const { result, rerender } = renderHook(() => useFontFamilies(arrived))
    const before = result.current
    rerender()

    expect(result.current).toBe(before)

    await settle('Caveat', 'loaded')

    expect(result.current).not.toBe(before)
    expect(result.current).toEqual(before)
    expect(arrived.mock.calls).toEqual([['hand']])
  })
})

describe('cssFontFamily', () => {
  it('should set an element in the same face the canvas resolves, falling back to the Plain stack', () => {
    expect(cssFontFamily('fireplace')).toBe(`var(--font-lora, ${TEXT_FONT_FAMILY})`)
    expect(cssFontFamily('hand')).toBe(`var(--font-caveat, ${TEXT_FONT_FAMILY})`)
    expect(cssFontFamily('plain')).toBe(TEXT_FONT_FAMILY)
  })
})

describe('the faces in layout.tsx (R107)', () => {
  const layout = readFileSync(resolve(app, 'layout.tsx'), 'utf8')
  const pkg = JSON.parse(readFileSync(resolve(app, '../../package.json'), 'utf8'))

  it('should declare Caveat through next/font as --font-caveat, not preloaded, beside Lora on <html>', () => {
    const caveat = /const caveat = Caveat\(\{([^}]*)\}\)/.exec(layout)?.[1] ?? ''

    expect(layout).toMatch(/import \{[^}]*\bCaveat\b[^}]*\} from 'next\/font\/google'/)
    expect(caveat).toMatch(/preload: false/)
    expect(caveat).toMatch(/variable: '--font-caveat'/)
    expect(caveat).toMatch(/subsets: \['latin'\]/)
    expect(caveat).toMatch(/display: 'swap'/)
    expect(layout).toMatch(/className=\{`\$\{lora\.variable\} \$\{caveat\.variable\} \$\{jetbrainsMono\.variable\}`\}/)
  })

  it('should declare JetBrains Mono through next/font as --font-jetbrains-mono, not preloaded', () => {
    const mono = /const jetbrainsMono = JetBrains_Mono\(\{([^}]*)\}\)/.exec(layout)?.[1] ?? ''

    expect(layout).toMatch(/import \{[^}]*\bJetBrains_Mono\b[^}]*\} from 'next\/font\/google'/)
    expect(mono).toMatch(/preload: false/)
    expect(mono).toMatch(/variable: '--font-jetbrains-mono'/)
    expect(mono).toMatch(/subsets: \['latin'\]/)
    expect(mono).toMatch(/display: 'swap'/)
  })

  it('should add no package for the faces', () => {
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
    expect(deps.filter((name) => /caveat|fontsource|lora/i.test(name))).toEqual([])
  })
})
