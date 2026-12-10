import Link from 'next/link'
import { ArrowUpRight, Paperclip } from 'lucide-react'
import type { DrawingBoardLink } from '@/api/board'
import { FOCUS_RING } from '@/lib/chrome'
import { besidePhrase, drawingSpotHref, neighbourOf, type MarginItem } from '@/lib/margin'
import { cn } from '@/lib/utils'

/** What the clip note is read from: a read still pending, or one that failed, is said as such. */
export interface ClipNoteInput {
  /** The board's link (R15), null when unlinked. */
  link: DrawingBoardLink | null
  /** The board's version now: past the link's `boardVersion`, the board is ahead of its copy. */
  boardVersion: number
  /** The plans list (owned ∪ shared), for the plan's name. */
  plans: readonly { id: string; name: string }[] | 'pending' | 'failed'
  /** The linked plan's items list, for the neighbour. */
  items: readonly MarginItem[] | 'pending' | 'failed'
}

export type ClipNoteView =
  | { kind: 'none' }
  /** `plan` null when the plans list couldn't be read; `beside` null until the items read lands. */
  | { kind: 'linked'; plan: string | null; beside: string | null; ahead: boolean; href: string }
  /**
   * `plan` null when its name can't be given: the plan is gone from the list, or the plans read
   * failed. The note then never names a plan it can't see (G33).
   */
  | { kind: 'gone'; plan: string | null }

/**
 * The clip note's state (FS-KP5R3 R64, R35, G33), or null to show none yet (the plans list is still
 * pending, so "gone" can't be told from "linked"). A failed read never shows as an error: a failed
 * plans read drops the plan's name, a pending or failed items read drops the "beside" line.
 */
export function clipNoteView({ link, boardVersion, plans, items }: ClipNoteInput): ClipNoteView | null {
  if (!link) return { kind: 'none' }
  if (plans === 'pending') return null

  let plan: string | null = null
  if (plans !== 'failed') {
    const found = plans.find((p) => p.id === link.planId)
    if (!found) return { kind: 'gone', plan: null }
    plan = found.name
  }

  let beside: string | null = null
  if (items !== 'pending' && items !== 'failed') {
    const neighbour = neighbourOf(items, link.itemId)
    if (!neighbour) return { kind: 'gone', plan }
    beside = besidePhrase(neighbour)
  }

  return { kind: 'linked', plan, beside, ahead: boardVersion > link.boardVersion, href: drawingSpotHref(link.planId, link.itemId) }
}

const note =
  'pointer-events-auto relative block max-w-[18.75rem] -rotate-1 rounded-[10px] bg-note-paper py-2.5 pl-8 pr-3.5 text-[0.8125rem] leading-snug text-foreground shadow-tile'

/**
 * The clip note (R64): a clipped paper note in the board's corner. Linked, the whole note is one link
 * to the copy's spot in its plan (G32); otherwise it links nowhere.
 */
export function ClipNote({ view }: { view: ClipNoteView }) {
  const clip = <Paperclip aria-hidden className="absolute -top-2 left-2 h-5 w-5 text-primary" />

  if (view.kind !== 'linked') {
    const [first, second] =
      view.kind === 'none'
        ? ['Not clipped into a plan yet', 'Save to plan puts a copy in its margin']
        : [view.plan ? `The clip in ${view.plan} is gone` : 'The clip is gone', 'Save to plan clips a new copy']
    return (
      <div className={note}>
        {clip}
        <b className="block font-semibold">{first}</b>
        <span className="text-muted-foreground">{second}</span>
      </div>
    )
  }

  return (
    <Link href={view.href} title="Open the plan at that spot" className={cn(note, 'transition-colors hover:bg-accent', FOCUS_RING)}>
      {clip}
      <b className="block font-semibold">{view.plan ? `Clipped in ${view.plan}` : 'Clipped in a plan'}</b>
      {view.beside && <span className="text-muted-foreground">{view.beside} </span>}
      <ArrowUpRight aria-hidden className="inline h-4 w-4 align-text-bottom text-primary" />
      {view.ahead && <span className="block text-muted-foreground">Changed since you clipped it</span>}
    </Link>
  )
}
