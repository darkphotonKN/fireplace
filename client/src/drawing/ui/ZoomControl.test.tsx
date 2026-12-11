import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ZoomControl } from './ZoomControl'

const NAMES = ['Zoom out', 'Reset zoom to 100%', 'Zoom in', 'Fit to drawing']

function renderControl(zoom: number) {
  const onZoom = vi.fn<(zoom: number) => void>()
  const onFit = vi.fn<() => void>()
  render(<ZoomControl zoom={zoom} onZoom={onZoom} onFit={onFit} />)
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement
  return { onZoom, onFit, button }
}

describe('ZoomControl (FS-KP5R3 R82)', () => {
  it('should show −, the zoom as a whole percent, + and Fit, each named, with its name as its tooltip', () => {
    const { button } = renderControl(1.104)

    expect(screen.getAllByRole('button')).toEqual(NAMES.map(button))
    for (const name of NAMES) expect(button(name).getAttribute('title')).toBe(name)
    expect(button('Reset zoom to 100%').textContent).toBe('110%')
  })

  it('should step to the next stop down or up, reset to 100% and fit, from between stops', () => {
    const { onZoom, onFit, button } = renderControl(1.1)

    fireEvent.click(button('Zoom out'))
    fireEvent.click(button('Zoom in'))
    fireEvent.click(button('Reset zoom to 100%'))
    fireEvent.click(button('Fit to drawing'))

    expect(onZoom.mock.calls).toEqual([[1], [1.25], [1]])
    expect(onFit).toHaveBeenCalledTimes(1)
  })

  it.each([
    [0.1, 'Zoom out', 'Zoom in'],
    [4, 'Zoom in', 'Zoom out'],
  ])('at %s× should disable %s and leave %s enabled', (zoom, disabled, enabled) => {
    const { button } = renderControl(zoom)

    expect(button(disabled).disabled).toBe(true)
    expect(button(enabled).disabled).toBe(false)
  })

  it('should leave focus where it was when pressed, so the editor keeps its keys and an open edit stays open', () => {
    const { button } = renderControl(1)

    for (const name of NAMES) expect(fireEvent.mouseDown(button(name))).toBe(false)
  })
})
