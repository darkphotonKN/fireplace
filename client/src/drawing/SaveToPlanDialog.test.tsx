import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { BoardCopy, DrawingBoardLink } from '@/api/board'
import type { ChecklistItem } from '@/api/checklists'
import type { Plan } from '@/api/plans'

const checklists = vi.hoisted(() => ({ listChecklists: vi.fn() }))
const save = vi.hoisted(() => ({ saveToPlan: vi.fn() }))

vi.mock('@/api/checklists', () => checklists)
vi.mock('./saveToPlan', () => save)

import { SaveToPlanDialog, type SaveToPlanDialogProps } from './SaveToPlanDialog'
import type { SaveToPlanHost } from './saveToPlan'

/** FS-KP5R3 R26, R29, R31–R33, R65: the save dialog. */
const plan = (id: string, name: string, relation: Plan['relation'] = 'owner') => ({ id, name, relation }) as Plan
const plans = [plan('p1', 'Learn Go'), plan('p2', 'Kitchen refit', 'member')]
const link: DrawingBoardLink = { planId: 'p1', itemId: 'd1', copyVersion: 1, boardVersion: 4 }
const item = (id: string, type: ChecklistItem['type'], description = id) =>
  ({ id, type, description, scope: 'longterm', archived: false, updatedAt: 't' }) as ChecklistItem
const learnGo = [item('m1', 'task', 'Goroutines'), item('d1', 'drawing', 'Worker pool')]
const host: SaveToPlanHost = { flush: vi.fn(), shapes: vi.fn(), reload: vi.fn() }
const saved = (planId: string, itemId: string) => ({
  kind: 'saved',
  copy: { item: item(itemId, 'drawing'), link: { planId, itemId, copyVersion: 1, boardVersion: 5 } } as BoardCopy,
})

let props: SaveToPlanDialogProps

async function open(over: Partial<SaveToPlanDialogProps> = {}) {
  props = { link: null, plans, copyTitle: '', host, onSaved: vi.fn(), onCancel: vi.fn(), onRetryPlans: vi.fn(), ...over }
  render(<SaveToPlanDialog {...props} />)
  await act(async () => {})
}

const radio = (name: RegExp | string) => screen.getByRole('radio', { name })
const confirm = (name: string) => screen.getByRole('button', { name })

async function press(name: string) {
  await act(async () => {
    fireEvent.click(confirm(name))
  })
}

beforeEach(() => {
  checklists.listChecklists.mockReset().mockImplementation(async (planId: string) => (planId === 'p1' ? learnGo : []))
  save.saveToPlan.mockReset()
})

afterEach(cleanup)

describe('SaveToPlanDialog — not linked', () => {
  it('should offer every plan, a member tag on a shared one, and start on the first plan with Clip copy', async () => {
    await open()

    expect(screen.getByText('Clip a copy into a plan:')).toBeTruthy()
    expect(screen.queryByRole('radio', { name: /Update the clip/ })).toBeNull()
    expect((radio(/^Learn Go/) as HTMLInputElement).checked).toBe(true)
    expect(radio(/Kitchen refit/).closest('label')!.textContent).toContain('member')
    expect(screen.getByText(/Where it lands in/).textContent).toBe('Where it lands in Learn Go')
    expect(checklists.listChecklists).toHaveBeenCalledWith('p1', 'longterm')
  })

  it('should need a name, then clip a copy into the chosen plan with it', async () => {
    save.saveToPlan.mockResolvedValue(saved('p2', 'new'))
    await open()
    expect((confirm('Clip copy') as HTMLButtonElement).disabled).toBe(true)

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Cabinet sketch' } })
    fireEvent.click(radio(/Kitchen refit/))
    await act(async () => {})
    await press('Clip copy')

    expect(save.saveToPlan).toHaveBeenCalledWith({ kind: 'new', planId: 'p2', title: 'Cabinet sketch' }, host)
    expect(props.onSaved).toHaveBeenCalledWith(saved('p2', 'new').copy.link, {
      text: "Clipped into Kitchen refit's margin",
      href: '/plan/p2#drawing-new',
    })
  })

  it('should filter the plans by the search', async () => {
    await open()
    fireEvent.change(screen.getByLabelText('Search plans'), { target: { value: 'kitch' } })

    expect(screen.queryByRole('radio', { name: /^Learn Go/ })).toBeNull()
    expect(radio(/Kitchen refit/)).toBeTruthy()
  })

  it("should say there's no plan yet and link to creating one, with no plans and no map", async () => {
    await open({ plans: [] })

    expect(screen.getByText("You don't have a plan yet")).toBeTruthy()
    expect(screen.getByRole('link', { name: /Create a plan/ }).getAttribute('href')).toBe('/create-plan')
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.queryByText(/Where it lands/)).toBeNull()
  })
})

describe('SaveToPlanDialog — linked (R29)', () => {
  it('should start on Update the clip, beside its neighbour, and still offer the linked plan for a new copy', async () => {
    await open({ link, copyTitle: 'Worker pool' })

    const update = radio(/Update the clip/) as HTMLInputElement
    expect(update.checked).toBe(true)
    expect(update.closest('label')!.textContent).toContain('beside Goroutines, in Learn Go')
    expect(screen.getByText('Or clip a new copy into a plan. The link moves to it.')).toBeTruthy()
    expect(radio(/^Learn Go/)).toBeTruthy()
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Worker pool')
    expect(confirm('Update')).toBeTruthy()
  })

  it('should update the linked copy and toast beside its neighbour', async () => {
    save.saveToPlan.mockResolvedValue(saved('p1', 'd1'))
    await open({ link, copyTitle: 'Worker pool' })
    await press('Update')

    expect(save.saveToPlan).toHaveBeenCalledWith({ kind: 'update', link }, host)
    expect(props.onSaved).toHaveBeenCalledWith(saved('p1', 'd1').copy.link, {
      text: 'Updated beside Goroutines',
      href: '/plan/p1#drawing-d1',
    })
  })

  it.each([
    ['DRAWING_COPY_CHANGED', "Edited in the plan since you saved, so it won't be overwritten. Clip a new copy instead."],
    ['DRAWING_COPY_GONE', 'The clip in Learn Go is gone. Clip a new copy instead.'],
  ])('should stay open after %s, disable the update with its wording, and move the choice to a plan', async (code, words) => {
    save.saveToPlan.mockResolvedValue({ kind: 'refused', code })
    await open({ link, copyTitle: 'Worker pool' })
    await press('Update')

    const update = radio(/Update the clip/) as HTMLInputElement
    expect(update.disabled).toBe(true)
    expect(update.closest('label')!.textContent).toContain(words)
    expect((radio(/^Learn Go/) as HTMLInputElement).checked).toBe(true)
    expect(confirm('Clip copy')).toBeTruthy()
    expect(props.onSaved).not.toHaveBeenCalled()
  })
})

describe('SaveToPlanDialog — other outcomes', () => {
  it("should close on R33's partial save of a new copy, saying it isn't linked, with Open at the copy", async () => {
    save.saveToPlan.mockResolvedValue({ kind: 'unlinked', mode: 'new', planId: 'p1', itemId: 'd9' })
    await open()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'S' } })
    await press('Clip copy')

    expect(props.onSaved).toHaveBeenCalledWith(null, { text: 'Saved to Learn Go, but not linked', href: '/plan/p1#drawing-d9' })
  })

  it("should close on R33's partial update, saying the link wasn't advanced, never that it isn't linked", async () => {
    save.saveToPlan.mockResolvedValue({ kind: 'unlinked', mode: 'update', planId: 'p1', itemId: 'd1' })
    await open({ link, copyTitle: 'Worker pool' })
    await press('Update')

    expect(props.onSaved).toHaveBeenCalledWith(null, {
      text: "Updated the copy in Learn Go, but the board's link wasn't advanced. Your next update may be refused as changed.",
      href: '/plan/p1#drawing-d1',
    })
  })

  it('should open the plan itself when the partial save named no copy', async () => {
    save.saveToPlan.mockResolvedValue({ kind: 'unlinked', mode: 'new', planId: 'p1', itemId: null })
    await open()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'S' } })
    await press('Clip copy')

    expect(props.onSaved).toHaveBeenCalledWith(null, { text: 'Saved to Learn Go, but not linked', href: '/plan/p1' })
  })

  it.each([
    [{ kind: 'stale', reloaded: true }, 'Your board changed in another tab and is reloaded. Save again.'],
    [
      { kind: 'stale', reloaded: false },
      "Your board changed in another tab and couldn't be reloaded here. Nothing was saved. Try again.",
    ],
    [{ kind: 'not_saved', reason: 'unavailable' }, "Couldn't reach the plan. Nothing was saved. Try again."],
  ])('should stay open and say what happened on %o', async (outcome, words) => {
    save.saveToPlan.mockResolvedValue(outcome)
    await open()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'S' } })
    await press('Clip copy')

    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toBe(words)
    expect(props.onSaved).not.toHaveBeenCalled()
  })

  it("should still save when the plan's margin couldn't be read", async () => {
    checklists.listChecklists.mockRejectedValue(new Error('down'))
    save.saveToPlan.mockResolvedValue(saved('p1', 'new'))
    await open()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'S' } })

    expect(screen.getByText("Couldn't show this plan's margin")).toBeTruthy()
    await press('Clip copy')
    expect(save.saveToPlan).toHaveBeenCalledWith({ kind: 'new', planId: 'p1', title: 'S' }, host)
  })

  it('should cancel on Escape', async () => {
    await open()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(props.onCancel).toHaveBeenCalled()
  })
})
