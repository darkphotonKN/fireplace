'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { errorCode } from '@/api/client'
import { drawingDocument, serializeDrawing } from './document/drawingDocument'
import type { Drawing } from './model/shape'

/** A save goes this long after the last change (FS-KP5R3 G12). */
export const SAVE_DELAY_MS = 800

/** The most a save body may be, in bytes: 2 MiB (R10, G23). */
export const MAX_SAVE_BYTES = 2 * 1024 * 1024

/** The document a save sends: the v3 drawing format (R4). */
export type DrawingDocument = ReturnType<typeof drawingDocument>

/** A drawing as stored, at its version. */
export interface StoredDrawing {
  shapes: Drawing
  version: number
}

interface AutosaveCommon {
  /** The drawing as loaded: what the editor opens on and the first save starts from. Read once. */
  opened: StoredDrawing
  /** Reads the drawing as stored now: Load theirs shows it, Keep mine saves from its version. */
  read: () => Promise<StoredDrawing>
}

/** A host whose save carries the document and version only (the board). */
interface PlainSave {
  /**
   * Stores `document` from `version`, resolving to the new version. Throws an `ApiError`:
   * `VERSION_CONFLICT` opens the conflict, `DRAWING_TOO_LARGE` holds, anything else is a failure.
   */
  save: (document: DrawingDocument, version: number) => Promise<number>
  attach?: undefined
}

/** A host whose save carries `Extra` beside the document (a plan drawing's thumbnail), made by `attach`. */
interface AttachedSave<Extra extends object> {
  /** As `PlainSave`'s, with `attach`'s members. */
  save: (document: DrawingDocument, version: number, extra: Extra) => Promise<number>
  /**
   * Makes the members a save carries beside the document, once per save, from the shapes it sends
   * (a plan drawing's thumbnail, FS-KP5R3 R49, R50). They count toward the 2 MiB cap with the rest
   * of the body (R10, G23). A throw fails that save: Couldn't save · Try again.
   */
  attach: (shapes: Drawing) => Promise<Extra>
}

/**
 * A drawing host's options. `Extra` is what a save carries beside `document` and `version`: with
 * none (`void`) there is no `attach`; with some, `attach` is required, so a host whose `save` takes
 * members can't forget to make them.
 */
export type DrawingAutosaveOptions<Extra extends object | void = void> = AutosaveCommon &
  (Extra extends object ? AttachedSave<Extra> : PlainSave)

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'failed' | 'too_large'

/**
 * How a flush ended: everything is stored, at `version` (the version it left stored, the one a copy
 * names, R27), or something is not (a failure, a conflict, too large).
 */
export type FlushResult = { kind: 'saved'; version: number } | { kind: 'failed' }

export interface AutosaveView {
  status: AutosaveStatus
  /** A save was refused as stale (R22): autosave holds until Load theirs or Keep mine. */
  conflict: boolean
  /** Load theirs or Keep mine couldn't read the stored drawing: the conflict stays open. */
  readFailed: boolean
  /** The drawing has a change the server doesn't have yet. */
  unsaved: boolean
  /** The version the next save starts from. */
  version: number
  /** The drawing as it stands in the editor. */
  drawing: Drawing
  /** What the editor opens on. `key` changes when Load theirs replaces it: remount the editor. */
  editing: { shapes: Drawing; key: number }
}

export interface DrawingAutosave extends AutosaveView {
  /** The editor's onChange. */
  change: (shapes: Drawing) => void
  /** Couldn't save · Try again. */
  retry: () => void
  /** Sends any pending change now and settles when every save has (in-app navigation, G22). */
  flush: () => Promise<FlushResult>
  /**
   * The conflict's Load theirs, and the board's reload after a stale copy (R27): drops this tab's
   * changes for the stored drawing. Resolves to whether it loaded: false when the stored drawing
   * couldn't be read (or opened), and the drawing shown is unchanged.
   */
  loadTheirs: () => Promise<boolean>
  /** The conflict's Keep mine: saves this tab's drawing from the stored version. */
  keepMine: () => Promise<void>
  /** Saves nothing more, and settles once no save is in flight (before New board deletes). */
  stop: () => Promise<void>
  /** Undoes `stop` (New board failed): saves resume, and an unsaved change goes after the delay. */
  resume: () => void
}

/** A save body's size in bytes, as sent: `{document, version, ...extra}` in UTF-8. */
function bodyBytes(body: object): number {
  return new TextEncoder().encode(JSON.stringify(body)).length
}

/** The host's endpoints, read at each use so a re-render's closures are the ones called. */
type AutosaveIO<Extra extends object> = Pick<AutosaveCommon, 'read'> & (PlainSave | AttachedSave<Extra>)

interface AutosaveCore {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => AutosaveView
  actions: Omit<DrawingAutosave, keyof AutosaveView>
  /** The tab went hidden: save at once. */
  hidden: () => void
  /** The host unmounted: an unsaved change goes now, unless the host stopped. */
  dispose: () => void
}

/**
 * The save loop a drawing host runs (FS-KP5R3 R21, R22, G11, G12, G22, G23). Framework free:
 * the hook subscribes to it. It knows no endpoint: the host injects `save` and `read`.
 */
function createAutosave<Extra extends object>(opened: StoredDrawing, io: { current: AutosaveIO<Extra> }): AutosaveCore {
  const listeners = new Set<() => void>()
  let drawing = opened.shapes
  let text = serializeDrawing(drawing)
  /** The document text the server has at `version`. */
  let stored = text
  let version = opened.version
  let editing = { shapes: opened.shapes, key: 0 }
  let inFlight: Promise<void> | null = null
  let queued = false
  let savedOnce = false
  let failed = false
  let tooLarge = false
  let conflict = false
  let readFailed = false
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let view = snapshot()

  function snapshot(): AutosaveView {
    let status: AutosaveStatus = 'idle'
    if (tooLarge) status = 'too_large'
    else if (inFlight) status = 'saving'
    else if (failed) status = 'failed'
    else if (savedOnce && text === stored) status = 'saved'
    return { status, conflict, readFailed, unsaved: text !== stored, version, drawing, editing }
  }

  function changed() {
    view = snapshot()
    listeners.forEach((listener) => listener())
  }

  function cancelTimer() {
    clearTimeout(timer)
    timer = undefined
  }

  /** Nothing is sent while a conflict shows, the drawing is over the cap, or the host stopped. */
  function held() {
    return conflict || tooLarge || stopped
  }

  function save(): Promise<void> {
    cancelTimer()
    if (inFlight) {
      queued = true
      return inFlight
    }
    if (text === stored || held()) return Promise.resolve()
    const document = drawingDocument(drawing)
    // The document alone over the cap: no need to make what rides beside it.
    if (bodyBytes({ document, version }) > MAX_SAVE_BYTES) {
      tooLarge = true
      changed()
      return Promise.resolve()
    }
    const sent = text
    failed = false
    inFlight = send(document, sent, drawing)
    changed()
    return inFlight
  }

  /** Stores the document, with what `attach` makes for it measured into the body first. */
  async function store(document: DrawingDocument, shapes: Drawing): Promise<'stored' | 'too_large'> {
    const host = io.current
    // Without `attach` the save goes out at once (an unmount's save is sent before the host is gone).
    if (!host.attach) {
      version = await host.save(document, version)
      return 'stored'
    }
    const extra = await host.attach(shapes)
    if (bodyBytes({ document, version, ...extra }) > MAX_SAVE_BYTES) return 'too_large'
    version = await host.save(document, version, extra)
    return 'stored'
  }

  async function send(document: DrawingDocument, sent: string, shapes: Drawing) {
    try {
      if ((await store(document, shapes)) === 'stored') {
        stored = sent
        savedOnce = true
      } else {
        // As a refusal by the server: held only if the drawing is still the one measured.
        tooLarge = text === sent
      }
    } catch (err) {
      const code = errorCode(err)
      if (code === 'VERSION_CONFLICT') conflict = true
      // Held only if the drawing is still the one refused: a change since may fit (as measured).
      else if (code === 'DRAWING_TOO_LARGE') tooLarge = text === sent
      else failed = true
    } finally {
      inFlight = null
      changed()
    }
    // A change made meanwhile goes now, unless its own delay is still running. A failure
    // waits for the next change or Try again.
    if (queued && timer === undefined && !failed) {
      queued = false
      await save()
    }
    queued = false
  }

  async function settle(): Promise<void> {
    while (inFlight) await inFlight
  }

  /**
   * Reads the drawing as stored and takes its version, ending the conflict. Null when it can't be
   * read: the conflict stays, says so, and pressing either choice again reads again.
   */
  async function readStored(): Promise<StoredDrawing | null> {
    readFailed = false
    changed()
    let theirs: StoredDrawing
    try {
      theirs = await io.current.read()
    } catch {
      readFailed = true
      changed()
      return null
    }
    version = theirs.version
    stored = serializeDrawing(theirs.shapes)
    conflict = false
    return theirs
  }

  /** Resolves to whether the stored drawing was read and is now the one shown. */
  async function loadTheirs(): Promise<boolean> {
    const theirs = await readStored()
    if (!theirs) return false
    drawing = theirs.shapes
    text = stored
    editing = { shapes: theirs.shapes, key: editing.key + 1 }
    failed = false
    tooLarge = false
    changed()
    return true
  }

  async function keepMine() {
    if (!(await readStored())) return
    changed()
    await save()
  }

  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getSnapshot: () => view,
    actions: {
      change(shapes) {
        drawing = shapes
        text = serializeDrawing(shapes)
        cancelTimer()
        // A change may bring an oversized drawing back under the cap: measured again on save.
        tooLarge = false
        changed()
        if (inFlight) queued = true
        if (!held()) timer = setTimeout(() => void save(), SAVE_DELAY_MS)
      },
      retry: () => void save(),
      async flush() {
        await save()
        await settle()
        return text === stored ? { kind: 'saved', version } : { kind: 'failed' }
      },
      loadTheirs,
      keepMine,
      async stop() {
        stopped = true
        cancelTimer()
        await settle()
      },
      resume() {
        stopped = false
        if (text !== stored && !held()) timer = setTimeout(() => void save(), SAVE_DELAY_MS)
      },
    },
    hidden: () => void save(),
    dispose: () => void save(),
  }
}

/**
 * Autosave for a drawing host (the board, and a plan drawing's page): debounced saves, one in
 * flight, an unchanged drawing skipped, a save at once when the tab is hidden, the size hold, the
 * conflict, and the browser's leave prompt while a change is unsaved.
 */
export function useDrawingAutosave(options: DrawingAutosaveOptions): DrawingAutosave
export function useDrawingAutosave<Extra extends object>(options: AutosaveCommon & AttachedSave<Extra>): DrawingAutosave
export function useDrawingAutosave<Extra extends object>(
  options: AutosaveCommon & (PlainSave | AttachedSave<Extra>),
): DrawingAutosave {
  const io = useRef<AutosaveIO<Extra>>(options)
  io.current = options
  const [core] = useState(() => createAutosave(options.opened, io))
  const view = useSyncExternalStore(core.subscribe, core.getSnapshot, core.getSnapshot)

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') core.hidden()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      core.dispose()
    }
  }, [core])

  // The browser's own leave prompt, armed only while a change is unsaved (G22).
  useEffect(() => {
    if (!view.unsaved) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [view.unsaved])

  return { ...view, ...core.actions }
}
