import { describe, expect, it } from 'vitest'
import { STYLE_PALETTE } from '../model/style'
import { DARK_FALLBACK_LOOK, FALLBACK_LOOK } from './fireLook'
import { contrastRatio, paintedColour } from './ink'
import { chosenLook, paperOf, papersOf, type Theme } from './papers'

const LOOKS: Record<Theme, typeof FALLBACK_LOOK> = { light: FALLBACK_LOOK, dark: DARK_FALLBACK_LOOK }

describe('the papers (FS-KP5R3 R155)', () => {
  it.each([
    ['light', [['warm', 'Warm', '#fbf8f3'], ['white', 'White', '#ffffff'], ['snow', 'Snow', '#f7f8fa'], ['ivory', 'Ivory', '#f7f3ea'], ['mist', 'Mist', '#eeeff0'], ['stone', 'Stone', '#e3e3e1']]],
    ['dark', [['warm', 'Warm', '#1b1714'], ['black', 'Black', '#000000'], ['midnight', 'Midnight', '#121a2b'], ['plum', 'Plum', '#1d1626'], ['slate', 'Slate', '#22262c'], ['umber', 'Umber', '#2b211a']]],
  ] as const)('should offer the %s theme six papers in order, Warm first as the look\'s own paper', (theme, papers) => {
    expect(papersOf(theme, LOOKS[theme]).map(({ id, name, value }) => [id, name, value])).toEqual(papers)
  })

  it("should take Warm's value from the look it is given, so the token tunes it", () => {
    expect(papersOf('light', { ...FALLBACK_LOOK, paper: '#fafafa' })[0].value).toBe('#fafafa')
  })

  it.each(['light', 'dark'] as const)('should keep every %s paper opaque #rrggbb', (theme) => {
    for (const { value } of papersOf(theme, LOOKS[theme])) expect(value).toMatch(/^#[0-9a-f]{6}$/)
  })
})

describe('the contrast on every paper (FS-KP5R3 R156)', () => {
  it.each(['light', 'dark'] as const)('should keep the %s accent at 3:1 or more on every paper of its theme', (theme) => {
    for (const { name, value } of papersOf(theme, LOOKS[theme])) {
      expect(contrastRatio(LOOKS[theme].accent, value), name).toBeGreaterThanOrEqual(3)
    }
  })

  it('should paint every palette ink at 3:1 or more on every dark paper, so none needs the halo', () => {
    for (const { id, name, value } of papersOf('dark', DARK_FALLBACK_LOOK)) {
      const look = chosenLook('dark', DARK_FALLBACK_LOOK, id)
      expect(look.paper).toBe(value)
      for (const ink of STYLE_PALETTE.strokes) {
        expect(contrastRatio(paintedColour(ink, look), look.paper), `${ink} on ${name}`).toBeGreaterThanOrEqual(3)
      }
    }
  })
})

describe('paperOf (FS-KP5R3 R160)', () => {
  it.each([
    ['light', 'snow', 'snow'],
    ['dark', 'midnight', 'midnight'],
    ['light', 'warm', 'warm'],
    ['light', 'slate', 'warm'],
    ['dark', 'snow', 'warm'],
    ['light', 'nonsense', 'warm'],
    ['light', 'Snow', 'warm'],
    ['dark', null, 'warm'],
  ] as const)('should read the %s record %s as %s', (theme, record, id) => {
    expect(paperOf(theme, record)).toBe(id)
  })
})

describe('chosenLook (FS-KP5R3 R157, R158)', () => {
  it("should replace the paper and drop the glow on a flat paper, keeping the theme's accent, grid, halo and painted ink", () => {
    expect(chosenLook('dark', DARK_FALLBACK_LOOK, 'midnight')).toEqual({ ...DARK_FALLBACK_LOOK, paper: '#121a2b', glow: null })
    expect(chosenLook('light', FALLBACK_LOOK, 'stone')).toEqual({ ...FALLBACK_LOOK, paper: '#e3e3e1', glow: null })
  })

  it('should keep the look itself, glow and all, on Warm', () => {
    expect(chosenLook('light', FALLBACK_LOOK, 'warm')).toBe(FALLBACK_LOOK)
    expect(chosenLook('dark', DARK_FALLBACK_LOOK, 'warm')).toBe(DARK_FALLBACK_LOOK)
  })

  it("should keep the look itself on another theme's paper, so a stale id falls back to Warm", () => {
    expect(chosenLook('light', FALLBACK_LOOK, 'midnight')).toBe(FALLBACK_LOOK)
    expect(chosenLook('dark', DARK_FALLBACK_LOOK, 'snow')).toBe(DARK_FALLBACK_LOOK)
  })
})
