// src/context/AuthContext.tsx
import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  auth,
  authFetch,
  configureAuthPersistence,
  formatFirebaseAuthError,
  logOut,
  signInWithGoogle,
} from '../lib/firebase';
import type { Language, OrganizationRecord, UserProfile } from '../types/bongo';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  organization: OrganizationRecord | null;
  organizations: OrganizationRecord[];
  loading: boolean;
  error: string | null;
  lang: Language;
  setLang: (l: Language) => void;
  loginWithGoogle: (rememberMe?: boolean) => Promise<void>;
  signOutUser: () => Promise<void>;
  clearAndResetSession: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  switchOrganization: (orgId: number) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [organization, setOrganization] = useState<OrganizationRecord | null>(null);
  const [organizations, setOrganizations] = useState<OrganizationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lang, setLangState] = useState<Language>(() => {
    const saved = localStorage.getItem('bongo_iq_lang');
    return saved === 'bn' ? 'bn' : 'en';
  });

  const manualSignInRef = useRef(false);

  const setLang = (l: Language) => {
    setLangState(l);
    localStorage.setItem('bongo_iq_lang', l);
  };

  const fetchProfile = useCallback(async (forceTokenRefresh = false): Promise<boolean> => {
    try {
      setError(null);
      const user = auth.currentUser;
      if (!user) {
        setProfile(null);
        setOrganization(null);
        setOrganizations([]);
        return false;
      }

      if (forceTokenRefresh) {
        await user.getIdToken(true);
      }

      const res = await authFetch('/api/me');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Failed to load authenticated profile (HTTP ${res.status})`);
      }
      const data = await res.json();
      setProfile(data.user);
      setOrganization(data.organization);
      setOrganizations(data.organizations || []);
      return true;
    } catch (err) {
      console.error('Profile sync failed:', err);
      setProfile(null);
      setOrganization(null);
      setOrganizations([]);
      setError(err instanceof Error ? err.message : 'Unable to connect to Bongo IQ server');
      return false;
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        // Avoid double-fetching while manual loginWithGoogle is actively refreshing token & syncing
        if (!manualSignInRef.current) {
          await fetchProfile(false);
        }
      } else {
        setProfile(null);
        setOrganization(null);
        setOrganizations([]);
      }
      setLoading(false);
    });
    return () => unsub();
  }, [fetchProfile]);

  const loginWithGoogle = async (rememberMe = true) => {
    setError(null);
    manualSignInRef.current = true;
    try {
      await configureAuthPersistence(rememberMe);
      const cred = await signInWithGoogle();
      setFirebaseUser(cred.user);
      // Force-refresh ID token and sync DB profile immediately (fixes cases where onAuthStateChanged doesn't re-fire)
      const ok = await fetchProfile(true);
      if (!ok) {
        throw new Error('Google sign-in succeeded, but profile sync with the server failed. Please retry.');
      }
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      setError(msg);
      throw err;
    } finally {
      manualSignInRef.current = false;
      setLoading(false);
    }
  };

  const signOutUser = async () => {
    setError(null);
    await logOut();
    setFirebaseUser(null);
    setProfile(null);
    setOrganization(null);
    setOrganizations([]);
  };

  const clearAndResetSession = async () => {
    setError(null);
    try {
      sessionStorage.removeItem('bongo_preferred_portal');
    } catch {
      // ignore storage errors
    }
    try {
      await logOut();
    } catch {
      // ignore sign-out errors on corrupted session
    }
    setFirebaseUser(null);
    setProfile(null);
    setOrganization(null);
    setOrganizations([]);
  };

  const switchOrganization = async (orgId: number) => {
    const res = await authFetch('/api/me/organization', {
      method: 'POST',
      body: JSON.stringify({ organizationId: orgId }),
    });
    if (res.ok) {
      await fetchProfile(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        organization,
        organizations,
        loading,
        error,
        lang,
        setLang,
        loginWithGoogle,
        signOutUser,
        clearAndResetSession,
        refreshProfile: async () => {
          await fetchProfile(true);
        },
        switchOrganization,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
