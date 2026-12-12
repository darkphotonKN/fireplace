'use client';

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from 'react';
import { signIn as apiSignIn, signUp as apiSignUp, type AuthUser } from '@/services/api';
import { getProfile } from '@/api/profile';
import { claimGuest } from '@/api/guest';
import { clearSession, storeSession } from '@/api/session';
import { toast } from '@/components/ui/use-toast';

interface AuthContextType {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  /**
   * Signs a guest up by claiming its account (FS-Y3QMN R38): the same user, now
   * a member, its new session stored as sign-in stores one. Resolves to the
   * user; on failure nothing is stored and it rejects with the `ApiError`.
   */
  claim: (name: string, email: string, password: string) => Promise<AuthUser>;
  /**
   * Signs in with a token pair that came without its user (a guest's session,
   * FS-Y3QMN R29): reads the user with the new bearer, then stores the session
   * as sign-in does. On failure nothing is kept and it rejects.
   */
  signInWithTokens: (tokens: { accessToken: string; refreshToken: string }) => Promise<AuthUser>;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // On mount: check localStorage for existing token and user
  useEffect(() => {
    const token = localStorage.getItem('accessToken');
    const storedUser = localStorage.getItem('user');

    if (token && storedUser) {
      try {
        setUser(JSON.parse(storedUser));
      } catch {
        clearSession();
      }
    }
    setIsLoading(false);
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    // Bare resource, not `data.result`: the {statusCode, message, result}
    // envelope was removed when this endpoint was serialized (FS-0004 R4).
    const { accessToken, refreshToken, userInfo } = await apiSignIn(email, password);

    storeSession({ accessToken, refreshToken }, userInfo);
    setUser(userInfo);
    toast({ title: `Welcome back, ${userInfo.name}` });
  }, []);

  const signUp = useCallback(async (name: string, email: string, password: string) => {
    // Sign up, then auto sign in
    await apiSignUp(name, email, password);
    await signIn(email, password);
  }, [signIn]);

  const claim = useCallback(async (name: string, email: string, password: string) => {
    const { accessToken, refreshToken, userInfo } = await claimGuest({ name, email, password });

    storeSession({ accessToken, refreshToken }, userInfo);
    setUser(userInfo);
    toast({ title: `Welcome, ${userInfo.name}` });
    return userInfo;
  }, []);

  const signInWithTokens = useCallback(
    async (tokens: { accessToken: string; refreshToken: string }) => {
      // The profile read can only send the stored bearer (session.ts's `send`
      // overwrites an explicit one), so the pair goes in first, alone: no user
      // yet, so the app doesn't count it as signed in. See `storeSession`.
      clearSession();
      localStorage.setItem('accessToken', tokens.accessToken);
      localStorage.setItem('refreshToken', tokens.refreshToken);
      let profile: AuthUser;
      try {
        profile = await getProfile();
      } catch (err) {
        clearSession();
        throw err;
      }
      storeSession(tokens, profile);
      setUser(profile);
      return profile;
    },
    [],
  );

  const signOut = useCallback(() => {
    clearSession();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        signIn,
        signUp,
        claim,
        signInWithTokens,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
