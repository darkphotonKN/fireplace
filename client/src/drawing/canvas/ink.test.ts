import { describe, expect, it } from 'vitest'
import { contrastRatio, haloTextShadow, inkHalo, labelInk, paintedColour, paintedInk, type Backdrop } from './ink'
import { DARK_FALLBACK_LOOK, FALLBACK_LOOK } from './fireLook'

// A dark paper that halos too-dark ink, and a light one that halos nothing. Arbitrary values: the
// rule is under test here, the fire tokens in fireLook.test.ts.
const DARK: Backdrop = { paper: '#0b0d17', halo: '#cfd3e3', inkPainted: '#2B211C' }
const LIGHT: Backdrop = { paper: '#fbf7f0', halo: null, inkPainted: '#2B211C' }

describe('contrastRatio (WCAG 2)', () => {
  it.each([
    ['#000000', '#ffffff', 21],
    ['#ffffff', '#000000', 21],
    ['#777777', '#777777', 1],
    ['#1E1E1E', '#1e1e1e', 1],
  ])('should give %s against %s a ratio of %d', (a, b, ratio) => {
    expect(contrastRatio(a, b)).toBeCloseTo(ratio, 6)
  })
})

describe('inkHalo', () => {
  it.each([
    ['#1e1e1e', DARK.halo],
    ['#e03131', null],
    ['#1971c2', null], // ≈3.9:1
    ['#9c36b5', null], // ≈3.3:1
    ['#ffffff', null],
    ['#000000', DARK.halo],
    ['#0b0d17', DARK.halo], // the paper itself
    ['#1E1E1E', DARK.halo], // either case
    ['#123456', DARK.halo], // ≈1.5:1
    ['#5e5e5e', DARK.halo], // ≈2.99:1, just below
    ['#5f5f5f', null], // ≈3.03:1, just above
  ])('should give stored %s on the dark paper the halo %s', (stored, halo) => {
    expect(inkHalo(stored, DARK)).toBe(halo)
  })

  it.each(['#1e1e1e', '#fbf7f0', '#ffffff', '#f2a98a'])('should never halo %s on a paper with no halo', (stored) => {
    expect(inkHalo(stored, LIGHT)).toBeNull()
  })
})

describe('haloTextShadow', () => {
  it('should stack the halo three times, blurred 6px, and give none for no halo', () => {
    expect(haloTextShadow('#cfd3e3')).toBe('0 0 6px #cfd3e3, 0 0 6px #cfd3e3, 0 0 6px #cfd3e3')
    expect(haloTextShadow(null)).toBeUndefined()
  })
})

describe('labelInk', () => {
  const PALETTE = ['#1e1e1e', '#e03131', '#2f9e44', '#1971c2', '#f08c00', '#9c36b5', '#868e96', '#ffffff']

  it.each([
    ['#2f9e44', '#2f9e44', '#000000'],
    ['#f08c00', '#ffffff', '#000000'],
    // Readable on its fill (≥ 4.5:1): the stroke colour, kept as given.
    ['#e03131', '#ffffff', '#e03131'],
    ['#1E1E1E', '#ffffff', '#1E1E1E'],
    ['#ffffff', '#1971c2', '#ffffff'],
    // Not readable: whichever of black and white reads better on the fill.
    ['#1e1e1e', '#1e1e1e', '#ffffff'],
    ['#1e1e1e', '#e03131', '#000000'], // black ≈4.6:1 just beats white ≈4.5:1 on red
    ['#9c36b5', '#1971c2', '#ffffff'],
    ['#ffffff', '#f08c00', '#000000'],
  ])('should paint a %s-stroked Label on a %s fill in %s, with no halo', (stroke, fill, colour) => {
    expect(labelInk(stroke, fill, DARK)).toEqual({ colour, halo: null })
  })

  it('should give at least 4.5:1 on every fill for every stroke, never haloed', () => {
    const fills = [...PALETTE, '#808080', '#767676', '#5a5a5a', '#00ff00', '#3355aa', '#FFD43B', '#E07A5F', '#F2A98A']
    for (const fill of fills) {
      for (const stroke of PALETTE) {
        const { colour, halo } = labelInk(stroke, fill, DARK)
        expect(contrastRatio(colour, fill), `${stroke} on ${fill}`).toBeGreaterThanOrEqual(4.5)
        expect(halo).toBeNull()
      }
    }
  })

  it.each(PALETTE)('should paint a %s Label with no fill in its stroke colour, on the halo only when too dark for the paper', (stroke) => {
    expect(labelInk(stroke, null, DARK)).toEqual({ colour: stroke, halo: inkHalo(stroke, DARK) })
    expect(labelInk(stroke, null, LIGHT)).toEqual({ colour: stroke, halo: null })
  })
})

// The fire look's real papers: the fallbacks, which fireLook.test.ts holds equal to the tokens.
describe("on the fire look's papers (FS-KP5R3 R112)", () => {
  it('should keep the contrasts the look was tuned to', () => {
    expect(contrastRatio(FALLBACK_LOOK.accent, FALLBACK_LOOK.paper)).toBeCloseTo(3.48, 2)
    expect(contrastRatio('#2B211C', FALLBACK_LOOK.paper)).toBeCloseTo(13.6, 1)
    expect(contrastRatio('#B9583F', FALLBACK_LOOK.paper)).toBeCloseTo(4.0, 1)
    expect(contrastRatio(DARK_FALLBACK_LOOK.accent, DARK_FALLBACK_LOOK.paper)).toBeCloseTo(5.64, 2)
    expect(contrastRatio('#2B211C', DARK_FALLBACK_LOOK.halo!)).toBeCloseTo(11.9, 1)
    expect(contrastRatio('#2B211C', DARK_FALLBACK_LOOK.paper)).toBeCloseTo(1.02, 2)
    expect(contrastRatio('#B9583F', DARK_FALLBACK_LOOK.paper)).toBeCloseTo(3.47, 2)
  })

  it.each([
    ['ink', '#2B211C', true],
    ['coral', '#E07A5F', false],
    ['peach', '#F2A98A', false],
    ['rust', '#B9583F', false],
    ['amber', '#EC9B5F', false],
  ])('should keep %s (%s) in its halo class: on the dark paper haloed = %s, on the light paper never', (_, ink, haloed) => {
    expect(inkHalo(ink, DARK_FALLBACK_LOOK)).toBe(haloed ? DARK_FALLBACK_LOOK.halo : null)
    expect(inkHalo(ink, FALLBACK_LOOK)).toBeNull()
  })
})

describe('the ink as painted (FS-KP5R3 R137–R140)', () => {
  it.each(['#2B211C', '#2b211c'])('should paint the ink %s warm off-white on the dark paper, and as stored on the light', (ink) => {
    expect(paintedColour(ink, DARK_FALLBACK_LOOK)).toBe('#eadfcf')
    expect(paintedColour(ink, FALLBACK_LOOK)).toBe(ink)
  })

  it.each(['#E07A5F', '#F2A98A', '#B9583F', '#EC9B5F', '#000000', '#2B211D'])('should paint any other colour, %s, as stored', (stored) => {
    expect(paintedColour(stored, DARK_FALLBACK_LOOK)).toBe(stored)
    expect(paintedColour(stored, FALLBACK_LOOK)).toBe(stored)
  })

  it.each([
    ['ink', '#2B211C', { colour: '#eadfcf', halo: null }],
    ['coral', '#E07A5F', { colour: '#E07A5F', halo: null }],
    ['rust', '#B9583F', { colour: '#B9583F', halo: null }],
    ['an off-palette black', '#000000', { colour: '#000000', halo: DARK_FALLBACK_LOOK.halo }],
  ])('should paint %s on the dark paper in its painted colour, on the halo only when that is too dark', (_, stored, ink) => {
    expect(paintedInk(stored, DARK_FALLBACK_LOOK)).toEqual(ink)
  })

  it('should paint the ink on the light paper as today: as stored, with no halo', () => {
    expect(paintedInk('#2B211C', FALLBACK_LOOK)).toEqual({ colour: '#2B211C', halo: null })
  })

  it('should decide a Label on the painted colours: unfilled ink is off-white with no halo, ink on an ink fill takes black', () => {
    expect(labelInk('#2B211C', null, DARK_FALLBACK_LOOK)).toEqual({ colour: '#eadfcf', halo: null })
    expect(labelInk('#2b211c', '#2B211C', DARK_FALLBACK_LOOK)).toEqual({ colour: '#000000', halo: null })
    // A light ink on the light paper's ink fill still takes white, as today.
    expect(labelInk('#2B211C', '#2B211C', FALLBACK_LOOK)).toEqual({ colour: '#ffffff', halo: null })
  })

  it.each([
    ['coral', '#E07A5F', '#000000'],
    ['peach', '#F2A98A', '#000000'],
    ['white', '#ffffff', '#000000'],
  ])('should judge a %s Label on an ink fill against the painted #EADFCF on the dark paper', (_, stroke, colour) => {
    expect(labelInk(stroke, '#2B211C', DARK_FALLBACK_LOOK)).toEqual({ colour, halo: null })
  })
})
