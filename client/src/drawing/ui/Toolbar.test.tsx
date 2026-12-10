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
]

function renderToolbar(props: Partial<ToolbarProps> = {}) {
  return render(
    <Toolbar tool="select" onChoose={() => {}} canUndo={false} canRedo={false} onUndo={() => {}} onRedo={() => {}} {...props} />,
  )
}

describe('Toolbar', () => {
  it('should show Select, Rectangle, Ellipse, Line, Arrow and Text in that order, then Undo and Redo', () => {
    renderToolbar()

    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Select',
      'Rectangle',
      'Ellipse',
      'Line',
      'Arrow',
      'Text',
      'Undo',
      'Redo',
    ])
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

      const names = (el: HTMLElement) => within(el).getAllByRole('button').map((b) => b.textContent)
      expect(names(screen.getByRole('toolbar', { name: 'Tools' }))).toEqual(TOOLS.map(({ label }) => label))
      expect(names(screen.getByRole('group', { name: 'History' }))).toEqual(['Undo', 'Redo'])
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
