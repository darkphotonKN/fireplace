import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type Problem } from '@/api/client'
import type { BoardCopy, DrawingBoardLink } from '@/api/board'
import type { ChecklistItem } from '@/api/checklists'
import { DEFAULT_STYLE } from './model/style'
import type { BoxShape } from './model/shape'

const board = vi.hoisted(() => ({ createBoardCopy: vi.fn(), updateBoardCopy: vi.fn() }))
const checklists = vi.hoisted(() => ({ listChecklists: vi.fn() }))
const thumbnail = vi.hoisted(() => ({ makeThumbnail: vi.fn() }))

vi.mock('@/api/board', () => board)
vi.mock('@/api/checklists', () => checklists)
vi.mock('./thumbnail', async (actual) => ({ ...(await actual<typeof import('./thumbnail')>()), ...thumbnail }))

import { ThumbnailError } from './thumbnail'
import { saveToPlan, type SaveToPlanHost } from './saveToPlan'

/** FS-KP5R3 R27–R33: the board saved into a plan, as a new copy or the linked copy's update. */
const box: BoxShape = { id: 'a', type: 'rectangle', x: 0, y: 0, width: 10, height: 10, ...DEFAULT_STYLE }
const link: DrawingBoardLink = { planId: 'p1', itemId: 'd1', copyVersion: 2, boardVersion: 3 }
const problem = (code: string, status: number) => new ApiError({ code } as Problem, status)
const item = (id: string, extra: Partial<ChecklistItem> = {}): ChecklistItem =>
  ({
    id,
    planId: 'p1',
    type: 'task',
    description: id,
    scope: 'longterm',
    archived: false,
    done: false,
    sequence: '1',
    createdAt: '2026-12-11T09:00:00Z',
    updatedAt: '2026-12-11T09:00:00Z',
    ...extra,
  }) as ChecklistItem
const copy = (planId: string, itemId: string) =>
  ({ item: item(itemId, { planId, type: 'drawing' }), link: { planId, itemId, copyVersion: 1, boardVersion: 7 } }) as BoardCopy

let host: SaveToPlanHost & {
  flush: ReturnType<typeof vi.fn>
  shapes: ReturnType<typeof vi.fn>
  reload: ReturnType<typeof vi.fn>
}
const order: string[] = []

beforeEach(() => {
  order.length = 0
  host = {
    flush: vi.fn(async () => {
      order.push('flush')
      return { kind: 'saved', version: 7 } as const
    }),
    shapes: vi.fn(() => [box]),
    reload: vi.fn(async () => true),
  }
  thumbnail.makeThumbnail.mockReset().mockResolvedValue({ base64: 'UklGRg==', type: 'image/webp', bytes: 6 })
  board.createBoardCopy.mockReset().mockImplementation(async () => {
    order.push('copy')
    return copy('p2', 'new')
  })
  board.updateBoardCopy.mockReset().mockImplementation(async () => {
    order.push('copy')
    return copy('p1', 'd1')
  })
  checklists.listChecklists.mockReset()
})

describe('saveToPlan — a new copy (R27, R28)', () => {
  it('should flush the autosave first, then copy the version the flush stored with its thumbnail and trimmed name', async () => {
    const outcome = await saveToPlan({ kind: 'new', planId: 'p2', title: '  Sketch ' }, host)

    expect(order).toEqual(['flush', 'copy'])
    expect(thumbnail.makeThumbnail).toHaveBeenCalledWith([box])
    expect(board.createBoardCopy).toHaveBeenCalledWith({ planId: 'p2', title: 'Sketch', boardVersion: 7, thumbnail: 'UklGRg==' })
    expect(outcome).toEqual({ kind: 'saved', copy: copy('p2', 'new') })
  })

  it('should send nothing when the flush leaves the board unsaved', async () => {
    host.flush.mockResolvedValue({ kind: 'failed' })
    expect(await saveToPlan({ kind: 'new', planId: 'p2', title: 'S' }, host)).toEqual({ kind: 'not_saved', reason: 'board' })
    expect(board.createBoardCopy).not.toHaveBeenCalled()
  })

  it('should send nothing when no thumbnail can be made', async () => {
    thumbnail.makeThumbnail.mockRejectedValue(new ThumbnailError('too-large'))
    expect(await saveToPlan({ kind: 'new', planId: 'p2', title: 'S' }, host)).toEqual({ kind: 'not_saved', reason: 'failed' })
    expect(board.createBoardCopy).not.toHaveBeenCalled()
  })

  it('should reload the board on a stale version, say whether it reloaded, and copy nothing more (R27)', async () => {
    board.createBoardCopy.mockRejectedValue(problem('VERSION_CONFLICT', 409))
    expect(await saveToPlan({ kind: 'new', planId: 'p2', title: 'S' }, host)).toEqual({ kind: 'stale', reloaded: true })
    expect(host.reload).toHaveBeenCalledOnce()
    expect(board.createBoardCopy).toHaveBeenCalledOnce()

    host.reload.mockResolvedValue(false)
    expect(await saveToPlan({ kind: 'new', planId: 'p2', title: 'S' }, host)).toEqual({ kind: 'stale', reloaded: false })
  })

  it.each([
    ['NOT_FOUND', 404, 'not_found'],
    ['DRAWING_TOO_LARGE', 413, 'too_large'],
    ['VALIDATION_FAILED', 400, 'failed'],
  ] as const)('should answer %s as not saved: %s', async (code, status, reason) => {
    board.createBoardCopy.mockRejectedValue(problem(code, status))
    expect(await saveToPlan({ kind: 'new', planId: 'p2', title: 'S' }, host)).toEqual({ kind: 'not_saved', reason })
  })
})

describe('saveToPlan — updating the linked copy (R29–R31)', () => {
  it('should flush, then update from the stored version, never sending a name', async () => {
    const outcome = await saveToPlan({ kind: 'update', link }, host)

    expect(order).toEqual(['flush', 'copy'])
    expect(board.updateBoardCopy).toHaveBeenCalledWith({ boardVersion: 7, thumbnail: 'UklGRg==' })
    expect(outcome).toEqual({ kind: 'saved', copy: copy('p1', 'd1') })
  })

  it.each(['DRAWING_COPY_CHANGED', 'DRAWING_COPY_GONE'] as const)(
    'should answer %s as a refusal and never retry the update',
    async (code) => {
      board.updateBoardCopy.mockRejectedValue(problem(code, 409))
      expect(await saveToPlan({ kind: 'update', link }, host)).toEqual({ kind: 'refused', code })
      expect(board.updateBoardCopy).toHaveBeenCalledOnce()
      expect(board.createBoardCopy).not.toHaveBeenCalled()
    },
  )
})

describe('saveToPlan — a 503 (R33, D21)', () => {
  const unlinked = (body: Partial<Problem> = {}) => new ApiError({ code: 'DRAWING_COPY_UNLINKED', ...body } as Problem, 503)

  it('should name the copy that stands unlinked from the problem, never reading the plan again', async () => {
    board.createBoardCopy.mockRejectedValue(unlinked({ copy: { planId: 'p2', itemId: 'd9' } }))
    expect(await saveToPlan({ kind: 'new', planId: 'p2', title: 'S' }, host)).toEqual({
      kind: 'unlinked',
      mode: 'new',
      planId: 'p2',
      itemId: 'd9',
    })

    board.updateBoardCopy.mockRejectedValue(unlinked({ copy: { planId: 'p1', itemId: 'd7' } }))
    expect(await saveToPlan({ kind: 'update', link }, host)).toEqual({ kind: 'unlinked', mode: 'update', planId: 'p1', itemId: 'd7' })
    expect(checklists.listChecklists).not.toHaveBeenCalled()
  })

  it('should fall back to the chosen plan, or the link, when the problem names no copy', async () => {
    board.createBoardCopy.mockRejectedValue(unlinked())
    expect(await saveToPlan({ kind: 'new', planId: 'p2', title: 'S' }, host)).toEqual({
      kind: 'unlinked',
      mode: 'new',
      planId: 'p2',
      itemId: null,
    })

    board.updateBoardCopy.mockRejectedValue(unlinked())
    expect(await saveToPlan({ kind: 'update', link }, host)).toEqual({ kind: 'unlinked', mode: 'update', planId: 'p1', itemId: 'd1' })
  })

  it('should answer a plain SERVICE_UNAVAILABLE as nothing saved', async () => {
    board.createBoardCopy.mockRejectedValue(problem('SERVICE_UNAVAILABLE', 503))
    expect(await saveToPlan({ kind: 'new', planId: 'p2', title: 'S' }, host)).toEqual({ kind: 'not_saved', reason: 'unavailable' })

    board.updateBoardCopy.mockRejectedValue(problem('SERVICE_UNAVAILABLE', 503))
    expect(await saveToPlan({ kind: 'update', link }, host)).toEqual({ kind: 'not_saved', reason: 'unavailable' })
    expect(checklists.listChecklists).not.toHaveBeenCalled()
  })
})
