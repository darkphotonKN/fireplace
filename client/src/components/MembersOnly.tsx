'use client';

import Link from 'next/link';
import { useId, type ReactNode } from 'react';
import { useEntitlements } from '@/context/EntitlementsContext';
import { SIGN_UP_HREF } from '@/components/landing/CtaLink';
import { cn } from '@/lib/utils';

/**
 * "Members only · sign up free" (FS-Y3QMN R33, D13), the one wording for a
 * control the caller's role doesn't have. Use it alone where a control draws
 * its own disabled state (a chooser row, the Day plan card).
 */
export function MembersOnlyLine({ className }: { className?: string }) {
  return (
    <p className={cn('text-xs text-muted-foreground', className)}>
      Members only ·{' '}
      <Link
        href={SIGN_UP_HREF}
        className="rounded-sm text-foreground underline decoration-primary underline-offset-4 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        sign up free
      </Link>
    </p>
  );
}

/**
 * Gates a control on a catalog feature (R33).
 *
 * - A node child is the control: shown when the role has `feature`, replaced
 *   by the line when it doesn't (the "hidden" case).
 * - A function child is told `allowed` and draws the control itself, disabled
 *   when not allowed (the "disabled" case); the line follows it. A disabled
 *   control must never call its operation.
 *
 * While entitlements are unread or failed every feature reads as on, so the
 * control shows its member state and the server's 403 is handled by code.
 */
export default function MembersOnly({
  feature,
  children,
  className,
}: {
  feature: string;
  children: ReactNode | ((allowed: boolean) => ReactNode);
  /** For the line. */
  className?: string;
}) {
  const allowed = useEntitlements().can(feature);

  if (typeof children === 'function') {
    return (
      <>
        {children(allowed)}
        {!allowed && <MembersOnlyLine className={className} />}
      </>
    );
  }
  return allowed ? <>{children}</> : <MembersOnlyLine className={className} />;
}

/**
 * Gates a control that stays in place for a role without `feature`: it shows,
 * isn't clickable, and "Members only · sign up free" pops up on hover or focus.
 *
 * The child is told `allowed` and, when not allowed, the id of the popup. It
 * draws the control with `aria-disabled` (not `disabled`, so it keeps focus and
 * the popup opens from the keyboard too), `aria-describedby` set to that id,
 * and never calls its operation. The popup sits flush against the control, so
 * the pointer can travel into it and reach the sign-up link.
 */
export function MembersOnlyHover({
  feature,
  children,
  side = 'bottom',
  align = 'center',
  className,
}: {
  feature: string;
  children: (allowed: boolean, hintId?: string) => ReactNode;
  /** Where the popup opens: below the control, or above it near a screen's bottom edge. */
  side?: 'top' | 'bottom';
  align?: 'start' | 'center' | 'end';
  /** For the wrapper, in place of the control's own layout classes. */
  className?: string;
}) {
  const allowed = useEntitlements().can(feature);
  const hintId = useId();

  if (allowed) return <>{children(true)}</>;

  return (
    <span className={cn('group/members relative inline-flex', className)}>
      {children(false, hintId)}
      <span
        id={hintId}
        className={cn(
          'invisible absolute z-50 opacity-0 transition-opacity duration-150',
          'group-hover/members:visible group-hover/members:opacity-100',
          'group-focus-within/members:visible group-focus-within/members:opacity-100',
          side === 'bottom' ? 'top-full pt-2' : 'bottom-full pb-2',
          align === 'start' && 'left-0',
          align === 'end' && 'right-0',
          align === 'center' && 'left-1/2 -translate-x-1/2',
        )}
      >
        <span className="block whitespace-nowrap rounded-control border border-border bg-popover px-3 py-2 text-popover-foreground shadow-lg">
          <MembersOnlyLine />
        </span>
      </span>
    </span>
  );
}
