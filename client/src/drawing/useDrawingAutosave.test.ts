import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { MAX_SAVE_BYTES, useDrawingAutosave, type DrawingAutosaveOptions } from './useDrawingAutosave'
import { DEFAULT_STYLE } from './model/style'
import type { BoxShape, Drawing } from './model/shape'

const box = (id: string): BoxShape => ({ id, type: 'rectangle', x: 0, y: 0, width: 10, height: 10, ...DEFAULT_STYLE })
const one: Drawing = [box('a')]
const two: Drawing = [box('a'), box('b')]

/** A save the test settles by hand, to hold one in flight. */
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const problem = (code: string) => Object.assign(new Error(code), { code })
vi.mock('@/api/client', () => ({ errorCode: (err: { code?: string }) => err?.code }))

function setup(overrides: Partial<DrawingAutosaveOptions> = {}) {
  const save = vi.fn<DrawingAutosaveOptions['save']>(async (_doc, version) => version + 1)
  const read = vi.fn<DrawingAutosaveOptions['read']>(async () => ({ shapes: two, version: 9 }))
  const options: DrawingAutosaveOptions = { opened: { shapes: [], version: 4 }, save, read, ...overrides }
  const hook = renderHook(() => useDrawingAutosave(options))
  return { ...hook, save: options.save as typeof save, read: options.read as typeof read }
}

/** Lets the debounce come due and every settled promise run on. */
async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('useDrawingAutosave — debounce', () => {
  it('should save 800 ms after the last change, once, from the opened version', async () => {
    const { result, save } = setup()

    act(() => result.current.change(one))
    await wait(500)
    act(() => result.current.change(two))
    await wait(799)
    expect(save).not.toHaveBeenCalled()

    await wait(1)
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith({ version: 3, shapes: two }, 4)
    expect(result.current.status).toBe('saved')
    expect(result.current.version).toBe(5)
  })
})


describe('useDrawingAutosave — one save in flight', () => {
  it('should send a change made during a save after it, from the version that save returned', async () => {
    const first = deferred<number>()
    const { result, save } = setup()
    save.mockImplementationOnce(() => first.promise)

    act(() => result.current.change(one))
    await wait(800)
    expect(result.current.status).toBe('saving')
    act(() => result.current.change(two))
    await wait(800)
    expect(save).toHaveBeenCalledTimes(1)

    await act(async () => first.resolve(5))
    await wait(0)
    expect(save).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenLastCalledWith({ version: 3, shapes: two }, 5)
    expect(result.current.version).toBe(6)
  })

  it('should keep a change made during a save whose response lands before that change is due, and send it when due', async () => {
    const first = deferred<number>()
    const { result, save } = setup()
    save.mockImplementationOnce(() => first.promise)

    act(() => result.current.change(one))
    await wait(800)
    act(() => result.current.change(two))
    await act(async () => first.resolve(5))
    await wait(0)
    expect(result.current.unsaved).toBe(true)
    expect(result.current.drawing).toBe(two)
    expect(save).toHaveBeenCalledTimes(1)

    await wait(800)
    expect(save).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenLastCalledWith({ version: 3, shapes: two }, 5)
    expect(result.current.unsaved).toBe(false)
  })
})

describe('useDrawingAutosave — an unchanged drawing', () => {
  it('should send nothing when the drawing is back to what is stored', async () => {
    const { result, save } = setup({ opened: { shapes: one, version: 2 }, save: vi.fn(), read: vi.fn() })

    act(() => result.current.change(two))
    act(() => result.current.change([box('a')]))
    await wait(800)

    expect(save).not.toHaveBeenCalled()
    expect(result.current.unsaved).toBe(false)
  })
})

describe('useDrawingAutosave — the tab is hidden', () => {
  it('should save at once, without waiting for the delay', async () => {
    const { result, save } = setup()
    act(() => result.current.change(one))

    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    visibility.mockRestore()

    expect(save).toHaveBeenCalledWith({ version: 3, shapes: one }, 4)
  })
})

describe('useDrawingAutosave — over the size cap (G23)', () => {
  const huge: Drawing = [
    { id: 't', type: 'text', x: 0, y: 0, text: 'x'.repeat(2 * 1024 * 1024), fontSize: 16, width: 10, height: 10, stroke: '#000000' },
  ]

  it('should hold with Too large to save, send nothing, and save again once the drawing fits', async () => {
    const { result, save } = setup()

    act(() => result.current.change(huge))
    await wait(800)
    expect(result.current.status).toBe('too_large')
    expect(save).not.toHaveBeenCalled()

    act(() => result.current.change(one))
    await wait(800)
    expect(save).toHaveBeenCalledWith({ version: 3, shapes: one }, 4)
    expect(result.current.status).toBe('saved')
  })

  it('should hold the same way when the server refuses the body as too large', async () => {
    const { result, save } = setup()
    save.mockRejectedValueOnce(problem('DRAWING_TOO_LARGE'))

    act(() => result.current.change(one))
    await wait(800)

    expect(result.current.status).toBe('too_large')
    expect(await act(() => result.current.flush())).toEqual({ kind: 'failed' })
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('should not hold a change made while the refused save was in flight', async () => {
    const first = deferred<number>()
    const { result, save } = setup()
    save.mockImplementationOnce(() => first.promise)
    act(() => result.current.change(one))
    await wait(800)
    act(() => result.current.change(two))

    await act(async () => first.reject(problem('DRAWING_TOO_LARGE')))
    await wait(800)

    expect(save).toHaveBeenLastCalledWith({ version: 3, shapes: two }, 4)
    expect(result.current.status).toBe('saved')
  })
})

describe('useDrawingAutosave — what a save carries beside the document (attach, R10, R49, R50)', () => {
  /** A host whose saves carry a thumbnail of `bytes` characters, made from the shapes sent. */
  function attached(bytes: number) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the third parameter types what `attach` makes
    const save = vi.fn(async (_doc: unknown, version: number, _extra: { thumbnail: string }) => version + 1)
    const attach = vi.fn(async (shapes: Drawing) => ({ thumbnail: 't'.repeat(bytes) + shapes.length }))
    const hook = renderHook(() =>
      useDrawingAutosave({ opened: { shapes: [], version: 4 }, save, read: async () => ({ shapes: [], version: 4 }), attach }),
    )
    return { ...hook, save, attach }
  }

  it('should not compile for a host whose save takes members but that makes none', () => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the third parameter types what `attach` would make
    const save = async (_doc: unknown, version: number, _extra: { thumbnail: string }) => version + 1
    const read = async () => ({ shapes: [], version: 4 })
    // A runtime save would get no members and throw destructuring them: tsc refuses it instead.
    // @ts-expect-error -- `attach` is required once `save` takes members
    const useForgetfulHost = () => useDrawingAutosave({ opened: { shapes: [], version: 4 }, save, read })

    expect(useForgetfulHost).toBeTypeOf('function')
  })

  it('should make the members from the shapes it sends and send them with the document', async () => {
    const { result, save, attach } = attached(3)

    act(() => result.current.change(one))
    await wait(800)

    expect(attach).toHaveBeenCalledWith(one)
    expect(save).toHaveBeenCalledWith({ version: 3, shapes: one }, 4, { thumbnail: 'ttt1' })
    expect(result.current.status).toBe('saved')
  })

  it('should count them toward the 2 MiB cap: a body over it holds and sends nothing', async () => {
    const { result, save } = attached(MAX_SAVE_BYTES)

    act(() => result.current.change(one))
    await wait(800)

    expect(result.current.status).toBe('too_large')
    expect(save).not.toHaveBeenCalled()
  })

  it('should fail the save when they can\'t be made, and make them again on Try again', async () => {
    const { result, save, attach } = attached(3)
    attach.mockRejectedValueOnce(new Error('no thumbnail'))

    act(() => result.current.change(one))
    await wait(800)
    expect(result.current.status).toBe('failed')
    expect(save).not.toHaveBeenCalled()

    await act(async () => result.current.retry())
    await wait(0)
    expect(save).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('saved')
  })
})

describe('useDrawingAutosave — a stale save (R22, G11)', () => {
  async function conflicted() {
    const s = setup()
    s.save.mockRejectedValueOnce(problem('VERSION_CONFLICT'))
    act(() => s.result.current.change(one))
    await wait(800)
    return s
  }

  it('should open the conflict and hold autosave', async () => {
    const { result, save } = await conflicted()
    expect(result.current.conflict).toBe(true)

    act(() => result.current.change(two))
    await wait(800)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('should drop this tab’s changes for the stored drawing on Load theirs, and reopen the editor on it', async () => {
    const { result, save } = await conflicted()
    const key = result.current.editing.key

    expect(await act(() => result.current.loadTheirs())).toBe(true)

    expect(result.current.conflict).toBe(false)
    expect(result.current.editing).toEqual({ shapes: two, key: key + 1 })
    expect(result.current.unsaved).toBe(false)
    expect(result.current.version).toBe(9)
    await wait(800)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('should save this tab’s drawing from the stored version on Keep mine', async () => {
    const { result, save } = await conflicted()

    await act(() => result.current.keepMine())

    expect(result.current.conflict).toBe(false)
    expect(save).toHaveBeenLastCalledWith({ version: 3, shapes: one }, 9)
    expect(result.current.status).toBe('saved')
  })

  it('should say when the stored drawing can’t be read, keep the conflict, and read again on the next press', async () => {
    const { result, read } = await conflicted()
    read.mockRejectedValueOnce(new Error('unreadable'))

    await act(() => result.current.keepMine())
    expect(result.current.conflict).toBe(true)
    expect(result.current.readFailed).toBe(true)

    expect(await act(() => result.current.loadTheirs())).toBe(true)
    expect(result.current.conflict).toBe(false)
    expect(result.current.readFailed).toBe(false)
    expect(result.current.editing.shapes).toBe(two)
  })
})

describe('useDrawingAutosave — Load theirs reports whether it loaded (R27)', () => {
  it('should resolve to false, keeping the drawing, when the stored drawing can’t be read', async () => {
    const { result, read } = setup()
    act(() => result.current.change(one))
    read.mockRejectedValueOnce(new Error('unreadable'))

    expect(await act(() => result.current.loadTheirs())).toBe(false)
    expect(result.current.drawing).toBe(one)
  })
})

describe('useDrawingAutosave — a failed save (R21)', () => {
  it('should show the failure, keep the drawing, and try again on the next change', async () => {
    const { result, save } = setup()
    save.mockRejectedValueOnce(problem('SERVICE_UNAVAILABLE'))

    act(() => result.current.change(one))
    await wait(800)
    expect(result.current.status).toBe('failed')
    expect(result.current.drawing).toBe(one)

    act(() => result.current.change(two))
    await wait(800)
    expect(save).toHaveBeenLastCalledWith({ version: 3, shapes: two }, 4)
    expect(result.current.status).toBe('saved')
  })

  it('should try again on Try again', async () => {
    const { result, save } = setup()
    save.mockRejectedValueOnce(problem('SERVICE_UNAVAILABLE'))
    act(() => result.current.change(one))
    await wait(800)

    await act(async () => result.current.retry())
    await wait(0)

    expect(save).toHaveBeenCalledTimes(2)
    expect(result.current.status).toBe('saved')
  })
})

describe('useDrawingAutosave — flush (G22)', () => {
  it('should send a pending change at once and settle saved, at the version it left stored', async () => {
    const { result, save } = setup()
    act(() => result.current.change(one))

    expect(await act(() => result.current.flush())).toEqual({ kind: 'saved', version: 5 })
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('should settle saved at the opened version when there is nothing to send', async () => {
    const { result, save } = setup()

    expect(await act(() => result.current.flush())).toEqual({ kind: 'saved', version: 4 })
    expect(save).not.toHaveBeenCalled()
  })

  it('should wait for a save in flight and send what followed it', async () => {
    const first = deferred<number>()
    const { result, save } = setup()
    save.mockImplementationOnce(() => first.promise)
    act(() => result.current.change(one))
    await wait(800)
    act(() => result.current.change(two))

    let flushing!: ReturnType<typeof result.current.flush>
    act(() => {
      flushing = result.current.flush()
    })
    await act(async () => first.resolve(5))

    expect(await act(() => flushing)).toEqual({ kind: 'saved', version: 6 })
    expect(save).toHaveBeenLastCalledWith({ version: 3, shapes: two }, 5)
  })

  it('should settle failed when the save fails', async () => {
    const { result, save } = setup()
    save.mockRejectedValue(problem('SERVICE_UNAVAILABLE'))
    act(() => result.current.change(one))

    expect(await act(() => result.current.flush())).toEqual({ kind: 'failed' })
  })
})

describe('useDrawingAutosave — stop (before New board)', () => {
  it('should wait for a save in flight and send nothing after it', async () => {
    const first = deferred<number>()
    const { result, save } = setup()
    save.mockImplementationOnce(() => first.promise)
    act(() => result.current.change(one))
    await wait(800)
    act(() => result.current.change(two))

    let stopped = false
    act(() => {
      void result.current.stop().then(() => {
        stopped = true
      })
    })
    await wait(0)
    expect(stopped).toBe(false)
    await act(async () => first.resolve(5))
    await wait(800)

    expect(stopped).toBe(true)
    expect(save).toHaveBeenCalledTimes(1)
  })
})

describe('useDrawingAutosave — unmounting', () => {
  it('should send an unsaved change at once', async () => {
    const { result, save, unmount } = setup()
    act(() => result.current.change(one))

    unmount()

    expect(save).toHaveBeenCalledWith({ version: 3, shapes: one }, 4)
  })
})

describe('useDrawingAutosave — the browser’s leave prompt (G22)', () => {
  const leave = () => {
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    return event.defaultPrevented
  }

  it('should be armed only while a change is unsaved', async () => {
    const { result } = setup()
    expect(leave()).toBe(false)

    act(() => result.current.change(one))
    expect(leave()).toBe(true)

    await wait(800)
    expect(leave()).toBe(false)
  })
})
