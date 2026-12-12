'use client'

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { X } from 'lucide-react'
import { deleteBoard, getBoard, saveBoard, type DrawingBoard, type DrawingBoardLink } from '@/api/board'
import { listChecklists, type ChecklistItem } from '@/api/checklists'
import { listPlans, type Plan } from '@/api/plans'
import { onPlansChanged } from '@/lib/plansChanged'
import { useAuth } from '@/context/AuthContext'
import { useEntitlements } from '@/context/EntitlementsContext'
import { useLeaveGuard } from '@/lib/useLeaveGuard'
import { FOCUS_RING } from '@/lib/chrome'
import { cn } from '@/lib/utils'
import { ClipNote, clipNoteView } from './ClipNote'
import { DrawingEditor } from './DrawingEditor'
import { GuestSaveDialog } from './GuestSaveDialog'
import { clearGuestBoard, loadGuestBoard, saveGuestBoard, uploadClaimedGuestBoard } from './guestBoard'
import { SaveToPlanDialog, type BoardToast } from './SaveToPlanDialog'
import type { SaveToPlanHost } from './saveToPlan'
import { parseDrawing } from './document/drawingDocument'
import type { Drawing } from './model/shape'
import {
  useDrawingAutosave,
  type AutosaveStatus,
  type DrawingDocument,
  type StoredDrawing,
} from './useDrawingAutosave'

/** The board as read: its shapes, or null when the document can't be opened (R4), at its version. */
interface ReadBoard {
  opened: StoredDrawing | null
  link: DrawingBoardLink | null
  version: number
}

/** Reads a board answer into shapes: none stored is the empty board (G9). */
function readBoard(board: DrawingBoard): ReadBoard {
  const parsed = board.document === null ? null : parseDrawing(JSON.stringify(board.document))
  if (parsed?.kind === 'unreadable') return { opened: null, link: board.link, version: board.version }
  const shapes = parsed?.kind === 'ok' ? parsed.shapes : []
  return { opened: { shapes, version: board.version }, link: board.link, version: board.version }
}

/**
 * Where the board is kept: the account (FS-KP5R3 R19–R24), or, for a role without
 * `drawing_board_sync`, this browser (FS-Y3QMN R36), which has no link and never conflicts.
 */
interface BoardStore {
  home: 'account' | 'browser'
  read: () => Promise<ReadBoard>
  /** Stores `document` from `version`; resolves to the new version and the board's link. */
  save: (document: DrawingDocument, version: number) => Promise<{ version: number; link: DrawingBoardLink | null }>
  remove: () => Promise<void>
}

const ACCOUNT: BoardStore = {
  home: 'account',
  read: async () => readBoard(await getBoard()),
  save: async (document, version) => {
    const board = await saveBoard({ document, version })
    return { version: board.version, link: board.link }
  },
  remove: () => deleteBoard(),
}

const BROWSER: BoardStore = {
  home: 'browser',
  read: async () => ({ opened: { shapes: loadGuestBoard(), version: 0 }, link: null, version: 0 }),
  save: async (document, version) => {
    saveGuestBoard(document.shapes)
    return { version: version + 1, link: null }
  },
  remove: async () => clearGuestBoard(),
}

/**
 * The board's store and whether Save to plan is the member's, from the caller's role (FS-Y3QMN
 * R36, R37). Null while the entitlements read is pending, so a guest's board never starts a server
 * read: until then the entitlements answer as a member. A failed read leaves the member's board
 * (R42), and the server refuses what the role lacks.
 */
function useBoardStore(): { store: BoardStore; saveToPlan: boolean } | null {
  const { status, can } = useEntitlements()
  if (status === 'pending') return null
  const store = can('drawing_board_sync') ? ACCOUNT : BROWSER
  // Save to plan copies the stored board, so a board kept in this browser can't take it either.
  return { store, saveToPlan: store === ACCOUNT && can('drawing_save_to_plan') }
}

/**
 * Whether New board asks first (R23, G10): the board has shapes and they aren't in a plan as
 * they stand. No link, a link to an older board version, or a change not saved yet all mean
 * the plan's copy (if any) lacks what is on screen.
 */
export function newBoardAsks(board: {
  shapes: number
  link: DrawingBoardLink | null
  version: number
  unsaved: boolean
}): boolean {
  if (board.shapes === 0) return false
  return board.link === null || board.link.boardVersion !== board.version || board.unsaved
}

type Load =
  | { phase: 'loading' }
  | { phase: 'failed' }
  | { phase: 'unreadable'; link: DrawingBoardLink | null; version: number }
  | { phase: 'ready'; opened: StoredDrawing; link: DrawingBoardLink | null; session: number }

const EMPTY: Drawing = []

const chip = 'rounded-tile border border-border bg-card/95 shadow-tile backdrop-blur-sm'
const textButton = cn(
  'rounded-md px-2 py-1 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground',
  FOCUS_RING,
)
const primaryButton = cn(
  'rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90',
  FOCUS_RING,
)

/**
 * The Drawing board at `/board` (FS-KP5R3 R19–R24): the account's one drawing, loaded on mount,
 * autosaved, with New board. A guest's is the same editor kept in this browser (FS-Y3QMN R36). It
 * fills the area the layout gives it. Client only: the route loads it with `next/dynamic` and
 * `ssr: false`.
 */
export function BoardPage() {
  const chosen = useBoardStore()
  return <Board key={chosen?.store.home ?? 'unknown'} store={chosen?.store ?? null} saveToPlan={chosen?.saveToPlan ?? false} />
}

/** The board from `store`, or the loading line while the store isn't known yet. */
function Board({ store, saveToPlan }: { store: BoardStore | null; saveToPlan: boolean }) {
  // The read-only paper under the line paints the account's chosen paper (FS-KP5R3 R163).
  const userId = useAuth().user?.id
  const [load, setLoad] = useState<Load>({ phase: 'loading' })
  const sessions = useRef(0)

  const open = useCallback(async () => {
    if (!store) return
    setLoad({ phase: 'loading' })
    // A board a claim couldn't upload goes up first, so the read below opens it (FS-Y3QMN R39).
    if (store.home === 'account' && userId) await uploadClaimedGuestBoard(userId)
    try {
      const { opened, link, version } = await store.read()
      if (opened === null) setLoad({ phase: 'unreadable', link, version })
      else setLoad({ phase: 'ready', opened, link, session: ++sessions.current })
    } catch {
      setLoad({ phase: 'failed' })
    }
  }, [store, userId])

  useEffect(() => {
    void open()
  }, [open])

  const startOver = useCallback(() => {
    setLoad({ phase: 'ready', opened: { shapes: [], version: 0 }, link: null, session: ++sessions.current })
  }, [])

  // An unreadable board is never autosaved over (R4), but New board may replace it (R23).
  const newBoard = useNewBoard(startOver, store)
  const onNewBoard = () => {
    if (load.phase !== 'unreadable') return
    // A stored document the editor can't read still holds a drawing: count it as having shapes.
    newBoard.request(newBoardAsks({ shapes: 1, link: load.link, version: load.version, unsaved: false }))
  }

  if (load.phase === 'ready' && store) {
    return (
      <BoardSession
        key={load.session}
        store={store}
        saveToPlan={saveToPlan}
        opened={load.opened}
        link={load.link}
        onStartOver={startOver}
      />
    )
  }

  return (
    <div className="relative h-full w-full">
      {/* The paper, inert, under the line: the editor never opens over an unread board (R20). */}
      <div inert className="absolute inset-0">
        <DrawingEditor initial={EMPTY} onChange={() => {}} readOnly userId={userId} />
      </div>
      <div className="absolute inset-0 flex items-center justify-center p-4">
        <div className={cn(chip, 'flex flex-wrap items-center gap-2 px-4 py-3 text-sm')}>
          {load.phase === 'loading' && <p className="text-muted-foreground">Loading your board…</p>}
          {load.phase === 'failed' && (
            <>
              <p>Couldn&apos;t load your board</p>
              <button type="button" onClick={() => void open()} className={textButton}>
                Try again
              </button>
            </>
          )}
          {load.phase === 'unreadable' && (
            <>
              <p>This drawing can&apos;t be opened</p>
              <button type="button" onClick={onNewBoard} disabled={newBoard.starting} className={textButton}>
                New board
              </button>
              {newBoard.failed && (
                <p role="alert" className="text-destructive">
                  Couldn&apos;t start a new board
                </p>
              )}
            </>
          )}
        </div>
      </div>
      {newBoard.asking && <ConfirmNewBoard onStart={newBoard.start} onCancel={newBoard.cancel} />}
    </div>
  )
}

/**
 * New board (R23, G10): asks first when told to, then deletes the stored board and starts over
 * from version 0. `saves`, when the board is open, stops autosave for the delete and resumes it
 * if the delete fails, so the drawing stays and goes on saving.
 */
function useNewBoard(
  onStartOver: () => void,
  store: BoardStore | null,
  saves?: { stop: () => Promise<void>; resume: () => void },
) {
  const [asking, setAsking] = useState(false)
  const [starting, setStarting] = useState(false)
  const [failed, setFailed] = useState(false)

  const start = async () => {
    setAsking(false)
    setStarting(true)
    setFailed(false)
    try {
      await saves?.stop()
      await store?.remove()
      onStartOver()
    } catch {
      saves?.resume()
      setStarting(false)
      setFailed(true)
    }
  }

  return {
    asking,
    starting,
    failed,
    request: (asks: boolean) => (asks ? setAsking(true) : void start()),
    start: () => void start(),
    cancel: () => setAsking(false),
  }
}

const STATUS: Record<AutosaveStatus, string | null> = {
  idle: null,
  saving: 'Saving…',
  saved: 'Saved',
  failed: null, // Drawn with its Try again.
  too_large: 'Too large to save',
}

/**
 * One opened board: the editor and its autosave. New board remounts it from version 0. A board
 * kept in this browser has no link, so no clip note and no plans read (FS-Y3QMN R36); without
 * `saveToPlan`, Save to plan says why instead (R37).
 */
function BoardSession({
  store,
  saveToPlan,
  opened,
  link: openedLink,
  onStartOver,
}: {
  store: BoardStore
  saveToPlan: boolean
  opened: StoredDrawing
  link: DrawingBoardLink | null
  onStartOver: () => void
}) {
  const router = useRouter()
  // Handed to the editor for its per-account records, the finish hint's and the paper's (FS-KP5R3
  // R149, R159); the editor itself knows nothing of auth.
  const userId = useAuth().user?.id
  const [link, setLink] = useState(openedLink)
  /** A leave the save stopped: where it was going (G22). */
  const [stopped, setStopped] = useState<string | null>(null)
  /** The conflict's last read found a stored board the editor can't open (R4). */
  const [theirsUnreadable, setTheirsUnreadable] = useState(false)

  const save = useCallback(
    async (document: DrawingDocument, version: number) => {
      const saved = await store.save(document, version)
      setLink(saved.link)
      return saved.version
    },
    [store],
  )

  // The board as stored now, for Load theirs and Keep mine. An unreadable one can't be adopted.
  const read = useCallback(async (): Promise<StoredDrawing> => {
    setTheirsUnreadable(false)
    const board = await store.read()
    if (board.opened === null) {
      setTheirsUnreadable(true)
      throw new Error('The stored board can’t be opened')
    }
    setLink(board.link)
    return board.opened
  }, [store])

  const autosave = useDrawingAutosave({ opened, save, read })
  const latest = useRef(autosave)
  latest.current = autosave

  const synced = store.home === 'account'
  const [plans, reloadPlans] = usePlansList(synced)
  const linkedItems = useLinkedItems(link)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<BoardToast | null>(null)

  // The copy names the version the flush left stored (R27); the shapes are for its thumbnail.
  const host: SaveToPlanHost = {
    flush: () => latest.current.flush(),
    shapes: () => latest.current.drawing,
    reload: () => latest.current.loadTheirs(),
  }
  const clip = synced ? clipNoteView({ link, boardVersion: autosave.version, plans, items: linkedItems.items }) : null
  const copyTitle =
    (link && Array.isArray(linkedItems.items) && linkedItems.items.find((i) => i.id === link.itemId)?.description) || ''

  useLeaveGuard(async (href) => {
    setStopped(null)
    if ((await autosave.flush()).kind === 'saved') return true
    setStopped(href)
    return false
  })

  const newBoard = useNewBoard(onStartOver, store, autosave)
  const onNewBoard = () =>
    newBoard.request(
      newBoardAsks({ shapes: autosave.drawing.length, link, version: autosave.version, unsaved: autosave.unsaved }),
    )

  const status = STATUS[autosave.status]

  return (
    <div className="relative h-full w-full">
      <DrawingEditor key={autosave.editing.key} initial={autosave.editing.shapes} onChange={autosave.change} userId={userId} />

      <div className="pointer-events-none absolute inset-x-2 bottom-2 flex flex-wrap items-end justify-end gap-2">
        {autosave.conflict && (
          <div role="alert" className={cn(chip, 'pointer-events-auto flex flex-wrap items-center gap-2 px-3 py-2 text-sm')}>
            <span>Your board changed in another tab.</span>
            <button type="button" onClick={() => void autosave.loadTheirs()} className={textButton}>
              Load theirs
            </button>
            <button type="button" onClick={() => void autosave.keepMine()} className={textButton}>
              Keep mine
            </button>
            {autosave.readFailed && (
              <span className="text-destructive">
                {theirsUnreadable
                  ? "The stored board can't be opened · New board starts over."
                  : "Couldn't load the stored board. Try again."}
              </span>
            )}
          </div>
        )}

        {newBoard.failed && (
          <div role="alert" className="pointer-events-auto rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            Couldn&apos;t start a new board
          </div>
        )}

        {stopped && (
          <div
            role="alert"
            className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            <span>Couldn&apos;t save your changes</span>
            <button
              type="button"
              onClick={() => {
                setStopped(null)
                router.push(stopped)
              }}
              className={cn(textButton, 'hover:bg-transparent hover:text-destructive hover:underline')}
            >
              Leave anyway
            </button>
          </div>
        )}

        <div className={cn(chip, 'pointer-events-auto flex items-center gap-2 px-2 py-1')}>
          <button
            type="button"
            onClick={() => {
              setToast(null)
              setSaving(true)
              if (saveToPlan) reloadPlans()
            }}
            disabled={autosave.drawing.length === 0}
            className={cn(primaryButton, 'disabled:cursor-not-allowed disabled:opacity-50')}
          >
            Save to plan
          </button>
          <span role="status" className="px-1 text-xs text-muted-foreground">
            {autosave.status === 'failed' ? (
              <>
                Couldn&apos;t save ·{' '}
                <button type="button" onClick={autosave.retry} className={cn('underline-offset-2 hover:underline', FOCUS_RING)}>
                  Try again
                </button>
              </>
            ) : (
              status
            )}
          </span>
          <button type="button" onClick={onNewBoard} disabled={newBoard.starting} className={textButton}>
            New board
          </button>
        </div>
      </div>

      {clip && (
        <div className="pointer-events-none absolute bottom-14 left-3 sm:bottom-4 sm:left-4">
          <ClipNote view={clip} />
        </div>
      )}

      {toast && (
        <div className="pointer-events-none absolute inset-x-3 bottom-36 flex justify-center sm:bottom-16">
          <div
            role="status"
            aria-label="Saved to plan"
            className="pointer-events-auto flex max-w-full animate-fadeIn items-center gap-3 rounded-full border border-border bg-card py-2 pl-4 pr-2 text-sm text-card-foreground shadow-lg"
          >
            <span>{toast.text}</span>
            <Link href={toast.href} className={cn('shrink-0 font-semibold text-primary hover:underline', FOCUS_RING)}>
              Open
            </Link>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => setToast(null)}
              className={cn('shrink-0 rounded-full p-1 opacity-70 transition-opacity hover:opacity-100', FOCUS_RING)}
            >
              <X aria-hidden className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {saving && !saveToPlan && <GuestSaveDialog onCancel={() => setSaving(false)} />}

      {saving && saveToPlan && (
        <SaveToPlanDialog
          link={link}
          plans={plans}
          copyTitle={copyTitle}
          host={host}
          onSaved={(moved, done) => {
            if (moved) setLink(moved)
            linkedItems.refresh()
            setSaving(false)
            setToast(done)
          }}
          onCancel={() => setSaving(false)}
          onRetryPlans={reloadPlans}
        />
      )}

      {newBoard.asking && <ConfirmNewBoard onStart={newBoard.start} onCancel={newBoard.cancel} />}
    </div>
  )
}

type Read<T> = T | 'pending' | 'failed'

/**
 * The plans list (owned ∪ shared), read on mount and again whenever plans change in this tab, when
 * `enabled`. `reload` reads it again; a list already read stays shown meanwhile.
 */
function usePlansList(enabled: boolean): [Read<Plan[]>, () => void] {
  const [plans, setPlans] = useState<Read<Plan[]>>('pending')
  const reload = useCallback(() => {
    listPlans().then(setPlans, () => setPlans((was) => (Array.isArray(was) ? was : 'failed')))
  }, [])
  useEffect(() => {
    if (!enabled) return
    reload()
    return onPlansChanged(reload)
  }, [enabled, reload])
  return [plans, reload]
}

/**
 * The linked plan's items (R64), for the clip note's neighbour and the copy's title: read when the
 * link changes, and again on `refresh` (after each save, R64). A read the link has moved on from is
 * dropped.
 */
function useLinkedItems(link: DrawingBoardLink | null) {
  const [read, setRead] = useState<{ key: string; items: Read<ChecklistItem[]> } | null>(null)
  const [nonce, setNonce] = useState(0)
  const planId = link?.planId
  const key = link ? `${link.planId}/${link.itemId}/${link.copyVersion}/${nonce}` : null

  useEffect(() => {
    if (!planId || !key) return
    let live = true
    listChecklists(planId, 'longterm').then(
      (items) => live && setRead({ key, items }),
      () => live && setRead({ key, items: 'failed' }),
    )
    return () => {
      live = false
    }
  }, [planId, key])

  return {
    items: (read && read.key === key ? read.items : 'pending') as Read<ChecklistItem[]>,
    refresh: () => setNonce((n) => n + 1),
  }
}

/** "Start a new board?" (R23): a small modal over a scrim. Esc or a click outside cancels. */
function ConfirmNewBoard({ onStart, onCancel }: { onStart: () => void; onCancel: () => void }) {
  const textId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)

  // Focus moves in on open, and back to where it was on close.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    dialogRef.current?.querySelector('button')?.focus()
    return () => {
      if (before?.isConnected) before.focus()
    }
  }, [])

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      onCancel()
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div aria-hidden className="absolute inset-0 bg-scrim" onClick={onCancel} />
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-describedby={textId}
        onKeyDown={onKeyDown}
        className="relative w-full max-w-sm rounded-lg border border-border bg-card p-6 text-card-foreground shadow-lg"
      >
        <p id={textId} className="text-sm text-foreground">
          Start a new board? This drawing isn&apos;t saved to a plan.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className={textButton}>
            Cancel
          </button>
          <button type="button" onClick={onStart} className={primaryButton}>
            Start new
          </button>
        </div>
      </div>
    </div>
  )
}
