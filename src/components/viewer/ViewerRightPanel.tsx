// src/components/viewer/ViewerRightPanel.tsx
import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  History,
  Info,
  Lock,
  Paintbrush,
  Redo2,
  Ruler,
  Send,
  Shapes,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Unlock,
} from 'lucide-react';
import {
  computeHistogram,
  type ColorMapId,
  type ImageDisplaySettings,
  type LutMode,
  type PlaneType,
  type ShutterShape,
  type Volume3D,
} from '../../lib/dicomEngine';
import type { LocalMeasurement } from '../DicomViewportCanvas';
import { getToolIcon } from './toolIcons';
import type { KeyImageRecord } from './types';

export type RightAccordionSection =
  | 'measurements'
  | 'annotations'
  | 'segmentation'
  | 'histograms'
  | 'dicom_info'
  | 'prior_compare'
  | 'ai_beta';

interface ViewerRightPanelProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  widthPx: number;
  onResizeWidth: (next: number) => void;
  openSections: RightAccordionSection[];
  onToggleSection: (sec: RightAccordionSection) => void;
  volume: Volume3D;
  activePlane: PlaneType;
  sliceIndex: number;
  sliceValues: Int16Array;
  // Measurements & Annotations
  activeToolId?: string;
  measurements: LocalMeasurement[];
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSelectTool: (toolId: string) => void;
  onUpdateMeasurement: (id: string, patch: Partial<LocalMeasurement>) => void;
  onDeleteMeasurement: (id: string) => void;
  onJumpToMeasurement: (m: LocalMeasurement) => void;
  onSendSelectedToReport: (lines: string[]) => void;
  canSendToReport: boolean;
  // Key Images
  keyImages: KeyImageRecord[];
  onFlagKeyImage: () => void;
  onJumpToKeyImage: (k: KeyImageRecord) => void;
  onRemoveKeyImage: (id: string) => void;
  // Image Display / Oblique / Fusion
  imageSettings: ImageDisplaySettings;
  onChangeImageSettings: (patch: Partial<ImageDisplaySettings>) => void;
  obliquePitch: number;
  obliqueRoll: number;
  onChangeOblique: (pitch: number, roll: number) => void;
  showReferenceRuler: boolean;
  onToggleReferenceRuler: () => void;
  // Segmentation
  segBrushRadius: number;
  onChangeSegBrushRadius: (r: number) => void;
  segOpacity: number;
  onChangeSegOpacity: (o: number) => void;
  segColor: string;
  onChangeSegColor: (c: string) => void;
  segThreshMin: number;
  segThreshMax: number;
  onChangeSegThresh: (min: number, max: number) => void;
  segGrowTolerance: number;
  onChangeSegGrowTolerance: (t: number) => void;
  segStats: { voxelCount: number; volumeMm3: number; volumeCm3: number; mean: number; stdDev: number; min: number; max: number };
  onApplyThresholdSeg: (sliceOnly: boolean) => void;
  onInterpolateSeg: () => void;
  onClearSeg: () => void;
  onExportSegJson: () => void;
  // Comparison / Fusion
  hasPriorVolume: boolean;
  syncComparison: boolean;
  onToggleSyncComparison: () => void;
  fusionOpacity: number;
  onChangeFusionOpacity: (v: number) => void;
  fusionOffset: { x: number; y: number };
  onChangeFusionOffset: (next: { x: number; y: number }) => void;
  priorMeasurements: { id: number; toolType: string; valueDisplay: string; plane: string }[];
  // Metadata
  patientInfo: { name: string; id: string; ageSex: string; accession: string; studyDate: string; studyDesc: string };
  seriesMeta?: { seriesDescription: string; trMs?: number | null; teMs?: number | null; kvp?: number | null };
  validationNotes: string;
  onOpenMetadataModal: () => void;
  onOpenRegistryModal: () => void;
}

const ANNOTATION_TOOLS = new Set(['text', 'arrow', 'marker', 'draw', 'landmark', 'contour']);

export function ViewerRightPanel({
  collapsed,
  onToggleCollapse,
  widthPx,
  onResizeWidth,
  openSections,
  onToggleSection,
  volume,
  sliceValues,
  activeToolId = '',
  measurements,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSelectTool,
  onUpdateMeasurement,
  onDeleteMeasurement,
  onJumpToMeasurement,
  onSendSelectedToReport,
  canSendToReport,
  keyImages,
  onFlagKeyImage,
  onJumpToKeyImage,
  onRemoveKeyImage,
  imageSettings,
  onChangeImageSettings,
  obliquePitch,
  obliqueRoll,
  onChangeOblique,
  showReferenceRuler,
  onToggleReferenceRuler,
  segBrushRadius,
  onChangeSegBrushRadius,
  segOpacity,
  onChangeSegOpacity,
  segColor,
  onChangeSegColor,
  segThreshMin,
  segThreshMax,
  onChangeSegThresh,
  segGrowTolerance,
  onChangeSegGrowTolerance,
  segStats,
  onApplyThresholdSeg,
  onInterpolateSeg,
  onClearSeg,
  onExportSegJson,
  hasPriorVolume,
  syncComparison,
  onToggleSyncComparison,
  fusionOpacity,
  onChangeFusionOpacity,
  fusionOffset,
  onChangeFusionOffset,
  priorMeasurements,
  patientInfo,
  seriesMeta,
  validationNotes,
  onOpenMetadataModal,
  onOpenRegistryModal,
}: ViewerRightPanelProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [selectedRoiId, setSelectedRoiId] = useState<string>('slice');
  const [recistPriorMm, setRecistPriorMm] = useState<string>('24.0');
  const [recistCurrentMm, setRecistCurrentMm] = useState<string>('18.5');

  const unit = volume.isCT ? 'HU' : 'SI';

  const measureItems = useMemo(
    () => measurements.filter((m) => !ANNOTATION_TOOLS.has(m.toolType)),
    [measurements],
  );
  const annotationItems = useMemo(
    () => measurements.filter((m) => ANNOTATION_TOOLS.has(m.toolType)),
    [measurements],
  );

  // Live histogram computed strictly from real voxel samples
  const histSource = useMemo(() => {
    if (selectedRoiId !== 'slice') {
      const m = measurements.find((item) => item.id === selectedRoiId);
      if (m?.roiSamples && m.roiSamples.length > 0) {
        return m.roiSamples;
      }
    }
    // Filter out pure background air for more informative diagnostic histogram when CT
    const arr: number[] = [];
    const bgCutoff = volume.isCT ? -950 : 15;
    for (let i = 0; i < sliceValues.length; i += 2) {
      if (sliceValues[i] > bgCutoff) arr.push(sliceValues[i]);
    }
    return arr.length > 0 ? arr : sliceValues;
  }, [selectedRoiId, measurements, sliceValues, volume.isCT]);

  const histogramBins = useMemo(() => computeHistogram(histSource, 28), [histSource]);
  const maxBinCount = useMemo(
    () => Math.max(1, ...histogramBins.map((b) => b.count)),
    [histogramBins],
  );

  const histSummary = useMemo(() => {
    if (histSource.length === 0) return { min: 0, max: 0, mean: 0, stdDev: 0, count: 0 };
    let sum = 0, min = Infinity, max = -Infinity;
    for (let i = 0; i < histSource.length; i++) {
      const v = histSource[i];
      sum += v;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    const mean = sum / histSource.length;
    let vs = 0;
    for (let i = 0; i < histSource.length; i++) vs += (histSource[i] - mean) ** 2;
    return { min, max, mean, stdDev: Math.sqrt(vs / histSource.length), count: histSource.length };
  }, [histSource]);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = widthPx;
    const onMove = (mv: MouseEvent) => {
      onResizeWidth(Math.max(250, Math.min(440, startW - (mv.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  if (collapsed) {
    return (
      <div className="w-9 bg-[#061E30] border-l border-[#00D9F5]/20 flex flex-col items-center py-2 shrink-0 select-none">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand Tools & Analysis Panel"
          className="p-1.5 rounded-lg bg-[#031522] border border-[#00D9F5]/30 text-[#00D9F5] hover:bg-[#082B40]"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="mt-4 [writing-mode:vertical-rl] text-[10px] font-semibold tracking-widest text-slate-400 uppercase">
          Tools &amp; Analysis
        </div>
      </div>
    );
  }

  const isOpen = (sec: RightAccordionSection) => openSections.includes(sec);

  const selectedMeasureLines = [
    ...measurements
      .filter((m) => m.selectedForReport !== false)
      .slice(0, 15)
      .map((m) => `${m.plane} Im#${m.sliceIndex + 1} [${m.toolType.toUpperCase()}]: ${m.valueDisplay}${m.label ? ` (${m.label})` : ''}`),
    ...keyImages.map((k) => `Key Image: ${k.plane} Im#${k.sliceIndex + 1} — ${k.caption}`),
  ];

  const recistChangePct =
    parseFloat(recistPriorMm) > 0 && Number.isFinite(parseFloat(recistCurrentMm))
      ? ((parseFloat(recistCurrentMm) - parseFloat(recistPriorMm)) / parseFloat(recistPriorMm)) * 100
      : null;

  return (
    <aside
      style={{ width: widthPx }}
      className="relative bg-[#061E30] border-l border-[#00D9F5]/25 flex flex-col shrink-0 min-h-0 select-none"
    >
      {/* Drag Resize Handle */}
      <div
        onMouseDown={startResize}
        title="Drag to resize Analysis panel"
        className="absolute top-0 left-0 w-1 h-full cursor-col-resize hover:bg-[#00D9F5]/60 transition-colors z-10"
      />

      {/* Top Panel Title Bar matching Poster */}
      <div className="px-3 py-2 bg-[#082B40] border-b border-[#00D9F5]/25 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <Activity className="w-4 h-4 text-[#00D9F5]" />
          <span>Tools &amp; Analysis</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title="Undo Last Measurement"
            className="p-1 rounded bg-[#031522] border border-white/10 text-slate-300 hover:text-white disabled:opacity-35"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title="Redo Measurement"
            className="p-1 rounded bg-[#031522] border border-white/10 text-slate-300 hover:text-white disabled:opacity-35"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Collapse Right Panel"
            className="p-1 rounded bg-[#031522] border border-white/10 text-slate-400 hover:text-white"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Accordion Stack */}
      <div className="flex-1 overflow-y-auto p-2 space-y-2 text-xs">
        {/* 1. MEASUREMENTS */}
        <div className="rounded-xl bg-[#031522] border border-[#00D9F5]/30 overflow-hidden">
          <button
            type="button"
            onClick={() => onToggleSection('measurements')}
            className="w-full px-3 py-2 bg-[#082B40]/70 flex items-center justify-between text-xs font-semibold text-white"
          >
            <span className="flex items-center gap-2">
              <Ruler className="w-3.5 h-3.5 text-[#00D9F5]" />
              <span>Measurements ({measureItems.length})</span>
            </span>
            <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isOpen('measurements') ? 'rotate-180' : ''}`} />
          </button>

          {isOpen('measurements') && (
            <div className="p-2.5 space-y-2">
              <div className="grid grid-cols-2 gap-1">
                {[
                  { id: 'length', label: 'Length' },
                  { id: 'angle', label: 'Angle' },
                  { id: 'cobb', label: 'Cobb Angle' },
                  { id: 'bidirectional', label: 'Bidirectional' },
                  { id: 'polyline', label: 'Polyline' },
                  { id: 'perpendicular', label: 'Perpendicular' },
                  { id: 'parallel', label: 'Parallel' },
                  { id: 'rect', label: 'Rect ROI' },
                  { id: 'ellipse', label: 'Ellipse ROI' },
                  { id: 'circle', label: 'Circle ROI' },
                  { id: 'polygon', label: 'Polygon ROI' },
                  { id: 'freehand', label: 'Freehand ROI' },
                  { id: 'spline', label: 'Spline ROI' },
                  { id: 'probe', label: `Probe (${unit})` },
                  { id: 'calibrate', label: 'Calibrate px' },
                  { id: 'midline_shift', label: 'Midline Shift' },
                ].map((btn) => {
                  const isActive = activeToolId === btn.id;
                  return (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => onSelectTool(btn.id)}
                      className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium flex items-center gap-2 text-left transition-colors ${
                        isActive
                          ? 'bg-[#087CF0]/30 border-[#00D9F5] text-[#00D9F5]'
                          : 'bg-[#061E30] border-white/10 text-slate-200 hover:border-[#00D9F5]/60 hover:text-[#00D9F5]'
                      }`}
                    >
                      <span className="text-[#00D9F5] shrink-0">{getToolIcon(btn.id, 'w-3.5 h-3.5')}</span>
                      <span className="truncate">{btn.label}</span>
                    </button>
                  );
                })}
              </div>

              {measureItems.length === 0 ? (
                <div className="text-[11px] text-slate-500 text-center py-2">
                  Draw any calibrated measurement on canvas to inspect &amp; save.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                  {measureItems.map((m) => (
                    <div
                      key={m.id}
                      className={`p-2 rounded-lg bg-[#061E30] border text-[11px] space-y-1 ${
                        m.hidden ? 'opacity-50 border-white/5' : 'border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => onJumpToMeasurement(m)}
                          className="font-mono font-semibold text-[#FFAA00] hover:underline truncate text-left flex items-center gap-1.5 min-w-0"
                        >
                          <span className="text-[#00D9F5] shrink-0">{getToolIcon(m.toolType, 'w-3.5 h-3.5')}</span>
                          <span className="truncate">{m.valueDisplay}</span>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <input
                            type="checkbox"
                            checked={m.selectedForReport !== false}
                            onChange={(e) => onUpdateMeasurement(m.id, { selectedForReport: e.target.checked })}
                            title="Include in draft report summary"
                            className="accent-[#00D9F5]"
                          />
                          <button
                            type="button"
                            onClick={() => onUpdateMeasurement(m.id, { hidden: !m.hidden })}
                            title={m.hidden ? 'Show overlay' : 'Hide overlay'}
                            className="text-slate-400 hover:text-white"
                          >
                            {m.hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateMeasurement(m.id, { locked: !m.locked })}
                            title={m.locked ? 'Unlock' : 'Lock'}
                            className="text-slate-400 hover:text-[#FFAA00]"
                          >
                            {m.locked ? <Lock className="w-3 h-3 text-[#FFAA00]" /> : <Unlock className="w-3 h-3" />}
                          </button>
                          <button
                            type="button"
                            disabled={m.locked}
                            onClick={() => onDeleteMeasurement(m.id)}
                            title={m.locked ? 'Unlock first to delete' : 'Delete measurement'}
                            className="text-slate-400 hover:text-red-400 disabled:opacity-30"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                        <span>
                          {m.toolType.toUpperCase()} · {m.plane} Im#{m.sliceIndex + 1}
                        </span>
                        {editingId === m.id ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              onUpdateMeasurement(m.id, { label: editText });
                              setEditingId(null);
                            }}
                          >
                            <input
                              type="text"
                              autoFocus
                              value={editText}
                              onChange={(e) => setEditText(e.target.value)}
                              onBlur={() => {
                                onUpdateMeasurement(m.id, { label: editText });
                                setEditingId(null);
                              }}
                              className="w-24 px-1 py-0.5 rounded bg-[#031522] border border-[#00D9F5] text-white text-[10px] outline-none"
                            />
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(m.id);
                              setEditText(m.label || '');
                            }}
                            className="text-slate-400 hover:text-[#00D9F5] flex items-center gap-0.5"
                          >
                            <Edit3 className="w-2.5 h-2.5" />
                            <span>{m.label || 'Add label'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {canSendToReport && selectedMeasureLines.length > 0 && (
                <button
                  type="button"
                  onClick={() => onSendSelectedToReport(selectedMeasureLines)}
                  className="w-full py-1.5 px-2.5 rounded-lg bg-[#087CF0]/25 border border-[#087CF0] text-[#00D9F5] hover:bg-[#087CF0] hover:text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send Selected to Report Draft</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* 2. ANNOTATIONS & KEY IMAGES */}
        <div className="rounded-xl bg-[#031522] border border-white/15 overflow-hidden">
          <button
            type="button"
            onClick={() => onToggleSection('annotations')}
            className="w-full px-3 py-2 bg-[#082B40]/60 flex items-center justify-between text-xs font-semibold text-white"
          >
            <span className="flex items-center gap-2">
              <Type className="w-3.5 h-3.5 text-[#00D9F5]" />
              <span>Annotations &amp; Key Images ({annotationItems.length + keyImages.length})</span>
            </span>
            <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isOpen('annotations') ? 'rotate-180' : ''}`} />
          </button>

          {isOpen('annotations') && (
            <div className="p-2.5 space-y-2">
              <div className="grid grid-cols-2 gap-1">
                {[
                  { id: 'text', label: 'Text Callout' },
                  { id: 'arrow', label: 'Arrow' },
                  { id: 'marker', label: 'Point Marker' },
                  { id: 'draw', label: 'Sketch' },
                  { id: 'landmark', label: 'Landmark' },
                  { id: 'contour', label: 'Contour' },
                ].map((btn) => {
                  const isActive = activeToolId === btn.id;
                  return (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => onSelectTool(btn.id)}
                      className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium flex items-center gap-2 text-left transition-colors ${
                        isActive
                          ? 'bg-[#087CF0]/30 border-[#00D9F5] text-[#00D9F5]'
                          : 'bg-[#061E30] border-white/10 text-slate-200 hover:border-[#00D9F5]/60 hover:text-[#00D9F5]'
                      }`}
                    >
                      <span className="text-[#00D9F5] shrink-0">{getToolIcon(btn.id, 'w-3.5 h-3.5')}</span>
                      <span className="truncate">{btn.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={onFlagKeyImage}
                  className="flex-1 py-1.5 px-2 rounded-lg bg-[#FFAA00]/15 border border-[#FFAA00]/50 text-[#FFAA00] hover:bg-[#FFAA00]/25 text-[11px] font-semibold flex items-center justify-center gap-1.5"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>Flag Key Image (K)</span>
                </button>
              </div>

              {keyImages.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Key Images</div>
                  {keyImages.map((k) => (
                    <div
                      key={k.id}
                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-[#061E30] border border-[#FFAA00]/30 text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() => onJumpToKeyImage(k)}
                        className="text-left text-slate-200 hover:text-[#FFAA00] truncate flex items-center gap-1.5 min-w-0"
                      >
                        <Bookmark className="w-3 h-3 text-[#FFAA00] shrink-0" />
                        <span className="truncate">{k.plane} Im#{k.sliceIndex + 1} · {k.caption}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveKeyImage(k.id)}
                        className="text-slate-500 hover:text-red-400 shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {annotationItems.length > 0 && (
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Canvas Annotations</div>
                  {annotationItems.map((a) => (
                    <div
                      key={a.id}
                      className="p-2 rounded bg-[#061E30] border border-white/10 text-[11px] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => onJumpToMeasurement(a)}
                          className="text-white font-medium truncate text-left hover:text-[#00D9F5] flex items-center gap-1.5 min-w-0"
                        >
                          <span className="text-[#00D9F5] shrink-0">{getToolIcon(a.toolType, 'w-3.5 h-3.5')}</span>
                          <span className="truncate">{a.label || a.valueDisplay}</span>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          {['#00D9F5', '#FFAA00', '#F43F5E', '#34D399'].map((col) => (
                            <button
                              key={col}
                              type="button"
                              onClick={() => onUpdateMeasurement(a.id, { color: col })}
                              style={{ backgroundColor: col }}
                              className={`w-2.5 h-2.5 rounded-full ${a.color === col ? 'ring-1 ring-white' : 'opacity-60'}`}
                              title="Change annotation color"
                            />
                          ))}
                          <button
                            type="button"
                            onClick={() => onUpdateMeasurement(a.id, { hidden: !a.hidden })}
                            className="text-slate-400 hover:text-white ml-1"
                          >
                            {a.hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                          </button>
                          <button
                            type="button"
                            disabled={a.locked}
                            onClick={() => onDeleteMeasurement(a.id)}
                            className="text-slate-400 hover:text-red-400 disabled:opacity-30"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span>{a.toolType} · {a.plane} #{a.sliceIndex + 1}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = window.prompt('Edit annotation text:', a.label || a.valueDisplay);
                            if (next !== null && next.trim()) {
                              onUpdateMeasurement(a.id, { label: next.trim(), valueDisplay: next.trim() });
                            }
                          }}
                          className="text-[#00D9F5] hover:underline"
                        >
                          Edit Text
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 3. SEGMENTATION STUDIO */}
        <div className="rounded-xl bg-[#031522] border border-white/15 overflow-hidden">
          <button
            type="button"
            onClick={() => onToggleSection('segmentation')}
            className="w-full px-3 py-2 bg-[#082B40]/60 flex items-center justify-between text-xs font-semibold text-white"
          >
            <span className="flex items-center gap-2">
              <Shapes className="w-3.5 h-3.5 text-[#FFAA00]" />
              <span>Segmentation ({segStats.volumeCm3.toFixed(2)} cm³)</span>
            </span>
            <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isOpen('segmentation') ? 'rotate-180' : ''}`} />
          </button>

          {isOpen('segmentation') && (
            <div className="p-2.5 space-y-2.5 text-[11px]">
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() => onSelectTool('seg_brush')}
                  className={`py-1.5 px-2 rounded border flex items-center justify-center gap-1.5 ${
                    activeToolId === 'seg_brush'
                      ? 'bg-[#087CF0]/30 border-[#00D9F5] text-[#00D9F5]'
                      : 'bg-[#061E30] border-white/10 text-slate-200 hover:border-[#00D9F5]'
                  }`}
                >
                  <Paintbrush className="w-3.5 h-3.5 text-[#00D9F5]" /> Brush
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTool('seg_eraser')}
                  className={`py-1.5 px-2 rounded border flex items-center justify-center gap-1.5 ${
                    activeToolId === 'seg_eraser'
                      ? 'bg-[#087CF0]/30 border-[#FFAA00] text-[#FFAA00]'
                      : 'bg-[#061E30] border-white/10 text-slate-200 hover:border-[#FFAA00]'
                  }`}
                >
                  <span className="text-[#FFAA00]">{getToolIcon('seg_eraser', 'w-3.5 h-3.5')}</span> Eraser
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTool('seg_grow')}
                  className={`py-1.5 px-2 rounded border flex items-center justify-center gap-1.5 ${
                    activeToolId === 'seg_grow'
                      ? 'bg-[#087CF0]/30 border-[#00D9F5] text-[#00D9F5]'
                      : 'bg-[#061E30] border-white/10 text-slate-200 hover:border-[#00D9F5]'
                  }`}
                >
                  <span className="text-[#00D9F5]">{getToolIcon('seg_grow', 'w-3.5 h-3.5')}</span> Seed Grow
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-0.5 text-slate-300">
                  <span>Brush Radius ({segBrushRadius}px)</span>
                  <input
                    type="range"
                    min={1}
                    max={14}
                    value={segBrushRadius}
                    onChange={(e) => onChangeSegBrushRadius(Number(e.target.value))}
                    className="w-full accent-[#00D9F5]"
                  />
                </label>
                <label className="space-y-0.5 text-slate-300">
                  <span>Mask Opacity ({Math.round(segOpacity * 100)}%)</span>
                  <input
                    type="range"
                    min={0.1}
                    max={0.9}
                    step={0.05}
                    value={segOpacity}
                    onChange={(e) => onChangeSegOpacity(Number(e.target.value))}
                    className="w-full accent-[#FFAA00]"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Label Color:</span>
                <div className="flex items-center gap-1.5">
                  {['#00D9F5', '#FFAA00', '#EC4899', '#22C55E'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => onChangeSegColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-4 h-4 rounded-full ${segColor === c ? 'ring-2 ring-white' : 'opacity-65'}`}
                    />
                  ))}
                </div>
              </div>

              {/* Threshold Segmentation */}
              <div className="p-2 rounded-lg bg-[#061E30] border border-white/10 space-y-1.5">
                <div className="font-semibold text-slate-200 flex justify-between">
                  <span>Intensity Threshold ({unit})</span>
                  <span className="font-mono text-[#00D9F5]">{segThreshMin} .. {segThreshMax}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    value={segThreshMin}
                    onChange={(e) => onChangeSegThresh(Number(e.target.value), segThreshMax)}
                    className="px-2 py-1 rounded bg-[#031522] border border-white/10 font-mono text-white"
                  />
                  <input
                    type="number"
                    value={segThreshMax}
                    onChange={(e) => onChangeSegThresh(segThreshMin, Number(e.target.value))}
                    className="px-2 py-1 rounded bg-[#031522] border border-white/10 font-mono text-white"
                  />
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => onApplyThresholdSeg(true)}
                    className="flex-1 py-1 rounded bg-[#087CF0]/30 border border-[#087CF0] text-white hover:bg-[#087CF0] flex items-center justify-center gap-1"
                  >
                    <span className="text-[#00D9F5]">{getToolIcon('seg_threshold', 'w-3 h-3')}</span>
                    <span>Apply Slice</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyThresholdSeg(false)}
                    className="flex-1 py-1 rounded bg-[#031522] border border-[#00D9F5]/40 text-[#00D9F5] hover:bg-[#082B40] flex items-center justify-center gap-1"
                  >
                    <span>{getToolIcon('vr_3d', 'w-3 h-3')}</span>
                    <span>Apply 3D Vol</span>
                  </button>
                </div>
              </div>

              <label className="flex items-center justify-between gap-2 text-slate-300">
                <span>Region Grow Tol (±{segGrowTolerance} {unit})</span>
                <input
                  type="range"
                  min={5}
                  max={250}
                  step={5}
                  value={segGrowTolerance}
                  onChange={(e) => onChangeSegGrowTolerance(Number(e.target.value))}
                  className="w-24 accent-[#00D9F5]"
                />
              </label>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={onInterpolateSeg}
                  className="py-1.5 px-2 rounded bg-[#061E30] border border-white/15 text-slate-200 hover:border-[#00D9F5] flex items-center justify-center gap-1.5"
                >
                  <span className="text-[#00D9F5]">{getToolIcon('seg_interpolate', 'w-3.5 h-3.5')}</span>
                  <span>Interpolate Z</span>
                </button>
                <button
                  type="button"
                  onClick={onClearSeg}
                  className="py-1.5 px-2 rounded bg-[#061E30] border border-red-500/30 text-red-300 hover:bg-red-500/10 flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Mask</span>
                </button>
              </div>

              {/* Calibrated Mask Stats */}
              <div className="p-2 rounded-lg bg-[#061E30] border border-white/10 font-mono text-[10px] space-y-0.5 text-slate-300">
                <div className="flex justify-between">
                  <span>Voxels: {segStats.voxelCount}</span>
                  <span className="text-[#FFAA00] font-bold">{segStats.volumeCm3.toFixed(2)} cm³</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Mean: {segStats.mean.toFixed(1)} ± {segStats.stdDev.toFixed(1)} {unit}</span>
                  <span>[{segStats.min}..{segStats.max}]</span>
                </div>
              </div>

              <button
                type="button"
                onClick={onExportSegJson}
                className="w-full py-1.5 rounded bg-[#031522] border border-[#00D9F5]/40 text-[#00D9F5] hover:bg-[#082B40] font-semibold flex items-center justify-center gap-1.5"
              >
                {getToolIcon('seg_export', 'w-3.5 h-3.5')}
                <span>Export SEG-JSON / Labelmap</span>
              </button>
            </div>
          )}
        </div>

        {/* 4. HISTOGRAMS & ROI STATS */}
        <div className="rounded-xl bg-[#031522] border border-white/15 overflow-hidden">
          <button
            type="button"
            onClick={() => onToggleSection('histograms')}
            className="w-full px-3 py-2 bg-[#082B40]/60 flex items-center justify-between text-xs font-semibold text-white"
          >
            <span className="flex items-center gap-2">
              <BarChart3 className="w-3.5 h-3.5 text-[#00D9F5]" />
              <span>Histograms &amp; ROI Statistics</span>
            </span>
            <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isOpen('histograms') ? 'rotate-180' : ''}`} />
          </button>

          {isOpen('histograms') && (
            <div className="p-2.5 space-y-2 text-[11px]">
              <select
                value={selectedRoiId}
                onChange={(e) => setSelectedRoiId(e.target.value)}
                className="w-full px-2 py-1 rounded bg-[#061E30] border border-white/15 text-slate-200 text-[11px] outline-none"
              >
                <option value="slice">Active 2D Slice (Non-Air Voxels)</option>
                {measurements
                  .filter((m) => m.roiSamples && m.roiSamples.length > 0)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      ROI: {m.toolType.toUpperCase()} ({m.plane} #{m.sliceIndex + 1})
                    </option>
                  ))}
              </select>

              {/* Real SVG Histogram Chart */}
              <div className="h-24 bg-[#061E30] border border-white/10 rounded-lg p-1.5 flex items-end gap-0.5">
                {histogramBins.map((bin, idx) => {
                  const pct = Math.max(4, Math.round((bin.count / maxBinCount) * 100));
                  return (
                    <div
                      key={idx}
                      title={`${bin.binStart}..${bin.binEnd} ${unit}: ${bin.count} voxels`}
                      style={{ height: `${pct}%` }}
                      className="flex-1 bg-gradient-to-t from-[#087CF0] to-[#00D9F5] rounded-t-[2px] opacity-85 hover:opacity-100"
                    />
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
                <div className="p-1.5 rounded bg-[#061E30] text-slate-300">Min: {histSummary.min} {unit}</div>
                <div className="p-1.5 rounded bg-[#061E30] text-slate-300">Max: {histSummary.max} {unit}</div>
                <div className="p-1.5 rounded bg-[#061E30] text-[#00D9F5]">Mean: {histSummary.mean.toFixed(1)} {unit}</div>
                <div className="p-1.5 rounded bg-[#061E30] text-[#FFAA00]">SD: ±{histSummary.stdDev.toFixed(1)}</div>
              </div>
              <div className="text-[10px] font-mono text-slate-400">
                Sampled Voxels: {histSummary.count.toLocaleString()}
              </div>
            </div>
          )}
        </div>

        {/* 5. IMAGE INFO, PROCESSING & OBLIQUE CONTROLS */}
        <div className="rounded-xl bg-[#031522] border border-white/15 overflow-hidden">
          <button
            type="button"
            onClick={() => onToggleSection('dicom_info')}
            className="w-full px-3 py-2 bg-[#082B40]/60 flex items-center justify-between text-xs font-semibold text-white"
          >
            <span className="flex items-center gap-2">
              <Info className="w-3.5 h-3.5 text-[#00D9F5]" />
              <span>Image Info (DICOM) &amp; Processing</span>
            </span>
            <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isOpen('dicom_info') ? 'rotate-180' : ''}`} />
          </button>

          {isOpen('dicom_info') && (
            <div className="p-2.5 space-y-2.5 text-[11px]">
              {/* LUT / Color Map / Gamma / Contrast */}
              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-0.5 text-slate-300">
                  <span>Color Map</span>
                  <select
                    value={imageSettings.colorMap}
                    onChange={(e) => onChangeImageSettings({ colorMap: e.target.value as ColorMapId })}
                    className="w-full px-1.5 py-1 rounded bg-[#061E30] border border-white/15 text-white"
                  >
                    <option value="grayscale">Grayscale</option>
                    <option value="hot_iron">Hot Iron</option>
                    <option value="pet_rainbow">PET Rainbow</option>
                    <option value="viridis">Viridis</option>
                    <option value="bone">Bone Tint</option>
                  </select>
                </label>
                <label className="space-y-0.5 text-slate-300">
                  <span>DICOM LUT</span>
                  <select
                    value={imageSettings.lutMode}
                    onChange={(e) => onChangeImageSettings({ lutMode: e.target.value as LutMode })}
                    className="w-full px-1.5 py-1 rounded bg-[#061E30] border border-white/15 text-white"
                  >
                    <option value="voi_linear">VOI Linear</option>
                    <option value="voi_sigmoid">VOI Sigmoid</option>
                    <option value="presentation">Presentation LUT</option>
                  </select>
                </label>
              </div>

              <div className="space-y-1.5">
                <label className="flex items-center justify-between gap-2 text-slate-300">
                  <span>Gamma ({imageSettings.gamma.toFixed(2)})</span>
                  <input
                    type="range"
                    min={0.4}
                    max={2.4}
                    step={0.05}
                    value={imageSettings.gamma}
                    onChange={(e) => onChangeImageSettings({ gamma: Number(e.target.value) })}
                    className="w-28 accent-[#00D9F5]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-slate-300">
                  <span>Contrast ({imageSettings.contrast.toFixed(2)}×)</span>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    value={imageSettings.contrast}
                    onChange={(e) => onChangeImageSettings({ contrast: Number(e.target.value) })}
                    className="w-28 accent-[#00D9F5]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-slate-300">
                  <span>Brightness ({imageSettings.brightness})</span>
                  <input
                    type="range"
                    min={-80}
                    max={80}
                    step={2}
                    value={imageSettings.brightness}
                    onChange={(e) => onChangeImageSettings({ brightness: Number(e.target.value) })}
                    className="w-28 accent-[#00D9F5]"
                  />
                </label>
              </div>

              {/* Filter & Shutter Toggles with Icons */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeImageSettings({ edgeEnhance: !imageSettings.edgeEnhance })}
                  className={`py-1.5 px-2 rounded border text-[10px] font-semibold flex items-center justify-center gap-1.5 ${
                    imageSettings.edgeEnhance ? 'bg-[#087CF0]/30 border-[#00D9F5] text-[#00D9F5]' : 'bg-[#061E30] border-white/10 text-slate-300'
                  }`}
                >
                  {getToolIcon('edge_enhance', 'w-3.5 h-3.5 text-[#00D9F5]')}
                  <span>Edge Sharpen</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeImageSettings({ noiseReduce: !imageSettings.noiseReduce })}
                  className={`py-1.5 px-2 rounded border text-[10px] font-semibold flex items-center justify-center gap-1.5 ${
                    imageSettings.noiseReduce ? 'bg-[#087CF0]/30 border-[#00D9F5] text-[#00D9F5]' : 'bg-[#061E30] border-white/10 text-slate-300'
                  }`}
                >
                  {getToolIcon('noise_reduce', 'w-3.5 h-3.5 text-[#00D9F5]')}
                  <span>Noise Smooth</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleReferenceRuler}
                  className={`py-1.5 px-2 rounded border text-[10px] font-semibold flex items-center justify-center gap-1.5 ${
                    showReferenceRuler ? 'bg-[#FFAA00]/20 border-[#FFAA00] text-[#FFAA00]' : 'bg-[#061E30] border-white/10 text-slate-300'
                  }`}
                >
                  {getToolIcon('ruler_ref', 'w-3.5 h-3.5 text-[#FFAA00]')}
                  <span>50mm Ruler</span>
                </button>
                <select
                  value={imageSettings.shutter}
                  onChange={(e) => onChangeImageSettings({ shutter: e.target.value as ShutterShape })}
                  className="px-1.5 py-1 rounded bg-[#061E30] border border-white/10 text-[10px] text-slate-200"
                >
                  <option value="none">Shutter: Off</option>
                  <option value="circle">Shutter: Circle</option>
                  <option value="rect">Shutter: Rect</option>
                </select>
              </div>

              {/* Double-Oblique MPR Tilts */}
              <div className="p-2 rounded-lg bg-[#061E30] border border-white/10 space-y-1">
                <div className="flex items-center justify-between text-[10px] font-semibold text-[#00D9F5]">
                  <span className="flex items-center gap-1">
                    {getToolIcon('oblique_mpr', 'w-3 h-3')}
                    <span>Double-Oblique MPR Angles</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onChangeOblique(0, 0)}
                    className="text-slate-400 hover:text-white flex items-center gap-1"
                  >
                    {getToolIcon('reset_view', 'w-3 h-3')}
                    <span>Reset 0°</span>
                  </button>
                </div>
                <label className="flex items-center justify-between gap-2 text-[10px] text-slate-300">
                  <span>Pitch ({obliquePitch}°)</span>
                  <input
                    type="range"
                    min={-45}
                    max={45}
                    value={obliquePitch}
                    onChange={(e) => onChangeOblique(Number(e.target.value), obliqueRoll)}
                    className="w-28 accent-[#FFAA00]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-[10px] text-slate-300">
                  <span>Roll ({obliqueRoll}°)</span>
                  <input
                    type="range"
                    min={-45}
                    max={45}
                    value={obliqueRoll}
                    onChange={(e) => onChangeOblique(obliquePitch, Number(e.target.value))}
                    className="w-28 accent-[#FFAA00]"
                  />
                </label>
              </div>

              {/* Raw DICOM Geometry Tags */}
              <div className="p-2 rounded-lg bg-[#061E30] border border-white/10 font-mono text-[10px] text-slate-300 space-y-0.5">
                <div className="text-white font-semibold truncate">{patientInfo.name} · {patientInfo.accession}</div>
                <div>Matrix: {volume.width}×{volume.height}×{volume.depth}</div>
                <div>Spacing: {volume.pixelSpacingX.toFixed(2)}×{volume.pixelSpacingY.toFixed(2)} mm · Thk: {volume.sliceThickness.toFixed(1)} mm</div>
                {seriesMeta?.trMs && <div>TR: {seriesMeta.trMs} ms · TE: {seriesMeta.teMs ?? '—'} ms</div>}
                {seriesMeta?.kvp && <div>kVp: {seriesMeta.kvp} · Unit: Hounsfield (HU)</div>}
                <div className="text-slate-400 truncate">{validationNotes}</div>
              </div>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={onOpenMetadataModal}
                  className="flex-1 py-1.5 rounded bg-[#061E30] border border-[#00D9F5]/40 text-[#00D9F5] font-semibold flex items-center justify-center gap-1"
                >
                  <FileText className="w-3 h-3" /> DICOM Tags
                </button>
                <button
                  type="button"
                  onClick={onOpenRegistryModal}
                  className="flex-1 py-1.5 rounded bg-[#061E30] border border-[#FFAA00]/40 text-[#FFAA00] font-semibold flex items-center justify-center gap-1"
                >
                  {getToolIcon('sr_3d', 'w-3 h-3')} Tool Audit
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 6. PRIOR MEASUREMENTS, COMPARISON & FUSION */}
        <div className="rounded-xl bg-[#031522] border border-white/15 overflow-hidden">
          <button
            type="button"
            onClick={() => onToggleSection('prior_compare')}
            className="w-full px-3 py-2 bg-[#082B40]/60 flex items-center justify-between text-xs font-semibold text-white"
          >
            <span className="flex items-center gap-2">
              <History className="w-3.5 h-3.5 text-[#FFAA00]" />
              <span>Prior Study &amp; Fusion Compare</span>
            </span>
            <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isOpen('prior_compare') ? 'rotate-180' : ''}`} />
          </button>

          {isOpen('prior_compare') && (
            <div className="p-2.5 space-y-2 text-[11px]">
              <button
                type="button"
                onClick={onToggleSyncComparison}
                className={`w-full py-1.5 px-2 rounded-lg border font-semibold flex items-center justify-center gap-1.5 ${
                  syncComparison
                    ? 'bg-[#087CF0]/30 border-[#00D9F5] text-[#00D9F5]'
                    : 'bg-[#061E30] border-white/10 text-slate-300'
                }`}
              >
                {getToolIcon('compare_sync', 'w-3.5 h-3.5')}
                <span>{syncComparison ? 'Sync Slice/Window/Zoom: ON' : 'Sync Slice/Window/Zoom: OFF'}</span>
              </button>

              {hasPriorVolume ? (
                <div className="p-2 rounded-lg bg-[#061E30] border border-white/10 space-y-1.5">
                  <label className="flex items-center justify-between gap-2 text-slate-300">
                    <span>Overlay Fusion ({Math.round(fusionOpacity * 100)}%)</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={fusionOpacity}
                      onChange={(e) => onChangeFusionOpacity(Number(e.target.value))}
                      className="w-24 accent-[#FFAA00]"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                    <label className="text-slate-400">
                      Rigid X ({fusionOffset.x}px)
                      <input
                        type="range"
                        min={-30}
                        max={30}
                        value={fusionOffset.x}
                        onChange={(e) => onChangeFusionOffset({ ...fusionOffset, x: Number(e.target.value) })}
                        className="w-full accent-[#00D9F5]"
                      />
                    </label>
                    <label className="text-slate-400">
                      Rigid Y ({fusionOffset.y}px)
                      <input
                        type="range"
                        min={-30}
                        max={30}
                        value={fusionOffset.y}
                        onChange={(e) => onChangeFusionOffset({ ...fusionOffset, y: Number(e.target.value) })}
                        className="w-full accent-[#00D9F5]"
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <div className="text-slate-500 text-[10px]">
                  Select a Prior Study from the left Study panel to enable overlay fusion &amp; side-by-side comparison.
                </div>
              )}

              {/* RECIST 1.1 % Change Calculator */}
              <div className="p-2 rounded-lg bg-[#061E30] border border-white/10 space-y-1">
                <div className="font-semibold text-[#FFAA00] text-[10px]">RECIST 1.1 Target Lesion Δ%</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    step="0.1"
                    value={recistPriorMm}
                    onChange={(e) => setRecistPriorMm(e.target.value)}
                    placeholder="Prior mm"
                    className="px-2 py-1 rounded bg-[#031522] border border-white/10 font-mono text-white"
                  />
                  <input
                    type="number"
                    step="0.1"
                    value={recistCurrentMm}
                    onChange={(e) => setRecistCurrentMm(e.target.value)}
                    placeholder="Current mm"
                    className="px-2 py-1 rounded bg-[#031522] border border-white/10 font-mono text-white"
                  />
                </div>
                {recistChangePct !== null && (
                  <div className="font-mono text-[10px] text-slate-200">
                    Change: <span className={recistChangePct <= -30 ? 'text-emerald-400 font-bold' : recistChangePct >= 20 ? 'text-red-400 font-bold' : 'text-[#00D9F5]'}>{recistChangePct >= 0 ? '+' : ''}{recistChangePct.toFixed(1)}%</span>
                  </div>
                )}
              </div>

              {priorMeasurements.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Saved Prior Measurements</div>
                  {priorMeasurements.slice(0, 5).map((pm) => (
                    <div key={pm.id} className="px-2 py-1 rounded bg-[#061E30] font-mono text-[10px] text-slate-300 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 truncate">
                        <span className="text-[#00D9F5] shrink-0">{getToolIcon(pm.toolType, 'w-3 h-3')}</span>
                        <span className="truncate">{pm.toolType} ({pm.plane})</span>
                      </span>
                      <span className="text-[#FFAA00] shrink-0">{pm.valueDisplay}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 7. AI ASSISTANT (BETA) — STRICTLY DISABLED BY DEFAULT */}
        <div className="rounded-xl bg-[#031522] border border-[#FFAA00]/25 overflow-hidden">
          <button
            type="button"
            onClick={() => onToggleSection('ai_beta')}
            className="w-full px-3 py-2 bg-[#082B40]/60 flex items-center justify-between text-xs font-semibold text-white"
          >
            <span className="flex items-center gap-2">
              <Cpu className="w-3.5 h-3.5 text-[#FFAA00]" />
              <span>AI Assistant</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#FFAA00]/20 text-[#FFAA00]">(Beta)</span>
            </span>
            <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isOpen('ai_beta') ? 'rotate-180' : ''}`} />
          </button>

          {isOpen('ai_beta') && (
            <div className="p-2.5 space-y-2 text-[11px]">
              <div className="p-2.5 rounded-lg bg-[#061E30] border border-amber-500/30 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-amber-300 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" /> Clinical Safety Gate
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 font-mono text-[9px] uppercase">
                    Disabled
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 leading-relaxed">
                  Automated lesion detection, hemorrhage triage, vessel occlusion scoring, and heatmaps are disabled.
                  This viewer never generates simulated AI probabilities, mock bounding boxes, or synthetic impressions.
                </p>
                <button
                  type="button"
                  disabled
                  title="Requires regulatory-validated DICOM AI inference endpoint"
                  className="w-full py-1.5 rounded bg-slate-800/80 border border-white/10 text-slate-500 text-[10px] font-semibold cursor-not-allowed flex items-center justify-center gap-1.5"
                >
                  <Lock className="w-3 h-3" /> Run Inference (Requires Validated Endpoint)
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
