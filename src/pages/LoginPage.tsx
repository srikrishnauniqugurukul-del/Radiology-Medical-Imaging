// src/pages/LoginPage.tsx
import React, { useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  BellRing,
  Building2,
  CheckCircle2,
  FileText,
  Phone,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Stethoscope,
  Settings,
  UserCircle2,
} from 'lucide-react';
import { BONGO_BRAIN_HERO_SRC, BongoLogo } from '../components/BongoLogo';
import { useAuth } from '../context/AuthContext';
import { formatFirebaseAuthError } from '../lib/firebase';

type TargetPortal = 'client' | 'radiologist' | 'admin' | 'customer';

function GoogleGlyph() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#FFFFFF"
        d="M21.8 12.23c0-.71-.06-1.4-.18-2.06H12v3.9h5.5a4.71 4.71 0 0 1-2.04 3.09v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.49Z"
      />
      <path
        fill="#FFFFFF"
        fillOpacity="0.92"
        d="M12 22c2.75 0 5.06-.91 6.75-2.48l-3.3-2.56c-.91.61-2.08.97-3.45.97-2.65 0-4.9-1.79-5.7-4.2H2.89v2.64A10 10 0 0 0 12 22Z"
      />
      <path
        fill="#FFFFFF"
        fillOpacity="0.82"
        d="M6.3 13.73A6.01 6.01 0 0 1 5.99 12c0-.6.11-1.18.31-1.73V7.63H2.89A10 10 0 0 0 2 12c0 1.61.39 3.14 1.07 4.37l3.23-2.64Z"
      />
      <path
        fill="#FFFFFF"
        fillOpacity="0.96"
        d="M12 6.07c1.5 0 2.84.52 3.9 1.53l2.92-2.92C17.05 3.02 14.74 2 12 2a10 10 0 0 0-9.11 5.63l3.41 2.64c.8-2.41 3.05-4.2 5.7-4.2Z"
      />
    </svg>
  );
}

export function LoginPage() {
  const {
    firebaseUser,
    loading,
    loginWithGoogle,
    refreshProfile,
    clearAndResetSession,
    error,
    profile,
  } = useAuth();

  const [selectedPortal, setSelectedPortal] = useState<TargetPortal>(() => {
    const saved = sessionStorage.getItem('bongo_preferred_portal');
    if (saved === 'admin' || saved === 'radiologist' || saved === 'customer' || saved === 'client') {
      return saved;
    }
    return 'client';
  });
  const [rememberMe, setRememberMe] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [retryingSync, setRetryingSync] = useState(false);
  const [localMsg, setLocalMsg] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setLocalMsg(null);
    try {
      sessionStorage.setItem('bongo_preferred_portal', selectedPortal);
      await loginWithGoogle(rememberMe);
    } catch (err) {
      setLocalMsg(formatFirebaseAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleRetryProfile = async () => {
    setRetryingSync(true);
    setLocalMsg(null);
    try {
      sessionStorage.setItem('bongo_preferred_portal', selectedPortal);
      await refreshProfile();
    } finally {
      setRetryingSync(false);
    }
  };

  const handleClearSession = async () => {
    setLocalMsg(null);
    await clearAndResetSession();
  };

  if (profile) {
    const dest =
      selectedPortal === 'admin' && profile.canAccessAdmin
        ? '/admin/dashboard'
        : selectedPortal === 'radiologist' && profile.canAccessRadiologist
          ? '/radiologist/worklist'
          : selectedPortal === 'customer'
            ? '/customer/dashboard'
            : '/client/dashboard';
    return <Navigate to={dest} replace />;
  }

  return (
    <div className="min-h-screen bg-[#031522] flex flex-col justify-between relative overflow-hidden">
      {/* Subtle Bengal-river & neuroimaging technical ambient gradient */}
      <div
        className="pointer-events-none absolute inset-0 opacity-35"
        style={{
          background:
            'radial-gradient(circle at 18% 22%, rgba(0, 217, 245, 0.22), transparent 45%), radial-gradient(circle at 85% 75%, rgba(255, 170, 0, 0.14), transparent 42%)',
        }}
      />

      {/* Top Subtle Brand Header */}
      <header className="relative z-10 px-6 lg:px-12 h-16 flex items-center justify-between border-b border-white/10 bg-[#061E30]/75 backdrop-blur-sm">
        <BongoLogo variant="dark" size="sm" />
        <div className="flex items-center gap-6 text-xs text-slate-300">
          <span className="hidden sm:inline">Owner: Srikrishna bar</span>
          <a
            href="tel:9002413094"
            className="flex items-center gap-1.5 text-[#FFAA00] font-semibold hover:underline whitespace-nowrap"
          >
            <Phone className="w-3.5 h-3.5" />
            <span>+91 9002413094</span>
          </a>
        </div>
      </header>

      {/* Center Split Login Card matching Approved Poster Screen 01 */}
      <main className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-5xl rounded-2xl overflow-hidden bg-white text-slate-900 shadow-2xl border border-white/15 grid grid-cols-1 lg:grid-cols-12">
          {/* Left Panel — Bongo IQ Capabilities & Neuroimaging Visual */}
          <div className="lg:col-span-6 p-8 lg:p-10 bg-gradient-to-br from-[#F2F6FA] via-white to-[#E6F4FA] flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-200">
            <div className="space-y-6">
              <BongoLogo variant="light" size="lg" showSubtitle />

              <div className="space-y-3 pt-2">
                {[
                  { icon: Building2, text: 'Multi-Center Connectivity & Strict Tenant Isolation' },
                  { icon: ScanLine, text: 'DICOM Part 10 / 3D Volumetric MPR Viewer' },
                  { icon: FileText, text: 'Structured Clinical Reporting & Verified PDF Delivery' },
                  { icon: ShieldCheck, text: 'DPDP-Aligned Access Control & Full Audit Trail' },
                  { icon: BellRing, text: 'Real-Time STAT Alerts & Desktop DICOM Connector' },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.text} className="flex items-center gap-3 text-sm text-slate-700 font-medium">
                      <span className="w-7 h-7 rounded-full bg-[#087CF0]/10 text-[#087CF0] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </span>
                      <span>{item.text}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Approved Neural Brain Artwork */}
            <div className="mt-8 rounded-xl overflow-hidden border border-slate-200/80 relative h-44 bg-[#031522]">
              <img
                src={BONGO_BRAIN_HERO_SRC}
                alt="Bongo IQ Neuroimaging Intelligence"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#031522]/85 via-transparent to-transparent flex items-end p-4">
                <div className="text-xs text-slate-200 font-medium">
                  Neuroimaging · General Radiology · Teleradiology Ecosystem
                </div>
              </div>
            </div>
          </div>

          {/* Right Panel — Sign In & Role Selector */}
          <div className="lg:col-span-6 p-8 lg:p-10 bg-white flex flex-col justify-center">
            <div className="max-w-sm mx-auto w-full space-y-6">
              <div>
                <h2 className="font-display font-bold text-2xl text-[#061E30]">Sign In to Bongo IQ</h2>
                <p className="text-sm text-slate-500 mt-1">Sign in securely with your Google / Gmail account</p>
              </div>

              {/* Portal Target Selector matching Poster Screen 01 + Customer Portal */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-2">Select Workspace Portal</label>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { id: 'client' as TargetPortal, label: 'Diagnostic Center', icon: Building2 },
                    { id: 'radiologist' as TargetPortal, label: 'Doctor / Radiologist', icon: Stethoscope },
                    { id: 'admin' as TargetPortal, label: 'Admin Server', icon: Settings },
                    { id: 'customer' as TargetPortal, label: 'Customer Portal', icon: UserCircle2 },
                  ].map((item) => {
                    const Icon = item.icon;
                    const active = selectedPortal === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSelectedPortal(item.id);
                          sessionStorage.setItem('bongo_preferred_portal', item.id);
                        }}
                        className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-left transition-all ${
                          active
                            ? 'bg-[#087CF0]/8 border-[#087CF0] text-[#061E30] shadow-xs'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#087CF0]' : 'text-slate-500'}`} />
                        <span className="text-xs font-semibold leading-tight whitespace-nowrap">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Recovery panel if Firebase already authenticated a Gmail account but profile sync failed */}
              {!loading && firebaseUser && !profile && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2.5">
                  <div className="font-semibold">
                    Signed in as {firebaseUser.email || 'Google Account'} — profile sync is pending.
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={retryingSync}
                      onClick={handleRetryProfile}
                      className="px-3 py-1.5 rounded-lg bg-[#087CF0] text-white font-semibold hover:bg-[#0668CC] disabled:opacity-60 flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${retryingSync ? 'animate-spin' : ''}`} />
                      <span>{retryingSync ? 'Syncing...' : 'Continue to Portal'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearSession}
                      className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100 cursor-pointer"
                    >
                      Switch Gmail
                    </button>
                  </div>
                </div>
              )}

              {(error || localMsg) && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 space-y-2">
                  <div>{localMsg || error}</div>
                  <button
                    type="button"
                    onClick={handleClearSession}
                    className="font-semibold underline hover:text-red-900 cursor-pointer"
                  >
                    Clear session &amp; try another Gmail account
                  </button>
                </div>
              )}

              {/* Primary Authenticated Sign-In Action (Firebase Auth Google / Gmail OAuth) */}
              <div className="space-y-4 pt-1">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={signingIn}
                  className="w-full py-3 px-4 rounded-xl bg-[#087CF0] hover:bg-[#0668CC] active:scale-[0.99] text-white font-semibold text-sm transition-all flex items-center justify-center gap-2.5 shadow-sm disabled:opacity-60 cursor-pointer"
                >
                  <GoogleGlyph />
                  <span>{signingIn ? 'Verifying Google / Gmail...' : 'Sign in with Google / Gmail'}</span>
                </button>

                <div className="flex items-center justify-between text-xs text-slate-600">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-slate-300 text-[#087CF0] focus:ring-[#087CF0]"
                    />
                    <span>Keep session active</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setLocalMsg(
                        'Sign in with any authorized Gmail or Google Workspace account. If your popup is blocked, allow popups for this site or contact Bongo IQ Helpdesk (+91 9002413094).',
                      )
                    }
                    className="text-[#087CF0] font-medium hover:underline cursor-pointer"
                  >
                    Login Help?
                  </button>
                </div>
              </div>

              {/* Security & Compliance Notice */}
              <div className="pt-4 border-t border-slate-100 space-y-2 text-xs text-slate-500">
                <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
                  <span>Cryptographically Verified Firebase ID Tokens + PostgreSQL RBAC</span>
                </div>
                <p className="leading-relaxed">
                  Both personal <strong>@gmail.com</strong> and Google Workspace accounts are supported. Authorized
                  administrators can switch seamlessly across Admin Server, Diagnostic Center, Doctor Workstation, and
                  Customer Portal after sign-in.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Quiet Footer */}
      <footer className="relative z-10 px-6 py-4 border-t border-white/10 bg-[#061E30]/80 text-center text-xs text-slate-400">
        Bongo IQ · Radiology &amp; Medical Imaging Platform · Owner: Srikrishna bar · Ph: 9002413094 · Development Version 1.0.0 —
        Clinical use is prohibited until technical, security, clinical and regulatory validation is completed.
      </footer>
    </div>
  );
}
