import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { Tool } from '../editor/editorState'
import { Toolbar, type ToolbarProps } from './Toolbar'

const TOOLS: { tool: Tool; label: string }[] = [
  { tool: 'select', label: 'Select' },
  { tool: 'rectangle', label: 'Rectangle' },
  { tool: 'ellipse', label: 'Ellipse' },
  { tool: 'line', label: 'Line' },
  { tool: 'arrow', label: 'Arrow' },
  { tool: 'text', label: 'Text' },
  { tool: 'pen', label: 'Pen' },
]

function renderToolbar(props: Partial<ToolbarProps> = {}) {
  return render(
    <Toolbar tool="select" onChoose={() => {}} canUndo={false} canRedo={false} onUndo={() => {}} onRedo={() => {}} {...props} />,
  )
}

describe('Toolbar', () => {
  it('should show Select, Rectangle, Ellipse, Line, Arrow, Text and Pen in that order, then Undo and Redo', () => {
    renderToolbar()

    const names = ['Select', 'Rectangle', 'Ellipse', 'Line', 'Arrow', 'Text', 'Pen', 'Undo', 'Redo']
    expect(screen.getAllByRole('button')).toEqual(names.map((name) => screen.getByRole('button', { name })))
  })

  describe('number keys (FS-KP5R3 R119)', () => {
    it.each(TOOLS.map(({ label }, i) => ({ label, key: String(i + 1) })))(
      'should show $label its key $key in the corner and the tooltip, keeping its name',
      ({ label, key }) => {
        renderToolbar()

        const button = screen.getByRole('button', { name: label })
        expect(button.getAttribute('title')).toBe(`${label} (${key})`)
        expect(button.getAttribute('aria-keyshortcuts')).toBe(key)
        const corner = button.querySelector('[aria-hidden="true"]:not(svg)')
        expect(corner?.textContent).toBe(key)
      },
    )

    it('should give Undo and Redo no number', () => {
      renderToolbar({ canUndo: true, canRedo: true })

      for (const name of ['Undo', 'Redo']) {
        const button = screen.getByRole('button', { name })
        expect(button.getAttribute('title')).toBe(name)
        expect(button.hasAttribute('aria-keyshortcuts')).toBe(false)
        expect(button.textContent).toBe(name)
      }
    })
  })

  for (const active of TOOLS) {
    it(`should mark only ${active.label} as pressed when it is active`, () => {
      renderToolbar({ tool: active.tool })

      for (const { label } of TOOLS) {
        expect(screen.getByRole('button', { name: label }).getAttribute('aria-pressed')).toBe(String(label === active.label))
      }
    })

    it(`should report ${active.label} when clicked`, () => {
      const onChoose = vi.fn()
      renderToolbar({ onChoose })

      fireEvent.click(screen.getByRole('button', { name: active.label }))

      expect(onChoose).toHaveBeenCalledWith(active.tool)
    })
  }

  describe('Undo and Redo', () => {
    it('should sit in their own "History" group, apart from the "Tools" toolbar, which holds only the Tools', () => {
      renderToolbar()

      const buttons = (name: string, role: 'toolbar' | 'group') => within(screen.getByRole(role, { name })).getAllByRole('button')
      const named = (names: string[]) => names.map((name) => screen.getByRole('button', { name }))
      expect(buttons('Tools', 'toolbar')).toEqual(named(TOOLS.map(({ label }) => label)))
      expect(buttons('History', 'group')).toEqual(named(['Undo', 'Redo']))
    })

    it('should not carry aria-pressed, so they never read as Tools', () => {
      renderToolbar({ canUndo: true, canRedo: true })

      expect(screen.getByRole('button', { name: 'Undo' }).hasAttribute('aria-pressed')).toBe(false)
      expect(screen.getByRole('button', { name: 'Redo' }).hasAttribute('aria-pressed')).toBe(false)
    })

    it.each([
      { canUndo: false, canRedo: false },
      { canUndo: true, canRedo: false },
      { canUndo: false, canRedo: true },
      { canUndo: true, canRedo: true },
    ])('should disable Undo exactly when canUndo is false and Redo exactly when canRedo is false ($canUndo, $canRedo)', ({ canUndo, canRedo }) => {
      renderToolbar({ canUndo, canRedo })

      expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(!canUndo)
      expect((screen.getByRole('button', { name: 'Redo' }) as HTMLButtonElement).disabled).toBe(!canRedo)
    })

    it('should report Undo and Redo when clicked while enabled', () => {
      const onUndo = vi.fn()
      const onRedo = vi.fn()
      renderToolbar({ canUndo: true, canRedo: true, onUndo, onRedo })

      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(onUndo).toHaveBeenCalledTimes(1)
      expect(onRedo).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: 'Redo' }))
      expect(onRedo).toHaveBeenCalledTimes(1)
      expect(onUndo).toHaveBeenCalledTimes(1)
    })

    it('should report nothing when a disabled button is clicked', () => {
      const onUndo = vi.fn()
      const onRedo = vi.fn()
      renderToolbar({ onUndo, onRedo })

      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
      fireEvent.click(screen.getByRole('button', { name: 'Redo' }))

      expect(onUndo).not.toHaveBeenCalled()
      expect(onRedo).not.toHaveBeenCalled()
    })
  })
})
