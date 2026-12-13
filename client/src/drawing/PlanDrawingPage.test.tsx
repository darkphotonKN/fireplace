import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { PlanDrawing } from '@/api/drawings'
import { ApiError, type Problem } from '@/api/client'
import { DEFAULT_STYLE } from './model/style'
import type { BoxShape, Drawing } from './model/shape'

const api = vi.hoisted(() => ({
  getPlanDrawing: vi.fn(),
  savePlanDrawing: vi.fn(),
  getChecklist: vi.fn(),
  updateChecklistItem: vi.fn(),
  listPlans: vi.fn(),
  makeThumbnail: vi.fn(),
  listChecklists: vi.fn(),
  getBoardLink: vi.fn(),
  getBoard: vi.fn(),
}))
const router = vi.hoisted(() => ({ push: vi.fn() }))

vi.mock('@/api/drawings', () => ({ getPlanDrawing: api.getPlanDrawing, savePlanDrawing: api.savePlanDrawing }))
vi.mock('@/api/checklists', () => ({
  getChecklist: api.getChecklist,
  updateChecklistItem: api.updateChecklistItem,
  listChecklists: api.listChecklists,
}))
vi.mock('@/api/board', () => ({ getBoardLink: api.getBoardLink, getBoard: api.getBoard }))
vi.mock('@/api/plans', () => ({ listPlans: api.listPlans }))
vi.mock('./thumbnail', () => ({ makeThumbnail: api.makeThumbnail }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
/** A loaded member: the board link is read for a role with drawing_board_sync (FS-Y3QMN R36). */
vi.mock('@/context/EntitlementsContext', () => ({
  useEntitlements: () => ({
    role: 'member',
    loaded: true,
    can: () => true,
    limit: () => null,
    used: () => 0,
    refresh: async () => {},
  }),
}))

/** The editor, stood in for: it shows how many shapes it opened on and draws one more on a click. */
vi.mock('./DrawingEditor', () => ({
  DrawingEditor: ({ initial, onChange, readOnly, userId }: { initial: Drawing; onChange: (d: Drawing) => void; readOnly?: boolean; userId?: string }) =>
    readOnly ? (
      <div data-testid="paper" data-user-id={userId}>
        {initial.length} shapes shown
      </div>
    ) : (
      <div data-testid="editor" data-user-id={userId}>
        <span>{initial.length} shapes</span>
        <button type="button" onClick={() => onChange([...initial, box(`s${initial.length}`)])}>
          Draw
        </button>
      </div>
    ),
}))

/** The account's places, stood in for: their own tests are the top bar's. */
vi.mock('@/components/AccountIsland', () => ({
  default: ({ className }: { className?: string }) => <div data-testid="account-island" className={className} />,
}))
vi.mock('@/components/Logo', () => ({ default: () => null }))

import { PlanDrawingPage } from './PlanDrawingPage'

const box = (id: string): BoxShape => ({ id, type: 'rectangle', x: 0, y: 0, width: 10, height: 10, ...DEFAULT_STYLE })
const stored = (shapes: Drawing, version: number): PlanDrawing => ({
  itemId: 'item-1',
  document: { version: 3, shapes },
  version,
  updatedAt: '2026-12-11T09:00:00Z',
})
const problem = (code: string, status: number) => new ApiError({ code } as Problem, status)

async function settle(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

async function open(answer: PlanDrawing = stored([box('a')], 7)) {
  api.getPlanDrawing.mockResolvedValue(answer)
  render(<PlanDrawingPage planId="plan-1" itemId="item-1" />)
  await settle()
}

const draw = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
  await settle(800)
}

beforeEach(() => {
  vi.useFakeTimers()
  api.getPlanDrawing.mockReset()
  api.savePlanDrawing
    .mockReset()
    .mockImplementation(async (_plan: string, _item: string, { version }: { version: number }) => ({
      version: version + 1,
      updatedAt: '2026-12-11T09:01:00Z',
    }))
  api.getChecklist.mockReset().mockResolvedValue({ id: 'item-1', description: 'Flow sketch', type: 'drawing' })
  api.updateChecklistItem
    .mockReset()
    .mockImplementation(async (_plan: string, _item: string, { description }: { description: string }) => ({ id: 'item-1', description }))
  api.listPlans.mockReset().mockResolvedValue([{ id: 'plan-1', name: 'Ship the thing' }])
  api.makeThumbnail.mockReset().mockResolvedValue({ base64: 'UklGRg==', type: 'image/webp', bytes: 6 })
  // The plan's items: the drawing sits beside the milestone before it (R74, G25).
  api.listChecklists.mockReset().mockResolvedValue([
    { id: 'm-1', description: 'Goroutines', type: 'task', scope: 'longterm' },
    { id: 'item-1', description: 'Flow sketch', type: 'drawing', scope: 'longterm' },
  ])
  api.getBoardLink.mockReset().mockResolvedValue(null)
  api.getBoard.mockReset()
  router.push.mockReset()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('PlanDrawingPage — opening (R51, R53)', () => {
  it('should open the editor on the stored drawing, under Back to the plan and the title', async () => {
    await open()

    expect(api.getPlanDrawing).toHaveBeenCalledWith('plan-1', 'item-1')
    expect(screen.getByText('1 shapes')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Back to Ship the thing' }).getAttribute('href')).toBe('/plan/plan-1')
    expect(screen.getByRole('button', { name: 'Flow sketch' })).toBeTruthy()
  })

  it("should hand the editor the signed-in user's id, for its finish hint (FS-KP5R3 R149)", async () => {
    await open()
    expect(screen.getByTestId('editor').dataset.userId).toBe('u1')
  })

  it("should hand the read-only paper under the loading line the user's id too, for the chosen paper (FS-KP5R3 R163)", async () => {
    api.getPlanDrawing.mockReturnValue(new Promise(() => {}))
    render(<PlanDrawingPage planId="plan-1" itemId="item-1" />)
    await settle()

    expect(screen.getByText('Loading the drawing…')).toBeTruthy()
    expect(screen.getByTestId('paper').dataset.userId).toBe('u1')
  })

  it('should float Back, the brand, the title and the save status in one island, and the account in another (variant C)', async () => {
    await open()
    await draw()

    const back = screen.getByRole('link', { name: 'Back to Ship the thing' })
    const island = back.closest('[data-island="drawing"]') as HTMLElement
    expect(island).toBeTruthy()
    expect(island.textContent).toContain('Ship the thing')
    expect(island.textContent).toContain('Fireplace')
    expect(island.contains(screen.getByRole('button', { name: 'Flow sketch' }))).toBe(true)
    expect(island.contains(screen.getByRole('status'))).toBe(true)
    expect(screen.getByTestId('account-island')).toBeTruthy()
  })

  it('should keep both islands while the drawing loads, so Back and the account are there from the start', async () => {
    api.getPlanDrawing.mockReturnValue(new Promise(() => {}))
    render(<PlanDrawingPage planId="plan-1" itemId="item-1" />)
    await settle()

    expect(screen.getByRole('link', { name: 'Back to Ship the thing' }).closest('[data-island="drawing"]')).toBeTruthy()
    expect(screen.getByTestId('account-island')).toBeTruthy()
  })

  it('should say Back to plan when the plan is not in the plans list or the list fails', async () => {
    api.listPlans.mockRejectedValue(problem('SERVICE_UNAVAILABLE', 503))
    await open()

    expect(screen.getByRole('link', { name: 'Back to plan' }).getAttribute('href')).toBe('/plan/plan-1')
  })
})

describe('PlanDrawingPage — not here and load failure (R52, G14)', () => {
  it.each([
    ['missing, archived, not a drawing, another plan or no access', 'NOT_FOUND', 404],
    ['an id that is not a uuid', 'VALIDATION_FAILED', 422],
  ])('should say the drawing is not here for %s, with Back, and send nothing', async (_name, code, status) => {
    api.getPlanDrawing.mockRejectedValue(problem(code, status))
    render(<PlanDrawingPage planId="plan-1" itemId="item-1" />)
    await settle(5000)

    expect(screen.getByText("This drawing isn't here")).toBeTruthy()
    expect(screen.queryByTestId('editor')).toBeNull()
    for (const link of screen.getAllByRole('link', { name: /^Back to/ })) {
      expect(link.getAttribute('href')).toBe('/plan/plan-1')
    }
    expect(api.savePlanDrawing).not.toHaveBeenCalled()
  })

  it.each([
    ['a 5xx', problem('SERVICE_UNAVAILABLE', 503)],
    ['a network failure', new TypeError('Failed to fetch')],
  ])('should show %s as a failed load with Try again, never the editor', async (_name, failure) => {
    api.getPlanDrawing.mockRejectedValueOnce(failure)
    await open()

    expect(screen.getByText("Couldn't load this drawing")).toBeTruthy()
    expect(screen.queryByTestId('editor')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await settle()
    expect(screen.getByTestId('editor')).toBeTruthy()
    expect(api.savePlanDrawing).not.toHaveBeenCalled()
  })

  it.each([
    ['the item read fails before the drawing read answers 404', 0, 50],
    ['the drawing read answers 404 before the item read fails', 50, 0],
  ])('should say the drawing is not here when %s', async (_name, itemMs, drawingMs) => {
    const after = (ms: number, err: unknown) => () => new Promise((_resolve, reject) => setTimeout(() => reject(err), ms))
    api.getChecklist.mockImplementation(after(itemMs, problem('SERVICE_UNAVAILABLE', 503)))
    api.getPlanDrawing.mockImplementation(after(drawingMs, problem('NOT_FOUND', 404)))
    render(<PlanDrawingPage planId="plan-1" itemId="item-1" />)
    await settle(100)

    expect(screen.getByText("This drawing isn't here")).toBeTruthy()
    expect(screen.queryByText("Couldn't load this drawing")).toBeNull()
  })

  it('should show a document the editor cannot read as such, and never save over it (R4)', async () => {
    await open({ ...stored([], 3), document: { version: 99 } })
    await settle(5000)

    expect(screen.getByText("This drawing can't be opened")).toBeTruthy()
    expect(screen.queryByTestId('editor')).toBeNull()
    expect(api.savePlanDrawing).not.toHaveBeenCalled()
  })
})

describe('PlanDrawingPage — saving (R49, R50, R54)', () => {
  it('should save a change from the stored version with a thumbnail of the shapes sent', async () => {
    await open()
    await draw()

    const shapes = [box('a'), box('s1')]
    expect(api.makeThumbnail).toHaveBeenCalledWith(shapes)
    expect(api.savePlanDrawing).toHaveBeenCalledWith('plan-1', 'item-1', {
      document: { version: 3, shapes },
      version: 7,
      thumbnail: 'UklGRg==',
    })
    expect(screen.getByText('Saved')).toBeTruthy()
  })

  it('should show a thumbnail that cannot be made as Couldn\'t save, and send nothing', async () => {
    api.makeThumbnail.mockRejectedValueOnce(new Error('not-encoded'))
    await open()
    await draw()

    expect(screen.getByText(/Couldn.t save/)).toBeTruthy()
    expect(api.savePlanDrawing).not.toHaveBeenCalled()
  })

  it('should hold with Too large to save when the server refuses the body', async () => {
    api.savePlanDrawing.mockRejectedValueOnce(problem('DRAWING_TOO_LARGE', 413))
    await open()
    await draw()

    expect(screen.getByText('Too large to save')).toBeTruthy()
  })

  it('should show the conflict on a stale save and open the stored drawing on Load theirs', async () => {
    api.savePlanDrawing.mockRejectedValueOnce(problem('VERSION_CONFLICT', 409))
    await open()
    await draw()

    expect(screen.getByText('Someone else changed this drawing.')).toBeTruthy()
    api.getPlanDrawing.mockResolvedValue(stored([box('x'), box('y'), box('z')], 9))
    fireEvent.click(screen.getByRole('button', { name: 'Load theirs' }))
    await settle()

    expect(screen.getByText('3 shapes')).toBeTruthy()
    expect(screen.queryByText('Someone else changed this drawing.')).toBeNull()
  })

  it('should show a 404 on save as deleted, with Back, keeping the drawing on screen read-only', async () => {
    api.savePlanDrawing.mockRejectedValueOnce(problem('NOT_FOUND', 404))
    await open()
    await draw()

    expect(screen.getByText('This drawing was deleted')).toBeTruthy()
    expect(screen.queryByTestId('editor')).toBeNull()
    expect(screen.getByTestId('paper').textContent).toBe('2 shapes shown')
    // On the chosen paper, as the editor was (FS-KP5R3 R163).
    expect(screen.getByTestId('paper').dataset.userId).toBe('u1')
    await settle(5000)
    expect(api.savePlanDrawing).toHaveBeenCalledTimes(1)
  })
})

describe('PlanDrawingPage — leaving (G22)', () => {
  it('should save a pending change before Back goes to the plan', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))

    fireEvent.click(screen.getByRole('link', { name: 'Back to Ship the thing' }))
    await settle()

    expect(api.savePlanDrawing).toHaveBeenCalledTimes(1)
    expect(router.push).toHaveBeenCalledWith('/plan/plan-1')
  })

  it('should stop on a failed save with Leave anyway', async () => {
    api.savePlanDrawing.mockRejectedValueOnce(problem('SERVICE_UNAVAILABLE', 503))
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))

    fireEvent.click(screen.getByRole('link', { name: 'Back to Ship the thing' }))
    await settle()
    expect(router.push).not.toHaveBeenCalled()
    expect(screen.getByText("Couldn't save your changes")).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Leave anyway' }))
    expect(router.push).toHaveBeenCalledWith('/plan/plan-1')
  })
})

describe('PlanDrawingPage — the title (R53)', () => {
  const rename = (text: string, key = 'Enter') => {
    fireEvent.click(screen.getByRole('button', { name: 'Flow sketch' }))
    const input = screen.getByRole('textbox', { name: 'Rename Flow sketch' })
    fireEvent.change(input, { target: { value: text } })
    fireEvent.keyDown(input, { key })
  }

  it('should rename through the item update on Enter and show the new title', async () => {
    await open()
    rename('  Data flow ')
    await settle()

    expect(api.updateChecklistItem).toHaveBeenCalledWith('plan-1', 'item-1', { description: 'Data flow' })
    expect(screen.getByRole('button', { name: 'Data flow' })).toBeTruthy()
  })

  it('should cancel on Esc and refuse an empty title, sending nothing', async () => {
    await open()
    rename('Data flow', 'Escape')
    rename('   ')
    await settle()

    expect(api.updateChecklistItem).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Flow sketch' })).toBeTruthy()
  })

  it('should put the old title back and say so when the rename fails', async () => {
    api.updateChecklistItem.mockRejectedValueOnce(problem('SERVICE_UNAVAILABLE', 503))
    await open()
    rename('Data flow')
    await settle()

    expect(screen.getByRole('button', { name: 'Flow sketch' })).toBeTruthy()
    expect(screen.getByText("Couldn't rename")).toBeTruthy()
  })
})

describe('PlanDrawingPage — its place in the plan and its clip (R74)', () => {
  it('should say what it is beside, the neighbour linking to the plan at this drawing', async () => {
    await open()

    expect(screen.getByText(/in the margin beside/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Goroutines' }).getAttribute('href')).toBe('/plan/plan-1#drawing-item-1')
    expect(api.listChecklists).toHaveBeenCalledWith('plan-1', 'longterm')
    expect(screen.queryByText(/Clipped from your board/)).toBeNull()
  })

  it("should say a lead-row drawing is at the top of the margin", async () => {
    api.listChecklists.mockResolvedValue([{ id: 'item-1', description: 'Flow sketch', type: 'drawing', scope: 'longterm' }])
    await open()

    expect(screen.getByRole('link', { name: 'at the top of the margin' }).getAttribute('href')).toBe(
      '/plan/plan-1#drawing-item-1'
    )
  })

  it("should clip the viewer's own linked copy back to the board, from the link-only read (R75)", async () => {
    api.getBoardLink.mockResolvedValue({ planId: 'plan-1', itemId: 'item-1', copyVersion: 7, boardVersion: 3 })
    await open()

    expect(screen.getByRole('link', { name: /Clipped from your board · Open board/ }).getAttribute('href')).toBe('/board')
    expect(api.getBoard).not.toHaveBeenCalled()
  })

  it('should leave the line out while the items read is pending or has failed, and only the clip when the link read fails', async () => {
    api.listChecklists.mockRejectedValue(problem('SERVICE_UNAVAILABLE', 503))
    api.getBoardLink.mockResolvedValue({ planId: 'plan-1', itemId: 'item-1', copyVersion: 7, boardVersion: 3 })
    await open()
    expect(screen.queryByText(/in the margin/)).toBeNull()
    expect(screen.queryByText(/Clipped from your board/)).toBeNull()
    cleanup()

    api.listChecklists.mockResolvedValue([{ id: 'item-1', description: 'Flow sketch', type: 'drawing', scope: 'longterm' }])
    api.getBoardLink.mockRejectedValue(problem('SERVICE_UNAVAILABLE', 503))
    await open()
    expect(screen.getByText(/at the top of the margin/)).toBeTruthy()
    expect(screen.queryByText(/Clipped from your board/)).toBeNull()
  })
})
