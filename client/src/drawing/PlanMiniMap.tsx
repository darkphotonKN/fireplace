import { marginRows, type MarginItem } from '@/lib/margin'
import { itemName } from '@/lib/noteText'
import { cn } from '@/lib/utils'

/** Where the clip lands: a new copy at the end of the margin, or the linked copy's own slot. */
export type Landing = { kind: 'new' } | { kind: 'update'; itemId: string }

/** A margin slot: a drawing already there, or the linked copy an update rewrites (outlined). */
export type Slot = 'filled' | 'landing'

/** One line of the map: a plan row (`item` null for the lead row), rows left out, or the new copy's ghost. */
export type MapLine = { kind: 'row'; item: MarginItem | null; slots: Slot[] } | { kind: 'gap' } | { kind: 'ghost' }

/** Rows a new copy shows above its ghost (G29). */
const NEW_COPY_ROWS = 4

/**
 * The map's lines (FS-KP5R3 R66, G29): a new copy shows the plan's last four rows and the ghost
 * slot at the end, beside the last item, where it lands (R38). An update shows the copy's row with
 * one row either side, the copy's slot outlined. Rows left out are one `gap` ("…"). A copy not
 * among the plan's live drawings is shown as the new copy's rows, with no ghost and nothing outlined.
 */
export function miniMapLines(items: readonly MarginItem[], landing: Landing): MapLine[] {
  const rows = marginRows(items)
  const at = landing.kind === 'update' ? rows.findIndex((r) => r.drawings.some((d) => d.id === landing.itemId)) : -1
  const [from, to] = at >= 0 ? [Math.max(0, at - 1), Math.min(rows.length, at + 2)] : [Math.max(0, rows.length - NEW_COPY_ROWS), rows.length]

  const lines: MapLine[] = from > 0 ? [{ kind: 'gap' }] : []
  for (const row of rows.slice(from, to)) {
    const slots = row.drawings.map((d): Slot => (landing.kind === 'update' && d.id === landing.itemId ? 'landing' : 'filled'))
    lines.push({ kind: 'row', item: row.item, slots })
  }
  if (to < rows.length) lines.push({ kind: 'gap' })
  if (landing.kind === 'new') lines.push({ kind: 'ghost' })
  return lines
}

const cell = 'h-5 truncate rounded-md border border-border px-1.5 text-[0.6875rem] leading-[1.125rem] text-muted-foreground'
const slot = 'h-5 rounded border border-border bg-muted'

/**
 * The mini-map (R66): a small two-column sketch of the chosen plan, the plan's rows on the left and
 * their drawings in the margin, with the landing spot outlined. `items` is the plan's items list as
 * read when the plan was chosen: a quiet placeholder while pending, and a line saying so if the read
 * failed (saving still works).
 */
export function PlanMiniMap({ items, landing }: { items: readonly MarginItem[] | 'pending' | 'failed'; landing: Landing }) {
  if (items === 'pending') {
    return <div aria-hidden className="h-24 animate-pulse rounded-xl border border-border bg-muted/40" />
  }
  if (items === 'failed') {
    return (
      <p className="rounded-xl border border-dashed border-border px-3 py-4 text-xs text-muted-foreground">
        Couldn&apos;t show this plan&apos;s margin
      </p>
    )
  }

  const lines = miniMapLines(items, landing)
  return (
    <div className="grid gap-1.5 rounded-xl border border-border bg-background p-2.5">
      {lines.map((line, i) => (
        <div key={i} aria-hidden className="grid grid-cols-[1fr_4.5rem] gap-x-2.5">
          {line.kind === 'gap' && <span className="col-span-2 text-center text-xs leading-3 text-muted-foreground">…</span>}
          {line.kind === 'ghost' && (
            <>
              <span />
              <span className="h-5 rounded border-[1.5px] border-dashed border-primary" />
            </>
          )}
          {line.kind === 'row' && (
            <>
              {line.item ? (
                <span className={cn(cell, line.item.type === 'note' ? 'bg-note-paper' : 'bg-card')}>{itemName(line.item)}</span>
              ) : (
                <span />
              )}
              <span className="grid gap-1">
                {line.slots.map((s, j) => (
                  <span key={j} className={cn(slot, s === 'landing' && 'ring-2 ring-primary ring-offset-1 ring-offset-background')} />
                ))}
              </span>
            </>
          )}
        </div>
      ))}
      {lines.length === 1 && lines[0].kind === 'ghost' && (
        <p className="text-xs text-muted-foreground">This plan has no items yet</p>
      )}
    </div>
  )
}
