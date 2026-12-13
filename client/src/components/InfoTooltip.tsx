'use client';

import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Hidden until the "i" is hovered or focused; never in the pointer's way. */
const SHOWN_ON_HOVER =
  'pointer-events-none z-50 opacity-0 transition-opacity duration-200 group-focus-within/info:opacity-100 group-hover/info:opacity-100';

/**
 * The "i" with its dark tooltip: a small solid info mark that opens a short
 * note on hover or keyboard focus (and on a tap, which focuses it on a touch
 * screen). One look for every section's "i": the Day plan's, the title
 * card's FireIntelligence note and the margin reading's.
 *
 * The box is the jet `secondary` surface in both themes, so it reads as the
 * same dark note on the light page and the dark one. It is sized for a 375px
 * screen: `center` sits it under the icon, `end` lines its right edge up with
 * the icon's for an "i" near the right of the screen.
 *
 * The hover is its own named group (`group/info`), so a parent that is a
 * plain `group` never opens it. Its stacking is the caller's: the box is
 * `z-50` inside whatever stacking context the "i" sits in, so a card whose
 * note spills over a later card has to be lifted above it (see the plan
 * layout's title card and Day plan card).
 *
 * The mark is a filled circle on purpose (lucide's `Info` is an outline), as
 * the Day plan "i" has always been.
 */
export function InfoTooltip({
  label,
  title,
  children,
  align = 'center',
  className,
  buttonClassName,
}: {
  /** The button's accessible name, e.g. "Information about the day plan". */
  label: string;
  /** The first line, in full white. */
  title: ReactNode;
  /** The rest, in the box's quiet text. */
  children?: ReactNode;
  align?: 'center' | 'end';
  /** On the wrapper: e.g. a hover reveal, which then covers the box too. */
  className?: string;
  buttonClassName?: string;
}) {
  const id = useId();
  return (
    <div className={cn('group/info relative', className)}>
      <button
        type="button"
        aria-label={label}
        aria-describedby={id}
        className={cn(
          'flex rounded-full text-muted-foreground/70 outline-none transition-colors hover:text-foreground/80 focus-visible:ring-2 focus-visible:ring-ring',
          buttonClassName
        )}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden
          className="h-4 w-4"
        >
          <path
            fillRule="evenodd"
            d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a.75.75 0 000 1.5h.253a.25.25 0 01.244.304l-.459 2.066A1.75 1.75 0 0010.747 15H11a.75.75 0 000-1.5h-.253a.25.25 0 01-.244-.304l.459-2.066A1.75 1.75 0 009.253 9H9z"
            clipRule="evenodd"
          />
        </svg>
      </button>
      <div
        id={id}
        role="tooltip"
        className={cn(
          SHOWN_ON_HOVER,
          'absolute top-full mt-2 w-64 max-w-[calc(100vw-2rem)] text-left text-xs normal-case tracking-normal',
          align === 'center' ? 'left-1/2 -translate-x-1/2' : 'right-0'
        )}
      >
        {/* `[&_p]`: globals.css colours every <p> with the page's foreground,
            which would be dark on this box in the light theme. The title is a
            div so that rule leaves it white. */}
        <div className="rounded-lg border border-secondary-foreground/15 bg-secondary p-3 font-normal leading-normal text-secondary-foreground/60 shadow-xl [&_p]:text-secondary-foreground/60">
          <div className="mb-1 text-secondary-foreground">{title}</div>
          {children}
        </div>
      </div>
      {/* The arrow is the wrapper's, not the box's, so it stays under the
          icon whichever way the box is aligned and however padded the button. */}
      <div
        aria-hidden
        className={cn(
          SHOWN_ON_HOVER,
          'absolute left-1/2 top-full mt-1 h-2 w-2 -translate-x-1/2 rotate-45 border-l border-t border-secondary-foreground/15 bg-secondary'
        )}
      />
    </div>
  );
}
