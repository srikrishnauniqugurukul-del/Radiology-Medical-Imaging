// src/pages/LoginPage.tsx
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BellRing,
  Building2,
  CheckCircle2,
  FileText,
  Lock,
  Phone,
  ScanLine,
  ShieldCheck,
  Stethoscope,
  Settings,
} from 'lucide-react';
import { BONGO_BRAIN_HERO_SRC, BongoLogo } from '../components/BongoLogo';
import { useAuth } from '../context/AuthContext';

type TargetPortal = 'client' | 'radiologist' | 'admin';

export function LoginPage() {
  const { loginWithGoogle, error, profile } = useAuth();
  const navigate = useNavigate();

  const [selectedPortal, setSelectedPortal] = useState<TargetPortal>('client');
  const [rememberMe, setRememberMe] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [localMsg, setLocalMsg] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setLocalMsg(null);
    try {
      sessionStorage.setItem('bongo_preferred_portal', selectedPortal);
      await loginWithGoogle();
      const dest =
        selectedPortal === 'admin'
          ? '/admin/dashboard'
          : selectedPortal === 'radiologist'
            ? '/radiologist/worklist'
            : '/client/dashboard';
      navigate(dest, { replace: true });
    } catch {
      setLocalMsg('Sign-in popup was cancelled or blocked. Please allow popups and try again.');
    } finally {
      setSigningIn(false);
    }
  };

  if (profile) {
    const dest =
      selectedPortal === 'admin' && profile.canAccessAdmin
        ? '/admin/dashboard'
        : selectedPortal === 'radiologist' && profile.canAccessRadiologist
          ? '/radiologist/worklist'
          : '/client/dashboard';
    navigate(dest, { replace: true });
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
                <p className="text-sm text-slate-500 mt-1">Access your authorized radiology workspace</p>
              </div>

              {/* Portal Target Selector matching Poster Screen 01 */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-2">Select Workspace Portal</label>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { id: 'client' as TargetPortal, label: 'Diagnostic Center', icon: Building2 },
                    { id: 'radiologist' as TargetPortal, label: 'Radiologist', icon: Stethoscope },
                    { id: 'admin' as TargetPortal, label: 'Admin Server', icon: Settings },
                  ].map((item) => {
                    const Icon = item.icon;
                    const active = selectedPortal === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedPortal(item.id)}
                        className={`flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-xl border text-center transition-all ${
                          active
                            ? 'bg-[#087CF0]/8 border-[#087CF0] text-[#061E30] shadow-xs'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <Icon className={`w-5 h-5 ${active ? 'text-[#087CF0]' : 'text-slate-500'}`} />
                        <span className="text-xs font-semibold leading-tight">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {(error || localMsg) && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {localMsg || error}
                </div>
              )}

              {/* Primary Authenticated Sign-In Action (Firebase Auth Google OAuth) */}
              <div className="space-y-4 pt-1">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={signingIn}
                  className="w-full py-3 px-4 rounded-xl bg-[#087CF0] hover:bg-[#0668CC] active:scale-[0.99] text-white font-semibold text-sm transition-all flex items-center justify-center gap-2.5 shadow-sm disabled:opacity-60 cursor-pointer"
                >
                  <Lock className="w-4 h-4" />
                  <span>{signingIn ? 'Verifying Credentials...' : 'Sign In with Google Workspace'}</span>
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
                        'Account recovery is managed through your Google Workspace identity provider or Bongo IQ Helpdesk (+91 9002413094).',
                      )
                    }
                    className="text-[#087CF0] font-medium hover:underline"
                  >
                    Forgot Password?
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
                  Authorized platform administrators can switch seamlessly across Super Admin (C), Diagnostic Center (D), and
                  Radiologist Workstation (E) panels after sign-in.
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
