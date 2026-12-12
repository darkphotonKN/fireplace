'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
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
