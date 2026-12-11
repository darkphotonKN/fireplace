import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { FALLBACK_LOOK, DARK_FALLBACK_LOOK } from '../canvas/fireLook'
import { papersOf, type Paper } from '../canvas/papers'
import { PaperPicker } from './PaperPicker'

const LIGHT = papersOf('light', FALLBACK_LOOK)
const DARK = papersOf('dark', DARK_FALLBACK_LOOK)

function renderPicker(papers: readonly Paper[] = LIGHT, current = 'warm') {
  const onPick = vi.fn<(id: string) => void>()
  const page = (shown: readonly Paper[]) => (
    <>
      <button type="button">Outside</button>
      <PaperPicker papers={shown} current={current} onPick={onPick} />
    </>
  )
  const { rerender } = render(page(papers))
  const paper = () => screen.getByRole('button', { name: 'Paper' })
  // The popover's swatches, none while it is closed.
  const swatches = () => {
    const popover = screen.queryByRole('dialog', { name: 'Papers' })
    return popover ? within(popover).getAllByRole('button') : []
  }
  return { onPick, paper, swatches, showPapers: (shown: readonly Paper[]) => rerender(page(shown)) }
}

describe('PaperPicker (FS-KP5R3 R161)', () => {
  it('should be a closed "Paper" button that opens the six papers, each a named swatch in its colour, the current one pressed', () => {
    const { paper, swatches } = renderPicker(LIGHT, 'snow')
    expect(paper().getAttribute('title')).toBe('Paper')
    expect(paper().getAttribute('aria-haspopup')).toBe('dialog')
    expect(paper().getAttribute('aria-expanded')).toBe('false')
    expect(swatches()).toEqual([])

    fireEvent.click(paper())

    expect(paper().getAttribute('aria-expanded')).toBe('true')
    expect(paper().getAttribute('aria-controls')).toBe(screen.getByRole('dialog', { name: 'Papers' }).id)
    expect(swatches().map((s) => [s.getAttribute('aria-label'), s.getAttribute('title'), s.style.backgroundColor, s.getAttribute('aria-pressed')])).toEqual([
      ['Warm', 'Warm', 'rgb(251, 248, 243)', 'false'],
      ['White', 'White', 'rgb(255, 255, 255)', 'false'],
      ['Snow', 'Snow', 'rgb(247, 248, 250)', 'true'],
      ['Ivory', 'Ivory', 'rgb(247, 243, 234)', 'false'],
      ['Mist', 'Mist', 'rgb(238, 239, 240)', 'false'],
      ['Stone', 'Stone', 'rgb(227, 227, 225)', 'false'],
    ])
  })

  it('should size the popover to its three swatch columns, not to the narrow tile it hangs off', () => {
    const { paper } = renderPicker()
    fireEvent.click(paper())
    // Pinned beside a one-button tile, a shrink-to-fit popover collapses its columns and the
    // swatches pile on top of each other; it takes its own width and fixed column tracks instead.
    const popover = screen.getByRole('dialog', { name: 'Papers' })
    expect(popover.className).toContain('w-max')
    expect(popover.className).toContain('grid-cols-[repeat(3,1.75rem)]')
  })

  it('should pick a swatch and close', () => {
    const { onPick, paper, swatches } = renderPicker()
    fireEvent.click(paper())

    fireEvent.click(screen.getByRole('button', { name: 'Stone' }))

    expect(onPick.mock.calls).toEqual([['stone']])
    expect(swatches()).toEqual([])
    expect(paper().getAttribute('aria-expanded')).toBe('false')
  })

  it.each([
    ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
    ['a second press of Paper', () => fireEvent.click(screen.getByRole('button', { name: 'Paper' }))],
    ['a press outside', () => fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }))],
  ])('should close with no pick on %s', (_, close) => {
    const { onPick, paper, swatches } = renderPicker()
    fireEvent.click(paper())

    close()

    expect(swatches()).toEqual([])
    expect(onPick).not.toHaveBeenCalled()
  })

  it('should stay open on a press inside it', () => {
    const { paper, swatches } = renderPicker()
    fireEvent.click(paper())

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Mist' }))

    expect(swatches()).toHaveLength(6)
  })

  it('should keep focus where it was on a press of Paper or a swatch', () => {
    const { paper } = renderPicker()

    expect(fireEvent.mouseDown(paper())).toBe(false)
    fireEvent.click(paper())
    expect(fireEvent.mouseDown(screen.getByRole('button', { name: 'White' }))).toBe(false)
  })

  it("should show the other theme's papers when the theme switches while open", () => {
    const { paper, showPapers } = renderPicker()
    fireEvent.click(paper())

    showPapers(DARK)

    expect(screen.getByRole('button', { name: 'Midnight' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Snow' })).toBeNull()
  })
})
