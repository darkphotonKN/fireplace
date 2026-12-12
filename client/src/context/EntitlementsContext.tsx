'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '@/context/AuthContext';
import { onFeatureNotInRole } from '@/api/client';
import { getEntitlements, type Entitlements, type Role } from '@/api/entitlements';

/**
 * The client's one source of truth for what the caller may do (FS-Y3QMN R31,
 * D13). Every gated control reads this; the server stays the authority.
 *
 * Until a read succeeds (signed out, pending, or failed) the caller is treated
 * as a member: every feature on, every limit unlimited, nothing used. A gated
 * control then shows its member state and the server's 403 / 429 is handled by
 * code where it lands (§Edge States: entitlements read fails).
 */
export type EntitlementsStatus = 'pending' | 'loaded' | 'failed';

export interface EntitlementsValue {
  role: Role;
  /**
   * Where the read for the signed-in user stands:
   * - `pending`: none has settled yet (also signed out, after a reset refresh, and outside a provider);
   * - `loaded`: a read succeeded. A later read that fails keeps this last good answer;
   * - `failed`: the read failed and none has succeeded since; the member state holds.
   * Only `loaded` carries the server's answer; the other two read as a member.
   */
  status: EntitlementsStatus;
  /** `status === 'loaded'`, for a rule only the client enforces to fail closed on. */
  loaded: boolean;
  /** The server's UTC day (YYYY-MM-DD) the usage counts are for, or null unless loaded. */
  day: string | null;
  /** Whether the role has `feature` (a catalog feature key). A key the server didn't send is off. */
  can: (feature: string) => boolean;
  /** The role's per-day number for `key`, or null for unlimited. A key the server didn't send is unlimited. */
  limit: (key: string) => number | null;
  /** How many of `key` the caller has used today (the server's UTC day). 0 when none. */
  used: (key: string) => number;
  /**
   * Reads the entitlements again. Resolves when the read settles. `reset` drops what is held
   * first, for when it is known to be wrong (a claim: same user, new role), so a failed read
   * leaves the member state rather than the old role.
   */
  refresh: (options?: { reset?: boolean }) => Promise<void>;
}

function valueOf(
  status: EntitlementsStatus,
  entitlements: Entitlements | null,
  refresh: EntitlementsValue['refresh'],
): EntitlementsValue {
  if (status !== 'loaded' || !entitlements) {
    return {
      role: 'member',
      status,
      loaded: false,
      day: null,
      can: () => true,
      limit: () => null,
      used: () => 0,
      refresh,
    };
  }
  const { role, features, limits, usage, day } = entitlements;
  return {
    role,
    status,
    loaded: true,
    day,
    can: (feature) => features[feature] === true,
    limit: (key) => limits[key] ?? null,
    used: (key) => usage[key] ?? 0,
    refresh,
  };
}

// Outside a provider (a test, a page rendered alone) it reads as a member.
const EntitlementsContext = createContext<EntitlementsValue>(valueOf('pending', null, async () => {}));

export function EntitlementsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  // Held with the user they were read for, so a switch of account (a guest
  // signing in, with no sign-out between) drops them at once rather than
  // showing the last account's role until, or if, the next read lands.
  // Nothing held for this user is pending; held with no entitlements is failed.
  const [held, setHeld] = useState<{ userId: string; entitlements: Entitlements | null } | null>(null);
  const mine = held && held.userId === userId ? held : null;
  const status: EntitlementsStatus = !mine ? 'pending' : mine.entitlements ? 'loaded' : 'failed';
  const entitlements = mine?.entitlements ?? null;
  const currentUser = useRef(userId);
  // The latest read wins: a read that a sign-out, a switch or a later read has
  // overtaken is dropped when it lands.
  const readSeq = useRef(0);
  const inFlight = useRef<Promise<void> | null>(null);

  const read = useCallback((options?: { reset?: boolean }): Promise<void> => {
    const forUser = currentUser.current;
    // Signed out there is nothing to read, and an unauthenticated read would
    // end in a 401 that signs out and redirects to /auth.
    if (!forUser) return Promise.resolve();
    if (options?.reset) setHeld(null);
    const seq = ++readSeq.current;
    const run = getEntitlements()
      .then((next) => {
        if (seq === readSeq.current && forUser) setHeld({ userId: forUser, entitlements: next });
      })
      .catch(() => {
        // Failed: keep a good answer we hold for this user; with none, the read
        // has failed and the member state holds. The server still refuses what
        // the role lacks.
        if (seq !== readSeq.current) return;
        setHeld((prev) => (prev?.userId === forUser && prev.entitlements ? prev : { userId: forUser, entitlements: null }));
      })
      .finally(() => {
        if (inFlight.current === run) inFlight.current = null;
      });
    inFlight.current = run;
    return run;
  }, []);

  // Once per session start: a sign-in, a new guest or a switch of account.
  useEffect(() => {
    currentUser.current = userId;
    if (!userId) {
      readSeq.current++;
      setHeld(null);
      return;
    }
    void read();
  }, [userId, read]);

  // A refusal by role means what we hold is stale. A burst of them shares one read.
  useEffect(() => {
    if (!userId) return;
    return onFeatureNotInRole(() => {
      if (!inFlight.current) void read();
    });
  }, [userId, read]);

  const value = useMemo(() => valueOf(status, entitlements, read), [status, entitlements, read]);
  return <EntitlementsContext.Provider value={value}>{children}</EntitlementsContext.Provider>;
}

export function useEntitlements(): EntitlementsValue {
  return useContext(EntitlementsContext);
}
