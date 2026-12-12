'use client'

import { useEffect, useId, useRef, type KeyboardEvent } from 'react'
import Link from 'next/link'
import { SIGN_UP_HREF } from '@/components/landing/CtaLink'
import { FOCUS_RING } from '@/lib/chrome'
import { cn } from '@/lib/utils'

const textButton = cn('rounded-md px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground', FOCUS_RING)
const primaryButton = cn(
  'rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90',
  FOCUS_RING,
)

/**
 * Save to plan for a role without it (FS-Y3QMN R37, charter D11): what Save to plan does, in
 * FS-KP5R3's words, why the trial plan can't take one, and that signing up is free and keeps this
 * board. A modal over a scrim, like the member's dialog. It calls nothing; Sign up goes to the
 * sign-up form, and leaving the board saves it first (G22).
 */
export function GuestSaveDialog({ onCancel }: { onCancel: () => void }) {
  const headingId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)

  // Focus moves in on open, and back to where it was on close.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    dialogRef.current?.querySelector<HTMLElement>('a, button')?.focus()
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
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        onKeyDown={onKeyDown}
        className="relative grid w-full max-w-sm gap-2 rounded-lg border border-border bg-card p-5 text-card-foreground shadow-lg"
      >
        <h2 id={headingId} className="text-base font-semibold">
          Save to plan
        </h2>
        <p className="text-sm">
          Save to plan clips a copy of this sketch into a plan, in the margin beside its items.
        </p>
        <p className="text-sm">Your free trial plan can&apos;t hold drawings.</p>
        <p className="text-sm text-muted-foreground">
          Signing up is free. It keeps this board and unlocks saving it to a plan.
        </p>
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className={textButton}>
            Cancel
          </button>
          <Link href={SIGN_UP_HREF} className={primaryButton}>
            Sign up, it&apos;s free
          </Link>
        </div>
      </div>
    </div>
  )
}
