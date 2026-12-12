import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, errorCode, type Problem } from '@/api/client'
import { DEFAULT_STYLE } from './model/style'
import type { BoxShape } from './model/shape'
import { serializeDrawing } from './document/drawingDocument'
import { MAX_SAVE_BYTES } from './useDrawingAutosave'

const board = vi.hoisted(() => ({ saveBoard: vi.fn() }))
vi.mock('@/api/board', () => board)

import {
  GUEST_BOARD_KEY,
  claimGuestBoard,
  clearGuestBoard,
  loadGuestBoard,
  saveGuestBoard,
  uploadClaimedGuestBoard,
} from './guestBoard'

const box = (id: string): BoxShape => ({ id, type: 'rectangle', x: 0, y: 0, width: 10, height: 10, ...DEFAULT_STYLE })

beforeEach(() => {
  window.localStorage.clear()
  board.saveBoard.mockReset().mockResolvedValue({ document: null, version: 1, updatedAt: '', link: null })
})
afterEach(() => vi.restoreAllMocks())

/** A board whose document alone is over the server's save cap. */
function oversized(): BoxShape[] {
  const perShape = serializeDrawing([box('x-00000'), box('x-00001')]).length - serializeDrawing([box('x-00000')]).length
  const count = Math.ceil(MAX_SAVE_BYTES / perShape) + 1
  return Array.from({ length: count }, (_, i) => box(`x-${String(i).padStart(5, '0')}`))
}

/** The error `run` threw, or undefined when it didn't throw. */
function thrown(run: () => void): unknown {
  try {
    run()
  } catch (err) {
    return err
  }
  return undefined
}

describe('guestBoard (FS-Y3QMN R36)', () => {
  it('should load what was saved, and an empty board once cleared', () => {
    saveGuestBoard([box('a'), box('b')])
    expect(loadGuestBoard()).toEqual([box('a'), box('b')])

    clearGuestBoard()
    expect(loadGuestBoard()).toEqual([])
    expect(window.localStorage.getItem(GUEST_BOARD_KEY)).toBeNull()
  })

  it('should load an empty board when nothing is stored or the stored value is corrupt', () => {
    expect(loadGuestBoard()).toEqual([])

    window.localStorage.setItem(GUEST_BOARD_KEY, '{not json')
    expect(loadGuestBoard()).toEqual([])

    window.localStorage.setItem(GUEST_BOARD_KEY, JSON.stringify({ version: 99, shapes: 'no' }))
    expect(loadGuestBoard()).toEqual([])
  })

  it('should load an empty board, never throw, when the browser won\'t read storage', () => {
    saveGuestBoard([box('a')])
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    expect(loadGuestBoard()).toEqual([])
  })

  it('should throw when the browser refuses the write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect(() => saveGuestBoard([box('a')])).toThrow()
  })

  // A claim uploads the board to the server (R39), so it never holds what the server's cap refuses.
  it('should refuse a board over the server\'s save cap as too large, keeping the stored board', () => {
    saveGuestBoard([box('a')])

    const err = thrown(() => saveGuestBoard(oversized()))

    expect(errorCode(err)).toBe('DRAWING_TOO_LARGE')
    expect(loadGuestBoard()).toEqual([box('a')])
  })
})

describe('guestBoard — uploaded once after a claim (FS-Y3QMN R39)', () => {
  const failed = (code: string, status: number) => new ApiError({ code } as Problem, status)

  it('should save the board as the account\'s from version 0, then clear it and never upload again', async () => {
    saveGuestBoard([box('a'), box('b')])

    await claimGuestBoard('u1')

    expect(board.saveBoard).toHaveBeenCalledExactlyOnceWith({
      document: { version: 3, shapes: [box('a'), box('b')] },
      version: 0,
    })
    expect(window.localStorage.getItem(GUEST_BOARD_KEY)).toBeNull()

    await uploadClaimedGuestBoard('u1')
    expect(board.saveBoard).toHaveBeenCalledTimes(1)
  })

  it('should keep the board when the save fails, and upload it on a later try for that account only', async () => {
    saveGuestBoard([box('a')])
    board.saveBoard.mockRejectedValueOnce(failed('SERVICE_UNAVAILABLE', 503))

    await claimGuestBoard('u1')
    expect(loadGuestBoard()).toEqual([box('a')])

    await uploadClaimedGuestBoard('someone-else')
    expect(board.saveBoard).toHaveBeenCalledTimes(1)

    await uploadClaimedGuestBoard('u1')
    expect(board.saveBoard).toHaveBeenCalledTimes(2)
    expect(loadGuestBoard()).toEqual([])
  })

  it('should keep the board and never overwrite on a version conflict, and not try again', async () => {
    saveGuestBoard([box('a')])
    board.saveBoard.mockRejectedValueOnce(failed('VERSION_CONFLICT', 409))

    await claimGuestBoard('u1')
    await uploadClaimedGuestBoard('u1')

    expect(board.saveBoard).toHaveBeenCalledTimes(1)
    expect(loadGuestBoard()).toEqual([box('a')])
  })

  it('should send nothing for an empty board, or for a board no claim queued (a plain sign-in, R40)', async () => {
    await claimGuestBoard('u1')
    expect(board.saveBoard).not.toHaveBeenCalled()

    saveGuestBoard([box('a')])
    await uploadClaimedGuestBoard('u1')
    expect(board.saveBoard).not.toHaveBeenCalled()
    expect(loadGuestBoard()).toEqual([box('a')])
  })
})
