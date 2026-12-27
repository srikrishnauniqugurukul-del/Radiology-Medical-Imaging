// src/lib/firebase.ts
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  setPersistence,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
auth.useDeviceLanguage();

export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.addScope('email');
googleAuthProvider.addScope('profile');
googleAuthProvider.setCustomParameters({
  prompt: 'select_account',
});

export async function configureAuthPersistence(rememberMe: boolean): Promise<void> {
  try {
    await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
  } catch {
    try {
      await setPersistence(auth, inMemoryPersistence);
    } catch {
      // Proceed with default persistence if browser restricts storage in embedded iframes
    }
  }
}

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const logOut = () => signOut(auth);

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code ?? '') : '';
  const fallbackMsg = err instanceof Error ? err.message : 'Google/Gmail Sign-In failed. Please try again.';

  switch (code) {
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser (auth/popup-blocked). Please allow popups for this site and click Sign in with Google (Gmail) again.';
    case 'auth/popup-closed-by-user':
      return 'The Google sign-in window was closed before finishing (auth/popup-closed-by-user). Please click Sign in with Google (Gmail) again.';
    case 'auth/cancelled-popup-request':
      return 'Previous sign-in popup was cancelled (auth/cancelled-popup-request). Please try clicking once and complete the Google sign-in popup.';
    case 'auth/unauthorized-domain':
      return `This domain (${window.location.hostname}) is not authorized in Firebase Auth (auth/unauthorized-domain). Open the app from the authorized preview URL or add this domain in Firebase Console.`;
    case 'auth/operation-not-allowed':
      return 'Google Sign-In is disabled in Firebase Console (auth/operation-not-allowed). Please enable the Google provider under Authentication → Sign-in method.';
    case 'auth/network-request-failed':
      return 'Network error contacting Google authentication servers (auth/network-request-failed). Check your internet connection or VPN and retry.';
    case 'auth/web-storage-unsupported':
      return 'Browser storage/cookies are blocked (auth/web-storage-unsupported). Enable cookies or open the app outside private/restricted iframe mode.';
    case 'auth/user-disabled':
      return 'This Google account has been disabled in Firebase Authentication (auth/user-disabled).';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this Gmail address using another sign-in method (auth/account-exists-with-different-credential).';
    case 'auth/internal-error':
      return 'Google Sign-In encountered an internal browser/popup error (auth/internal-error). Clear site cookies/popups and try again, or open the app in a standalone tab.';
    default:
      return code ? `${fallbackMsg} (${code})` : fallbackMsg;
  }
}

const API_BASE_URL = String(import.meta.env?.['VITE_API_BASE_URL'] ?? '').replace(/\/+$/, '');

export function resolveApiUrl(input: string): string {
  if (!API_BASE_URL || /^https?:\/\//i.test(input)) {
    return input;
  }
  return `${API_BASE_URL}${input.startsWith('/') ? input : `/${input}`}`;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  try {
    await auth.authStateReady();
  } catch {
    // Proceed without Firebase token in direct workspace mode
  }
  const user = auth.currentUser;
  const targetUrl = resolveApiUrl(input);

  const doFetch = async (forceRefresh: boolean) => {
    const headers = new Headers(init.headers);
    if (user) {
      const token = await user.getIdToken(forceRefresh);
      headers.set('Authorization', `Bearer ${token}`);
    }
    if (typeof init.body === 'string' && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(targetUrl, { ...init, headers });
  };

  const response = await doFetch(false);
  if (response.status === 401 && user) {
    // Retry once with a force-refreshed ID token to recover from stale/expired cached tokens
    return doFetch(true);
  }
  return response;
}
