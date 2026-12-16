// src/pages/DicomViewerPage.tsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  Circle,
  Contrast,
  Crosshair,
  Eye,
  EyeOff,
  FileCode2,
  FlipHorizontal2,
  FlipVertical2,
  Grid2x2,
  Hand,
  Info,
  Layers,
  Maximize2,
  MousePointer2,
  Pause,
  Pencil,
  Play,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Search,
  SkipBack,
  SkipForward,
  Square,
  SunMedium,
  Trash2,
  Type,
  Undo2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { BongoLogo } from '../components/BongoLogo';
import {
  DicomViewportCanvas,
  type DicomTool,
  type LocalMeasurement,
} from '../components/DicomViewportCanvas';
import { authFetch } from '../lib/firebase';
import {
  buildVolumeFromParsedDicoms,
  extractSlice2D,
  getOrBuildVolume,
  getPlaneGeometry,
  parseDicomFiles,
  registerUploadedVolume,
  renderSliceToImageData,
  type PlaneType,
  type ProjectionMode,
  type Volume3D,
} from '../lib/dicomEngine';
import type { MeasurementRecord, OrderRecord, SeriesRecord } from '../types/bongo';

type LayoutMode = '1x1' | '1x2' | '2x1' | '2x2' | 'mpr3';

const WINDOW_PRESETS = [
  { label: 'Default', ww: 0, wl: 0 },
  { label: 'CT Brain', ww: 80, wl: 40 },
  { label: 'CT Lung', ww: 1500, wl: -600 },
  { label: 'CT Bone', ww: 2500, wl: 480 },
  { label: 'CT Soft', ww: 350, wl: 50 },
  { label: 'MRI T2', ww: 1122, wl: 561 },
  { label: 'MRI T1', ww: 980, wl: 490 },
];

// Series Thumbnail rendered directly from the 3D volume (never a static placeholder PNG!)
function SeriesThumbnail({
  volume,
  plane,
  title,
  count,
  active,
  onClick,
}: {
  volume: Volume3D;
  plane: PlaneType;
  title: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const geom = getPlaneGeometry(volume, plane);
    const mid = Math.floor(geom.maxSlice / 2);
    const slice = extractSlice2D(volume, plane, mid);
    c.width = slice.cols;
    c.height = slice.rows;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const img = renderSliceToImageData(ctx, slice.values, slice.cols, slice.rows, volume.defaultWW, volume.defaultWL, false);
    ctx.putImageData(img, 0, 0);
  }, [volume, plane]);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full rounded-lg overflow-hidden border text-left transition-all ${
        active ? 'border-[#00D9F5] bg-[#082B40]' : 'border-white/10 bg-[#031522] hover:border-white/30'
      }`}
    >
      <div className="bg-black aspect-square w-full flex items-center justify-center overflow-hidden">
        <canvas ref={ref} className="w-full h-full object-contain" />
      </div>
      <div className="p-2">
        <div className="text-[11px] font-semibold text-white truncate">{title}</div>
        <div className="text-[10px] font-mono text-slate-400">
          {plane} · {count} img
        </div>
      </div>
    </button>
  );
}

export function DicomViewerPage() {
  const { studyId } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [studyData, setStudyData] = useState<{
    study: { id: number; studyInstanceUid: string; volumeProfile: string; validationNotes: string; metadataJson: string };
    order: OrderRecord;
    patient: { fullName: string; patientCode: string; age: number; sex: string };
    series: SeriesRecord[];
    measurements: MeasurementRecord[];
  } | null>(null);

  const [customVolume, setCustomVolume] = useState<Volume3D | null>(null);
  const [activeSeriesIdx, setActiveSeriesIdx] = useState(0);
  const [activePlane, setActivePlane] = useState<PlaneType>('Axial');
  const [layout, setLayout] = useState<LayoutMode>('1x1');
  const [activeTool, setActiveTool] = useState<DicomTool>('wwwl');

  // Slice indices per orthogonal plane (synchronized in 3-plane MPR!)
  const [slices, setSlices] = useState<{ Axial: number; Sagittal: number; Coronal: number }>({
    Axial: 32,
    Sagittal: 64,
    Coronal: 64,
  });

  const [ww, setWw] = useState(1122);
  const [wl, setWl] = useState(561);
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [invert, setInvert] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [projection, setProjection] = useState<ProjectionMode>('Normal');
  const [slabThickness, setSlabThickness] = useState(5);
  const [showOverlay, setShowOverlay] = useState(true);
  const [showCrosshair, setShowCrosshair] = useState(false);
  const [crosshairVoxel, setCrosshairVoxel] = useState({ x: 64, y: 64, z: 32 });

  const [cinePlaying, setCinePlaying] = useState(false);
  const [cineFps, setCineFps] = useState(10);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [showMetadataModal, setShowMetadataModal] = useState(false);
  const [keyImages, setKeyImages] = useState<string[]>([]);

  const [localMeasurements, setLocalMeasurements] = useState<LocalMeasurement[]>([]);
  const [redoStack, setRedoStack] = useState<LocalMeasurement[]>([]);

  useEffect(() => {
    if (!studyId) return;
    setLoading(true);
    authFetch(`/api/studies/${studyId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setStudyData(data);
        const vol = getOrBuildVolume(data.study.volumeProfile, data.study.studyInstanceUid);
        setWw(data.series?.[0]?.windowWidth || vol.defaultWW);
        setWl(data.series?.[0]?.windowCenter || vol.defaultWL);
        setSlices({
          Axial: Math.floor(vol.depth / 2),
          Sagittal: Math.floor(vol.width / 2),
          Coronal: Math.floor(vol.height / 2),
        });
        setCrosshairVoxel({
          x: Math.floor(vol.width / 2),
          y: Math.floor(vol.height / 2),
          z: Math.floor(vol.depth / 2),
        });
        const mapped: LocalMeasurement[] = (data.measurements || []).map((m: MeasurementRecord) => {
          let pts: { x: number; y: number }[] = [];
          try {
            const parsed = JSON.parse(m.geometryJson);
            pts = parsed.points || [];
          } catch {
            pts = [];
          }
          return {
            id: `db-${m.id}`,
            dbId: m.id,
            plane: (m.plane as PlaneType) || 'Axial',
            sliceIndex: m.sliceIndex,
            toolType: m.toolType as DicomTool,
            points: pts,
            valueDisplay: m.valueDisplay,
            units: m.units,
            label: m.label,
          };
        });
        setLocalMeasurements(mapped);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [studyId]);

  const volume: Volume3D | null = useMemo(() => {
    if (customVolume) return customVolume;
    if (!studyData) return null;
    return getOrBuildVolume(studyData.study.volumeProfile, studyData.study.studyInstanceUid);
  }, [customVolume, studyData]);

  // Cine Playback Loop
  useEffect(() => {
    if (!cinePlaying || !volume) return;
    const geom = getPlaneGeometry(volume, activePlane);
    const timer = window.setInterval(() => {
      setSlices((prev) => ({
        ...prev,
        [activePlane]: (prev[activePlane] + 1) % (geom.maxSlice + 1),
      }));
    }, Math.round(1000 / Math.max(1, cineFps)));
    return () => window.clearInterval(timer);
  }, [cinePlaying, cineFps, activePlane, volume]);

  const handleAddMeasurement = async (m: LocalMeasurement) => {
    setLocalMeasurements((prev) => [m, ...prev]);
    setRedoStack([]);
    if (!studyData) return;
    try {
      const res = await authFetch(`/api/studies/${studyData.study.id}/measurements`, {
        method: 'POST',
        body: JSON.stringify({
          seriesId: studyData.series[activeSeriesIdx]?.id ?? null,
          plane: m.plane,
          sliceIndex: m.sliceIndex,
          toolType: m.toolType,
          label: m.label || m.toolType,
          valueDisplay: m.valueDisplay,
          units: m.units,
          geometry: { points: m.points },
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setLocalMeasurements((prev) =>
          prev.map((item) => (item.id === m.id ? { ...item, dbId: data.measurement.id } : item)),
        );
      }
    } catch {
      // keep local measurement visible
    }
  };

  const handleDeleteMeasurement = async (m: LocalMeasurement) => {
    setLocalMeasurements((prev) => prev.filter((item) => item.id !== m.id));
    if (m.dbId) {
      await authFetch(`/api/measurements/${m.dbId}`, { method: 'DELETE' }).catch(() => {});
    }
  };

  const handleUndo = () => {
    if (localMeasurements.length === 0) return;
    const [first, ...rest] = localMeasurements;
    setLocalMeasurements(rest);
    setRedoStack((r) => [first, ...r]);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const [first, ...rest] = redoStack;
    setRedoStack(rest);
    setLocalMeasurements((prev) => [first, ...prev]);
  };

  const resetViewport = () => {
    if (!volume) return;
    setWw(volume.defaultWW);
    setWl(volume.defaultWL);
    setZoom(1.0);
    setPan({ x: 0, y: 0 });
    setInvert(false);
    setRotation(0);
    setFlipH(false);
    setFlipV(false);
    setProjection('Normal');
  };

  const handleDirectDicomDrop = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const res = await parseDicomFiles(Array.from(files));
    const built = buildVolumeFromParsedDicoms(res.parsed);
    if (built) {
      if (studyData?.study.studyInstanceUid) {
        registerUploadedVolume(studyData.study.studyInstanceUid, built);
      }
      setCustomVolume(built);
      setWw(built.defaultWW);
      setWl(built.defaultWL);
      setSlices({
        Axial: Math.floor(built.depth / 2),
        Sagittal: Math.floor(built.width / 2),
        Coronal: Math.floor(built.height / 2),
      });
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  if (loading || !studyData || !volume) {
    return (
      <div className="h-screen w-screen bg-[#031522] text-white flex flex-col items-center justify-center gap-3">
        <BongoLogo variant="dark" size="md" />
        <div className="text-xs text-slate-400 font-mono">Loading calibrated DICOM volume...</div>
      </div>
    );
  }

  const activeGeom = getPlaneGeometry(volume, activePlane);
  const currentSeries = studyData.series[activeSeriesIdx];
  const patientInfo = {
    name: studyData.patient.fullName,
    id: studyData.patient.patientCode,
    ageSex: `${studyData.patient.age}Y / ${studyData.patient.sex}`,
    accession: studyData.order.accessionNumber,
    studyDate: new Date(studyData.order.studyDate).toLocaleDateString('en-IN'),
    studyDesc: studyData.order.studyDescription,
  };

  const handleCrosshairSync = (next: { x: number; y: number; z: number }) => {
    setCrosshairVoxel(next);
    setSlices({ Axial: next.z, Sagittal: next.x, Coronal: next.y });
  };

  const toolButtons: { id: DicomTool; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'pointer', label: 'Pointer', icon: MousePointer2 },
    { id: 'wwwl', label: 'W/L', icon: SunMedium },
    { id: 'pan', label: 'Pan', icon: Hand },
    { id: 'zoom', label: 'Zoom', icon: ZoomIn },
    { id: 'scroll', label: 'Stack', icon: Layers },
    { id: 'magnifier', label: 'Mag', icon: Search },
    { id: 'length', label: 'Length', icon: Ruler },
    { id: 'angle', label: 'Angle', icon: ArrowUpRight },
    { id: 'bidirectional', label: 'Bi-Dir', icon: Crosshair },
    { id: 'rect', label: 'Rect ROI', icon: Square },
    { id: 'ellipse', label: 'Ellipse', icon: Circle },
    { id: 'freehand', label: 'Freehand', icon: Pencil },
    { id: 'probe', label: 'Probe', icon: Contrast },
    { id: 'text', label: 'Text', icon: Type },
    { id: 'crosshair', label: 'MPR Link', icon: Grid2x2 },
  ];

  const keyTag = `${activePlane}#${slices[activePlane] + 1}`;
  const isKeyImg = keyImages.includes(keyTag);

  return (
    <div className="h-screen w-screen bg-[#031522] text-white flex flex-col overflow-hidden">
      {/* Top Professional Radiology Toolbar (Dedicated Full-Screen Image-Only Viewer — NO Dashboard/Editor) */}
      <header className="h-14 px-3 bg-[#061E30] border-b border-white/10 flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-1.5 rounded-lg bg-[#082B40] hover:bg-[#0B344D] text-slate-200 transition-colors"
            title="Return to Worklist"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <BongoLogo variant="dark" size="sm" />
          <div className="hidden xl:block pl-2 border-l border-white/10 leading-tight">
            <div className="text-xs font-bold text-white font-mono">
              {studyData.order.accessionNumber} — {studyData.order.studyDescription}
            </div>
            <div className="text-[11px] text-slate-400">
              {studyData.patient.fullName} · {studyData.patient.age} / {studyData.patient.sex}
            </div>
          </div>
        </div>

        {/* Core Tool Palette */}
        <div className="flex items-center gap-0.5 bg-[#031522] p-1 rounded-lg border border-white/10 shrink-0">
          {toolButtons.map((t) => {
            const Icon = t.icon;
            const active = activeTool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveTool(t.id);
                  if (t.id === 'crosshair') setShowCrosshair(true);
                }}
                title={t.label}
                className={`px-2 py-1.5 rounded-md flex items-center gap-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  active ? 'bg-[#087CF0] text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden 2xl:inline">{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Transforms, Presets, Layout & Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <select
            aria-label="Window Preset"
            onChange={(e) => {
              const p = WINDOW_PRESETS.find((x) => x.label === e.target.value);
              if (!p) return;
              if (p.ww === 0) {
                setWw(volume.defaultWW);
                setWl(volume.defaultWL);
              } else {
                setWw(p.ww);
                setWl(p.wl);
              }
            }}
            className="bg-[#082B40] border border-white/15 rounded-md px-2 py-1 text-[11px] text-white"
          >
            {WINDOW_PRESETS.map((p) => (
              <option key={p.label} value={p.label}>
                {p.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Viewport Layout"
            value={layout}
            onChange={(e) => {
              const next = e.target.value as LayoutMode;
              setLayout(next);
              if (next === 'mpr3') setShowCrosshair(true);
            }}
            className="bg-[#082B40] border border-white/15 rounded-md px-2 py-1 text-[11px] text-white"
          >
            <option value="1x1">1 × 1</option>
            <option value="1x2">1 × 2</option>
            <option value="2x1">2 × 1</option>
            <option value="2x2">2 × 2</option>
            <option value="mpr3">3-Plane MPR</option>
          </select>

          <select
            aria-label="Slab Projection"
            value={projection}
            onChange={(e) => setProjection(e.target.value as ProjectionMode)}
            className="bg-[#082B40] border border-white/15 rounded-md px-2 py-1 text-[11px] text-white"
          >
            <option value="Normal">Slice</option>
            <option value="MIP">MIP</option>
            <option value="MinIP">MinIP</option>
            <option value="AvgIP">AvgIP</option>
          </select>

          <button type="button" onClick={() => setInvert((v) => !v)} title="Invert Grayscale" className={`p-1.5 rounded-md ${invert ? 'bg-[#087CF0]' : 'bg-[#082B40] hover:bg-[#0B344D]'}`}>
            <Contrast className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => setRotation((r) => (r - 90) % 360)} title="Rotate CCW" className="p-1.5 rounded-md bg-[#082B40] hover:bg-[#0B344D]">
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => setRotation((r) => (r + 90) % 360)} title="Rotate CW" className="p-1.5 rounded-md bg-[#082B40] hover:bg-[#0B344D]">
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => setFlipH((v) => !v)} title="Flip Horizontal" className={`p-1.5 rounded-md ${flipH ? 'bg-[#087CF0]' : 'bg-[#082B40] hover:bg-[#0B344D]'}`}>
            <FlipHorizontal2 className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => setFlipV((v) => !v)} title="Flip Vertical" className={`p-1.5 rounded-md ${flipV ? 'bg-[#087CF0]' : 'bg-[#082B40] hover:bg-[#0B344D]'}`}>
            <FlipVertical2 className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={handleUndo} title="Undo Measurement" className="p-1.5 rounded-md bg-[#082B40] hover:bg-[#0B344D]">
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={handleRedo} title="Redo Measurement" className="p-1.5 rounded-md bg-[#082B40] hover:bg-[#0B344D]">
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => setShowOverlay((v) => !v)} title="Toggle Metadata Overlay" className="p-1.5 rounded-md bg-[#082B40] hover:bg-[#0B344D]">
            {showOverlay ? <Eye className="w-3.5 h-3.5 text-[#00D9F5]" /> : <EyeOff className="w-3.5 h-3.5" />}
          </button>
          <button type="button" onClick={() => setShowMetadataModal(true)} title="DICOM Metadata Inspector" className="p-1.5 rounded-md bg-[#082B40] hover:bg-[#0B344D]">
            <FileCode2 className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={resetViewport} title="Reset Viewport" className="px-2 py-1 rounded-md bg-[#082B40] hover:bg-[#0B344D] text-[11px] font-medium">
            Reset
          </button>
          <button type="button" onClick={toggleFullscreen} title="Full Screen" className="p-1.5 rounded-md bg-[#082B40] hover:bg-[#0B344D]">
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowRightPanel((v) => !v)}
            title="Toggle Measurements & Info Panel"
            className={`p-1.5 rounded-md ${showRightPanel ? 'bg-[#087CF0]' : 'bg-[#082B40]'}`}
          >
            <Info className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main 3-Column Viewer Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left: Series Thumbnails & Plane Selector */}
        <aside className="w-40 bg-[#061E30] border-r border-white/10 p-2.5 flex flex-col gap-2.5 overflow-y-auto shrink-0">
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-slate-400">Acquisition Plane</div>
            <div className="grid grid-cols-3 gap-1">
              {(['Axial', 'Sagittal', 'Coronal'] as PlaneType[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setActivePlane(p);
                    if (layout === 'mpr3') setLayout('1x1');
                  }}
                  className={`py-1 rounded text-[10px] font-bold transition-colors ${
                    activePlane === p && layout !== 'mpr3'
                      ? 'bg-[#087CF0] text-white'
                      : 'bg-[#031522] text-slate-400 hover:text-white'
                  }`}
                >
                  {p.slice(0, 3)}
                </button>
              ))}
            </div>
          </div>

          <div className="text-[11px] font-semibold text-slate-400 pt-1">Series ({studyData.series.length})</div>
          <div className="space-y-2">
            {studyData.series.map((s, idx) => {
              const planeCast: PlaneType =
                s.plane === 'Sagittal' || s.plane === 'Coronal' ? s.plane : 'Axial';
              return (
                <SeriesThumbnail
                  key={s.id}
                  volume={volume}
                  plane={planeCast}
                  title={s.seriesDescription}
                  count={s.instanceCount}
                  active={activeSeriesIdx === idx}
                  onClick={() => {
                    setActiveSeriesIdx(idx);
                    setActivePlane(planeCast);
                    setWw(s.windowWidth || volume.defaultWW);
                    setWl(s.windowCenter || volume.defaultWL);
                  }}
                />
              );
            })}
          </div>

          {/* Load Local .dcm Directly into Viewer */}
          <label className="mt-auto p-2.5 rounded-lg border border-dashed border-[#00D9F5]/40 bg-[#031522] hover:bg-[#082B40] text-center cursor-pointer transition-colors">
            <input
              type="file"
              multiple
              accept=".dcm,.dicom,.zip"
              onChange={(e) => handleDirectDicomDrop(e.target.files)}
              className="hidden"
            />
            <Upload className="w-4 h-4 text-[#00D9F5] mx-auto mb-1" />
            <div className="text-[10px] font-semibold text-slate-200">Load Local .dcm</div>
          </label>
        </aside>

        {/* Center: Pure Black Diagnostic Viewport(s) */}
        <main className="flex-1 bg-black min-w-0 min-h-0 p-1">
          {layout === 'mpr3' ? (
            <div className="grid grid-cols-2 grid-rows-2 gap-1 w-full h-full">
              <div className="row-span-2">
                <DicomViewportCanvas
                  volume={volume}
                  plane="Axial"
                  sliceIndex={slices.Axial}
                  onSliceChange={(n) => setSlices((p) => ({ ...p, Axial: n }))}
                  activeTool={activeTool}
                  windowWidth={ww}
                  windowCenter={wl}
                  onWindowChange={(w, l) => {
                    setWw(w);
                    setWl(l);
                  }}
                  zoom={zoom}
                  onZoomChange={setZoom}
                  pan={pan}
                  onPanChange={setPan}
                  invert={invert}
                  rotation={rotation}
                  flipH={flipH}
                  flipV={flipV}
                  projection={projection}
                  slabThickness={slabThickness}
                  showOverlay={showOverlay}
                  showCrosshair={showCrosshair}
                  crosshairVoxel={crosshairVoxel}
                  onCrosshairMove={handleCrosshairSync}
                  measurements={localMeasurements}
                  onAddMeasurement={handleAddMeasurement}
                  patientInfo={patientInfo}
                  seriesInfo={currentSeries}
                  isActive={activePlane === 'Axial'}
                  onActivate={() => setActivePlane('Axial')}
                />
              </div>
              <DicomViewportCanvas
                volume={volume}
                plane="Sagittal"
                sliceIndex={slices.Sagittal}
                onSliceChange={(n) => setSlices((p) => ({ ...p, Sagittal: n }))}
                activeTool={activeTool}
                windowWidth={ww}
                windowCenter={wl}
                onWindowChange={(w, l) => {
                  setWw(w);
                  setWl(l);
                }}
                zoom={zoom}
                onZoomChange={setZoom}
                pan={pan}
                onPanChange={setPan}
                invert={invert}
                rotation={rotation}
                flipH={flipH}
                flipV={flipV}
                projection={projection}
                slabThickness={slabThickness}
                showOverlay={showOverlay}
                showCrosshair={showCrosshair}
                crosshairVoxel={crosshairVoxel}
                onCrosshairMove={handleCrosshairSync}
                measurements={localMeasurements}
                onAddMeasurement={handleAddMeasurement}
                patientInfo={patientInfo}
                seriesInfo={currentSeries}
                compact
                isActive={activePlane === 'Sagittal'}
                onActivate={() => setActivePlane('Sagittal')}
              />
              <DicomViewportCanvas
                volume={volume}
                plane="Coronal"
                sliceIndex={slices.Coronal}
                onSliceChange={(n) => setSlices((p) => ({ ...p, Coronal: n }))}
                activeTool={activeTool}
                windowWidth={ww}
                windowCenter={wl}
                onWindowChange={(w, l) => {
                  setWw(w);
                  setWl(l);
                }}
                zoom={zoom}
                onZoomChange={setZoom}
                pan={pan}
                onPanChange={setPan}
                invert={invert}
                rotation={rotation}
                flipH={flipH}
                flipV={flipV}
                projection={projection}
                slabThickness={slabThickness}
                showOverlay={showOverlay}
                showCrosshair={showCrosshair}
                crosshairVoxel={crosshairVoxel}
                onCrosshairMove={handleCrosshairSync}
                measurements={localMeasurements}
                onAddMeasurement={handleAddMeasurement}
                patientInfo={patientInfo}
                seriesInfo={currentSeries}
                compact
                isActive={activePlane === 'Coronal'}
                onActivate={() => setActivePlane('Coronal')}
              />
            </div>
          ) : layout === '1x2' || layout === '2x1' ? (
            <div className={`grid gap-1 w-full h-full ${layout === '1x2' ? 'grid-cols-2' : 'grid-rows-2'}`}>
              {(['Axial', 'Sagittal'] as PlaneType[]).map((pl) => (
                <DicomViewportCanvas
                  key={pl}
                  volume={volume}
                  plane={pl}
                  sliceIndex={slices[pl]}
                  onSliceChange={(n) => setSlices((p) => ({ ...p, [pl]: n }))}
                  activeTool={activeTool}
                  windowWidth={ww}
                  windowCenter={wl}
                  onWindowChange={(w, l) => {
                    setWw(w);
                    setWl(l);
                  }}
                  zoom={zoom}
                  onZoomChange={setZoom}
                  pan={pan}
                  onPanChange={setPan}
                  invert={invert}
                  rotation={rotation}
                  flipH={flipH}
                  flipV={flipV}
                  projection={projection}
                  slabThickness={slabThickness}
                  showOverlay={showOverlay}
                  showCrosshair={showCrosshair}
                  crosshairVoxel={crosshairVoxel}
                  onCrosshairMove={handleCrosshairSync}
                  measurements={localMeasurements}
                  onAddMeasurement={handleAddMeasurement}
                  patientInfo={patientInfo}
                  seriesInfo={currentSeries}
                  isActive={activePlane === pl}
                  onActivate={() => setActivePlane(pl)}
                />
              ))}
            </div>
          ) : layout === '2x2' ? (
            <div className="grid grid-cols-2 grid-rows-2 gap-1 w-full h-full">
              {(['Axial', 'Sagittal', 'Coronal', 'Axial'] as PlaneType[]).map((pl, idx) => (
                <DicomViewportCanvas
                  key={`${pl}-${idx}`}
                  volume={volume}
                  plane={pl}
                  sliceIndex={idx === 3 ? Math.max(0, slices.Axial - 4) : slices[pl]}
                  onSliceChange={(n) => setSlices((p) => ({ ...p, [pl]: n }))}
                  activeTool={activeTool}
                  windowWidth={idx === 3 ? Math.round(ww * 0.7) : ww}
                  windowCenter={wl}
                  onWindowChange={(w, l) => {
                    setWw(w);
                    setWl(l);
                  }}
                  zoom={zoom}
                  onZoomChange={setZoom}
                  pan={pan}
                  onPanChange={setPan}
                  invert={invert}
                  rotation={rotation}
                  flipH={flipH}
                  flipV={flipV}
                  projection={idx === 3 ? 'MIP' : projection}
                  slabThickness={slabThickness}
                  showOverlay={showOverlay}
                  showCrosshair={showCrosshair}
                  crosshairVoxel={crosshairVoxel}
                  onCrosshairMove={handleCrosshairSync}
                  measurements={localMeasurements}
                  onAddMeasurement={handleAddMeasurement}
                  patientInfo={patientInfo}
                  seriesInfo={currentSeries}
                  compact
                  isActive={activePlane === pl && idx !== 3}
                  onActivate={() => setActivePlane(pl)}
                />
              ))}
            </div>
          ) : (
            <DicomViewportCanvas
              volume={volume}
              plane={activePlane}
              sliceIndex={slices[activePlane]}
              onSliceChange={(n) => setSlices((p) => ({ ...p, [activePlane]: n }))}
              activeTool={activeTool}
              windowWidth={ww}
              windowCenter={wl}
              onWindowChange={(w, l) => {
                setWw(w);
                setWl(l);
              }}
              zoom={zoom}
              onZoomChange={setZoom}
              pan={pan}
              onPanChange={setPan}
              invert={invert}
              rotation={rotation}
              flipH={flipH}
              flipV={flipV}
              projection={projection}
              slabThickness={slabThickness}
              showOverlay={showOverlay}
              showCrosshair={showCrosshair}
              crosshairVoxel={crosshairVoxel}
              onCrosshairMove={handleCrosshairSync}
              measurements={localMeasurements}
              onAddMeasurement={handleAddMeasurement}
              patientInfo={patientInfo}
              seriesInfo={currentSeries}
            />
          )}
        </main>

        {/* Optional Right Panel: Measurements List, Slab Controls & Study Info */}
        {showRightPanel && (
          <aside className="w-72 bg-[#061E30] border-l border-white/10 p-3.5 flex flex-col gap-4 overflow-y-auto shrink-0 text-xs">
            <div className="space-y-1.5 pb-3 border-b border-white/10">
              <div className="font-display font-bold text-white">Study Calibration &amp; Info</div>
              <div className="text-[11px] text-slate-300">{volume.sourceLabel}</div>
              <div className="font-mono text-[11px] text-[#00D9F5]">
                Pixel Spacing: {volume.pixelSpacingX.toFixed(2)} × {volume.pixelSpacingY.toFixed(2)} mm
              </div>
              <div className="font-mono text-[11px] text-slate-400">
                Intensity Scale: {volume.isCT ? 'CT Hounsfield Units (HU)' : 'MRI Signal Intensity (SI)'}
              </div>
            </div>

            {projection !== 'Normal' && (
              <div className="space-y-1.5 pb-3 border-b border-white/10">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-300">{projection} Slab Thickness</span>
                  <span className="font-mono text-[#00D9F5]">{slabThickness} slices</span>
                </div>
                <input
                  type="range"
                  min={3}
                  max={15}
                  step={2}
                  value={slabThickness}
                  onChange={(e) => setSlabThickness(Number(e.target.value))}
                  className="w-full accent-[#00D9F5]"
                />
              </div>
            )}

            <div className="space-y-2 flex-1">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-white">Measurements ({localMeasurements.length})</span>
                <button
                  type="button"
                  onClick={() =>
                    setKeyImages((prev) =>
                      prev.includes(keyTag) ? prev.filter((k) => k !== keyTag) : [...prev, keyTag],
                    )
                  }
                  className={`px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1 ${
                    isKeyImg ? 'bg-[#FFAA00] text-[#031522]' : 'bg-[#082B40] text-slate-300 hover:text-white'
                  }`}
                >
                  <Bookmark className="w-3 h-3" />
                  <span>{isKeyImg ? 'Key Saved' : 'Key Image'}</span>
                </button>
              </div>

              {localMeasurements.length === 0 ? (
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Select <strong>Length</strong>, <strong>Angle</strong>, <strong>Rect ROI</strong>, <strong>Ellipse</strong>, or{' '}
                  <strong>Probe</strong> in the top toolbar and click/drag on the viewport to perform calibrated measurements.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {localMeasurements.map((m) => (
                    <div
                      key={m.id}
                      onClick={() => {
                        setActivePlane(m.plane);
                        setSlices((p) => ({ ...p, [m.plane]: m.sliceIndex }));
                      }}
                      className="p-2.5 rounded-lg bg-[#031522] border border-white/10 hover:border-[#00D9F5]/40 cursor-pointer flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-[#FFAA00] truncate">{m.valueDisplay}</div>
                        <div className="text-[10px] text-slate-400">
                          {m.toolType.toUpperCase()} · {m.plane} Slice #{m.sliceIndex + 1}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteMeasurement(m);
                        }}
                        className="p-1 text-slate-400 hover:text-red-400"
                        title="Delete Measurement"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {keyImages.length > 0 && (
              <div className="pt-2 border-t border-white/10">
                <div className="text-[11px] font-semibold text-slate-300 mb-1">Key Images ({keyImages.length})</div>
                <div className="flex flex-wrap gap-1">
                  {keyImages.map((k) => (
                    <span key={k} className="text-[10px] font-mono text-[#FFAA00] bg-[#031522] px-2 py-0.5 rounded">
                      {k}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Bottom Bar: Slice Slider, Cine Playback & Viewport Status */}
      <footer className="h-12 px-4 bg-[#061E30] border-t border-white/10 flex items-center justify-between gap-4 shrink-0 text-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSlices((p) => ({ ...p, [activePlane]: Math.max(0, p[activePlane] - 1) }))}
            className="p-1.5 rounded bg-[#082B40] hover:bg-[#0B344D]"
            title="Previous Slice"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCinePlaying((v) => !v)}
            className={`px-2.5 py-1.5 rounded font-semibold flex items-center gap-1 ${
              cinePlaying ? 'bg-[#EF4444] text-white' : 'bg-[#087CF0] text-white'
            }`}
          >
            {cinePlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>Cine</span>
          </button>
          <button
            type="button"
            onClick={() => setSlices((p) => ({ ...p, [activePlane]: Math.min(activeGeom.maxSlice, p[activePlane] + 1) }))}
            className="p-1.5 rounded bg-[#082B40] hover:bg-[#0B344D]"
            title="Next Slice"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
          <select
            value={cineFps}
            onChange={(e) => setCineFps(Number(e.target.value))}
            className="bg-[#031522] border border-white/15 rounded px-1.5 py-1 font-mono text-[11px]"
          >
            <option value={5}>5 FPS</option>
            <option value={10}>10 FPS</option>
            <option value={15}>15 FPS</option>
            <option value={24}>24 FPS</option>
          </select>
        </div>

        <div className="flex-1 max-w-xl flex items-center gap-3">
          <span className="font-mono text-[11px] text-slate-300 whitespace-nowrap tabular-nums">
            {activePlane} Slice {slices[activePlane] + 1} / {activeGeom.maxSlice + 1}
          </span>
          <input
            type="range"
            min={0}
            max={activeGeom.maxSlice}
            value={slices[activePlane]}
            onChange={(e) => setSlices((p) => ({ ...p, [activePlane]: Number(e.target.value) }))}
            className="flex-1 accent-[#00D9F5]"
          />
        </div>

        <div className="hidden md:flex items-center gap-3 font-mono text-[11px] text-slate-300 tabular-nums">
          <span>WW {ww} / WL {wl}</span>
          <span>·</span>
          <span>Tool: {activeTool.toUpperCase()}</span>
        </div>
      </footer>

      {/* DICOM Metadata Inspector Modal */}
      {showMetadataModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setShowMetadataModal(false)}
        >
          <div
            className="w-full max-w-2xl rounded-xl bg-[#061E30] border border-white/15 text-white overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <h3 className="font-display font-bold text-sm">DICOM Metadata Inspector</h3>
              <button type="button" onClick={() => setShowMetadataModal(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="p-5 max-h-[70vh] overflow-y-auto font-mono text-xs space-y-2">
              {[
                ['(0010,0010) Patient Name', studyData.patient.fullName],
                ['(0010,0020) Patient ID', studyData.patient.patientCode],
                ['(0008,0050) Accession Number', studyData.order.accessionNumber],
                ['(0020,000D) Study Instance UID', studyData.study.studyInstanceUid],
                ['(0008,0060) Modality', volume.modality],
                ['(0028,0010/11) Matrix Rows × Cols', `${volume.height} × ${volume.width} × ${volume.depth}`],
                ['(0028,0030) Pixel Spacing', `${volume.pixelSpacingX} \\ ${volume.pixelSpacingY} mm`],
                ['(0018,0050) Slice Thickness', `${volume.sliceThickness} mm`],
                ['(0020,0037) Image Orientation', volume.orientationCosines.join('\\')],
                ['(0028,1050/51) Window Center / Width', `${wl} / ${ww}`],
                ['Validation Status', studyData.study.validationNotes],
              ].map(([tag, val]) => (
                <div key={tag} className="grid grid-cols-12 gap-2 py-1.5 border-b border-white/5">
                  <span className="col-span-5 text-[#00D9F5]">{tag}</span>
                  <span className="col-span-7 text-slate-200 break-all">{val}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
