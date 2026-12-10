import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { DrawingBoardLink } from '@/api/board'
import type { MarginItem } from '@/lib/margin'
import { ClipNote, clipNoteView, type ClipNoteInput } from './ClipNote'

/** FS-KP5R3 R64, R35, G33: the board's clip note names the plan and the item its copy sits beside. */
const link: DrawingBoardLink = { planId: 'p1', itemId: 'd1', copyVersion: 1, boardVersion: 4 }
const plans = [{ id: 'p1', name: 'Learn Go' }]
const items: MarginItem[] = [
  { id: 'm1', type: 'task', description: 'Goroutines' },
  { id: 'd1', type: 'drawing', description: 'Worker pool' },
]
const input = (over: Partial<ClipNoteInput> = {}): ClipNoteInput => ({ link, boardVersion: 4, plans, items, ...over })

afterEach(cleanup)

describe('clipNoteView', () => {
  it('should name the plan and the neighbour, and open the plan at the copy, when linked', () => {
    expect(clipNoteView(input())).toEqual({
      kind: 'linked',
      plan: 'Learn Go',
      beside: 'beside Goroutines',
      ahead: false,
      href: '/plan/p1#drawing-d1',
    })
  })

  it('should say it is not clipped when there is no link', () => {
    expect(clipNoteView(input({ link: null }))).toEqual({ kind: 'none' })
  })

  it('should add that the board changed since, once its version is past the copied one', () => {
    expect(clipNoteView(input({ boardVersion: 5 }))).toMatchObject({ kind: 'linked', ahead: true })
  })

  it('should drop only the beside line while the items read is pending or failed', () => {
    expect(clipNoteView(input({ items: 'pending' }))).toMatchObject({ kind: 'linked', beside: null, href: '/plan/p1#drawing-d1' })
    expect(clipNoteView(input({ items: 'failed' }))).toMatchObject({ kind: 'linked', beside: null })
  })

  it('should show the clip as gone when its plan is not in the list, or the copy not among its live items', () => {
    expect(clipNoteView(input({ plans: [] }))).toEqual({ kind: 'gone', plan: null })
    expect(clipNoteView(input({ items: [items[0]] }))).toEqual({ kind: 'gone', plan: 'Learn Go' })
  })

  it('should show nothing while the plans list is pending, and a linked note without the name if it failed', () => {
    expect(clipNoteView(input({ plans: 'pending' }))).toBeNull()
    expect(clipNoteView(input({ plans: 'failed' }))).toMatchObject({ kind: 'linked', plan: null, href: '/plan/p1#drawing-d1' })
    expect(clipNoteView(input({ plans: 'failed', items: [items[0]] }))).toEqual({ kind: 'gone', plan: null })
  })
})

describe('ClipNote', () => {
  it('should be one link to the copy when linked', () => {
    render(<ClipNote view={{ kind: 'linked', plan: 'Learn Go', beside: 'beside Goroutines', ahead: true, href: '/plan/p1#drawing-d1' }} />)
    const note = screen.getByRole('link')
    expect(note.getAttribute('href')).toBe('/plan/p1#drawing-d1')
    expect(note.textContent).toContain('Clipped in Learn Go')
    expect(note.textContent).toContain('beside Goroutines')
    expect(note.textContent).toContain('Changed since you clipped it')
  })

  it.each([
    [{ kind: 'none' } as const, 'Not clipped into a plan yet', 'Save to plan puts a copy in its margin'],
    [{ kind: 'gone', plan: 'Learn Go' } as const, 'The clip in Learn Go is gone', 'Save to plan clips a new copy'],
    [{ kind: 'gone', plan: null } as const, 'The clip is gone', 'Save to plan clips a new copy'],
  ])('should link nowhere when %o', (view, first, second) => {
    render(<ClipNote view={view} />)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText(first)).toBeTruthy()
    expect(screen.getByText(second)).toBeTruthy()
  })
})
