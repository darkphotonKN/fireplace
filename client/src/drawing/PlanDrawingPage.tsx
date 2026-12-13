'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { errorCode } from '@/api/client'
import { getPlanDrawing, savePlanDrawing, type PlanDrawing } from '@/api/drawings'
import { getChecklist, listChecklists, updateChecklistItem } from '@/api/checklists'
import { drawingSpotHref, neighbourOf, type Neighbour } from '@/lib/margin'
import { itemName } from '@/lib/noteText'
import { clippedItemIn, useBoardLink } from '@/lib/useBoardLink'
import { listPlans } from '@/api/plans'
import { useAuth } from '@/context/AuthContext'
import { useLeaveGuard } from '@/lib/useLeaveGuard'
import { useDocumentTitle } from '@/lib/useDocumentTitle'
import { FOCUS_RING } from '@/lib/chrome'
import { cn } from '@/lib/utils'
import AccountIsland from '@/components/AccountIsland'
import Logo from '@/components/Logo'
import { DrawingEditor } from './DrawingEditor'
import { parseDrawing } from './document/drawingDocument'
import type { Drawing } from './model/shape'
import { makeThumbnail } from './thumbnail'
import { useDrawingAutosave, type AutosaveStatus, type DrawingDocument, type StoredDrawing } from './useDrawingAutosave'

/** A plan drawing's shapes at its version, or null when the document can't be opened (R4). */
function readDrawing(drawing: PlanDrawing): StoredDrawing | null {
  const parsed = parseDrawing(JSON.stringify(drawing.document))
  return parsed.kind === 'ok' ? { shapes: parsed.shapes, version: drawing.version } : null
}

/**
 * How a load failure reads (G14): the gateway answers 404 for a missing, archived, non-drawing
 * or other plan's item and for a plan the caller can't reach, and 422 for an id that isn't a uuid.
 * Both are "not here". Anything else (a 5xx, the network) is a failed load worth trying again.
 */
function notHere(err: unknown): boolean {
  const code = errorCode(err)
  return code === 'NOT_FOUND' || code === 'VALIDATION_FAILED'
}

type Load =
  | { phase: 'loading' }
  | { phase: 'not_here' }
  | { phase: 'failed' }
  | { phase: 'unreadable'; title: string }
  | { phase: 'ready'; opened: StoredDrawing; title: string; session: number }

const EMPTY: Drawing = []

const chip = 'rounded-tile border border-border bg-card/95 shadow-tile backdrop-blur-sm'
const textButton = cn(
  'rounded-md px-2 py-1 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground',
  FOCUS_RING,
)
const backLink = cn(
  'flex shrink-0 items-center sm:max-w-[9rem] gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
  FOCUS_RING,
)

const STATUS: Record<AutosaveStatus, string | null> = {
  idle: null,
  saving: 'Saving…',
  saved: 'Saved',
  failed: null, // Drawn with its Try again.
  too_large: 'Too large to save',
}

/** The plan's name from the plans list, for Back (R53). Null while unknown or if the list fails. */
function usePlanName(planId: string): string | null {
  const [name, setName] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    listPlans().then(
      (plans) => {
        if (!cancelled) setName(plans.find((plan) => plan.id === planId)?.name ?? null)
      },
      () => {},
    )
    return () => {
      cancelled = true
    }
  }, [planId])
  return name
}

/**
 * A plan drawing at `/plan/<planId>/d/<itemId>` (FS-KP5R3 R51–R54): the drawing full screen in
 * the editor for the plan's owner and members, under Back to the plan, the title and the save
 * status. Every save carries a fresh thumbnail (R49). It fills the area the layout gives it.
 * Client only: the route loads it with `next/dynamic` and `ssr: false`.
 */
export function PlanDrawingPage({ planId, itemId }: { planId: string; itemId: string }) {
  // The read-only paper under the line paints the account's chosen paper (FS-KP5R3 R163).
  const userId = useAuth().user?.id
  const [load, setLoad] = useState<Load>({ phase: 'loading' })
  const sessions = useRef(0)
  const planName = usePlanName(planId)
  const back = { href: `/plan/${planId}`, label: planName ? `Back to ${planName}` : 'Back to plan', name: planName ?? 'Plan' }

  const open = useCallback(async () => {
    setLoad({ phase: 'loading' })
    // Both reads settle before the state is decided: not here wins over a failure, whichever
    // answered first (G14).
    const [drawing, item] = await Promise.allSettled([getPlanDrawing(planId, itemId), getChecklist(planId, itemId)])
    if (drawing.status === 'rejected' || item.status === 'rejected') {
      const errors = [drawing, item].flatMap((read) => (read.status === 'rejected' ? [read.reason] : []))
      setLoad({ phase: errors.some(notHere) ? 'not_here' : 'failed' })
      return
    }
    const opened = readDrawing(drawing.value)
    const title = item.value.description
    if (opened === null) setLoad({ phase: 'unreadable', title })
    else setLoad({ phase: 'ready', opened, title, session: ++sessions.current })
  }, [planId, itemId])

  useEffect(() => {
    void open()
  }, [open])

  if (load.phase === 'ready') {
    return (
      <DrawingSession
        key={load.session}
        planId={planId}
        itemId={itemId}
        opened={load.opened}
        title={load.title}
        back={back}
      />
    )
  }

  return (
    <PageFrame
      back={back}
      title={load.phase === 'unreadable' && <Title planId={planId} itemId={itemId} initial={load.title} />}
      line={load.phase === 'unreadable' && <Place planId={planId} itemId={itemId} />}
    >
      {/* The paper, inert, under the line: the editor never opens over an unread drawing. */}
      <div inert className="absolute inset-0">
        <DrawingEditor initial={EMPTY} onChange={() => {}} readOnly userId={userId} />
      </div>
      <div className="absolute inset-0 flex items-center justify-center p-4">
        <div className={cn(chip, 'flex flex-wrap items-center gap-2 px-4 py-3 text-sm')}>
          {load.phase === 'loading' && <p className="text-muted-foreground">Loading the drawing…</p>}
          {load.phase === 'not_here' && (
            <>
              <p>This drawing isn&apos;t here</p>
              <Link href={back.href} className={textButton}>
                {back.label}
              </Link>
            </>
          )}
          {load.phase === 'failed' && (
            <>
              <p>Couldn&apos;t load this drawing</p>
              <button type="button" onClick={() => void open()} className={textButton}>
                Try again
              </button>
            </>
          )}
          {load.phase === 'unreadable' && <p>This drawing can&apos;t be opened</p>}
        </div>
      </div>
    </PageFrame>
  )
}

type Back = { href: string; label: string; name: string }

/**
 * The page (variant C): the canvas fills all of it, with no top bar. G15's chrome floats in a solid
 * island at the top left (Back to the plan, the brand, the title over its save status and place),
 * the account's places in another at the top right, and the editor's tools between them. Below
 * `xl` there's no room between, so `--editor-top` drops the tools, style panel and zoom below the
 * islands. Only the islands take presses: the canvas between them stays the canvas.
 */
function PageFrame({ back, title, line, children }: { back: Back; title?: ReactNode; line?: ReactNode; children: ReactNode }) {
  return (
    <div className="relative h-full w-full [--editor-top:3.5rem] xl:[--editor-top:0px]">
      {children}
      <div className="pointer-events-none absolute inset-x-2 top-2 z-10 flex items-start justify-between gap-2">
        <div
          data-island="drawing"
          className={cn(chip, 'pointer-events-auto flex h-12 min-w-0 max-w-[calc(100%-10.5rem)] items-center gap-1 px-1 xl:max-w-[calc(50%-12rem)]')}
        >
          <Link href={back.href} aria-label={back.label} title={back.label} className={backLink}>
            <ArrowLeft aria-hidden strokeWidth={1.5} className="h-4 w-4 shrink-0" />
            {/* Below sm the arrow alone; the link's name still says where it goes. */}
            <span className="hidden truncate sm:block">{back.name}</span>
          </Link>
          <span aria-hidden className="h-6 w-px shrink-0 bg-border" />
          {/* Brand only, as in the top bar: not a link (FS-3YT0H R2). The word from xl, where it fits. */}
          <div className="flex shrink-0 items-center gap-1.5 px-1.5 text-base font-bold">
            <Logo />
            <span className="sr-only xl:not-sr-only">Fireplace</span>
          </div>
          {title && (
            <>
              <span aria-hidden className="h-6 w-px shrink-0 bg-border" />
              <div className="flex min-w-0 flex-col justify-center overflow-hidden leading-tight">
                {title}
                {line && (
                  <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap px-1 text-[0.6875rem] text-muted-foreground [&>:not(:empty)+*]:before:mr-1.5 [&>:not(:empty)+*]:before:content-['·']">
                    {line}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
        <AccountIsland className={cn(chip, 'pointer-events-auto h-12 shrink-0 px-1.5')} />
      </div>
    </div>
  )
}

/** One opened drawing: the editor and its autosave. Load again remounts it. */
function DrawingSession({
  planId,
  itemId,
  opened,
  title,
  back,
}: {
  planId: string
  itemId: string
  opened: StoredDrawing
  title: string
  back: Back
}) {
  const router = useRouter()
  // Handed to the editor for its per-account records, the finish hint's and the paper's (FS-KP5R3
  // R149, R159); the editor itself knows nothing of auth.
  const userId = useAuth().user?.id
  /** A save or a read answered 404: the drawing was deleted or archived, or access went (R54). */
  const [deleted, setDeleted] = useState(false)
  /** A leave the save stopped: where it was going (G22). */
  const [stopped, setStopped] = useState<string | null>(null)
  /** The conflict's last read found a stored drawing the editor can't open (R4). */
  const [theirsUnreadable, setTheirsUnreadable] = useState(false)

  /** Marks the drawing deleted on a 404, then fails as before. */
  const gone = useCallback((err: unknown): never => {
    if (errorCode(err) === 'NOT_FOUND') setDeleted(true)
    throw err
  }, [])

  const save = useCallback(
    async (document: DrawingDocument, version: number, { thumbnail }: { thumbnail: string }) => {
      const saved = await savePlanDrawing(planId, itemId, { document, version, thumbnail }).catch(gone)
      return saved.version
    },
    [planId, itemId, gone],
  )

  // A fresh thumbnail rides in every save (R49, R50); one that can't be made fails the save.
  const attach = useCallback(async (shapes: Drawing) => ({ thumbnail: (await makeThumbnail(shapes)).base64 }), [])

  // The drawing as stored now, for Load theirs and Keep mine. An unreadable one can't be adopted.
  const read = useCallback(async (): Promise<StoredDrawing> => {
    setTheirsUnreadable(false)
    const theirs = readDrawing(await getPlanDrawing(planId, itemId).catch(gone))
    if (theirs === null) {
      setTheirsUnreadable(true)
      throw new Error('The stored drawing can’t be opened')
    }
    return theirs
  }, [planId, itemId, gone])

  const autosave = useDrawingAutosave({ opened, save, read, attach })
  const { stop } = autosave

  // Nothing more is sent for a drawing that is gone; it stays on screen to look at.
  useEffect(() => {
    if (deleted) void stop()
  }, [deleted, stop])

  useLeaveGuard(async (href) => {
    setStopped(null)
    if (deleted || (await autosave.flush()).kind === 'saved') return true
    setStopped(href)
    return false
  })

  const status = STATUS[autosave.status]

  return (
    <PageFrame
      back={back}
      title={<Title planId={planId} itemId={itemId} initial={title} />}
      line={
        <>
          {!deleted && (
            <span role="status" className="shrink-0 empty:hidden">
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
          )}
          <Place planId={planId} itemId={itemId} />
        </>
      }
    >
      {deleted ? (
        <DrawingEditor key="deleted" initial={autosave.drawing} onChange={() => {}} readOnly userId={userId} />
      ) : (
        <DrawingEditor key={autosave.editing.key} initial={autosave.editing.shapes} onChange={autosave.change} userId={userId} />
      )}

      <div className="pointer-events-none absolute inset-x-2 bottom-2 flex flex-wrap items-end justify-end gap-2">
        {deleted && (
          <div role="alert" className={cn(chip, 'pointer-events-auto flex flex-wrap items-center gap-2 px-3 py-2 text-sm')}>
            <span>This drawing was deleted</span>
            <Link href={back.href} className={textButton}>
              {back.label}
            </Link>
          </div>
        )}

        {autosave.conflict && !deleted && (
          <div role="alert" className={cn(chip, 'pointer-events-auto flex flex-wrap items-center gap-2 px-3 py-2 text-sm')}>
            <span>Someone else changed this drawing.</span>
            <button type="button" onClick={() => void autosave.loadTheirs()} className={textButton}>
              Load theirs
            </button>
            <button type="button" onClick={() => void autosave.keepMine()} className={textButton}>
              Keep mine
            </button>
            {autosave.readFailed && (
              <span className="text-destructive">
                {theirsUnreadable ? "The stored drawing can't be opened." : "Couldn't load the stored drawing. Try again."}
              </span>
            )}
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
      </div>
    </PageFrame>
  )
}

/**
 * The drawing's title (the item's `description`), renamed in place through the item update (R53): click it, then Enter or
 * blur saves and Esc cancels. A title left empty or unchanged sends nothing. A failed rename puts
 * the old title back and says so.
 */
function Title({ planId, itemId, initial }: { planId: string; itemId: string; initial: string }) {
  const [title, setTitle] = useState(initial)
  const [draft, setDraft] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  // Esc unmounts the input; the blur on the way out must not save it.
  const done = useRef(false)
  useDocumentTitle(title)

  const commit = async () => {
    if (done.current || draft === null) return
    done.current = true
    setDraft(null)
    const next = draft.trim()
    if (!next || next === title) return
    const before = title
    setTitle(next)
    setFailed(false)
    try {
      setTitle((await updateChecklistItem(planId, itemId, { description: next })).description)
    } catch {
      setTitle(before)
      setFailed(true)
    }
  }

  return (
    <div className="flex min-w-0 items-center gap-2">
      {draft === null ? (
        <button
          type="button"
          onClick={() => {
            done.current = false
            setDraft(title)
          }}
          className={cn('min-w-0 cursor-text truncate rounded-sm px-1 text-left text-sm font-semibold', FOCUS_RING)}
        >
          {title}
        </button>
      ) : (
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void commit()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void commit()
            if (e.key === 'Escape') {
              done.current = true
              setDraft(null)
            }
          }}
          aria-label={`Rename ${title}`}
          maxLength={200}
          className="min-w-0 border-b border-primary/50 bg-transparent px-1 text-sm font-semibold caret-primary focus:outline-none"
        />
      )}
      {failed && (
        <span role="alert" className="shrink-0 text-xs text-destructive">
          Couldn&apos;t rename
        </span>
      )}
    </div>
  )
}

/**
 * Where the drawing sits in its plan, read from the plan's items (G25): null while the read is
 * pending, when it fails, or when the drawing isn't among the plan's live drawings.
 */
function useNeighbour(planId: string, itemId: string): Neighbour | null {
  const [neighbour, setNeighbour] = useState<Neighbour | null>(null)
  useEffect(() => {
    let cancelled = false
    setNeighbour(null)
    listChecklists(planId, 'longterm').then(
      (items) => {
        if (!cancelled) setNeighbour(neighbourOf(items, itemId) ?? null)
      },
      () => {},
    )
    return () => {
      cancelled = true
    }
  }, [planId, itemId])
  return neighbour
}

/**
 * The drawing's place and clip (R74): "in the margin beside ‹neighbour›", the neighbour a way to
 * the plan at this drawing (G32), and for the viewer's own linked copy "Clipped from your board ·
 * Open board ↗". The link comes from the link-only read, never the whole board (R75). No line
 * while the items read is pending or has failed; a failed link read drops only the clip.
 */
function Place({ planId, itemId }: { planId: string; itemId: string }) {
  const neighbour = useNeighbour(planId, itemId)
  const clipped = clippedItemIn(useBoardLink(), planId) === itemId
  if (!neighbour) return null
  const spot = cn('rounded-sm text-foreground/80 underline-offset-2 hover:text-primary hover:underline', FOCUS_RING)
  return (
    <span className="flex min-w-0 shrink-[4] items-center gap-1.5 text-xs text-muted-foreground">
      <span className="min-w-0 truncate">
        {neighbour.kind === 'lead' ? (
          <Link href={drawingSpotHref(planId, itemId)} className={spot}>
            at the top of the margin
          </Link>
        ) : (
          <>
            in the margin beside{' '}
            <Link href={drawingSpotHref(planId, itemId)} className={spot}>
              {itemName(neighbour.item)}
            </Link>
          </>
        )}
      </span>
      {clipped && (
        <Link href="/board" className={cn('shrink-0', spot)}>
          Clipped from your board · Open board
          <ArrowUpRight aria-hidden className="ml-0.5 inline h-3.5 w-3.5 align-text-bottom" />
        </Link>
      )}
    </span>
  )
}
