import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { DrawingBoard, DrawingBoardLink } from '@/api/board'
import { ApiError, type Problem } from '@/api/client'
import type { EntitlementsValue } from '@/context/EntitlementsContext'
import { DEFAULT_STYLE } from './model/style'
import type { BoxShape, Drawing } from './model/shape'

const board = vi.hoisted(() => ({
  getBoard: vi.fn(),
  saveBoard: vi.fn(),
  deleteBoard: vi.fn(),
  createBoardCopy: vi.fn(),
  updateBoardCopy: vi.fn(),
}))
const plans = vi.hoisted(() => ({ listPlans: vi.fn() }))
const checklists = vi.hoisted(() => ({ listChecklists: vi.fn() }))
const router = vi.hoisted(() => ({ push: vi.fn() }))

vi.mock('@/api/board', () => board)
vi.mock('@/api/plans', () => plans)
vi.mock('@/api/checklists', () => checklists)
vi.mock('./thumbnail', () => ({ makeThumbnail: async () => ({ base64: 'UklGRg==', type: 'image/webp', bytes: 6 }) }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
/** The caller's entitlements: set `value` to stand in a role; each test starts as a loaded member. */
const entitlements = vi.hoisted(() => ({ value: null as unknown as EntitlementsValue }))
vi.mock('@/context/EntitlementsContext', () => ({ useEntitlements: () => entitlements.value }))

/** The editor, stood in for: it shows how many shapes it opened on and draws one more on a click. */
vi.mock('./DrawingEditor', () => ({
  DrawingEditor: ({ initial, onChange, readOnly, userId }: { initial: Drawing; onChange: (d: Drawing) => void; readOnly?: boolean; userId?: string }) =>
    readOnly ? (
      <div data-testid="paper" data-user-id={userId} />
    ) : (
      <div data-testid="editor" data-user-id={userId}>
        <span>{initial.length} shapes</span>
        <button type="button" onClick={() => onChange([...initial, box(`s${initial.length}`)])}>
          Draw
        </button>
      </div>
    ),
}))

import { BoardPage, newBoardAsks } from './BoardPage'
import { GUEST_BOARD_KEY, claimGuestBoard, loadGuestBoard, saveGuestBoard } from './guestBoard'

const box = (id: string): BoxShape => ({ id, type: 'rectangle', x: 0, y: 0, width: 10, height: 10, ...DEFAULT_STYLE })
const stored = (shapes: Drawing, version: number, link: DrawingBoardLink | null = null): DrawingBoard => ({
  document: { version: 3, shapes },
  version,
  updatedAt: '2026-12-11T09:00:00Z',
  link,
})
const link = (boardVersion: number): DrawingBoardLink => ({ planId: 'p', itemId: 'i', copyVersion: 1, boardVersion })
const problem = (code: string, status = 409) => new ApiError({ code } as Problem, status)

async function settle(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

async function open(answer: DrawingBoard) {
  board.getBoard.mockResolvedValue(answer)
  render(
    <>
      <a href="/elsewhere">Elsewhere</a>
      <BoardPage />
    </>,
  )
  await settle()
}

beforeEach(() => {
  vi.useFakeTimers()
  board.getBoard.mockReset()
  board.saveBoard.mockReset().mockImplementation(async ({ version }: { version: number }) => stored([], version + 1))
  board.deleteBoard.mockReset().mockResolvedValue(undefined)
  board.createBoardCopy.mockReset()
  board.updateBoardCopy.mockReset()
  plans.listPlans.mockReset().mockResolvedValue([{ id: 'p', name: 'Learn Go', relation: 'owner' }])
  checklists.listChecklists.mockReset().mockResolvedValue([
    { id: 'm1', type: 'task', description: 'Goroutines', scope: 'longterm', archived: false },
    { id: 'i', type: 'drawing', description: 'Worker pool', scope: 'longterm', archived: false },
  ])
  router.push.mockReset()
  entitlements.value = member()
  window.localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('BoardPage — loading (R20, R4)', () => {
  it('should open the editor on the stored drawing and save a change from its version', async () => {
    await open(stored([box('a')], 7))
    expect(screen.getByText('1 shapes')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    await settle(800)

    expect(board.saveBoard).toHaveBeenCalledWith({
      document: { version: 3, shapes: [box('a'), box('s1')] },
      version: 7,
    })
    expect(screen.getByText('Saved')).toBeTruthy()
  })

  it('should show a failed load with Try again, never the editor, and send nothing', async () => {
    board.getBoard.mockRejectedValueOnce(problem('SERVICE_UNAVAILABLE'))
    await open(stored([], 0))

    expect(screen.getByText("Couldn't load your board")).toBeTruthy()
    expect(screen.queryByTestId('editor')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await settle()
    expect(screen.getByTestId('editor')).toBeTruthy()
    expect(board.saveBoard).not.toHaveBeenCalled()
  })

  it('should show an unreadable document as such, never the editor, and send nothing', async () => {
    await open({ ...stored([], 3), document: { version: 99 } })
    await settle(5000)

    expect(screen.getByText("This drawing can't be opened")).toBeTruthy()
    expect(screen.queryByTestId('editor')).toBeNull()
    expect(board.saveBoard).not.toHaveBeenCalled()
  })

  it('should offer New board over an unreadable document: ask, delete, then an empty board saved from 0', async () => {
    await open({ ...stored([], 3), document: { version: 99 } })

    fireEvent.click(screen.getByRole('button', { name: 'New board' }))
    expect(screen.getByText("Start a new board? This drawing isn't saved to a plan.")).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Start new' }))
    await settle()

    expect(board.deleteBoard).toHaveBeenCalledTimes(1)
    expect(board.saveBoard).not.toHaveBeenCalled()
    expect(screen.getByText('0 shapes')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    await settle(800)
    expect(board.saveBoard).toHaveBeenLastCalledWith(expect.objectContaining({ version: 0 }))
  })

  it('should open an empty board when none is stored', async () => {
    await open({ document: null, version: 0, updatedAt: null, link: null })
    expect(screen.getByText('0 shapes')).toBeTruthy()
  })

  it("should hand the editor the signed-in user's id, for its finish hint (FS-KP5R3 R149)", async () => {
    await open({ document: null, version: 0, updatedAt: null, link: null })
    expect(screen.getByTestId('editor').dataset.userId).toBe('u1')
  })

  it("should hand the read-only paper under the loading line the user's id too, for the chosen paper (FS-KP5R3 R163)", async () => {
    board.getBoard.mockReturnValue(new Promise(() => {}))
    render(<BoardPage />)
    await settle()

    expect(screen.getByText('Loading your board…')).toBeTruthy()
    expect(screen.getByTestId('paper').dataset.userId).toBe('u1')
  })
})

describe('newBoardAsks (R23, G10)', () => {
  it.each([
    ['no shapes', { shapes: 0, link: null, version: 3, unsaved: false }, false],
    ['shapes, never saved to a plan', { shapes: 2, link: null, version: 3, unsaved: false }, true],
    ['shapes, the link is this version', { shapes: 2, link: link(3), version: 3, unsaved: false }, false],
    ['shapes, the link is an older version', { shapes: 2, link: link(2), version: 3, unsaved: false }, true],
    ['shapes, the link is this version but a change is unsaved', { shapes: 2, link: link(3), version: 3, unsaved: true }, true],
  ])('%s', (_name, board, asks) => {
    expect(newBoardAsks(board)).toBe(asks)
  })
})

describe('BoardPage — New board (R23)', () => {
  it('should ask first when the drawing is not in a plan, then delete and open an empty board saved from 0', async () => {
    await open(stored([box('a')], 4))

    fireEvent.click(screen.getByRole('button', { name: 'New board' }))
    expect(screen.getByText("Start a new board? This drawing isn't saved to a plan.")).toBeTruthy()
    expect(board.deleteBoard).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Start new' }))
    await settle()
    expect(board.deleteBoard).toHaveBeenCalledTimes(1)
    expect(screen.getByText('0 shapes')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    await settle(800)
    expect(board.saveBoard).toHaveBeenLastCalledWith(expect.objectContaining({ version: 0 }))
  })

  it('should keep the board on Cancel', async () => {
    await open(stored([box('a')], 4))

    fireEvent.click(screen.getByRole('button', { name: 'New board' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await settle()

    expect(board.deleteBoard).not.toHaveBeenCalled()
    expect(screen.getByText('1 shapes')).toBeTruthy()
  })

  it('should start at once when the board is in a plan as it stands', async () => {
    await open(stored([box('a')], 4, link(4)))

    fireEvent.click(screen.getByRole('button', { name: 'New board' }))
    await settle()

    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(board.deleteBoard).toHaveBeenCalledTimes(1)
    expect(screen.getByText('0 shapes')).toBeTruthy()
  })
})

describe('BoardPage — New board fails', () => {
  it('should keep the drawing, say so, and go on saving', async () => {
    await open(stored([box('a')], 4, link(4)))
    board.deleteBoard.mockRejectedValueOnce(problem('SERVICE_UNAVAILABLE', 503))

    fireEvent.click(screen.getByRole('button', { name: 'New board' }))
    await settle()
    expect(screen.getByText("Couldn't start a new board")).toBeTruthy()
    expect(screen.getByText('1 shapes')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    await settle(800)
    expect(board.saveBoard).toHaveBeenCalledWith(expect.objectContaining({ version: 4 }))
  })
})

describe('BoardPage — a stale save (R22)', () => {
  it('should show the conflict and open the stored drawing on Load theirs', async () => {
    await open(stored([], 2))
    board.saveBoard.mockRejectedValueOnce(problem('VERSION_CONFLICT'))
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    await settle(800)

    expect(screen.getByText('Your board changed in another tab.')).toBeTruthy()
    board.getBoard.mockResolvedValue(stored([box('x'), box('y')], 5))
    fireEvent.click(screen.getByRole('button', { name: 'Load theirs' }))
    await settle()

    expect(screen.queryByText('Your board changed in another tab.')).toBeNull()
    expect(screen.getByText('2 shapes')).toBeTruthy()
  })

  it('should say so in the conflict when the stored board can’t be opened, and keep the conflict', async () => {
    await open(stored([], 2))
    board.saveBoard.mockRejectedValueOnce(problem('VERSION_CONFLICT'))
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    await settle(800)

    board.getBoard.mockResolvedValue({ ...stored([], 5), document: { version: 99 } })
    fireEvent.click(screen.getByRole('button', { name: 'Keep mine' }))
    await settle()

    expect(screen.getByText('Your board changed in another tab.')).toBeTruthy()
    expect(screen.getByText(/stored board can't be opened/)).toBeTruthy()
    expect(board.saveBoard).toHaveBeenCalledTimes(1)
  })
})

describe('BoardPage — leaving (G22)', () => {
  it('should save before an in-app navigation and go', async () => {
    await open(stored([], 2))
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))

    fireEvent.click(screen.getByRole('link', { name: 'Elsewhere' }))
    await settle()

    expect(board.saveBoard).toHaveBeenCalledTimes(1)
    expect(router.push).toHaveBeenCalledWith('/elsewhere')
  })

  it('should stop with Couldn’t save your changes when the save fails, and go on Leave anyway', async () => {
    await open(stored([], 2))
    board.saveBoard.mockRejectedValue(problem('SERVICE_UNAVAILABLE'))
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))

    fireEvent.click(screen.getByRole('link', { name: 'Elsewhere' }))
    await settle()
    expect(router.push).not.toHaveBeenCalled()
    expect(screen.getByText("Couldn't save your changes")).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Leave anyway' }))
    expect(router.push).toHaveBeenCalledWith('/elsewhere')
  })
})

describe('BoardPage — Save to plan (R26–R28, R32, R64)', () => {
  it('should offer Save to plan only while the board has shapes', async () => {
    await open(stored([], 2))
    const save = screen.getByRole('button', { name: 'Save to plan' }) as HTMLButtonElement
    expect(save.disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    expect(save.disabled).toBe(false)
  })

  it('should show the clip note linked to the copy beside its neighbour, and not clipped without a link', async () => {
    await open(stored([box('a')], 4, link(4)))
    const note = screen.getByRole('link', { name: /Clipped in Learn Go/ })
    expect(note.getAttribute('href')).toBe('/plan/p#drawing-i')
    expect(note.textContent).toContain('beside Goroutines')
    cleanup()

    await open(stored([box('a')], 4))
    expect(screen.getByText('Not clipped into a plan yet')).toBeTruthy()
  })

  it('should save a pending change first, copy that version, then toast and move the clip', async () => {
    await open(stored([box('a')], 4))
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    board.createBoardCopy.mockImplementation(async () => ({
      item: { id: 'i', type: 'drawing', description: 'Sketch' },
      link: { planId: 'p', itemId: 'i', copyVersion: 1, boardVersion: 5 },
    }))

    fireEvent.click(screen.getByRole('button', { name: 'Save to plan' }))
    await settle()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Sketch' } })
    fireEvent.click(screen.getByRole('button', { name: 'Clip copy' }))
    await settle()

    expect(board.saveBoard).toHaveBeenCalledWith(expect.objectContaining({ version: 4 }))
    expect(board.saveBoard.mock.invocationCallOrder[0]).toBeLessThan(board.createBoardCopy.mock.invocationCallOrder[0])
    expect(board.createBoardCopy).toHaveBeenCalledWith({ planId: 'p', title: 'Sketch', boardVersion: 5, thumbnail: 'UklGRg==' })
    expect(screen.queryByRole('dialog')).toBeNull()
    const toast = screen.getByRole('status', { name: 'Saved to plan' })
    expect(toast.textContent).toContain("Clipped into Learn Go's margin")
    expect(within(toast).getByRole('link', { name: 'Open' }).getAttribute('href')).toBe('/plan/p#drawing-i')
    expect(screen.getByRole('link', { name: /Clipped in Learn Go/ })).toBeTruthy()

    fireEvent.click(within(toast).getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('status', { name: 'Saved to plan' })).toBeNull()
  })

  it('should say the board couldn’t be reloaded after a stale copy when it can’t be opened, and that it is once it can (R27)', async () => {
    await open(stored([box('a')], 4))
    board.createBoardCopy.mockRejectedValue(problem('VERSION_CONFLICT'))
    board.getBoard.mockResolvedValue({ ...stored([], 6), document: { version: 99 } })

    fireEvent.click(screen.getByRole('button', { name: 'Save to plan' }))
    await settle()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Sketch' } })
    fireEvent.click(screen.getByRole('button', { name: 'Clip copy' }))
    await settle()

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('alert').textContent).toBe(
      "Your board changed in another tab and couldn't be reloaded here. Nothing was saved. Try again.",
    )
    expect(screen.getByText('1 shapes')).toBeTruthy()

    board.getBoard.mockResolvedValue(stored([box('x'), box('y')], 6))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clip copy' }))
    await settle()

    expect(within(dialog).getByRole('alert').textContent).toBe('Your board changed in another tab and is reloaded. Save again.')
    expect(screen.getByText('2 shapes')).toBeTruthy()
    expect(board.createBoardCopy).toHaveBeenLastCalledWith(expect.objectContaining({ boardVersion: 4 }))
  })
})

/** A member's entitlements, as read: every feature on. */
function member(): EntitlementsValue {
  return {
    role: 'member',
    status: 'loaded',
    loaded: true,
    day: '2026-12-12',
    can: () => true,
    limit: () => null,
    used: () => 0,
    refresh: async () => {},
  }
}

/** A guest's entitlements (FS-Y3QMN R9): board sync and Save to plan are off. */
const guest = (): EntitlementsValue => ({
  role: 'guest',
  status: 'loaded',
  loaded: true,
  day: '2026-12-12',
  can: () => false,
  limit: () => null,
  used: () => 0,
  refresh: async () => {},
})

/** No board, plan-drawing or plan read reached the server. */
function expectNoServerCall() {
  expect(board.getBoard).not.toHaveBeenCalled()
  expect(board.saveBoard).not.toHaveBeenCalled()
  expect(board.deleteBoard).not.toHaveBeenCalled()
  expect(board.createBoardCopy).not.toHaveBeenCalled()
  expect(plans.listPlans).not.toHaveBeenCalled()
  expect(checklists.listChecklists).not.toHaveBeenCalled()
}

describe('BoardPage — a guest\'s board, in this browser only (FS-Y3QMN R36)', () => {
  it('should open the stored board, autosave a change there, survive a reload, show no clip note and call no server', async () => {
    entitlements.value = guest()
    saveGuestBoard([box('a')])
    render(<BoardPage />)
    await settle()
    expect(screen.getByText('1 shapes')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    await settle(800)
    expect(loadGuestBoard()).toEqual([box('a'), box('s1')])
    expect(screen.getByText('Saved')).toBeTruthy()
    expect(screen.queryByText('Not clipped into a plan yet')).toBeNull()

    cleanup()
    render(<BoardPage />)
    await settle()
    expect(screen.getByText('2 shapes')).toBeTruthy()
    expectNoServerCall()
  })

  it('should wait on the quiet loading line, with no board call and no read of its own, until the role is read', async () => {
    const refresh = vi.fn(async () => {})
    entitlements.value = { ...member(), status: 'pending', loaded: false, day: null, refresh }
    const { rerender } = render(<BoardPage />)
    await settle()
    expect(screen.getByText('Loading your board…')).toBeTruthy()

    entitlements.value = { ...guest(), refresh }
    rerender(<BoardPage />)
    await settle()
    expect(screen.getByText('0 shapes')).toBeTruthy()
    expectNoServerCall()
    expect(refresh).not.toHaveBeenCalled()
  })

  // R42: a failed read behaves as a member; the server still refuses what the role lacks.
  it('should open the account\'s board once the role read has failed, with no read of its own', async () => {
    const refresh = vi.fn(async () => {})
    entitlements.value = { ...member(), status: 'pending', loaded: false, day: null, refresh }
    board.getBoard.mockResolvedValue(stored([box('a')], 2))
    const { rerender } = render(<BoardPage />)
    await settle()
    expect(board.getBoard).not.toHaveBeenCalled()

    entitlements.value = { ...member(), status: 'failed', loaded: false, day: null, refresh }
    rerender(<BoardPage />)
    await settle()
    expect(board.getBoard).toHaveBeenCalledTimes(1)
    expect(screen.getByText('1 shapes')).toBeTruthy()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('should clear the local copy on New board', async () => {
    entitlements.value = guest()
    saveGuestBoard([box('a')])
    render(<BoardPage />)
    await settle()

    fireEvent.click(screen.getByRole('button', { name: 'New board' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start new' }))
    await settle()

    expect(screen.getByText('0 shapes')).toBeTruthy()
    expect(window.localStorage.getItem(GUEST_BOARD_KEY)).toBeNull()
    expectNoServerCall()
  })
})

describe('BoardPage — a claimed guest\'s board (FS-Y3QMN R39)', () => {
  it('should upload the board a claim couldn\'t, from version 0, before reading the account\'s, then clear it', async () => {
    saveGuestBoard([box('a')])
    board.saveBoard.mockRejectedValueOnce(problem('SERVICE_UNAVAILABLE', 503))
    await claimGuestBoard('u1')
    board.saveBoard.mockClear()
    board.getBoard.mockImplementation(async () =>
      board.saveBoard.mock.calls.length ? stored([box('a')], 1) : stored([], 0),
    )

    render(<BoardPage />)
    await settle()

    expect(board.saveBoard).toHaveBeenCalledExactlyOnceWith({ document: { version: 3, shapes: [box('a')] }, version: 0 })
    expect(screen.getByText('1 shapes')).toBeTruthy()
    expect(window.localStorage.getItem(GUEST_BOARD_KEY)).toBeNull()
  })
})

describe('BoardPage — a guest\'s Save to plan (FS-Y3QMN R37)', () => {
  it('should say why it can\'t save and offer sign-up, with no server call; Cancel closes it', async () => {
    entitlements.value = guest()
    render(<BoardPage />)
    await settle()
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))

    fireEvent.click(screen.getByRole('button', { name: 'Save to plan' }))
    await settle()
    const dialog = screen.getByRole('dialog', { name: 'Save to plan' })
    expect(dialog.textContent).toMatch(/copy .* into a plan/)
    expect(dialog.textContent).toContain("free trial plan can't hold drawings")
    expect(dialog.textContent).toMatch(/Signing up is free.*keeps this board/)
    expect(within(dialog).getByRole('link', { name: "Sign up, it's free" }).getAttribute('href')).toBe('/auth?tab=signup')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expectNoServerCall()
  })
})
