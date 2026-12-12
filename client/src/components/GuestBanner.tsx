'use client';

import Link from 'next/link';
import { useEntitlements } from '@/context/EntitlementsContext';
import { SIGN_UP_HREF } from '@/components/landing/CtaLink';
import { cn } from '@/lib/utils';

/**
 * The guest banner (FS-Y3QMN R32, D13): one slim line on every signed-in page
 * while the caller is a guest, saying how to keep the trial's work. Never shown
 * to a member, nor while entitlements are unread (that reads as a member).
 */
export default function GuestBanner({ className }: { className?: string }) {
  const { role } = useEntitlements();
  if (role !== 'guest') return null;

  return (
    <p
      role="note"
      className={cn('bg-muted px-4 py-1.5 text-center text-xs text-muted-foreground', className)}
    >
      You&apos;re trying Fireplace ·{' '}
      <Link
        href={SIGN_UP_HREF}
        className="rounded-sm font-semibold text-foreground underline decoration-primary underline-offset-4 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Sign up free
      </Link>{' '}
      to keep your work
    </p>
  );
}
