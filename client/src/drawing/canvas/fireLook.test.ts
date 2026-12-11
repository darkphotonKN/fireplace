import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { STYLE_PALETTE } from '../model/style'
import { contrastRatio } from './ink'
import { DARK_FALLBACK_LOOK, FALLBACK_LOOK, readFireLook, useFireLook } from './fireLook'
import { BROWSER_DARK_TOKENS, BROWSER_LIGHT_TOKENS, styleOf } from '../test/browserTokens'

const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../app/globals.css'), 'utf8')

/** The `--drawing-*` declarations of the first block whose selector is exactly `selector`. */
function drawingTokens(selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const body = new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`).exec(css)?.[1] ?? ''
  return Object.fromEntries([...body.matchAll(/(--drawing-[a-z-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]))
}

const LIGHT = drawingTokens(':root')
const DARK = drawingTokens('.dark')

describe('the fire tokens in globals.css', () => {
  it('should define every look token in both themes', () => {
    for (const name of ['--drawing-paper', '--drawing-grid', '--drawing-glow', '--drawing-accent', '--drawing-halo', '--drawing-ink-painted']) {
      expect(LIGHT[name], `:root ${name}`).toBeDefined()
      expect(DARK[name], `.dark ${name}`).toBeDefined()
    }
  })

  it('should hold the ink palette at the stored values in both themes, so a drawing reads the same in either', () => {
    const palette = (tokens: Record<string, string>) =>
      ['--drawing-ink', '--drawing-ink-coral', '--drawing-ink-peach', '--drawing-ink-rust', '--drawing-ink-amber'].map((name) => tokens[name])
    expect(palette(LIGHT)).toEqual(STYLE_PALETTE.strokes)
    expect(palette(DARK)).toEqual(STYLE_PALETTE.strokes)
  })

  it('should paint on papers nearer white and black, still warm (FS-KP5R3 R153)', () => {
    expect(LIGHT['--drawing-paper']).toBe('#FBF8F3')
    expect(DARK['--drawing-paper']).toBe('#1B1714')
    expect(FALLBACK_LOOK.paper).toBe('#fbf8f3')
    expect(DARK_FALLBACK_LOOK.paper).toBe('#1b1714')
  })

  it('should be what paints before the tokens are read: the light look', () => {
    expect(readFireLook(styleOf(LIGHT))).toEqual(FALLBACK_LOOK)
  })

  it('should be what the dark theme falls back to: the dark look', () => {
    expect(readFireLook(styleOf(DARK), DARK_FALLBACK_LOOK)).toEqual(DARK_FALLBACK_LOOK)
  })

  it('should halo only on the dark paper, with a halo that reads there and an accent that reads on both papers', () => {
    const light = readFireLook(styleOf(LIGHT))
    const dark = readFireLook(styleOf(DARK))

    expect(light.halo).toBeNull()
    expect(dark.halo).not.toBeNull()
    expect(contrastRatio(dark.halo!, dark.paper)).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(STYLE_PALETTE.strokes[0], dark.paper)).toBeLessThan(3)
    for (const look of [light, dark]) expect(contrastRatio(look.accent, look.paper)).toBeGreaterThanOrEqual(3)
  })
})

describe('readFireLook', () => {
  it('should fall back token by token to the light look where a token is missing', () => {
    expect(readFireLook(styleOf({ '--drawing-paper': '#000000' }))).toEqual({ ...FALLBACK_LOOK, paper: '#000000' })
    expect(readFireLook(styleOf({}))).toEqual(FALLBACK_LOOK)
  })

  it("should fall back token by token to the given theme's look, so the dark paper keeps its halo", () => {
    const reported = readFireLook(styleOf({ ...BROWSER_DARK_TOKENS, '--drawing-halo': 'oklch(90% 0.02 70)', '--drawing-accent': 'ember' }), DARK_FALLBACK_LOOK)
    expect(reported).toEqual({ ...readFireLook(styleOf(BROWSER_DARK_TOKENS)), halo: DARK_FALLBACK_LOOK.halo, accent: DARK_FALLBACK_LOOK.accent })
    expect(reported.halo).not.toBeNull()
  })

  it('should paint the ink as itself on the light paper and warm off-white on the dark paper (FS-KP5R3 R137, R141)', () => {
    expect(LIGHT['--drawing-ink-painted']).toBe('#2B211C')
    expect(DARK['--drawing-ink-painted']).toBe('#EADFCF')
    expect(readFireLook(styleOf(LIGHT)).inkPainted).toBe('#2b211c')
    expect(readFireLook(styleOf(DARK), DARK_FALLBACK_LOOK).inkPainted).toBe('#eadfcf')
  })

  it("should fall back to the theme's painted ink where its token is missing or unreadable", () => {
    expect(readFireLook(styleOf({})).inkPainted).toBe(FALLBACK_LOOK.inkPainted)
    expect(readFireLook(styleOf({ '--drawing-ink-painted': 'oklch(90% 0.02 70)' }), DARK_FALLBACK_LOOK).inkPainted).toBe('#eadfcf')
  })

  it('should read a halo of none as no halo, and trim what the browser reports', () => {
    expect(readFireLook(styleOf({ '--drawing-halo': ' #eadfcf ' })).halo).toBe('#eadfcf')
    expect(readFireLook(styleOf({ '--drawing-halo': 'none' })).halo).toBeNull()
  })

  it('should read the tokens the way the browser reports them as the tokens themselves, in both themes', () => {
    expect(readFireLook(styleOf(BROWSER_LIGHT_TOKENS))).toEqual(readFireLook(styleOf(LIGHT)))
    expect(readFireLook(styleOf(BROWSER_DARK_TOKENS))).toEqual(readFireLook(styleOf(DARK)))
  })

  it.each([
    ['rgba(236, 155, 95, .16)', '#ec9b5f29'],
    ['rgba(236,155,95,0.16)', '#ec9b5f29'],
    ['rgb(212, 87, 59)', '#d4573b'],
    ['rgba(212, 87, 59, 1)', '#d4573b'],
    ['rgb(212 87 59 / 8%)', '#d4573b14'],
    ['rgb(212 87 59 / 0.5)', '#d4573b80'],
    ['#D4573B', '#d4573b'],
    ['#E07A5F47', '#e07a5f47'],
    ['#E07A5FFF', '#e07a5f'],
    ['#abc', '#aabbcc'],
    ['#abcd', '#aabbccdd'],
  ])('should give %s as lowercase hex, %s, with alpha only where it is translucent', (reported, hex) => {
    expect(readFireLook(styleOf({ '--drawing-glow': reported })).glow).toBe(hex)
  })

  it.each(['rgba(2200', 'oklch(70% 0.1 40)', 'ember', '#ec9b5'])('should fall back where it cannot read a colour (%s)', (reported) => {
    expect(readFireLook(styleOf({ '--drawing-accent': reported })).accent).toBe(FALLBACK_LOOK.accent)
  })

  it('should fall back to an opaque paper where the paper token is translucent: ink contrast is judged on it', () => {
    expect(readFireLook(styleOf({ '--drawing-paper': 'rgba(34, 29, 25, .5)' })).paper).toBe(FALLBACK_LOOK.paper)
  })
})

describe('useFireLook', () => {
  let sheet: HTMLStyleElement

  afterEach(() => {
    // Unmounted first, so putting the theme back is no state update outside act.
    cleanup()
    sheet?.remove()
    document.documentElement.classList.remove('dark')
  })

  it("should read the shown theme's tokens, and again whenever the theme switches", async () => {
    sheet = document.createElement('style')
    sheet.textContent = ':root { --drawing-paper: #fbf7f0; } .dark { --drawing-paper: #221d19; --drawing-halo: #eadfcf; }'
    document.head.appendChild(sheet)
    const { result } = renderHook(() => useFireLook())
    expect(result.current.paper).toBe('#fbf7f0')

    await act(async () => document.documentElement.classList.add('dark'))
    expect(result.current).toMatchObject({ paper: '#221d19', halo: '#eadfcf' })

    await act(async () => document.documentElement.classList.remove('dark'))
    expect(result.current).toMatchObject({ paper: '#fbf7f0', halo: null })
  })

  it("should fall back to the dark look on the dark theme where a token can't be read", async () => {
    sheet = document.createElement('style')
    sheet.textContent = ':root { --drawing-paper: #fbf7f0; } .dark { --drawing-paper: #221d19; --drawing-halo: oklch(90% 0.02 70); }'
    document.head.appendChild(sheet)
    const { result } = renderHook(() => useFireLook())
    expect(result.current.halo).toBeNull()

    await act(async () => document.documentElement.classList.add('dark'))
    expect(result.current).toEqual({ ...DARK_FALLBACK_LOOK, paper: '#221d19' })
  })

  it('should keep the same look object when a class change leaves the tokens as they were', async () => {
    const { result } = renderHook(() => useFireLook())
    const before = result.current

    await act(async () => document.documentElement.classList.add('unrelated'))

    expect(result.current).toBe(before)
    document.documentElement.classList.remove('unrelated')
  })
})
