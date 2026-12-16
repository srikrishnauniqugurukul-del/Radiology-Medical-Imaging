// src/components/viewer/ViewerCineBar.tsx
import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Layers,
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
} from 'lucide-react';
import type { ProjectionMode } from '../../lib/dicomEngine';
import type { CineMode, LayoutMode } from './types';

interface ViewerCineBarProps {
  currentSlice: number;
  totalSlices: number;
  onSliceChange: (next: number) => void;
  cinePlaying: boolean;
  onToggleCine: () => void;
  onStopCine: () => void;
  cineMode: CineMode;
  onChangeCineMode: (mode: CineMode) => void;
  cineFps: number;
  onChangeCineFps: (fps: number) => void;
  projection: ProjectionMode;
  onChangeProjection: (p: ProjectionMode) => void;
  layout: LayoutMode;
  onChangeLayout: (l: LayoutMode) => void;
  onToggleFullscreen: () => void;
  studyTitle: string;
  patientCode: string;
  calibrated: boolean;
  loadingProgress: number | null;
}

export function ViewerCineBar({
  currentSlice,
  totalSlices,
  onSliceChange,
  cinePlaying,
  onToggleCine,
  onStopCine,
  cineMode,
  onChangeCineMode,
  cineFps,
  onChangeCineFps,
  projection,
  onChangeProjection,
  layout,
  onChangeLayout,
  onToggleFullscreen,
  studyTitle,
  patientCode,
  calibrated,
  loadingProgress,
}: ViewerCineBarProps) {
  const [editingSlice, setEditingSlice] = useState(false);
  const [jumpInput, setJumpInput] = useState('');

  const safeMax = Math.max(0, totalSlices - 1);

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = parseInt(jumpInput, 10);
    if (Number.isFinite(n)) {
      onSliceChange(Math.max(0, Math.min(safeMax, n - 1)));
    }
    setEditingSlice(false);
  };

  return (
    <footer className="bg-[#031522] border-t border-[#00D9F5]/25 shrink-0 select-none">
      {/* Main Cine Control Row matching Poster */}
      <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-3">
        {/* Playback Buttons */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleCine}
            title={cinePlaying ? 'Pause Cine Playback (Space)' : 'Start Cine Playback (Space)'}
            className="w-9 h-8 rounded-lg bg-gradient-to-b from-[#00D9F5] to-[#087CF0] text-[#031522] flex items-center justify-center shadow-sm shadow-[#00D9F5]/30 hover:brightness-110 transition-all"
          >
            {cinePlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={onStopCine}
            title="Stop Cine & Return to Slice 1"
            className="w-8 h-8 rounded-lg bg-[#061E30] border border-white/15 text-slate-200 hover:border-[#00D9F5] hover:text-white flex items-center justify-center"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>

          <button
            type="button"
            onClick={() => onSliceChange(0)}
            title="First Image (Home)"
            className="w-7 h-8 rounded-md text-slate-300 hover:text-[#00D9F5] flex items-center justify-center"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onSliceChange(Math.max(0, currentSlice - 1))}
            title="Previous Image (Left / Up)"
            className="w-7 h-8 rounded-md text-slate-300 hover:text-[#00D9F5] flex items-center justify-center"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onSliceChange(Math.min(safeMax, currentSlice + 1))}
            title="Next Image (Right / Down)"
            className="w-7 h-8 rounded-md text-slate-300 hover:text-[#00D9F5] flex items-center justify-center"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onSliceChange(safeMax)}
            title="Last Image (End)"
            className="w-7 h-8 rounded-md text-slate-300 hover:text-[#00D9F5] flex items-center justify-center"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>

        {/* Cyan Slice Scrubber Slider */}
        <div className="flex-1 min-w-[140px] flex items-center gap-3">
          <input
            type="range"
            min={0}
            max={safeMax}
            value={Math.min(safeMax, currentSlice)}
            onChange={(e) => onSliceChange(Number(e.target.value))}
            className="w-full accent-[#00D9F5] cursor-pointer h-1.5 rounded-full"
          />
        </div>

        {/* Frame Counter (Click to Jump to Slice) + Cine Mode + FPS + Layout + Fullscreen */}
        <div className="flex items-center gap-2 text-xs">
          {editingSlice ? (
            <form onSubmit={handleJumpSubmit} className="flex items-center">
              <input
                type="number"
                autoFocus
                min={1}
                max={totalSlices}
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                onBlur={() => setEditingSlice(false)}
                className="w-20 h-8 px-2 rounded-lg bg-[#061E30] border border-[#00D9F5] text-white font-mono text-center text-xs outline-none"
              />
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setJumpInput(String(currentSlice + 1));
                setEditingSlice(true);
              }}
              title="Click to jump directly to a slice number (J)"
              className="h-8 px-3 rounded-lg bg-[#061E30] border border-[#00D9F5]/30 font-mono text-white tabular-nums hover:border-[#00D9F5]"
            >
              {currentSlice + 1} / {totalSlices}
            </button>
          )}

          {/* Cine Mode Selector */}
          <select
            value={cineMode}
            onChange={(e) => onChangeCineMode(e.target.value as CineMode)}
            title="Cine Loop Mode"
            className="h-8 px-2 rounded-lg bg-[#061E30] border border-[#00D9F5]/30 text-slate-200 text-xs outline-none cursor-pointer"
          >
            <option value="loop">Cine: Loop</option>
            <option value="sweep">Cine: Sweep</option>
            <option value="reverse">Cine: Reverse</option>
          </select>

          {/* FPS Selector */}
          <select
            value={cineFps}
            onChange={(e) => onChangeCineFps(Number(e.target.value))}
            title="Playback Frame Rate"
            className="h-8 px-2 rounded-lg bg-[#061E30] border border-[#00D9F5]/30 font-mono text-slate-200 text-xs outline-none cursor-pointer"
          >
            {[2, 5, 10, 15, 24, 30].map((fps) => (
              <option key={fps} value={fps}>
                {fps} fps
              </option>
            ))}
          </select>

          {/* Quick Projection Switcher */}
          <div className="hidden md:flex items-center h-8 px-1.5 rounded-lg bg-[#061E30] border border-white/10 gap-1">
            <Layers className="w-3.5 h-3.5 text-[#00D9F5]" />
            <select
              value={projection}
              onChange={(e) => onChangeProjection(e.target.value as ProjectionMode)}
              className="bg-transparent text-slate-200 text-xs outline-none cursor-pointer"
              title="Intensity Projection Mode"
            >
              <option value="Normal" className="bg-[#031522]">Normal</option>
              <option value="MIP" className="bg-[#031522]">MIP</option>
              <option value="MinIP" className="bg-[#031522]">MinIP</option>
              <option value="AvgIP" className="bg-[#031522]">AvgIP</option>
            </select>
          </div>

          {/* Quick Layout Switcher */}
          <div className="hidden sm:flex items-center h-8 px-2 rounded-lg bg-[#061E30] border border-[#00D9F5]/30 gap-1.5">
            <Columns2 className="w-3.5 h-3.5 text-[#00D9F5]" />
            <select
              value={layout}
              onChange={(e) => onChangeLayout(e.target.value as LayoutMode)}
              className="bg-transparent text-white text-xs font-mono outline-none cursor-pointer"
              title="Viewport Grid Layout"
            >
              <option value="1x1" className="bg-[#031522]">1 × 1</option>
              <option value="1x2" className="bg-[#031522]">1 × 2</option>
              <option value="2x1" className="bg-[#031522]">2 × 1</option>
              <option value="2x2" className="bg-[#031522]">2 × 2</option>
              <option value="2x3" className="bg-[#031522]">2 × 3</option>
              <option value="3x3" className="bg-[#031522]">3 × 3</option>
              <option value="mpr3" className="bg-[#031522]">MPR 3-Plane</option>
              <option value="mpr3d" className="bg-[#031522]">MPR + 3D Pro</option>
            </select>
          </div>

          <button
            type="button"
            onClick={onToggleFullscreen}
            title="Full Screen Diagnostic Mode"
            className="h-8 w-8 rounded-lg bg-[#061E30] border border-white/15 text-slate-200 hover:border-[#00D9F5] hover:text-[#00D9F5] flex items-center justify-center"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom Status Strip matching Poster */}
      <div className="px-3 py-1 bg-[#020E17] border-t border-white/5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-2 h-2 rounded-full shrink-0 ${calibrated ? 'bg-emerald-400' : 'bg-amber-400'}`} />
          <span className="text-slate-200 font-medium">
            {loadingProgress !== null && loadingProgress < 100
              ? `Progressive Loading (${loadingProgress}%)`
              : 'Study Loaded'}
          </span>
          <span className="text-slate-600">|</span>
          <span className="truncate font-mono text-slate-300">
            {studyTitle} ({patientCode})
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
              calibrated
                ? 'border-emerald-500/40 text-emerald-300 bg-emerald-500/10'
                : 'border-amber-500/40 text-amber-300 bg-amber-500/10'
            }`}
          >
            {calibrated ? 'Calibrated Geometry' : 'Uncalibrated Dataset'}
          </span>
          <span className="text-slate-300 font-semibold">Bongo IQ Viewer Pro</span>
          <span className="text-slate-600 hidden sm:inline">|</span>
          <span className="hidden sm:inline text-slate-400">Diagnostic Review Aid</span>
        </div>
      </div>
    </footer>
  );
}
