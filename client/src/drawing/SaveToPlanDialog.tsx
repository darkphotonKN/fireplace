'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import Link from 'next/link'
import type { DrawingBoardLink } from '@/api/board'
import { listChecklists, type ChecklistItem } from '@/api/checklists'
import type { Plan } from '@/api/plans'
import { FOCUS_RING } from '@/lib/chrome'
import { besidePhrase, drawingSpotHref, neighbourOf } from '@/lib/margin'
import { cn } from '@/lib/utils'
import { PlanMiniMap } from './PlanMiniMap'
import { saveToPlan, type NotSavedReason, type SaveOutcome, type SaveToPlanHost } from './saveToPlan'

/** The confirmation at the foot of the board (R32, R33): what happened, and Open. */
export interface BoardToast {
  text: string
  href: string
}

export interface SaveToPlanDialogProps {
  /** The board's link, null when unlinked: linked, the update is offered first (R29). */
  link: DrawingBoardLink | null
  /** The plans list (owned ∪ shared), as the board read it. */
  plans: readonly Plan[] | 'pending' | 'failed'
  /** The linked copy's title, the name's prefill (R26). Empty when unlinked or unknown. */
  copyTitle: string
  host: SaveToPlanHost
  /** Saved: the board's new link (null when it is unchanged, R33) and the toast to show. The dialog is done. */
  onSaved: (link: DrawingBoardLink | null, toast: BoardToast) => void
  onCancel: () => void
  /** Reads the plans list again (its read failed). */
  onRetryPlans: () => void
}

type Choice = { kind: 'update' } | { kind: 'plan'; planId: string }
type Refusal = 'DRAWING_COPY_CHANGED' | 'DRAWING_COPY_GONE'
type Items = ChecklistItem[] | 'pending' | 'failed'

const NOT_SAVED: Record<NotSavedReason, string> = {
  board: "Couldn't save your board first, so nothing was clipped.",
  too_large: 'This drawing is too large to save to a plan.',
  not_found: "That plan isn't there any more. Pick another.",
  unavailable: "Couldn't reach the plan. Nothing was saved. Try again.",
  failed: "Couldn't save to the plan. Try again.",
}

/** The update option's line after a refusal (R65). */
const refusalWords = (refusal: Refusal, plan: string) =>
  refusal === 'DRAWING_COPY_CHANGED'
    ? "Edited in the plan since you saved, so it won't be overwritten. Clip a new copy instead."
    : `The clip in ${plan} is gone. Clip a new copy instead.`

const textButton = cn('rounded-md px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground', FOCUS_RING)
const primaryButton = cn(
  'rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50',
  FOCUS_RING,
)
const field = cn('w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm placeholder:text-muted-foreground', FOCUS_RING)
const option =
  'flex cursor-pointer items-start gap-2.5 rounded-xl border border-transparent px-2.5 py-2 transition-colors hover:bg-accent/60 has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring'
const radioInput = 'mt-1 h-3.5 w-3.5 shrink-0 accent-primary'
const sub = 'block text-xs leading-snug text-muted-foreground'

/**
 * Save to plan (FS-KP5R3 R26, R29, R31–R33, R65): a modal over a scrim, in two columns. Left: the
 * name, the update when linked, the plan search and the plans. Right: the mini-map of where the clip
 * lands, Cancel and the confirm. It never creates a plan (D4). A refused update stays here, disabled
 * with its reason, and the choice moves to a plan (R31); nothing is retried.
 */
export function SaveToPlanDialog({ link, plans, copyTitle, host, onSaved, onCancel, onRetryPlans }: SaveToPlanDialogProps) {
  const headingId = useId()
  const nameId = useId()
  const searchId = useId()
  const nameRef = useRef<HTMLInputElement>(null)

  const [name, setName] = useState(copyTitle)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Choice | null>(null)
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [margins, setMargins] = useState<Record<string, Items>>({})

  const planList = Array.isArray(plans) ? (plans as readonly Plan[]) : []
  const planName = (id: string) => planList.find((p) => p.id === id)?.name ?? 'your plan'
  const q = query.trim().toLowerCase()
  const shown = q ? planList.filter((p) => p.name.toLowerCase().includes(q)) : planList
  const firstPlan = (): Choice | null => {
    const first = shown[0] ?? planList[0]
    return first ? { kind: 'plan', planId: first.id } : null
  }

  // The choice starts on the update when linked, else on the first plan (R65).
  const canUpdate = link !== null && refusal === null
  const choice: Choice | null = picked ?? (canUpdate ? { kind: 'update' } : firstPlan())
  const targetId = choice?.kind === 'update' ? link!.planId : choice?.planId
  const items: Items = targetId ? (margins[targetId] ?? 'pending') : 'pending'

  // The chosen plan's items, read once per plan, for the mini-map (R66) and the update's neighbour.
  useEffect(() => {
    if (!targetId || margins[targetId]) return
    setMargins((m) => ({ ...m, [targetId]: 'pending' }))
    listChecklists(targetId, 'longterm').then(
      (read) => setMargins((m) => ({ ...m, [targetId]: read })),
      () => setMargins((m) => ({ ...m, [targetId]: 'failed' })),
    )
  }, [targetId, margins])

  // Focus moves in on open, and back to where it was on close.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    nameRef.current?.focus()
    return () => {
      if (before?.isConnected) before.focus()
    }
  }, [])

  const linkedItems = link ? margins[link.planId] : undefined
  const linkedNeighbour = link && Array.isArray(linkedItems) ? neighbourOf(linkedItems, link.itemId) : undefined

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && !saving) {
      event.preventDefault()
      onCancel()
    }
  }

  const ready = choice !== null && !saving && (choice.kind === 'update' || name.trim() !== '')

  const confirm = async () => {
    if (!choice || !ready) return
    setSaving(true)
    setProblem(null)
    const outcome = await saveToPlan(
      choice.kind === 'update' ? { kind: 'update', link: link! } : { kind: 'new', planId: choice.planId, title: name },
      host,
    )
    setSaving(false)
    settle(outcome)
  }

  const settle = (outcome: SaveOutcome) => {
    switch (outcome.kind) {
      case 'saved': {
        const { link: moved } = outcome.copy
        const text =
          choice?.kind === 'update'
            ? linkedNeighbour
              ? `Updated ${besidePhrase(linkedNeighbour)}`
              : `Updated the clip in ${planName(moved.planId)}`
            : `Clipped into ${planName(moved.planId)}'s margin`
        return onSaved(moved, { text, href: drawingSpotHref(moved.planId, moved.itemId) })
      }
      case 'unlinked': {
        // R33: the board's link is unchanged. An update's copy is still the one the clip note names.
        const plan = planName(outcome.planId)
        const text =
          outcome.mode === 'new'
            ? `Saved to ${plan}, but not linked`
            : `Updated the copy in ${plan}, but the board's link wasn't advanced. Your next update may be refused as changed.`
        const href = outcome.itemId ? drawingSpotHref(outcome.planId, outcome.itemId) : `/plan/${outcome.planId}`
        return onSaved(null, { text, href })
      }
      case 'refused':
        setRefusal(outcome.code)
        setPicked(firstPlan())
        return
      case 'stale':
        return setProblem(
          outcome.reloaded
            ? 'Your board changed in another tab and is reloaded. Save again.'
            : "Your board changed in another tab and couldn't be reloaded here. Nothing was saved. Try again.",
        )
      case 'not_saved':
        return setProblem(NOT_SAVED[outcome.reason])
    }
  }

  const noPlans = Array.isArray(plans) && plans.length === 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div aria-hidden className="absolute inset-0 bg-scrim" onClick={() => !saving && onCancel()} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        onKeyDown={onKeyDown}
        className="relative grid max-h-[calc(100dvh-2rem)] w-full max-w-[36rem] gap-4 overflow-y-auto rounded-lg border border-border bg-card p-5 text-card-foreground shadow-lg sm:grid-cols-[1fr_13rem]"
      >
        <div className="grid content-start gap-2">
          <h2 id={headingId} className="text-base font-semibold">
            Save to plan
          </h2>
          <label htmlFor={nameId} className="text-xs text-muted-foreground">
            Name
          </label>
          <input
            ref={nameRef}
            id={nameId}
            value={name}
            maxLength={200}
            placeholder="Name this sketch"
            onChange={(e) => setName(e.target.value)}
            className={field}
          />

          {link && (
            <label className={cn(option, 'mt-1')}>
              <input
                type="radio"
                name="save-to-plan"
                className={radioInput}
                disabled={refusal !== null}
                checked={choice?.kind === 'update'}
                onChange={() => setPicked({ kind: 'update' })}
              />
              <span>
                <b className="block text-sm font-semibold">Update the clip</b>
                {refusal ? (
                  <span className={cn(sub, 'text-destructive')}>{refusalWords(refusal, planName(link.planId))}</span>
                ) : (
                  <span className={sub}>
                    {linkedNeighbour ? `${besidePhrase(linkedNeighbour)}, in ` : 'in '}
                    {planName(link.planId)}
                  </span>
                )}
              </span>
            </label>
          )}

          <p className={cn(sub, 'mt-1')}>{link ? 'Or clip a new copy into a plan. The link moves to it.' : 'Clip a copy into a plan:'}</p>

          {plans === 'pending' && <p className="text-sm text-muted-foreground">Loading your plans…</p>}
          {plans === 'failed' && (
            <p className="text-sm">
              Couldn&apos;t load your plans ·{' '}
              <button type="button" onClick={onRetryPlans} className={cn('underline-offset-2 hover:underline', FOCUS_RING)}>
                Try again
              </button>
            </p>
          )}
          {noPlans && (
            <div className="rounded-xl border border-dashed border-border px-3 py-3 text-sm">
              <p>You don&apos;t have a plan yet</p>
              <Link href="/create-plan" className={cn('font-medium text-primary underline-offset-2 hover:underline', FOCUS_RING)}>
                Create a plan
              </Link>
            </div>
          )}
          {planList.length > 0 && (
            <>
              <label htmlFor={searchId} className="sr-only">
                Search plans
              </label>
              <input
                id={searchId}
                type="search"
                value={query}
                placeholder="Search plans"
                onChange={(e) => setQuery(e.target.value)}
                className={field}
              />
              <div className="grid max-h-56 gap-0.5 overflow-y-auto">
                {shown.map((p) => (
                  <label key={p.id} className={option}>
                    <input
                      type="radio"
                      name="save-to-plan"
                      className={radioInput}
                      checked={choice?.kind === 'plan' && choice.planId === p.id}
                      onChange={() => setPicked({ kind: 'plan', planId: p.id })}
                    />
                    <span>
                      <b className="block text-sm font-semibold">
                        {p.name}
                        {p.relation === 'member' && (
                          <span className="ml-1.5 rounded-full bg-muted px-1.5 py-px align-middle text-[0.6875rem] font-normal text-muted-foreground">
                            member
                          </span>
                        )}
                      </b>
                      <span className={sub}>Lands in the margin beside its last item</span>
                    </span>
                  </label>
                ))}
                {shown.length === 0 && <p className="px-2.5 py-2 text-sm text-muted-foreground">No plan matches</p>}
              </div>
            </>
          )}
        </div>

        <div className="grid content-start gap-2">
          {!noPlans && targetId && (
            <>
              <p className={sub}>
                Where it lands in <b className="font-semibold text-foreground">{planName(targetId)}</b>
              </p>
              <PlanMiniMap
                items={items}
                landing={choice?.kind === 'update' ? { kind: 'update', itemId: link!.itemId } : { kind: 'new' }}
              />
              <p className={sub}>Plan on the left, sketches in the margin.</p>
            </>
          )}
          {problem && (
            <p role="alert" className="text-xs text-destructive">
              {problem}
            </p>
          )}
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" onClick={onCancel} disabled={saving} className={textButton}>
              Cancel
            </button>
            <button type="button" onClick={() => void confirm()} disabled={!ready} className={primaryButton}>
              {choice?.kind === 'update' ? 'Update' : 'Clip copy'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
