import { describe, expect, it } from 'vitest'
import { DEFAULT_CURRENT_STYLE, DEFAULT_STYLE, STYLE_PALETTE } from './style'

describe('STYLE_PALETTE', () => {
  const colours = ['#2B211C', '#E07A5F', '#F2A98A', '#B9583F', '#EC9B5F']

  it('should offer the fire ink palette in order: the ink, coral, peach, rust, amber', () => {
    expect(STYLE_PALETTE.strokes).toEqual(colours)
  })

  it('should offer none, then the same colours, for fill', () => {
    expect(STYLE_PALETTE.fills).toEqual([null, ...colours])
  })

  it('should offer thin 1, medium 2 and thick 4 px widths', () => {
    expect(STYLE_PALETTE.widths).toEqual([
      { name: 'thin', value: 1 },
      { name: 'medium', value: 2 },
      { name: 'thick', value: 4 },
    ])
  })

  it('should contain the default style, so the panel shows it active on first load', () => {
    expect(STYLE_PALETTE.strokes).toContain(DEFAULT_STYLE.stroke)
    expect(STYLE_PALETTE.fills).toContain(DEFAULT_STYLE.fill)
    expect(STYLE_PALETTE.widths.find((w) => w.value === DEFAULT_STYLE.strokeWidth)?.name).toBe('medium')
  })

  it('should offer font sizes S 12, M 16, L 24 and XL 36 px, the text sizes', () => {
    expect(STYLE_PALETTE.fontSizes).toEqual([
      { name: 'S', value: 12 },
      { name: 'M', value: 16 },
      { name: 'L', value: 24 },
      { name: 'XL', value: 36 },
    ])
  })
})

describe('DEFAULT_CURRENT_STYLE', () => {
  it('should be the default shape style at font size M, in Plain (FS-KP5R3 R106)', () => {
    expect(DEFAULT_CURRENT_STYLE).toEqual({ ...DEFAULT_STYLE, fontSize: 16, font: 'plain' })
    expect(DEFAULT_STYLE).not.toHaveProperty('font')
    expect(STYLE_PALETTE.fontSizes.find((s) => s.value === DEFAULT_CURRENT_STYLE.fontSize)?.name).toBe('M')
  })
})
