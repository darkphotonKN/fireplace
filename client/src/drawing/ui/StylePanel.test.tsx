import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MIXED } from '../model/restyle'
import { DEFAULT_CURRENT_STYLE, STYLE_PALETTE } from '../model/style'
import { StylePanel } from './StylePanel'

const COLOURS = ['#2B211C', '#E07A5F', '#F2A98A', '#B9583F', '#EC9B5F']
const NAMES = ['ink', 'coral', 'peach', 'rust', 'amber']

/** The default choices with no font size: what the panel gets when no group but these three shows. */
const NO_FONT_SIZE = { stroke: '#2B211C', fill: null, strokeWidth: 2 }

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

  it('should give every button an accessible name and an aria-pressed state, with no arrowhead toggles', () => {
    render(<StylePanel style={NO_FONT_SIZE} onPick={() => {}} />)

    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(STYLE_PALETTE.strokes.length + STYLE_PALETTE.fills.length + STYLE_PALETTE.widths.length)
    for (const b of buttons) {
      expect(b.getAttribute('aria-label')).toBeTruthy()
      expect(b.getAttribute('aria-pressed')).toMatch(/^(true|false)$/)
      expect(b.getAttribute('aria-label')).not.toMatch(/arrow/i)
    }
  })

  it('should mark exactly the default choices pressed for the default style', () => {
    render(<StylePanel style={NO_FONT_SIZE} onPick={() => {}} />)

    expect(pressedNames()).toEqual(['Stroke ink', 'Fill none', 'Stroke width medium'])
  })

  it("should mark exactly the given style's choices pressed", () => {
    render(<StylePanel style={{ stroke: '#E07A5F', fill: '#B9583F', strokeWidth: 4 }} onPick={() => {}} />)

    expect(pressedNames()).toEqual(['Stroke coral', 'Fill rust', 'Stroke width thick'])
  })

  it('should treat a colour in lower case as the same palette choice (colours are kept as given)', () => {
    render(<StylePanel style={{ stroke: '#e07a5f', fill: '#b9583f', strokeWidth: 1 }} onPick={() => {}} />)

    expect(pressedNames()).toEqual(['Stroke coral', 'Fill rust', 'Stroke width thin'])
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

  it('should offer a Font size group S/M/L, with the current size active, when the style has a font size', () => {
    render(<StylePanel style={DEFAULT_CURRENT_STYLE} onPick={() => {}} />)

    const sizes = within(screen.getByRole('group', { name: 'Font size' })).getAllByRole('button')
    expect(sizes.map((b) => b.getAttribute('aria-label'))).toEqual(['Font size S', 'Font size M', 'Font size L'])
    expect(pressedNames()).toEqual(['Stroke ink', 'Fill none', 'Stroke width medium', 'Font size M'])
  })

  it('should caption the size group "Text size" by default and "Label size" for labelled shapes, S/M/L titled Small/Medium/Large', () => {
    const { unmount } = render(<StylePanel style={DEFAULT_CURRENT_STYLE} onPick={() => {}} />)
    expect(screen.getByText('Text size')).toBeTruthy()
    unmount()

    render(<StylePanel style={DEFAULT_CURRENT_STYLE} sizeCaption="Label size" onPick={() => {}} />)

    expect(screen.getByText('Label size')).toBeTruthy()
    expect(screen.queryByText('Text size')).toBeNull()
    const sizes = within(screen.getByRole('group', { name: 'Font size' })).getAllByRole('button')
    expect(sizes.map((b) => b.getAttribute('title'))).toEqual(['Small', 'Medium', 'Large'])
  })

  it('should hide the Font size group when the style has no font size', () => {
    render(<StylePanel style={NO_FONT_SIZE} onPick={() => {}} />)

    expect(screen.queryByRole('group', { name: 'Font size' })).toBeNull()
  })

  it('should show only Stroke and Font size for a lone text', () => {
    render(<StylePanel style={{ stroke: '#E07A5F', fontSize: 36 }} onPick={() => {}} />)

    expect(screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual(['Stroke', 'Font size'])
    expect(pressedNames()).toEqual(['Stroke coral', 'Font size L'])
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

    const rgb = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
      return `rgb(${r}, ${g}, ${b})`
    }
    const shown = (name: string) =>
      (screen.getByRole('button', { name }).querySelector('.swatch') as HTMLElement).style.backgroundColor
    COLOURS.forEach((c, i) => {
      expect(shown(`Stroke ${NAMES[i]}`), `Stroke ${c}`).toBe(rgb(c))
      expect(shown(`Fill ${NAMES[i]}`), `Fill ${c}`).toBe(rgb(c))
    })
    expect(new Set(NAMES.map((n) => shown(`Stroke ${n}`))).size).toBe(COLOURS.length)
  })

  const clicks: { name: string; want: object }[] = [
    { name: 'Stroke ink', want: { stroke: '#2B211C' } },
    { name: 'Font size S', want: { fontSize: 16 } },
    { name: 'Font size L', want: { fontSize: 36 } },
    { name: 'Stroke coral', want: { stroke: '#E07A5F' } },
    { name: 'Fill peach', want: { fill: '#F2A98A' } },
    { name: 'Fill none', want: { fill: null } },
    { name: 'Stroke width thick', want: { strokeWidth: 4 } },
    { name: 'Stroke width thin', want: { strokeWidth: 1 } },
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
