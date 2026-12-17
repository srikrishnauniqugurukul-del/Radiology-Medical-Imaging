// src/components/viewer/ViewerLeftPanel.tsx
import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Database,
  History,
  Layers,
  User,
} from 'lucide-react';
import {
  extractSlice2D,
  getPlaneGeometry,
  renderSliceToImageData,
  type PlaneType,
  type Volume3D,
} from '../../lib/dicomEngine';
import { authFetch } from '../../lib/firebase';
import type { OrderRecord, SeriesRecord } from '../../types/bongo';

interface PriorStudyItem {
  order: OrderRecord;
  study: { id: number; studyInstanceUid: string; volumeProfile: string };
}

interface ViewerLeftPanelProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  widthPx: number;
  onResizeWidth: (next: number) => void;
  volume: Volume3D;
  patient: { fullName: string; patientCode: string; age: number; sex: string };
  order: OrderRecord;
  seriesList: SeriesRecord[];
  seriesVolumes?: Record<string, Volume3D>;
  isDemoVolume?: boolean;
  activeSeriesIdx: number;
  onSelectSeries: (idx: number, plane: PlaneType) => void;
  priorStudies: PriorStudyItem[];
  activePriorStudyId: number | null;
  onSelectPriorStudy: (prior: PriorStudyItem) => void;
  onNavigateStudy: (targetStudyId: number) => void;
  onToggle3DLayout?: () => void;
  is3DActive?: boolean;
}

function SeriesThumbCanvas({
  volume,
  plane,
}: {
  volume: Volume3D;
  plane: PlaneType;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const geom = getPlaneGeometry(volume, plane);
    const slice = extractSlice2D(volume, plane, Math.floor(geom.maxSlice / 2));
    c.width = slice.cols;
    c.height = slice.rows;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const img = renderSliceToImageData(
      ctx,
      slice.values,
      slice.cols,
      slice.rows,
      volume.defaultWW,
      volume.defaultWL,
      false,
      { photometricInterpretation: volume.photometricInterpretation },
    );
    ctx.putImageData(img, 0, 0);
  }, [volume, plane]);
  return <canvas ref={ref} className="w-full h-full object-contain" />;
}

export function ViewerLeftPanel({
  collapsed,
  onToggleCollapse,
  widthPx,
  onResizeWidth,
  volume,
  patient,
  order,
  seriesList,
  seriesVolumes,
  isDemoVolume,
  activeSeriesIdx,
  onSelectSeries,
  priorStudies,
  activePriorStudyId,
  onSelectPriorStudy,
  onNavigateStudy,
  onToggle3DLayout,
  is3DActive,
}: ViewerLeftPanelProps) {
  const [activeTab, setActiveTab] = useState<'study' | 'worklist'>('study');
  const [patientCardOpen, setPatientCardOpen] = useState(true);
  const [seriesOpen, setSeriesOpen] = useState(true);
  const [worklist, setWorklist] = useState<OrderRecord[]>([]);
  const [loadingWorklist, setLoadingWorklist] = useState(false);

  useEffect(() => {
    if (activeTab !== 'worklist' || worklist.length > 0) return;
    setLoadingWorklist(true);
    authFetch('/api/orders')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.orders) setWorklist(data.orders.slice(0, 30));
      })
      .catch(console.error)
      .finally(() => setLoadingWorklist(false));
  }, [activeTab, worklist.length]);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = widthPx;
    const onMove = (mv: MouseEvent) => {
      onResizeWidth(Math.max(200, Math.min(380, startW + (mv.clientX - startX))));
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
      <div className="w-9 bg-[#061E30] border-r border-[#00D9F5]/20 flex flex-col items-center py-2 shrink-0 select-none">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand Study & Series Panel"
          className="p-1.5 rounded-lg bg-[#031522] border border-[#00D9F5]/30 text-[#00D9F5] hover:bg-[#082B40]"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <div className="mt-4 [writing-mode:vertical-rl] rotate-180 text-[10px] font-semibold tracking-widest text-slate-400 uppercase">
          Study &amp; Series
        </div>
      </div>
    );
  }

  return (
    <aside
      style={{ width: widthPx }}
      className="relative bg-[#061E30] border-r border-[#00D9F5]/25 flex flex-col shrink-0 min-h-0 select-none"
    >
      {/* Top Study / Worklist Tabs matching Poster */}
      <div className="p-2 border-b border-white/10 flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('study')}
          className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
            activeTab === 'study'
              ? 'bg-gradient-to-r from-[#00D9F5] to-[#087CF0] text-[#031522] shadow-sm shadow-[#00D9F5]/30'
              : 'bg-[#031522] text-slate-300 border border-white/10 hover:text-white'
          }`}
        >
          <Database className="w-3.5 h-3.5" />
          <span>Study</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('worklist')}
          className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
            activeTab === 'worklist'
              ? 'bg-gradient-to-r from-[#00D9F5] to-[#087CF0] text-[#031522] shadow-sm shadow-[#00D9F5]/30'
              : 'bg-[#031522] text-slate-300 border border-white/10 hover:text-white'
          }`}
        >
          <ClipboardList className="w-3.5 h-3.5" />
          <span>Worklist</span>
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          title="Collapse Left Panel"
          className="p-1.5 rounded-lg bg-[#031522] border border-white/10 text-slate-400 hover:text-white"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
      </div>

      {activeTab === 'study' ? (
        <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
          {/* Patient Summary Card matching poster */}
          <div className="rounded-xl bg-[#031522] border border-[#00D9F5]/30 overflow-hidden">
            <button
              type="button"
              onClick={() => setPatientCardOpen((v) => !v)}
              className="w-full px-2.5 py-2 flex items-center justify-between text-xs font-semibold text-white bg-[#082B40]/60"
            >
              <span className="flex items-center gap-1.5 truncate">
                <User className="w-3.5 h-3.5 text-[#00D9F5] shrink-0" />
                <span className="truncate">Patient : {patient.patientCode}</span>
              </span>
              <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${patientCardOpen ? '' : '-rotate-90'}`} />
            </button>
            {patientCardOpen && (
              <div className="p-2.5 text-[11px] space-y-1 text-slate-300">
                <div className="font-semibold text-white truncate">{patient.fullName} ({patient.age}{patient.sex})</div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Study :</span>
                  <span className="text-slate-200 truncate text-right">{order.studyDescription}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Date :</span>
                  <span className="font-mono text-slate-200">{new Date(order.studyDate).toLocaleDateString()}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Modality :</span>
                  <span className="font-mono text-[#00D9F5]">{order.modality}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Series :</span>
                  <span className="font-mono text-slate-200">
                    {seriesList.length} · Images : {order.imageCount}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Source :</span>
                  <span className={`font-mono ${isDemoVolume ? 'text-amber-300' : 'text-emerald-400'}`}>
                    {isDemoVolume ? 'Demo Volume' : 'Real DICOM'}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Series Thumbnails with Drag-and-Drop onto Viewports */}
          <div className="rounded-xl bg-[#031522] border border-[#00D9F5]/25 overflow-hidden">
            <button
              type="button"
              onClick={() => setSeriesOpen((v) => !v)}
              className="w-full px-2.5 py-2 flex items-center justify-between text-xs font-semibold text-white bg-[#082B40]/60"
            >
              <span className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#00D9F5]" />
                <span>Series</span>
              </span>
              <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${seriesOpen ? '' : '-rotate-90'}`} />
            </button>

            {seriesOpen && (
              <div className="p-2 space-y-2">
                {seriesList.map((s, idx) => {
                  const plane = (s.plane as PlaneType) || 'Axial';
                  const active = idx === activeSeriesIdx && !is3DActive;
                  const thumbVolume = seriesVolumes?.[s.seriesInstanceUid] || volume;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/x-bongo-series', JSON.stringify({ seriesIndex: idx, plane }));
                      }}
                      onClick={() => onSelectSeries(idx, plane)}
                      title="Click to load series or drag onto any viewport tile"
                      className={`w-full rounded-xl p-1.5 flex items-center gap-2.5 border text-left transition-all ${
                        active
                          ? 'bg-[#082B40] border-[#00D9F5] shadow-md shadow-[#00D9F5]/15'
                          : 'bg-[#061E30]/70 border-white/10 hover:border-[#00D9F5]/40'
                      }`}
                    >
                      <div className="w-14 h-14 rounded-lg bg-black border border-white/10 overflow-hidden shrink-0">
                        <SeriesThumbCanvas volume={thumbVolume} plane={plane} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-white truncate">{s.seriesDescription}</div>
                        <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                          {s.instanceCount} Images
                        </div>
                        <div className="text-[10px] font-mono text-[#00D9F5]/80 mt-0.5">
                          Se #{s.seriesNumber} · {plane}
                        </div>
                      </div>
                    </button>
                  );
                })}

                {/* 3D Volume Quick Entry matching poster bottom tile */}
                {onToggle3DLayout && volume.depth > 2 && (
                  <button
                    type="button"
                    onClick={onToggle3DLayout}
                    className={`w-full rounded-xl p-1.5 flex items-center gap-2.5 border text-left transition-all ${
                      is3DActive
                        ? 'bg-[#082B40] border-[#FFAA00] shadow-md shadow-[#FFAA00]/15'
                        : 'bg-[#061E30]/70 border-white/10 hover:border-[#FFAA00]/60'
                    }`}
                  >
                    <div className="w-14 h-14 rounded-lg bg-gradient-to-br from-[#FFAA00]/30 via-[#082B40] to-black border border-[#FFAA00]/40 flex items-center justify-center shrink-0">
                      <span className="font-mono text-xs font-bold text-[#FFAA00]">3D VR</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-white truncate">3D Volume</div>
                      <div className="text-[11px] font-mono text-[#FFAA00]/90 mt-0.5">
                        {volume.width}×{volume.height}×{volume.depth}
                      </div>
                      <div className="text-[10px] text-slate-400">Interactive Raycast</div>
                    </div>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Prior Studies Section */}
          {priorStudies.length > 0 && (
            <div className="rounded-xl bg-[#031522] border border-white/10 p-2.5 space-y-1.5">
              <div className="text-[11px] font-semibold text-[#FFAA00] flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" />
                <span>Prior Studies ({priorStudies.length})</span>
              </div>
              <div className="space-y-1">
                {priorStudies.map((p) => {
                  const selected = activePriorStudyId === p.study.id;
                  return (
                    <button
                      key={p.study.id}
                      type="button"
                      onClick={() => onSelectPriorStudy(p)}
                      className={`w-full text-left p-2 rounded-lg border text-[11px] transition-colors ${
                        selected
                          ? 'bg-[#082B40] border-[#FFAA00] text-white'
                          : 'bg-[#061E30]/60 border-white/10 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      <div className="font-semibold truncate">{p.order.studyDescription}</div>
                      <div className="text-[10px] font-mono text-slate-400 flex justify-between mt-0.5">
                        <span>{p.order.accessionNumber}</span>
                        <span>{new Date(p.order.studyDate).toLocaleDateString()}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Authorized Worklist Tab */
        <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
          <div className="text-[10px] uppercase tracking-wider text-slate-400 px-1">
            Recent Imaging Worklist
          </div>
          {loadingWorklist ? (
            <div className="text-xs text-slate-400 p-3 text-center">Loading worklist…</div>
          ) : worklist.length === 0 ? (
            <div className="text-xs text-slate-500 p-3 text-center">No studies visible in scope.</div>
          ) : (
            worklist.map((w) => {
              const isCurrent = w.studyId === order.studyId;
              return (
                <button
                  key={w.id}
                  type="button"
                  disabled={!w.studyId}
                  onClick={() => w.studyId && onNavigateStudy(w.studyId)}
                  className={`w-full text-left p-2.5 rounded-xl border transition-all ${
                    isCurrent
                      ? 'bg-[#082B40] border-[#00D9F5] text-white'
                      : 'bg-[#031522] border-white/10 text-slate-300 hover:border-[#00D9F5]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold truncate">{w.patientName}</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#061E30] text-[#00D9F5]">
                      {w.modality}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">{w.studyDescription}</div>
                  <div className="flex justify-between text-[10px] font-mono text-slate-500 mt-1">
                    <span>{w.accessionNumber}</span>
                    <span className={w.priority === 'STAT' ? 'text-red-400 font-bold' : ''}>{w.priority}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}

      {/* Resize drag handle */}
      <div
        onMouseDown={startResize}
        title="Drag to resize Study panel"
        className="absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-[#00D9F5]/60 transition-colors"
      />
    </aside>
  );
}
