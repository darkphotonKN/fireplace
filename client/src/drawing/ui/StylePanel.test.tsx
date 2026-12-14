import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MIXED } from '../model/restyle'
import { DEFAULT_CURRENT_STYLE, STYLE_PALETTE } from '../model/style'
import { cssFontFamily } from '../canvas/fonts'
import { DARK_FALLBACK_LOOK, FALLBACK_LOOK } from '../canvas/fireLook'
import { StylePanel } from './StylePanel'

const COLOURS = ['#2B211C', '#E07A5F', '#F2A98A', '#B9583F', '#EC9B5F']
const NAMES = ['ink', 'coral', 'peach', 'rust', 'amber']

/** The default choices with no font size: what the panel gets when no group but these three shows. */
const NO_FONT_SIZE = { stroke: '#2B211C', fill: null, strokeWidth: 1 }

/** A `#rrggbb` as the DOM reports a background colour. */
const rgb = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return `rgb(${r}, ${g}, ${b})`
}

/** The colour the named button's swatch is painted. */
const shown = (name: string) => (screen.getByRole('button', { name }).querySelector('.swatch') as HTMLElement).style.backgroundColor

const pressedNames = () =>
  screen
    .getAllByRole('button')
    .filter((b) => b.getAttribute('aria-pressed') === 'true')
    .map((b) => b.getAttribute('aria-label'))

describe('StylePanel', () => {
  it('should expose the panel as a toolbar named "Style", like the Tools toolbar, so its label is announced', () => {
    render(<StylePanel style={NO_FONT_SIZE} onPick={() => {}} />)

    const panel = screen.getByRole('toolbar', { name: 'Style' })
    expect(within(panel).getByRole('group', { name: 'Stroke' })).toBeTruthy()
  })

  it('should offer stroke, fill and stroke width groups, each button named, in palette order', () => {
    render(<StylePanel style={NO_FONT_SIZE} onPick={() => {}} />)

    const names = (group: string) =>
      within(screen.getByRole('group', { name: group })).getAllByRole('button').map((b) => b.getAttribute('aria-label'))
    expect(names('Stroke')).toEqual(NAMES.map((n) => `Stroke ${n}`))
    expect(names('Fill')).toEqual(['Fill none', ...NAMES.map((n) => `Fill ${n}`)])
    expect(names('Stroke width')).toEqual(['Stroke width thin', 'Stroke width medium', 'Stroke width thick'])
  })

  it('should give every button an accessible name and an aria-pressed state, with no Arrowheads group when none is given', () => {
    render(<StylePanel style={NO_FONT_SIZE} onPick={() => {}} />)

    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(STYLE_PALETTE.strokes.length + STYLE_PALETTE.fills.length + STYLE_PALETTE.widths.length)
    for (const b of buttons) {
      expect(b.getAttribute('aria-label')).toBeTruthy()
      expect(b.getAttribute('aria-pressed')).toMatch(/^(true|false)$/)
      expect(b.getAttribute('aria-label')).not.toMatch(/arrow/i)
    }
  })

  describe('Arrowheads', () => {
    const ARROW_NAMES = ['Arrowheads none', 'Arrowheads one end', 'Arrowheads both']

    it('should offer None, One end and Both after Width, named, titled and with the given choice pressed', () => {
      render(<StylePanel style={NO_FONT_SIZE} onPick={() => {}} arrowheads="one" onPickArrowheads={() => {}} />)

      const groups = screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'))
      expect(groups.indexOf('Arrowheads')).toBe(groups.indexOf('Stroke width') + 1)
      const buttons = within(screen.getByRole('group', { name: 'Arrowheads' })).getAllByRole('button')
      expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(ARROW_NAMES)
      expect(buttons.map((b) => b.getAttribute('title'))).toEqual(['None', 'One end', 'Both'])
      expect(pressedNames().filter((n) => n?.startsWith('Arrowheads'))).toEqual(['Arrowheads one end'])
    })

    it('should press no choice when the lines differ (MIXED)', () => {
      render(<StylePanel style={NO_FONT_SIZE} onPick={() => {}} arrowheads={MIXED} onPickArrowheads={() => {}} />)

      expect(pressedNames().filter((n) => n?.startsWith('Arrowheads'))).toEqual([])
    })

    it('should report only the arrowheads choice clicked, and no style', () => {
      const onPick = vi.fn()
      const onPickArrowheads = vi.fn()
      render(<StylePanel style={NO_FONT_SIZE} onPick={onPick} arrowheads="none" onPickArrowheads={onPickArrowheads} />)

      fireEvent.click(screen.getByRole('button', { name: 'Arrowheads both' }))

      expect(onPickArrowheads).toHaveBeenCalledTimes(1)
      expect(onPickArrowheads).toHaveBeenCalledWith('both')
      expect(onPick).not.toHaveBeenCalled()
    })
  })

  describe('Corners (FS-KP5R3 R131)', () => {
    const CORNER_NAMES = ['Corners sharp', 'Corners round', 'Corners rounder']

    it('should offer Sharp, Round and Rounder after Arrowheads and before the size, named, titled, marks hidden, the given choice pressed', () => {
      render(
        <StylePanel
          style={{ ...NO_FONT_SIZE, fontSize: 16 }}
          onPick={() => {}}
          arrowheads="one"
          onPickArrowheads={() => {}}
          corners="round"
          onPickCorners={() => {}}
        />,
      )

      const groups = screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'))
      expect(groups.indexOf('Corners')).toBe(groups.indexOf('Arrowheads') + 1)
      expect(groups.indexOf('Font size')).toBe(groups.indexOf('Corners') + 1)
      const buttons = within(screen.getByRole('group', { name: 'Corners' })).getAllByRole('button')
      expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(CORNER_NAMES)
      expect(buttons.map((b) => b.getAttribute('title'))).toEqual(['Sharp', 'Round', 'Rounder'])
      for (const b of buttons) expect(b.firstElementChild?.getAttribute('aria-hidden')).toBe('true')
      expect(pressedNames().filter((n) => n?.startsWith('Corners'))).toEqual(['Corners round'])
    })

    it('should press no choice when the rectangles differ (MIXED), and hide the group with no value', () => {
      const { unmount } = render(<StylePanel style={NO_FONT_SIZE} onPick={() => {}} corners={MIXED} onPickCorners={() => {}} />)
      expect(screen.getByRole('group', { name: 'Corners' })).toBeTruthy()
      expect(pressedNames().filter((n) => n?.startsWith('Corners'))).toEqual([])
      unmount()

      render(<StylePanel style={NO_FONT_SIZE} onPick={() => {}} onPickCorners={() => {}} />)
      expect(screen.queryByRole('group', { name: 'Corners' })).toBeNull()
    })

    it('should report only the corners choice clicked, and no style', () => {
      const onPick = vi.fn()
      const onPickCorners = vi.fn()
      render(<StylePanel style={NO_FONT_SIZE} onPick={onPick} corners="round" onPickCorners={onPickCorners} />)

      fireEvent.click(screen.getByRole('button', { name: 'Corners rounder' }))

      expect(onPickCorners).toHaveBeenCalledTimes(1)
      expect(onPickCorners).toHaveBeenCalledWith('rounder')
      expect(onPick).not.toHaveBeenCalled()
    })
  })

  it('should mark exactly the default choices pressed for the default style', () => {
    render(<StylePanel style={NO_FONT_SIZE} onPick={() => {}} />)

    expect(pressedNames()).toEqual(['Stroke ink', 'Fill none', 'Stroke width thin'])
  })

  it("should mark exactly the given style's choices pressed", () => {
    render(<StylePanel style={{ stroke: '#E07A5F', fill: '#B9583F', strokeWidth: 4 }} onPick={() => {}} />)

    expect(pressedNames()).toEqual(['Stroke coral', 'Fill rust', 'Stroke width thick'])
  })

  it('should treat a colour in lower case as the same palette choice (colours are kept as given)', () => {
    render(<StylePanel style={{ stroke: '#e07a5f', fill: '#b9583f', strokeWidth: 2 }} onPick={() => {}} />)

    expect(pressedNames()).toEqual(['Stroke coral', 'Fill rust', 'Stroke width medium'])
  })

  it("should title each swatch with its colour's name, and the no-fill mark No fill", () => {
    render(<StylePanel style={NO_FONT_SIZE} onPick={() => {}} />)

    expect(screen.getByRole('button', { name: 'Stroke peach' }).getAttribute('title')).toBe('peach')
    expect(screen.getByRole('button', { name: 'Fill none' }).getAttribute('title')).toBe('No fill')
  })

  it('should mark no choice in a group whose value matches none', () => {
    render(<StylePanel style={{ stroke: '#123456', fill: '#abcdef', strokeWidth: 3 }} onPick={() => {}} />)

    expect(pressedNames()).toEqual([])
  })

  it('should mark no choice in a group whose value is MIXED', () => {
    render(<StylePanel style={{ stroke: MIXED, fill: '#EC9B5F', strokeWidth: MIXED }} onPick={() => {}} />)

    expect(pressedNames()).toEqual(['Fill amber'])
  })

  it('should hide a group whose property is absent, e.g. fill for a lone line', () => {
    render(<StylePanel style={{ stroke: '#2B211C', strokeWidth: 2 }} onPick={() => {}} />)

    expect(screen.getByRole('group', { name: 'Stroke' })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Fill' })).toBeNull()
    expect(screen.getByRole('group', { name: 'Stroke width' })).toBeTruthy()
  })

  it('should offer a Font size group S/M/L/XL, with M active on the Current style, when the style has a font size', () => {
    render(<StylePanel style={DEFAULT_CURRENT_STYLE} onPick={() => {}} />)

    const sizes = within(screen.getByRole('group', { name: 'Font size' })).getAllByRole('button')
    expect(sizes.map((b) => b.getAttribute('aria-label'))).toEqual(['Font size S', 'Font size M', 'Font size L', 'Font size XL'])
    expect(pressedNames()).toEqual(['Stroke ink', 'Fill none', 'Stroke width thin', 'Font size M', 'Font Plain'])
  })

  it('should offer a Font group after the size group, Fireplace, Plain, Hand and Code, each word in its own face', () => {
    render(<StylePanel style={DEFAULT_CURRENT_STYLE} onPick={() => {}} />)

    expect(screen.getAllByRole('group').map((g) => g.getAttribute('aria-label')).slice(-2)).toEqual(['Font size', 'Font'])
    const faces = within(screen.getByRole('group', { name: 'Font' })).getAllByRole('button')
    expect(faces.map((b) => [b.getAttribute('aria-label'), b.textContent])).toEqual([
      ['Font Fireplace', 'Fireplace'],
      ['Font Plain', 'Plain'],
      ['Font Hand', 'Hand'],
      ['Font Code', 'Code'],
    ])
    const face = (b: HTMLElement) => (b.firstElementChild as HTMLElement).style.fontFamily
    expect(faces.map(face)).toEqual([cssFontFamily('fireplace'), cssFontFamily('plain'), cssFontFamily('hand'), cssFontFamily('code')])
  })

  it('should press the shown face, none when MIXED, and hide the Font group when the style has no font', () => {
    const { unmount } = render(<StylePanel style={{ fontSize: 16, font: 'hand' }} onPick={() => {}} />)
    expect(pressedNames()).toEqual(['Font size M', 'Font Hand'])
    unmount()

    const mixed = render(<StylePanel style={{ fontSize: 16, font: MIXED }} onPick={() => {}} />)
    expect(pressedNames()).toEqual(['Font size M'])
    mixed.unmount()

    render(<StylePanel style={{ fontSize: 24 }} onPick={() => {}} />)
    expect(screen.queryByRole('group', { name: 'Font' })).toBeNull()
  })

  it('should caption the size group "Text size" by default and "Label size" for labelled shapes, S/M/L/XL titled Small/Medium/Large/Extra large', () => {
    const { unmount } = render(<StylePanel style={DEFAULT_CURRENT_STYLE} onPick={() => {}} />)
    expect(screen.getByText('Text size')).toBeTruthy()
    unmount()

    render(<StylePanel style={DEFAULT_CURRENT_STYLE} sizeCaption="Label size" onPick={() => {}} />)

    expect(screen.getByText('Label size')).toBeTruthy()
    expect(screen.queryByText('Text size')).toBeNull()
    const sizes = within(screen.getByRole('group', { name: 'Font size' })).getAllByRole('button')
    expect(sizes.map((b) => b.getAttribute('title'))).toEqual(['Small', 'Medium', 'Large', 'Extra large'])
  })

  it('should hide the Font size group when the style has no font size', () => {
    render(<StylePanel style={NO_FONT_SIZE} onPick={() => {}} />)

    expect(screen.queryByRole('group', { name: 'Font size' })).toBeNull()
  })

  it('should show only Stroke and Font size for a lone text', () => {
    render(<StylePanel style={{ stroke: '#E07A5F', fontSize: 36 }} onPick={() => {}} />)

    expect(screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual(['Stroke', 'Font size'])
    expect(pressedNames()).toEqual(['Stroke coral', 'Font size XL'])
  })

  it.each([
    [12, 'Font size S'],
    [16, 'Font size M'],
    [24, 'Font size L'],
    [36, 'Font size XL'],
  ])('should press the size whose px equals a stored %ipx (%s), so a stored 24px reads L', (fontSize, pressed) => {
    render(<StylePanel style={{ fontSize }} onPick={() => {}} />)

    expect(pressedNames()).toEqual([pressed])
  })

  it('should mark no size for an off-choice or MIXED font size', () => {
    const { unmount } = render(<StylePanel style={{ stroke: '#2B211C', fontSize: 20 }} onPick={() => {}} />)
    expect(pressedNames()).toEqual(['Stroke ink'])
    unmount()

    render(<StylePanel style={{ stroke: '#2B211C', fontSize: MIXED }} onPick={() => {}} />)
    expect(pressedNames()).toEqual(['Stroke ink'])
  })

  it('should show every stroke and fill swatch in its stored colour', () => {
    render(<StylePanel style={NO_FONT_SIZE} onPick={() => {}} />)

    COLOURS.forEach((c, i) => {
      expect(shown(`Stroke ${NAMES[i]}`), `Stroke ${c}`).toBe(rgb(c))
      expect(shown(`Fill ${NAMES[i]}`), `Fill ${c}`).toBe(rgb(c))
    })
    expect(new Set(NAMES.map((n) => shown(`Stroke ${n}`))).size).toBe(COLOURS.length)
  })

  it('should paint the Stroke and Fill ink swatches in the ink as painted on the shown paper, following a theme switch (FS-KP5R3 R142)', () => {
    const onPick = vi.fn()
    const { rerender } = render(<StylePanel style={NO_FONT_SIZE} onPick={onPick} backdrop={DARK_FALLBACK_LOOK} />)

    expect(shown('Stroke ink')).toBe('rgb(234, 223, 207)')
    expect(shown('Fill ink')).toBe('rgb(234, 223, 207)')
    COLOURS.slice(1).forEach((c, i) => {
      expect(shown(`Stroke ${NAMES[i + 1]}`)).toBe(rgb(c))
      expect(shown(`Fill ${NAMES[i + 1]}`)).toBe(rgb(c))
    })
    // Still the ink, by name and by what a pick stores.
    fireEvent.click(screen.getByRole('button', { name: 'Stroke ink' }))
    fireEvent.click(screen.getByRole('button', { name: 'Fill ink' }))
    expect(onPick.mock.calls).toEqual([[{ stroke: '#2B211C' }], [{ fill: '#2B211C' }]])

    rerender(<StylePanel style={NO_FONT_SIZE} onPick={onPick} backdrop={FALLBACK_LOOK} />)

    expect(shown('Stroke ink')).toBe(rgb('#2B211C'))
    expect(shown('Fill ink')).toBe(rgb('#2B211C'))
  })

  const clicks: { name: string; want: object }[] = [
    { name: 'Stroke ink', want: { stroke: '#2B211C' } },
    { name: 'Font size S', want: { fontSize: 12 } },
    { name: 'Font size L', want: { fontSize: 24 } },
    { name: 'Font size XL', want: { fontSize: 36 } },
    { name: 'Stroke coral', want: { stroke: '#E07A5F' } },
    { name: 'Fill peach', want: { fill: '#F2A98A' } },
    { name: 'Fill none', want: { fill: null } },
    { name: 'Stroke width thick', want: { strokeWidth: 4 } },
    { name: 'Stroke width medium', want: { strokeWidth: 2 } },
    { name: 'Stroke width thin', want: { strokeWidth: 1 } },
    { name: 'Font Hand', want: { font: 'hand' } },
    { name: 'Font Fireplace', want: { font: 'fireplace' } },
  ]

  for (const tc of clicks) {
    it(`should report only that property when ${tc.name} is clicked`, () => {
      const onPick = vi.fn()
      render(<StylePanel style={DEFAULT_CURRENT_STYLE} onPick={onPick} />)

      fireEvent.click(screen.getByRole('button', { name: tc.name }))

      expect(onPick).toHaveBeenCalledTimes(1)
      expect(onPick).toHaveBeenCalledWith(tc.want)
    })
  }
})
