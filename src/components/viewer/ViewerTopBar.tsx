// src/components/viewer/ViewerTopBar.tsx
import React from 'react';
import {
  Bell,
  Columns2,
  Maximize2,
  Minimize2,
  Settings,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { BongoLogo } from '../BongoLogo';

const MODALITIES = ['CT', 'MRI', 'X-Ray', 'USG', 'PET', 'NM'] as const;

interface ViewerTopBarProps {
  activeModality: string;
  onSelectModalityFilter?: (mod: string) => void;
  studyDescription: string;
  accessionNumber: string;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onOpenLayoutMenu: () => void;
  onOpenRegistryModal: () => void;
  onUploadLocalDicom: (files: FileList | null) => void;
  userName: string;
  userRole: string;
  notificationCount?: number;
}

export function ViewerTopBar({
  activeModality,
  onSelectModalityFilter,
  studyDescription,
  accessionNumber,
  isFullscreen,
  onToggleFullscreen,
  onOpenLayoutMenu,
  onOpenRegistryModal,
  onUploadLocalDicom,
  userName,
  userRole,
  notificationCount = 0,
}: ViewerTopBarProps) {
  const normalizedMod = activeModality.toUpperCase();
  const isModActive = (m: string) => {
    if (m === 'MRI' && (normalizedMod === 'MR' || normalizedMod === 'MRI')) return true;
    if (m === 'X-Ray' && (normalizedMod === 'DX' || normalizedMod === 'CR' || normalizedMod === 'X-RAY')) return true;
    if (m === 'USG' && (normalizedMod === 'US' || normalizedMod === 'USG')) return true;
    if (m === 'PET' && (normalizedMod === 'PT' || normalizedMod === 'PET')) return true;
    return normalizedMod === m;
  };

  return (
    <header className="h-12 bg-gradient-to-r from-[#031522] via-[#061E30] to-[#082B40] border-b border-[#00D9F5]/25 px-3 flex items-center justify-between gap-3 shrink-0 select-none">
      {/* Left Brand + Viewer Pro Title */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <BongoLogo size="sm" showSubtitle />
        </div>

        <div className="h-6 w-px bg-[#00D9F5]/25 hidden sm:block" />

        <div className="flex items-baseline gap-1.5 min-w-0">
          <span className="font-display font-semibold text-sm sm:text-base text-slate-100 truncate">
            Advanced DICOM
          </span>
          <span className="font-display font-bold text-sm sm:text-base text-[#FFAA00] shrink-0">
            Viewer Pro
          </span>
          <span className="hidden xl:inline-block ml-2 text-[11px] font-mono text-[#00D9F5]/80 truncate">
            {accessionNumber} · {studyDescription}
          </span>
        </div>
      </div>

      {/* Right Modality Strip + Quick System Icons */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Modality Status Strip matching poster */}
        <div className="hidden md:flex items-center rounded-full bg-[#031522] border border-[#00D9F5]/30 p-0.5">
          {MODALITIES.map((mod) => {
            const active = isModActive(mod);
            return (
              <button
                key={mod}
                type="button"
                onClick={() => onSelectModalityFilter?.(mod)}
                title={active ? `Active study modality: ${mod}` : `Study modality filter: ${mod}`}
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition-all ${
                  active
                    ? 'bg-gradient-to-r from-[#00D9F5] to-[#087CF0] text-[#031522] shadow-sm shadow-[#00D9F5]/30'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {mod}
              </button>
            );
          })}
        </div>

        {/* Upload local DICOM / ZIP */}
        <label
          title="Load local DICOM Part 10 (.dcm / .zip) files into calibrated 3D viewer"
          className="cursor-pointer p-1.5 rounded-lg bg-[#031522] border border-white/10 text-slate-300 hover:border-[#00D9F5]/50 hover:text-[#00D9F5] transition-colors"
        >
          <Upload className="w-4 h-4" />
          <input
            type="file"
            multiple
            accept=".dcm,.dicom,.zip"
            className="hidden"
            onChange={(e) => {
              onUploadLocalDicom(e.target.files);
              e.target.value = '';
            }}
          />
        </label>

        {/* Fullscreen */}
        <button
          type="button"
          onClick={onToggleFullscreen}
          title="Toggle Diagnostic Full Screen (F11)"
          className="p-1.5 rounded-lg bg-[#031522] border border-white/10 text-slate-300 hover:border-[#00D9F5]/50 hover:text-[#00D9F5] transition-colors"
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>

        {/* Layout Selector quick trigger */}
        <button
          type="button"
          onClick={onOpenLayoutMenu}
          title="Switch Viewport Grid / MPR / Dual Monitor"
          className="p-1.5 rounded-lg bg-[#031522] border border-white/10 text-slate-300 hover:border-[#00D9F5]/50 hover:text-[#00D9F5] transition-colors"
        >
          <Columns2 className="w-4 h-4" />
        </button>

        {/* Tool Validation Registry & Preferences */}
        <button
          type="button"
          onClick={onOpenRegistryModal}
          title="Tool Validation Registry & Toolbar Preferences"
          className="p-1.5 rounded-lg bg-[#031522] border border-white/10 text-slate-300 hover:border-[#FFAA00]/60 hover:text-[#FFAA00] transition-colors flex items-center gap-1"
        >
          <Settings className="w-4 h-4" />
        </button>

        {/* Registry Status Indicator */}
        <button
          type="button"
          onClick={onOpenRegistryModal}
          title="View Clinical Calibration & Validation Audit"
          className="relative p-1.5 rounded-lg bg-[#031522] border border-white/10 text-slate-300 hover:border-[#00D9F5]/50 hover:text-white transition-colors hidden sm:flex"
        >
          <Bell className="w-4 h-4" />
          {notificationCount > 0 && (
            <span className="absolute -top-1 -right-1 px-1 min-w-[16px] h-4 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center">
              {notificationCount}
            </span>
          )}
        </button>

        {/* User Badge */}
        <div className="hidden lg:flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#031522] border border-[#00D9F5]/30">
          <div className="w-5 h-5 rounded-full bg-[#087CF0]/30 text-[#00D9F5] flex items-center justify-center">
            <ShieldCheck className="w-3.5 h-3.5" />
          </div>
          <div className="text-[11px] leading-none">
            <div className="font-semibold text-white max-w-[120px] truncate">{userName || 'Dr. Radiologist'}</div>
            <div className="text-[9px] text-slate-400">{userRole || 'Radiologist'}</div>
          </div>
        </div>
      </div>
    </header>
  );
}
