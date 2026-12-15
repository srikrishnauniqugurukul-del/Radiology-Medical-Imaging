// src/context/AuthContext.tsx
import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth, authFetch, logOut, signInWithGoogle } from '../lib/firebase';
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
  loginWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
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

  const setLang = (l: Language) => {
    setLangState(l);
    localStorage.setItem('bongo_iq_lang', l);
  };

  const fetchProfile = useCallback(async () => {
    try {
      setError(null);
      const res = await authFetch('/api/me');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to load authenticated profile');
      }
      const data = await res.json();
      setProfile(data.user);
      setOrganization(data.organization);
      setOrganizations(data.organizations || []);
    } catch (err) {
      console.error('Profile sync failed:', err);
      setError(err instanceof Error ? err.message : 'Unable to connect to Bongo IQ server');
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        await fetchProfile();
      } else {
        setProfile(null);
        setOrganization(null);
        setOrganizations([]);
      }
      setLoading(false);
    });
    return () => unsub();
  }, [fetchProfile]);

  const loginWithGoogle = async () => {
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed';
      setError(msg);
      throw err;
    }
  };

  const signOutUser = async () => {
    await logOut();
    setProfile(null);
    setOrganization(null);
  };

  const switchOrganization = async (orgId: number) => {
    const res = await authFetch('/api/me/organization', {
      method: 'POST',
      body: JSON.stringify({ organizationId: orgId }),
    });
    if (res.ok) {
      await fetchProfile();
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
        refreshProfile: fetchProfile,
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
