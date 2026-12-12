'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { createGuest, isGuestLimitReached, type GuestSession } from '@/api/guest';
import Logo from '@/components/Logo';
import { Button } from '@/components/ui/button';
import CtaLink, { SIGN_IN_HREF, SIGN_UP_HREF } from '@/components/landing/CtaLink';

type Phase = 'working' | 'busy' | 'failed';

/** Busy is the trial's bounds (no retry: it would only be refused again); failed is anything else. */
const COPY: Record<Exclude<Phase, 'working'>, { title: string; body: string }> = {
  busy: {
    title: 'The free trial is busy right now.',
    body: 'Signing up is free too, and everything you make is kept.',
  },
  failed: {
    title: "We couldn't set up your free plan.",
    body: 'Try again, or sign up for free.',
  },
};

/**
 * "Try it free, no account" (FS-Y3QMN R29, R30). A signed-out visitor gets a
 * guest, its session stored as sign-in stores one, and lands on its one plan.
 * A visitor already signed in, guest or member, goes home and no guest is made.
 */
export default function TryPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading, signInWithTokens } = useAuth();
  const [phase, setPhase] = useState<Phase>('working');
  // Once per visit, whatever re-runs the effect: strict mode's doubled
  // effects, a new router object, or our own sign-in flipping
  // `isAuthenticated` mid-flight. Only Retry starts another.
  const decided = useRef(false);
  // The guest this visit made. A failure after it exists (its user couldn't
  // be read) retries from there: a second createGuest would orphan this one
  // and spend the visitor's share of the trial's bounds (R30).
  const guest = useRef<GuestSession | null>(null);
  // A visitor who left /try mid-flight is not signed in or sent anywhere.
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const start = useCallback(async () => {
    setPhase('working');
    try {
      guest.current ??= await createGuest();
      if (!mounted.current) return;
      const { accessToken, refreshToken, planId } = guest.current;
      await signInWithTokens({ accessToken, refreshToken });
      if (!mounted.current) return;
      router.replace(`/plan/${planId}`);
    } catch (err) {
      if (mounted.current) setPhase(isGuestLimitReached(err) ? 'busy' : 'failed');
    }
  }, [router, signInWithTokens]);

  useEffect(() => {
    if (isLoading || decided.current) return;
    decided.current = true;
    if (isAuthenticated) router.replace('/');
    else void start();
  }, [isLoading, isAuthenticated, router, start]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-layout px-6">
      <div className="w-full max-w-md text-center">
        <p className="flex items-center justify-center gap-2 text-base font-bold text-foreground">
          <Logo />
          <span>Fireplace</span>
        </p>

        {phase === 'working' && (
          <p role="status" className="mt-8 text-base text-muted-foreground">
            Setting up your free plan…
          </p>
        )}

        {phase !== 'working' && (
          <>
            <div role="alert" className="mt-8">
              <h1 className="text-2xl font-bold text-foreground">{COPY[phase].title}</h1>
              <p className="mt-3 text-base text-muted-foreground">{COPY[phase].body}</p>
            </div>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              {phase === 'failed' && (
                <Button variant="outline" onClick={() => void start()}>
                  Retry
                </Button>
              )}
              <CtaLink href={SIGN_UP_HREF}>Sign up free</CtaLink>
              <CtaLink href={SIGN_IN_HREF} variant="muted">
                Sign in
              </CtaLink>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
