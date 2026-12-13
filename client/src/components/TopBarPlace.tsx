'use client';

import { useId } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FOCUS_RING } from '@/lib/chrome';

/** The "you are here" mark: a small coral dot with a soft glow of the same coral (R26). */
const DOT =
  'pointer-events-none absolute left-1/2 h-[5px] w-[5px] -translate-x-1/2 rounded-full bg-primary shadow-[0_0_6px_hsl(var(--primary)/0.8)]';

interface TopBarPlaceProps {
  href: string;
  /** The word, and the link's accessible name at every width. */
  label: string;
  icon: LucideIcon;
  /** From `sm` the word stands alone and the icon goes (Home, R28). */
  wordAloneFromSm?: boolean;
  /** The icon at every width, the word read but never shown: the plan drawing's account island. */
  iconOnly?: boolean;
  /**
   * A line that says where the link goes, shown on hover and keyboard focus under the item (in
   * place of the native title) and read as its description. The plan drawing uses it to tell
   * the account's board apart from the drawing it is on.
   */
  hint?: string;
}

/**
 * One of the account's own places in the top bar, Home and the board item
 * (FS-3YT0H R3, R4), in C3 "Quiet ink": a word, not a button (R26). Muted,
 * `foreground` on hover, no fill, border or background; the current one is
 * semibold `foreground` with a coral dot centred under its word. Below `sm` the
 * word is read but not shown and the icon stands in (R28); the icon is lucide
 * at a 1.5 stroke, plain, in the item's own colour (R27, R36). Marked with
 * `aria-current` when the path is exactly `href`.
 */
export default function TopBarPlace({ href, label, icon: Icon, wordAloneFromSm, iconOnly, hint }: TopBarPlaceProps) {
  const isCurrent = usePathname() === href;
  const hintId = useId();

  return (
    <Link
      href={href}
      aria-current={isCurrent ? 'page' : undefined}
      title={hint ? undefined : label}
      // The hint sits inside the link, so the name is pinned to the label alone.
      aria-label={hint ? label : undefined}
      aria-describedby={hint ? hintId : undefined}
      className={cn(
        hint && 'group',
        // A 40px tap target below md, the compact desktop height from md (FS-49CQ2 R17).
        'relative flex h-10 min-w-10 shrink-0 items-center justify-center gap-2 rounded-control px-2 text-sm transition-colors md:h-8',
        iconOnly && 'w-10 px-0 md:w-8 md:min-w-8',
        FOCUS_RING,
        isCurrent ? 'font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      <Icon
        aria-hidden
        strokeWidth={1.5}
        className={cn('h-4 w-4 shrink-0', wordAloneFromSm && !iconOnly && 'sm:hidden')}
      />
      {/* The dot sits under the word where the word shows, and under the icon
          where it doesn't. */}
      <span className={iconOnly ? 'sr-only' : 'sr-only sm:not-sr-only sm:relative'}>
        {label}
        {isCurrent && !iconOnly && <span aria-hidden className={cn(DOT, 'top-full mt-1.5')} />}
      </span>
      {isCurrent && <span aria-hidden className={cn(DOT, 'bottom-0.5', !iconOnly && 'sm:hidden')} />}
      {hint && (
        <span
          role="tooltip"
          id={hintId}
          className="pointer-events-none absolute right-0 top-full z-20 mt-2 hidden w-max max-w-[15rem] rounded-md border border-border bg-popover px-2.5 py-1.5 text-left text-xs font-normal leading-snug text-popover-foreground shadow-tile group-hover:block group-focus-visible:block"
        >
          <span className="block font-medium">{label}</span>
          <span className="block text-muted-foreground">{hint}</span>
        </span>
      )}
    </Link>
  );
}
