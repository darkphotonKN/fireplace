'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import type { AuthUser } from '@/services/api';
import { useEntitlements } from '@/context/EntitlementsContext';
import { isEmailTaken } from '@/api/guest';
import { listPlans } from '@/api/plans';
import { claimGuestBoard } from '@/drawing/guestBoard';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import Logo from '@/components/Logo';

interface FormErrors {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validateSignIn(email: string, password: string): FormErrors {
  const errors: FormErrors = {};
  if (!email.trim()) errors.email = 'Email is required';
  else if (!validateEmail(email)) errors.email = 'Invalid email format';
  if (!password) errors.password = 'Password is required';
  return errors;
}

function validateSignUp(
  name: string,
  email: string,
  password: string,
  confirmPassword: string,
): FormErrors {
  const errors: FormErrors = {};
  if (!name.trim()) errors.name = 'Name is required';
  if (!email.trim()) errors.email = 'Email is required';
  else if (!validateEmail(email)) errors.email = 'Invalid email format';
  if (!password) errors.password = 'Password is required';
  else if (password.length < 6) errors.password = 'Password must be at least 6 characters';
  if (password !== confirmPassword) errors.confirmPassword = 'Passwords do not match';
  return errors;
}

function AuthPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, isLoading, signIn, signUp, claim } = useAuth();
  const { role, loaded, can, refresh } = useEntitlements();

  const [tab, setTab] = useState(searchParams.get('tab') === 'signup' ? 'signup' : 'signin');
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  /** A claim refused because the email has an account (FS-Y3QMN R38): said with Sign in. */
  const [emailTaken, setEmailTaken] = useState(false);
  /** A claim is under way, and then its follow-up: the page stays and sends no one home. */
  const [claiming, setClaiming] = useState(false);
  /** A read of the signed-in caller's role has settled, whether or not it succeeded. */
  const [roleSettled, setRoleSettled] = useState(false);

  // Sign In fields
  const [signInEmail, setSignInEmail] = useState('');
  const [signInPassword, setSignInPassword] = useState('');

  // Sign Up fields
  const [signUpName, setSignUpName] = useState('');
  const [signUpEmail, setSignUpEmail] = useState('');
  const [signUpPassword, setSignUpPassword] = useState('');
  const [signUpConfirm, setSignUpConfirm] = useState('');

  // A signed-in caller's role decides who stays: a guest signs up here by
  // claiming its account (FS-Y3QMN R38); anyone else goes home. Before the
  // first read the entitlements answer as a member, so wait for one to settle.
  useEffect(() => {
    if (!isAuthenticated || loaded) return;
    let live = true;
    void refresh().then(() => {
      if (live) setRoleSettled(true);
    });
    return () => {
      live = false;
    };
  }, [isAuthenticated, loaded, refresh]);

  const roleKnown = !isAuthenticated || loaded || roleSettled;
  // A failed read leaves the member default: that caller goes home as before.
  const isGuest = isAuthenticated && loaded && role === 'guest';

  // Redirect if already authenticated, unless a guest
  useEffect(() => {
    if (!isLoading && isAuthenticated && roleKnown && !isGuest && !claiming) {
      router.replace('/');
    }
  }, [isAuthenticated, isLoading, roleKnown, isGuest, claiming, router]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError('');

    const validationErrors = validateSignIn(signInEmail, signInPassword);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    setLoading(true);
    try {
      await signIn(signInEmail, signInPassword);
      router.replace('/');
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  /**
   * Sign up from a trial (FS-Y3QMN R38, R39): the guest's account becomes a
   * member's, so its plan, items and day plans carry over. Once the claim
   * stands, the rest is best effort and never undoes it.
   */
  const claimTrial = async () => {
    setLoading(true);
    setClaiming(true);
    // Read before the claim: afterwards the role is a member's.
    const videosWereHidden = !can('video_recommendations');
    let member: AuthUser;
    try {
      member = await claim(signUpName, signUpEmail, signUpPassword);
    } catch (err) {
      if (isEmailTaken(err)) setEmailTaken(true);
      else setApiError(err instanceof Error ? err.message : 'Sign up failed');
      setClaiming(false);
      setLoading(false);
      return;
    }
    await Promise.all([
      // Same user id, so nothing reads again on its own; a failed read must
      // not leave the guest's role showing (reset).
      refresh({ reset: true }),
      // The guest saw no videos; the member keeps them hidden until shown
      // (§Edge States). Loaded here only, to keep the layout code off /auth.
      videosWereHidden &&
        import('@/components/planLayout/usePlanLayout')
          .then(({ storeHidden }) => storeHidden('videos'))
          .catch(() => {}),
      claimGuestBoard(member.id),
    ]);
    const plans = await listPlans().catch(() => []);
    const plan = plans.find((p) => p.relation === 'owner');
    router.replace(plan ? `/plan/${plan.id}` : '/');
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError('');
    setEmailTaken(false);

    const validationErrors = validateSignUp(signUpName, signUpEmail, signUpPassword, signUpConfirm);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    if (isGuest) return claimTrial();

    setLoading(true);
    try {
      await signUp(signUpName, signUpEmail, signUpPassword);
      router.replace('/');
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Sign up failed');
    } finally {
      setLoading(false);
    }
  };

  // Clear errors when switching tabs
  const handleTabChange = (value: string) => {
    setTab(value);
    setErrors({});
    setApiError('');
    setEmailTaken(false);
  };

  if (isLoading || (isAuthenticated && !roleKnown && !claiming)) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-layout">
        <div className="text-base text-foreground/50 dark:text-[#d1cfc0]/50">Loading...</div>
      </div>
    );
  }

  if (isAuthenticated && !isGuest && !claiming) return null;

  return (
    <div className="flex items-center justify-center min-h-screen bg-layout">
      <div className="w-full max-w-md px-6">
        <h1
          className="flex items-center justify-center gap-2 text-3xl font-bold mb-2"
          style={{ color: 'rgb(247, 111, 83)' }}
        >
          <Logo />
          Fireplace
        </h1>
        <p className="text-center mb-8 text-base text-foreground/50 dark:text-[#d1cfc0]/50">
          Your learning &amp; development hub
        </p>

        <Tabs value={tab} onValueChange={handleTabChange} className="w-full">
          <TabsList variant="underline" className="w-full grid grid-cols-2">
            <TabsTrigger value="signin">Sign In</TabsTrigger>
            <TabsTrigger value="signup">Sign Up</TabsTrigger>
          </TabsList>

          {apiError && (
            <div className="mt-4 p-3 rounded-md bg-red-900/20 border border-red-800/30 text-red-300 text-base">
              {apiError}
            </div>
          )}

          {emailTaken && (
            <div
              role="alert"
              className="mt-4 p-3 rounded-md bg-red-900/20 border border-red-800/30 text-red-300 text-base"
            >
              This email already has an account.{' '}
              <button
                type="button"
                onClick={() => {
                  setSignInEmail(signUpEmail);
                  handleTabChange('signin');
                }}
                className="font-semibold underline underline-offset-2"
              >
                Sign in
              </button>
            </div>
          )}

          <TabsContent value="signin">
            <form onSubmit={handleSignIn} className="space-y-5 mt-6">
              <div>
                <label className="block text-sm font-medium uppercase tracking-wider mb-1.5 text-foreground/40 dark:text-[#d1cfc0]/40">
                  Email
                </label>
                <Input
                  type="email"
                  value={signInEmail}
                  onChange={(e) => setSignInEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="bg-muted dark:bg-[#2a2a2a] border-border dark:border-[#3a3530] text-foreground dark:text-[#d1cfc0] placeholder:text-foreground/30 dark:placeholder:text-[#d1cfc0]/30 focus-visible:ring-[rgb(247,111,83)]/40"
                  disabled={loading}
                />
                {errors.email && <p className="text-red-400 text-sm mt-1">{errors.email}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium uppercase tracking-wider mb-1.5 text-foreground/40 dark:text-[#d1cfc0]/40">
                  Password
                </label>
                <Input
                  type="password"
                  value={signInPassword}
                  onChange={(e) => setSignInPassword(e.target.value)}
                  placeholder="••••••••"
                  className="bg-muted dark:bg-[#2a2a2a] border-border dark:border-[#3a3530] text-foreground dark:text-[#d1cfc0] placeholder:text-foreground/30 dark:placeholder:text-[#d1cfc0]/30 focus-visible:ring-[rgb(247,111,83)]/40"
                  disabled={loading}
                />
                {errors.password && <p className="text-red-400 text-sm mt-1">{errors.password}</p>}
              </div>

              <Button
                type="submit"
                className="h-11 w-full rounded-full bg-primary font-semibold text-primary-foreground shadow-[0_2px_14px_-3px_rgba(247,111,83,0.6)] transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-primary/40"
                disabled={loading}
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="signup">
            {isGuest && (
              <div className="mt-6">
                <h2 className="text-lg font-semibold text-foreground">Sign up to keep your free plan</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Your plan, its items and your board come with you.
                </p>
              </div>
            )}
            <form onSubmit={handleSignUp} className="space-y-5 mt-6">
              <div>
                <label className="block text-sm font-medium uppercase tracking-wider mb-1.5 text-foreground/40 dark:text-[#d1cfc0]/40">
                  Name
                </label>
                <Input
                  type="text"
                  value={signUpName}
                  onChange={(e) => setSignUpName(e.target.value)}
                  placeholder="Your name"
                  className="bg-muted dark:bg-[#2a2a2a] border-border dark:border-[#3a3530] text-foreground dark:text-[#d1cfc0] placeholder:text-foreground/30 dark:placeholder:text-[#d1cfc0]/30 focus-visible:ring-[rgb(247,111,83)]/40"
                  disabled={loading}
                />
                {errors.name && <p className="text-red-400 text-sm mt-1">{errors.name}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium uppercase tracking-wider mb-1.5 text-foreground/40 dark:text-[#d1cfc0]/40">
                  Email
                </label>
                <Input
                  type="email"
                  value={signUpEmail}
                  onChange={(e) => setSignUpEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="bg-muted dark:bg-[#2a2a2a] border-border dark:border-[#3a3530] text-foreground dark:text-[#d1cfc0] placeholder:text-foreground/30 dark:placeholder:text-[#d1cfc0]/30 focus-visible:ring-[rgb(247,111,83)]/40"
                  disabled={loading}
                />
                {errors.email && <p className="text-red-400 text-sm mt-1">{errors.email}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium uppercase tracking-wider mb-1.5 text-foreground/40 dark:text-[#d1cfc0]/40">
                  Password
                </label>
                <Input
                  type="password"
                  value={signUpPassword}
                  onChange={(e) => setSignUpPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="bg-muted dark:bg-[#2a2a2a] border-border dark:border-[#3a3530] text-foreground dark:text-[#d1cfc0] placeholder:text-foreground/30 dark:placeholder:text-[#d1cfc0]/30 focus-visible:ring-[rgb(247,111,83)]/40"
                  disabled={loading}
                />
                {errors.password && <p className="text-red-400 text-sm mt-1">{errors.password}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium uppercase tracking-wider mb-1.5 text-foreground/40 dark:text-[#d1cfc0]/40">
                  Confirm Password
                </label>
                <Input
                  type="password"
                  value={signUpConfirm}
                  onChange={(e) => setSignUpConfirm(e.target.value)}
                  placeholder="••••••••"
                  className="bg-muted dark:bg-[#2a2a2a] border-border dark:border-[#3a3530] text-foreground dark:text-[#d1cfc0] placeholder:text-foreground/30 dark:placeholder:text-[#d1cfc0]/30 focus-visible:ring-[rgb(247,111,83)]/40"
                  disabled={loading}
                />
                {errors.confirmPassword && (
                  <p className="text-red-400 text-sm mt-1">{errors.confirmPassword}</p>
                )}
              </div>

              <Button
                type="submit"
                className="h-11 w-full rounded-full bg-primary font-semibold text-primary-foreground shadow-[0_2px_14px_-3px_rgba(247,111,83,0.6)] transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-primary/40"
                disabled={loading}
              >
                {loading ? 'Creating account...' : 'Sign Up'}
              </Button>
            </form>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

// useSearchParams() needs a Suspense boundary for `next build` to prerender
// this route; the boundary renders nothing extra.
export default function AuthPage() {
  return (
    <Suspense>
      <AuthPageContent />
    </Suspense>
  );
}
