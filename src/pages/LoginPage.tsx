// src/pages/LoginPage.tsx
import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BellRing,
  Building2,
  CheckCircle2,
  FileText,
  Phone,
  ScanLine,
  ShieldCheck,
  Stethoscope,
  Settings,
  UserCircle2,
} from 'lucide-react';
import { BONGO_BRAIN_HERO_SRC, BongoLogo } from '../components/BongoLogo';
import { useAuth } from '../context/AuthContext';

type TargetPortal = 'client' | 'radiologist' | 'admin' | 'customer';

const PORTAL_CARDS: {
  id: TargetPortal;
  label: string;
  subtitle: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
  bgHover: string;
}[] = [
  {
    id: 'client',
    label: 'Diagnostic Center',
    subtitle: 'Orders, uploads, reports & DICOM studies',
    path: '/client/dashboard',
    icon: Building2,
    accent: 'text-[#087CF0]',
    bgHover: 'hover:border-[#087CF0] hover:bg-[#087CF0]/5',
  },
  {
    id: 'radiologist',
    label: 'Doctor / Radiologist',
    subtitle: 'Smart reading worklist, Viewer Pro & reporting',
    path: '/radiologist/worklist',
    icon: Stethoscope,
    accent: 'text-[#0099B8]',
    bgHover: 'hover:border-[#0099B8] hover:bg-[#00D9F5]/8',
  },
  {
    id: 'admin',
    label: 'Admin Server',
    subtitle: 'All network studies, centers, devices & monitor',
    path: '/admin/dashboard',
    icon: Settings,
    accent: 'text-[#D97706]',
    bgHover: 'hover:border-[#FFAA00] hover:bg-[#FFAA00]/8',
  },
  {
    id: 'customer',
    label: 'Customer Portal',
    subtitle: 'My scans, signed reports & booking',
    path: '/customer/dashboard',
    icon: UserCircle2,
    accent: 'text-[#10B981]',
    bgHover: 'hover:border-[#10B981] hover:bg-emerald-50/70',
  },
];

export function LoginPage() {
  const navigate = useNavigate();
  const { error, apiOffline, refreshProfile } = useAuth();

  const handleOpenPortal = (portal: TargetPortal, path: string) => {
    try {
      sessionStorage.setItem('bongo_preferred_portal', portal);
    } catch {
      // ignore storage errors
    }
    navigate(path);
  };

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

      {/* Center Split Direct Workspace Portal Selector */}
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

          {/* Right Panel — Direct One-Click Section Launcher */}
          <div className="lg:col-span-6 p-8 lg:p-10 bg-white flex flex-col justify-center">
            <div className="max-w-md mx-auto w-full space-y-6">
              <div>
                <h2 className="font-display font-bold text-2xl text-[#061E30]">Select Workspace Portal</h2>
                <p className="text-sm text-slate-500 mt-1">
                  Click any section below to open it directly — no email login required.
                </p>
              </div>

              {error && (
                <div
                  className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                    apiOffline
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  <span>{error}</span>
                  <button
                    type="button"
                    onClick={() => refreshProfile()}
                    className="font-semibold underline shrink-0 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3">
                {PORTAL_CARDS.map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => handleOpenPortal(card.id, card.path)}
                      className={`group w-full flex items-center justify-between gap-4 p-4 rounded-xl border border-slate-200 bg-slate-50/70 transition-all text-left cursor-pointer shadow-xs hover:shadow-sm ${card.bgHover}`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0">
                          <Icon className={`w-5 h-5 ${card.accent}`} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-display font-bold text-[#061E30] truncate">{card.label}</div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">{card.subtitle}</div>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#087CF0] group-hover:translate-x-0.5 transition-all shrink-0" />
                    </button>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-1.5 text-xs text-slate-500">
                <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
                  <span>Direct Workspace Access Enabled</span>
                </div>
                <p className="leading-relaxed">
                  You can switch freely between Diagnostic Center, Doctor Workstation, Admin Server, and Customer Portal
                  from the sidebar anytime.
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
