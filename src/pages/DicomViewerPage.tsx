// src/pages/DicomViewerPage.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import { X } from 'lucide-react';
import {
  DicomViewportCanvas,
  type DicomTool,
  type LocalMeasurement,
} from '../components/DicomViewportCanvas';
import {
  ViewerRightPanel,
  type RightAccordionSection,
} from '../components/viewer/ViewerRightPanel';
import { ToolRegistryModal } from '../components/viewer/ToolRegistryModal';
import { ViewerCineBar } from '../components/viewer/ViewerCineBar';
import { ViewerDropdownToolbar } from '../components/viewer/ViewerDropdownToolbar';
import { ViewerLeftPanel } from '../components/viewer/ViewerLeftPanel';
import { ViewerTopBar } from '../components/viewer/ViewerTopBar';
import { Volume3DViewport } from '../components/viewer/Volume3DViewport';
import type { CineMode, KeyImageRecord, LayoutMode } from '../components/viewer/types';
import { useAuth } from '../context/AuthContext';
import {
  applyRegionGrowing3D,
  applyThresholdSegmentation,
  buildSeriesVolumesFromParsedDicoms,
  computeAutoWindow,
  computeLabelmapStats,
  DEFAULT_IMAGE_SETTINGS,
  exportSegmentationJson,
  extractSlice2D,
  getOrBuildVolume,
  getPlaneGeometry,
  getUploadedVolume,
  interpolateAxialMaskSlices,
  parseDicomFiles,
  parseSingleDicomBytes,
  registerUploadedSeriesVolume,
  type ColorMapId,
  type ImageDisplaySettings,
  type LutMode,
  type ParsedDicomFile,
  type PlaneType,
  type ProjectionMode,
  type Render3DPreset,
  type ShutterShape,
  type Volume3D,
} from '../lib/dicomEngine';
import { describeTransferSyntax } from '../lib/dicomCodecs';
import { authFetch } from '../lib/firebase';
import type { MenuGroup, ViewerToolDefinition } from '../lib/viewerToolRegistry';
import type { DicomInstanceRecord, MeasurementRecord, OrderRecord, SeriesRecord } from '../types/bongo';

interface PriorStudyEntry {
  order: OrderRecord;
  study: { id: number; studyInstanceUid: string; volumeProfile: string };
}

export function DicomViewerPage() {
  const { studyId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { profile: user } = useAuth();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const exportCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState<number | null>(25);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'info' | 'warn' | 'err'; text: string } | null>(null);

  const [studyData, setStudyData] = useState<{
    study: {
      id: number;
      studyInstanceUid: string;
      volumeProfile: string;
      validationNotes: string;
      metadataJson: string;
      isAnonymized?: boolean;
      transferSyntaxUid?: string;
    };
    order: OrderRecord;
    patient: { fullName: string; patientCode: string; age: number; sex: string };
    series: SeriesRecord[];
    instances?: DicomInstanceRecord[];
    measurements: MeasurementRecord[];
    priorStudies?: PriorStudyEntry[];
  } | null>(null);

  const [seriesVolumes, setSeriesVolumes] = useState<Record<string, Volume3D>>({});
  const [customSeriesList, setCustomSeriesList] = useState<SeriesRecord[] | null>(null);
  const [streamingError, setStreamingError] = useState<string | null>(null);
  const [customVolume, setCustomVolume] = useState<Volume3D | null>(null);
  const [spacingMultiplier, setSpacingMultiplier] = useState(1);
  const [activeSeriesIdx, setActiveSeriesIdx] = useState(0);
  const [activePlane, setActivePlane] = useState<PlaneType>('Axial');
  const [layout, setLayout] = useState<LayoutMode>('mpr3d');
  const [activeTool, setActiveTool] = useState<DicomTool>('wwwl');
  const [activeTileIdx, setActiveTileIdx] = useState(0);
  const [tilePlanes, setTilePlanes] = useState<Record<number, PlaneType>>({ 0: 'Axial', 1: 'Sagittal', 2: 'Coronal', 3: 'Axial' });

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
  const [showCrosshair, setShowCrosshair] = useState(true);
  const [crosshairVoxel, setCrosshairVoxel] = useState({ x: 64, y: 64, z: 32 });
  const [showReferenceRuler, setShowReferenceRuler] = useState(false);
  const [imageSettings, setImageSettings] = useState<ImageDisplaySettings>(DEFAULT_IMAGE_SETTINGS);
  const [obliquePitch, setObliquePitch] = useState(0);
  const [obliqueRoll, setObliqueRoll] = useState(0);
  const [cprPath, setCprPath] = useState<{ x: number; y: number }[]>([
    { x: 34, y: 64 },
    { x: 64, y: 52 },
    { x: 94, y: 64 },
  ]);

  // 3D Volume viewport state
  const [preset3D, setPreset3D] = useState<Render3DPreset>('brain_surface');
  const [surfaceMode3D, setSurfaceMode3D] = useState(false);
  const [clipZ3D, setClipZ3D] = useState(100);
  const [clipX3D, setClipX3D] = useState(100);
  const [opacity3D, setOpacity3D] = useState(1.0);

  // Segmentation labelmap state
  const segMaskRef = useRef<Uint8Array | null>(null);
  const [segMaskVersion, setSegMaskVersion] = useState(0);
  const [segBrushRadius, setSegBrushRadius] = useState(4);
  const [segOpacity, setSegOpacity] = useState(0.45);
  const [segColor, setSegColor] = useState('#00D9F5');
  const [segThreshMin, setSegThreshMin] = useState(350);
  const [segThreshMax, setSegThreshMax] = useState(1100);
  const [segGrowTol, setSegGrowTol] = useState(45);

  // Comparison / Fusion state
  const [activePrior, setActivePrior] = useState<PriorStudyEntry | null>(null);
  const [priorMeasurements, setPriorMeasurements] = useState<MeasurementRecord[]>([]);
  const [syncComparison, setSyncComparison] = useState(true);
  const [fusionOpacity, setFusionOpacity] = useState(0);
  const [fusionOffset, setFusionOffset] = useState({ x: 0, y: 0 });

  // Cine state
  const [cinePlaying, setCinePlaying] = useState(false);
  const [cineMode, setCineMode] = useState<CineMode>('loop');
  const [cineFps, setCineFps] = useState(10);
  const sweepDirRef = useRef<1 | -1>(1);

  // Panels, Preferences, Modals
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [leftWidth, setLeftWidth] = useState(252);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [rightWidth, setRightWidth] = useState(296);
  const [openRightSections, setOpenRightSections] = useState<RightAccordionSection[]>(['measurements']);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showMetadataModal, setShowMetadataModal] = useState(false);
  const [showRegistryModal, setShowRegistryModal] = useState(false);
  const [externalOpenMenu, setExternalOpenMenu] = useState<MenuGroup | null>(null);

  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('bongo_viewer_favorites');
      return saved ? JSON.parse(saved) : ['wwwl', 'length', 'ellipse', 'crosshair', 'vr_3d'];
    } catch {
      return ['wwwl', 'length', 'ellipse', 'crosshair', 'vr_3d'];
    }
  });
  const [recentTools, setRecentTools] = useState<string[]>([]);
  const [hiddenGroups, setHiddenGroups] = useState<MenuGroup[]>(() => {
    try {
      const saved = localStorage.getItem('bongo_viewer_hidden_menus');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [keyImages, setKeyImages] = useState<KeyImageRecord[]>([]);
  const [localMeasurements, setLocalMeasurements] = useState<LocalMeasurement[]>([]);
  const [redoStack, setRedoStack] = useState<LocalMeasurement[]>([]);

  // Fetch Study + Stream Persisted Real DICOM Instances + Saved Presentation State
  useEffect(() => {
    if (!studyId) return;
    let cancelled = false;
    setLoading(true);
    setStreamingError(null);
    setSeriesVolumes({});
    setCustomSeriesList(null);
    setCustomVolume(null);
    setActiveSeriesIdx(0);
    setLoadProgress(20);

    (async () => {
      try {
        const res = await authFetch(`/api/studies/${studyId}`);
        if (!res.ok) {
          if (!cancelled) setBannerMsg({ type: 'err', text: 'Unable to load requested DICOM study or access denied.' });
          return;
        }
        const data = await res.json();
        if (cancelled) return;

        setStudyData(data);
        setLoadProgress(45);

        const loadedVolumesMap: Record<string, Volume3D> = {};
        const seriesArr: SeriesRecord[] = Array.isArray(data.series) ? data.series : [];
        const instancesArr: DicomInstanceRecord[] = Array.isArray(data.instances) ? data.instances : [];

        // Check in-memory session registry first for freshly imported multi-series studies
        for (const s of seriesArr) {
          const cached = getUploadedVolume(data.study.studyInstanceUid, s.seriesInstanceUid);
          if (cached) loadedVolumesMap[s.seriesInstanceUid] = cached;
        }

        const missingSeriesFromCache =
          seriesArr.length === 0 || seriesArr.some((s) => !loadedVolumesMap[s.seriesInstanceUid]);

        if (instancesArr.length > 0 && missingSeriesFromCache) {
          const parsedInstances: ParsedDicomFile[] = [];
          const chunkSize = 6;
          for (let i = 0; i < instancesArr.length; i += chunkSize) {
            const batch = instancesArr.slice(i, i + chunkSize);
            const batchResults = await Promise.all(
              batch.map(async (inst) => {
                const fileRes = await authFetch(`/api/dicom-instances/${inst.id}/file`);
                if (!fileRes.ok) {
                  throw new Error(`Failed to stream ${inst.fileName} (HTTP ${fileRes.status})`);
                }
                const buf = await fileRes.arrayBuffer();
                return parseSingleDicomBytes(new Uint8Array(buf), inst.fileName);
              }),
            );
            parsedInstances.push(...batchResults);
            if (cancelled) return;
            const pct = 45 + Math.round(((i + batch.length) / instancesArr.length) * 45);
            setLoadProgress(Math.min(92, pct));
          }

          const groups = buildSeriesVolumesFromParsedDicoms(parsedInstances);
          if (groups.length === 0) {
            const firstErr = parsedInstances.find((p) => !p.valid)?.error || 'No valid DICOM image frames decoded.';
            if (data.study.volumeProfile === 'real_dicom') {
              setStreamingError(`Real DICOM study could not decode valid pixel frames: ${firstErr}`);
              return;
            }
          } else {
            for (const g of groups) {
              loadedVolumesMap[g.seriesInstanceUid] = g.volume;
              registerUploadedSeriesVolume(data.study.studyInstanceUid, g.seriesInstanceUid, g.volume);
            }
          }
        } else if (data.study.volumeProfile === 'real_dicom' && Object.keys(loadedVolumesMap).length === 0) {
          setStreamingError('This real DICOM study has no verified instances stored in the server vault.');
          return;
        }

        if (cancelled) return;
        setSeriesVolumes(loadedVolumesMap);

        const requestedSeriesUid = searchParams.get('seriesUid');
        const matchedIdx = requestedSeriesUid
          ? seriesArr.findIndex((s) => s.seriesInstanceUid === requestedSeriesUid)
          : -1;
        const initialSeriesIdx = matchedIdx >= 0 ? matchedIdx : 0;
        if (matchedIdx >= 0) {
          setActiveSeriesIdx(matchedIdx);
        }

        const primarySeries = seriesArr[initialSeriesIdx] || seriesArr[0];
        const primaryVol =
          (primarySeries && loadedVolumesMap[primarySeries.seriesInstanceUid]) ||
          Object.values(loadedVolumesMap)[0] ||
          (data.study.volumeProfile !== 'real_dicom'
            ? getOrBuildVolume(data.study.volumeProfile, data.study.studyInstanceUid, primarySeries?.seriesInstanceUid)
            : null);

        if (!primaryVol) {
          setStreamingError('Unable to assemble diagnostic pixel volume for this DICOM study.');
          return;
        }

        const requestedLayout = searchParams.get('layout') as LayoutMode | null;
        const validLayouts: LayoutMode[] = ['1x1', '1x2', '2x1', '2x2', '2x3', '3x3', 'mpr3', 'mpr3d'];
        if (requestedLayout && validLayouts.includes(requestedLayout)) {
          setLayout(requestedLayout);
        } else if (primaryVol.depth <= 2) {
          setLayout('1x1');
        }
        if (primaryVol.isCT) {
          setSegThreshMin(30);
          setSegThreshMax(85);
          setPreset3D(data.study.volumeProfile.includes('chest') ? 'soft_tissue' : 'bone');
        } else {
          setSegThreshMin(520);
          setSegThreshMax(1100);
          setPreset3D('brain_surface');
        }

        let parsedMeta: Record<string, any> = {};
        try {
          parsedMeta = JSON.parse(data.study.metadataJson || '{}');
        } catch {
          parsedMeta = {};
        }
        if (Array.isArray(parsedMeta.keyImages)) setKeyImages(parsedMeta.keyImages);

        const pr = parsedMeta.presentationState;
        setWw(pr?.ww || primarySeries?.windowWidth || primaryVol.defaultWW);
        setWl(pr?.wl || primarySeries?.windowCenter || primaryVol.defaultWL);
        if (pr?.imageSettings) setImageSettings({ ...DEFAULT_IMAGE_SETTINGS, ...pr.imageSettings });
        if (typeof pr?.invert === 'boolean') setInvert(pr.invert);
        if (typeof pr?.rotation === 'number') setRotation(pr.rotation);

        setSlices({
          Axial: Math.floor(primaryVol.depth / 2),
          Sagittal: Math.floor(primaryVol.width / 2),
          Coronal: Math.floor(primaryVol.height / 2),
        });
        setCrosshairVoxel({
          x: Math.floor(primaryVol.width / 2),
          y: Math.floor(primaryVol.height / 2),
          z: Math.floor(primaryVol.depth / 2),
        });

        const mapped: LocalMeasurement[] = (data.measurements || []).map((m: MeasurementRecord) => {
          let geomJson: any = {};
          try {
            geomJson = JSON.parse(m.geometryJson || '{}');
          } catch {
            geomJson = {};
          }
          return {
            id: `db-${m.id}`,
            dbId: m.id,
            plane: (m.plane as PlaneType) || 'Axial',
            sliceIndex: m.sliceIndex,
            toolType: m.toolType as DicomTool,
            points: geomJson.points || [],
            valueDisplay: m.valueDisplay,
            units: m.units,
            label: m.label || undefined,
            color: geomJson.color,
            hidden: Boolean(geomJson.hidden),
            locked: Boolean(geomJson.locked),
            selectedForReport: geomJson.selectedForReport !== false,
          };
        });
        setLocalMeasurements(mapped);
        setLoadProgress(100);
      } catch (err) {
        console.error(err);
        if (!cancelled) {
          setStreamingError(err instanceof Error ? err.message : 'Failed to stream DICOM instances from server vault.');
          setBannerMsg({ type: 'err', text: 'Failed to retrieve DICOM study from PACS server.' });
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setTimeout(() => setLoadProgress(null), 500);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [studyId]);

  const effectiveSeriesList: SeriesRecord[] = useMemo(() => {
    return customSeriesList || studyData?.series || [];
  }, [customSeriesList, studyData]);

  const activeSeriesMeta = effectiveSeriesList[activeSeriesIdx];

  const baseVolume: Volume3D | null = useMemo(() => {
    if (activeSeriesMeta && seriesVolumes[activeSeriesMeta.seriesInstanceUid]) {
      return seriesVolumes[activeSeriesMeta.seriesInstanceUid];
    }
    if (customVolume) return customVolume;
    const firstLoaded = Object.values(seriesVolumes)[0];
    if (firstLoaded) return firstLoaded;
    if (!studyData) return null;
    if (studyData.study.volumeProfile === 'real_dicom') return null;
    return getOrBuildVolume(
      studyData.study.volumeProfile,
      studyData.study.studyInstanceUid,
      activeSeriesMeta?.seriesInstanceUid,
    );
  }, [activeSeriesMeta, seriesVolumes, customVolume, studyData]);

  const volume: Volume3D | null = useMemo(() => {
    if (!baseVolume) return null;
    if (spacingMultiplier === 1) return baseVolume;
    return {
      ...baseVolume,
      pixelSpacingX: baseVolume.pixelSpacingX * spacingMultiplier,
      pixelSpacingY: baseVolume.pixelSpacingY * spacingMultiplier,
    };
  }, [baseVolume, spacingMultiplier]);

  const priorVolume: Volume3D | null = useMemo(() => {
    if (!activePrior) return null;
    return getOrBuildVolume(activePrior.study.volumeProfile, activePrior.study.studyInstanceUid);
  }, [activePrior]);

  // Initialize segmentation Uint8Array lazily matching volume size
  const ensureSegMask = useCallback((): Uint8Array | null => {
    if (!volume) return null;
    const len = volume.width * volume.height * volume.depth;
    if (!segMaskRef.current || segMaskRef.current.length !== len) {
      segMaskRef.current = new Uint8Array(len);
    }
    return segMaskRef.current;
  }, [volume]);

  const segStats = useMemo(() => {
    if (!volume || !segMaskRef.current) {
      return { voxelCount: 0, volumeMm3: 0, volumeCm3: 0, mean: 0, stdDev: 0, min: 0, max: 0 };
    }
    return computeLabelmapStats(volume, segMaskRef.current, 1);
  }, [volume, segMaskVersion]);

  // Cine Playback Loop (supports Loop / Sweep / Reverse + DICOM FrameTime hint)
  useEffect(() => {
    if (!cinePlaying || !volume) return;
    const geom = getPlaneGeometry(volume, activePlane);
    const maxS = geom.maxSlice;
    const intervalMs = Math.round(1000 / Math.max(1, cineFps));
    const timer = window.setInterval(() => {
      setSlices((prev) => {
        const cur = prev[activePlane];
        let next = cur;
        if (cineMode === 'loop') {
          next = (cur + 1) % (maxS + 1);
        } else if (cineMode === 'reverse') {
          next = cur - 1 < 0 ? maxS : cur - 1;
        } else {
          // Sweep back-and-forth
          if (cur >= maxS) sweepDirRef.current = -1;
          else if (cur <= 0) sweepDirRef.current = 1;
          next = Math.max(0, Math.min(maxS, cur + sweepDirRef.current));
        }
        return { ...prev, [activePlane]: next };
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [cinePlaying, cineFps, cineMode, activePlane, volume]);

  // Dual Monitor BroadcastChannel sync
  useEffect(() => {
    if (!studyData || typeof BroadcastChannel === 'undefined') return;
    const bc = new BroadcastChannel('bongo_viewer_sync');
    bc.postMessage({
      type: 'VIEWER_STATE',
      studyId: studyData.study.id,
      accession: studyData.order.accessionNumber,
      plane: activePlane,
      slice: slices[activePlane],
      ww,
      wl,
    });
    return () => bc.close();
  }, [studyData, activePlane, slices, ww, wl]);

  // Audit Export Helper
  const logExportAudit = useCallback(
    async (exportType: string, deidentified = false) => {
      try {
        await authFetch('/api/audit-logs/export', {
          method: 'POST',
          body: JSON.stringify({
            exportType,
            accessionNumber: studyData?.order.accessionNumber || 'LOCAL-DICOM',
            deidentified,
          }),
        });
      } catch {
        // non-blocking
      }
    },
    [studyData],
  );

  // Add Measurement + Persist to Cloud SQL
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
          label: m.label || '',
          valueDisplay: m.valueDisplay,
          units: m.units,
          geometry: {
            points: m.points,
            color: m.color,
            hidden: m.hidden,
            locked: m.locked,
            selectedForReport: m.selectedForReport !== false,
          },
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setLocalMeasurements((prev) =>
          prev.map((item) => (item.id === m.id ? { ...item, dbId: data.measurement.id } : item)),
        );
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleUpdateMeasurement = async (id: string, patch: Partial<LocalMeasurement>) => {
    const target = localMeasurements.find((x) => x.id === id);
    if (!target) return;
    const merged = { ...target, ...patch };
    setLocalMeasurements((prev) => prev.map((x) => (x.id === id ? merged : x)));
    if (merged.dbId) {
      await authFetch(`/api/measurements/${merged.dbId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          label: merged.label ?? '',
          valueDisplay: merged.valueDisplay,
          geometry: {
            points: merged.points,
            color: merged.color,
            hidden: merged.hidden,
            locked: merged.locked,
            selectedForReport: merged.selectedForReport !== false,
          },
        }),
      });
    }
  };

  const handleDeleteMeasurement = async (id: string) => {
    const target = localMeasurements.find((x) => x.id === id);
    if (!target || target.locked) return;
    setLocalMeasurements((prev) => prev.filter((x) => x.id !== id));
    if (target.dbId) {
      await authFetch(`/api/measurements/${target.dbId}`, { method: 'DELETE' });
    }
  };

  const handleUndo = () => {
    const first = localMeasurements[0];
    if (!first || first.locked) return;
    setRedoStack((r) => [first, ...r]);
    handleDeleteMeasurement(first.id);
  };

  const handleRedo = () => {
    const top = redoStack[0];
    if (!top) return;
    setRedoStack((r) => r.slice(1));
    handleAddMeasurement(top);
  };

  // Paint Segmentation Brush / Eraser on 3D Mask
  const handlePaintSegmentation = useCallback(
    (plane: PlaneType, sliceIdx: number, vx: number, vy: number, erase: boolean) => {
      if (!volume) return;
      const mask = ensureSegMask();
      if (!mask) return;
      const { width: W, height: H, depth: D } = volume;
      const r = segBrushRadius;
      const r2 = r * r;
      const val = erase ? 0 : 1;

      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy > r2) continue;
          const px = Math.round(vx + dx);
          const py = Math.round(vy + dy);
          if (plane === 'Axial') {
            if (px >= 0 && px < W && py >= 0 && py < H) {
              mask[sliceIdx * W * H + py * W + px] = val;
            }
          } else if (plane === 'Sagittal') {
            const z = D - 1 - py;
            if (px >= 0 && px < H && z >= 0 && z < D) {
              mask[z * W * H + px * W + sliceIdx] = val;
            }
          } else {
            const z = D - 1 - py;
            if (px >= 0 && px < W && z >= 0 && z < D) {
              mask[z * W * H + sliceIdx * W + px] = val;
            }
          }
        }
      }
      setSegMaskVersion((v) => v + 1);
    },
    [volume, ensureSegMask, segBrushRadius],
  );

  const handleSeedRegionGrow = useCallback(
    (plane: PlaneType, sliceIdx: number, vx: number, vy: number) => {
      if (!volume) return;
      const mask = ensureSegMask();
      if (!mask) return;
      let sx = Math.round(vx);
      let sy = Math.round(vy);
      let sz = sliceIdx;
      if (plane === 'Sagittal') {
        sz = volume.depth - 1 - sy;
        sy = sx;
        sx = sliceIdx;
      } else if (plane === 'Coronal') {
        sz = volume.depth - 1 - sy;
        sy = sliceIdx;
      }
      const added = applyRegionGrowing3D(volume, mask, sx, sy, sz, segGrowTol, 1);
      setSegMaskVersion((v) => v + 1);
      setBannerMsg({ type: 'info', text: `Region Grow segmented ${added.toLocaleString()} connected voxels (±${segGrowTol} tolerance).` });
    },
    [volume, ensureSegMask, segGrowTol],
  );

  // Flag & Persist Key Image / Presentation State
  const saveViewerState = async (nextKeys: KeyImageRecord[]) => {
    if (!studyData) return;
    await authFetch(`/api/studies/${studyData.study.id}/viewer-state`, {
      method: 'PATCH',
      body: JSON.stringify({
        keyImages: nextKeys,
        presentationState: {
          ww,
          wl,
          invert,
          rotation,
          flipH,
          flipV,
          projection,
          slabThickness,
          imageSettings,
          layout,
        },
        segmentationSummary: segStats.voxelCount > 0 ? segStats : undefined,
      }),
    });
  };

  const handleFlagKeyImage = async () => {
    const caption = window.prompt('Key Image caption:', `${activePlane} Key Finding`) || `${activePlane} Key Finding`;
    const newItem: KeyImageRecord = {
      id: `key-${Date.now()}`,
      plane: activePlane,
      sliceIndex: slices[activePlane],
      caption,
      createdAt: new Date().toISOString(),
      ww,
      wl,
    };
    const nextKeys = [newItem, ...keyImages];
    setKeyImages(nextKeys);
    await saveViewerState(nextKeys);
    setBannerMsg({ type: 'info', text: `Flagged ${activePlane} Slice #${slices[activePlane] + 1} as Key Image.` });
  };

  const handleSelectPriorStudy = async (prior: PriorStudyEntry) => {
    setActivePrior(prior);
    setLayout('1x2');
    if (!openRightSections.includes('prior_compare')) {
      setOpenRightSections((p) => [...p, 'prior_compare']);
    }
    const res = await authFetch(`/api/studies/${prior.study.id}`);
    if (res.ok) {
      const data = await res.json();
      setPriorMeasurements(data.measurements || []);
    }
    setBannerMsg({ type: 'info', text: `Loaded Prior Study ${prior.order.accessionNumber} in Side-by-Side Comparison.` });
  };

  // Exports (All Audited!)
  const handleExportPng = async () => {
    const c = exportCanvasRef.current;
    if (!c) return;
    const url = c.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `BongoIQ_${studyData?.order.accessionNumber || 'DICOM'}_${activePlane}_Im${slices[activePlane] + 1}.png`;
    a.click();
    await logExportAudit('EXPORT_PNG');
    setBannerMsg({ type: 'info', text: 'Diagnostic PNG exported & logged to HIPAA audit trail.' });
  };

  const handleExportCsv = async () => {
    const header = ['Plane', 'Slice', 'Tool', 'Value', 'Units', 'Label'].join(',');
    const rows = localMeasurements.map((m) =>
      [m.plane, m.sliceIndex + 1, m.toolType, `"${m.valueDisplay}"`, m.units, `"${m.label || ''}"`].join(','),
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `BongoIQ_Measurements_${studyData?.order.accessionNumber || 'Study'}.csv`;
    a.click();
    await logExportAudit('EXPORT_CSV');
    setBannerMsg({ type: 'info', text: 'Measurements CSV exported & logged.' });
  };

  const handleExportSrJson = async () => {
    const payload = {
      schema: 'BongoIQ-DICOM-SR-PR-v1',
      exportedAt: new Date().toISOString(),
      accessionNumber: studyData?.order.accessionNumber,
      modality: volume?.modality,
      calibrated: volume?.calibrated,
      pixelSpacingMm: volume ? [volume.pixelSpacingX, volume.pixelSpacingY] : [],
      presentationState: { ww, wl, invert, rotation, flipH, flipV, imageSettings },
      keyImages,
      measurements: localMeasurements.map(({ roiSamples: _drop, ...rest }) => rest),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `BongoIQ_SR_${studyData?.order.accessionNumber || 'Study'}.json`;
    a.click();
    await logExportAudit('EXPORT_SR_JSON');
    setBannerMsg({ type: 'info', text: 'DICOM SR / Presentation State JSON exported & logged.' });
  };

  const handleExportKeyImagesPdf = async () => {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    doc.setFontSize(15);
    doc.text('Bongo IQ — Viewer Pro Clinical Summary & Key Images', 40, 48);
    doc.setFontSize(10);
    doc.text(`Accession: ${studyData?.order.accessionNumber || 'LOCAL'}  |  Study: ${studyData?.order.studyDescription || 'DICOM'}`, 40, 68);
    doc.text(`Patient: ${studyData?.patient.fullName || 'De-identified'} (${studyData?.patient.patientCode || 'ANON'})`, 40, 84);
    const canvas = exportCanvasRef.current;
    if (canvas) {
      doc.addImage(canvas.toDataURL('image/png'), 'PNG', 40, 104, 280, 220);
    }
    let y = 348;
    doc.setFontSize(11);
    doc.text('Calibrated Measurements & Key Images:', 40, y);
    y += 18;
    doc.setFontSize(9);
    const lines = [
      ...keyImages.map((k) => `[KEY] ${k.plane} Im#${k.sliceIndex + 1} — ${k.caption}`),
      ...localMeasurements.map((m) => `${m.plane} Im#${m.sliceIndex + 1} [${m.toolType}]: ${m.valueDisplay}`),
    ];
    (lines.length > 0 ? lines : ['No measurements recorded.']).slice(0, 24).forEach((line) => {
      doc.text(`• ${line}`, 46, y);
      y += 14;
    });
    doc.save(`BongoIQ_KeyImages_${studyData?.order.accessionNumber || 'Study'}.pdf`);
    await logExportAudit('EXPORT_KEY_IMAGES_PDF');
    setBannerMsg({ type: 'info', text: 'Key Image Summary PDF downloaded & logged.' });
  };

  const handleExportDeidentifiedZip = async () => {
    const zip = new JSZip();
    const anonPayload = {
      schema: 'BongoIQ-Deidentified-Teaching-Export-v1',
      patientName: 'DE-IDENTIFIED',
      patientId: 'ANON-STUDY',
      dob: 'REMOVED',
      modality: volume?.modality,
      spacingMm: volume ? [volume.pixelSpacingX, volume.pixelSpacingY, volume.sliceThickness] : [],
      measurements: localMeasurements.map(({ roiSamples: _drop, ...rest }) => rest),
      keyImages,
    };
    zip.file('deidentified_study_sr.json', JSON.stringify(anonPayload, null, 2));
    const c = exportCanvasRef.current;
    if (c) {
      const b64 = c.toDataURL('image/png').split(',')[1];
      zip.file('deidentified_key_slice.png', b64, { base64: true });
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `BongoIQ_Deidentified_Teaching_${Date.now()}.zip`;
    a.click();
    await logExportAudit('EXPORT_DEIDENTIFIED_ZIP', true);
    setBannerMsg({ type: 'info', text: 'De-identified teaching ZIP exported (PHI scrubbed) & audited.' });
  };

  const handleSendToReportDraft = async (lines: string[]) => {
    if (!studyData) return;
    const res = await authFetch(`/api/studies/${studyData.study.id}/send-to-report`, {
      method: 'POST',
      body: JSON.stringify({ lines }),
    });
    if (res.ok) {
      setBannerMsg({ type: 'info', text: `Appended ${lines.length} calibrated lines to Radiologist Report Draft (not finalized).` });
    } else {
      const err = await res.json().catch(() => ({}));
      setBannerMsg({ type: 'warn', text: err.error || 'Could not append to report draft.' });
    }
  };

  // Fullscreen toggle
  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      rootRef.current?.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  }, []);

  // Reset View cleanly
  const resetView = useCallback(() => {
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
    setObliquePitch(0);
    setObliqueRoll(0);
    setImageSettings(DEFAULT_IMAGE_SETTINGS);
  }, [volume]);

  // Unified Dispatcher for Toolbar Menus & Shortcuts
  const handleSelectRegistryTool = useCallback(
    (tool: ViewerToolDefinition) => {
      setRecentTools((prev) => [tool.id, ...prev.filter((x) => x !== tool.id)].slice(0, 8));

      if (tool.actionToolId) {
        setActiveTool(tool.actionToolId as DicomTool);
        if (tool.id.startsWith('seg_') && !openRightSections.includes('segmentation')) {
          setOpenRightSections((p) => ['segmentation', ...p]);
        }
        return;
      }

      if (!volume) return;
      const geom = getPlaneGeometry(volume, activePlane);
      const curSlice = slices[activePlane];

      switch (tool.id) {
        case 'zoom_in': setZoom((z) => Math.min(8, Number((z * 1.25).toFixed(2)))); break;
        case 'zoom_out': setZoom((z) => Math.max(0.4, Number((z * 0.8).toFixed(2)))); break;
        case 'fit_viewport': setZoom(1.0); setPan({ x: 0, y: 0 }); break;
        case 'actual_size': setZoom(1.65); setPan({ x: 0, y: 0 }); break;
        case 'first_slice': setSlices((p) => ({ ...p, [activePlane]: 0 })); break;
        case 'last_slice': setSlices((p) => ({ ...p, [activePlane]: geom.maxSlice })); break;
        case 'prev_slice': setSlices((p) => ({ ...p, [activePlane]: Math.max(0, curSlice - 1) })); break;
        case 'next_slice': setSlices((p) => ({ ...p, [activePlane]: Math.min(geom.maxSlice, curSlice + 1) })); break;
        case 'jump_slice': {
          const val = window.prompt(`Jump to slice (1..${geom.maxSlice + 1}):`, String(curSlice + 1));
          const n = val ? parseInt(val, 10) : NaN;
          if (Number.isFinite(n)) setSlices((p) => ({ ...p, [activePlane]: Math.max(0, Math.min(geom.maxSlice, n - 1)) }));
          break;
        }
        case 'reset_view': resetView(); break;
        case 'fullscreen': toggleFullscreen(); break;
        case 'auto_window': {
          const s = extractSlice2D(volume, activePlane, curSlice, projection, slabThickness);
          const opt = computeAutoWindow(s.values, volume.isCT);
          setWw(opt.ww);
          setWl(opt.wl);
          break;
        }
        case 'preset_brain': setWw(80); setWl(40); break;
        case 'preset_stroke': setWw(40); setWl(35); break;
        case 'preset_bone': setWw(2500); setWl(480); break;
        case 'preset_lung': setWw(1500); setWl(-600); break;
        case 'preset_mediastinum': setWw(350); setWl(50); break;
        case 'preset_soft': setWw(400); setWl(40); break;
        case 'preset_liver': setWw(150); setWl(30); break;
        case 'invert': setInvert((v) => !v); break;
        case 'lut_pipeline': {
          const order: LutMode[] = ['voi_linear', 'voi_sigmoid', 'presentation'];
          const next = order[(order.indexOf(imageSettings.lutMode) + 1) % order.length];
          setImageSettings((s) => ({ ...s, lutMode: next }));
          break;
        }
        case 'colormap': {
          const maps: ColorMapId[] = ['grayscale', 'hot_iron', 'pet_rainbow', 'viridis', 'bone'];
          const next = maps[(maps.indexOf(imageSettings.colorMap) + 1) % maps.length];
          setImageSettings((s) => ({ ...s, colorMap: next }));
          break;
        }
        case 'gamma_bc':
          setRightCollapsed(false);
          if (!openRightSections.includes('dicom_info')) setOpenRightSections((p) => ['dicom_info', ...p]);
          break;
        case 'rotate_cw': setRotation((r) => (r + 90) % 360); break;
        case 'rotate_ccw': setRotation((r) => (r + 270) % 360); break;
        case 'flip_h': setFlipH((v) => !v); break;
        case 'flip_v': setFlipV((v) => !v); break;
        case 'shutter': {
          const shapes: ShutterShape[] = ['none', 'circle', 'rect'];
          const next = shapes[(shapes.indexOf(imageSettings.shutter) + 1) % shapes.length];
          setImageSettings((s) => ({ ...s, shutter: next }));
          break;
        }
        case 'overlay': setShowOverlay((v) => !v); break;
        case 'interpolation': setImageSettings((s) => ({ ...s, interpolation: !s.interpolation })); break;
        case 'edge_enhance': setImageSettings((s) => ({ ...s, edgeEnhance: !s.edgeEnhance })); break;
        case 'noise_reduce': setImageSettings((s) => ({ ...s, noiseReduce: !s.noiseReduce })); break;
        case 'ruler_ref': setShowReferenceRuler((v) => !v); break;
        case 'key_image': handleFlagKeyImage(); break;
        case 'save_pr': saveViewerState(keyImages).then(() => setBannerMsg({ type: 'info', text: 'Presentation State saved to Cloud SQL.' })); break;
        case 'mpr_orthogonal': setLayout('mpr3'); setShowCrosshair(true); break;
        case 'mpr_oblique':
          setObliquePitch((p) => (p === 0 ? 15 : 0));
          setObliqueRoll((r) => (r === 0 ? -10 : 0));
          setRightCollapsed(false);
          if (!openRightSections.includes('dicom_info')) setOpenRightSections((p) => ['dicom_info', ...p]);
          break;
        case 'mpr_curved': setLayout('1x2'); setActiveTool('cpr_path'); break;
        case 'proj_mip': setProjection('MIP'); break;
        case 'proj_minip': setProjection('MinIP'); break;
        case 'proj_avgip': setProjection('AvgIP'); break;
        case 'slab_thick': {
          const nxt = slabThickness >= 15 ? 3 : slabThickness + 4;
          setSlabThickness(nxt);
          if (projection === 'Normal') setProjection('MIP');
          break;
        }
        case 'vr_3d': setSurfaceMode3D(false); setLayout('mpr3d'); break;
        case 'sr_3d': setSurfaceMode3D(true); setLayout('mpr3d'); break;
        case 'clip_3d': setLayout('mpr3d'); setClipZ3D((z) => (z === 100 ? 70 : 100)); break;
        case 'seg_threshold':
        case 'neuro_ventricle_seg':
          setRightCollapsed(false);
          if (!openRightSections.includes('segmentation')) setOpenRightSections((p) => ['segmentation', ...p]);
          break;
        case 'seg_interpolate': {
          const mask = ensureSegMask();
          if (mask) {
            const added = interpolateAxialMaskSlices(volume, mask, 1);
            setSegMaskVersion((v) => v + 1);
            setBannerMsg({ type: 'info', text: `Interpolated ${added} intermediate slice voxels across Z.` });
          }
          break;
        }
        case 'seg_export': {
          const mask = ensureSegMask();
          if (mask) {
            const payload = exportSegmentationJson(volume, mask);
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `BongoIQ_SEG_${studyData?.order.accessionNumber || 'Vol'}.json`;
            a.click();
            logExportAudit('EXPORT_SEG_JSON');
          }
          break;
        }
        case 'compare_side':
          if (studyData?.priorStudies && studyData.priorStudies.length > 0) {
            handleSelectPriorStudy(studyData.priorStudies[0]);
          } else {
            setLayout('1x2');
            setBannerMsg({ type: 'warn', text: 'No prior study linked to this patient; showing dual current viewports.' });
          }
          break;
        case 'compare_sync': setSyncComparison((v) => !v); break;
        case 'compare_fusion':
          setRightCollapsed(false);
          if (!openRightSections.includes('prior_compare')) setOpenRightSections((p) => ['prior_compare', ...p]);
          setFusionOpacity((o) => (o === 0 ? 0.45 : 0));
          break;
        case 'onc_recist':
          setActiveTool('bidirectional');
          setRightCollapsed(false);
          if (!openRightSections.includes('prior_compare')) setOpenRightSections((p) => ['prior_compare', ...p]);
          break;
        case 'layout_1x1': setLayout('1x1'); break;
        case 'layout_1x2': setLayout('1x2'); break;
        case 'layout_2x1': setLayout('2x1'); break;
        case 'layout_2x2': setLayout('2x2'); break;
        case 'layout_2x3': setLayout('2x3'); break;
        case 'layout_3x3': setLayout('3x3'); break;
        case 'layout_mpr3': setLayout('mpr3'); setShowCrosshair(true); break;
        case 'layout_mpr3d': setLayout('mpr3d'); setShowCrosshair(true); break;
        case 'layout_dual_monitor':
          if (studyData?.order.id) {
            window.open(`/workstation/${studyData.order.id}`, 'bongo_reporting_window', 'width=1280,height=860');
          }
          break;
        case 'export_png': handleExportPng(); break;
        case 'export_key_images': handleExportKeyImagesPdf(); break;
        case 'export_csv': handleExportCsv(); break;
        case 'export_sr_json': handleExportSrJson(); break;
        case 'export_deid': handleExportDeidentifiedZip(); break;
        case 'export_send_report': {
          const lines = localMeasurements.map((m) => `${m.plane} Im#${m.sliceIndex + 1} [${m.toolType}]: ${m.valueDisplay}`);
          if (lines.length > 0) handleSendToReportDraft(lines);
          else setBannerMsg({ type: 'warn', text: 'Create calibrated measurements first before sending to report draft.' });
          break;
        }
        case 'export_print':
          logExportAudit('EXPORT_PRINT');
          window.print();
          break;
        default:
          break;
      }
    },
    [
      volume,
      activePlane,
      slices,
      projection,
      slabThickness,
      imageSettings,
      openRightSections,
      keyImages,
      studyData,
      localMeasurements,
      ensureSegMask,
      logExportAudit,
      resetView,
      toggleFullscreen,
    ],
  );

  // Global Keyboard Shortcuts (skip when focused on inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        setCinePlaying((p) => !p);
        return;
      }
      if (!volume) return;
      const geom = getPlaneGeometry(volume, activePlane);
      const cur = slices[activePlane];

      switch (e.key.toLowerCase()) {
        case 'v': setActiveTool('pointer'); break;
        case 'h': setActiveTool('pan'); break;
        case 'z': setActiveTool('zoom'); break;
        case 'w': setActiveTool('wwwl'); break;
        case 's': setActiveTool('scroll'); break;
        case 'm': setActiveTool(e.shiftKey ? 'magnifier_adv' : 'magnifier'); break;
        case 'l': setActiveTool('length'); break;
        case 'b': setActiveTool('bidirectional'); break;
        case 'g': setActiveTool('angle'); break;
        case 'e': setActiveTool('ellipse'); break;
        case 'p': setActiveTool('probe'); break;
        case 't': setActiveTool('text'); break;
        case 'n': setActiveTool('arrow'); break;
        case 'c': setActiveTool('crosshair'); setShowCrosshair(true); break;
        case 'i': setInvert((v) => !v); break;
        case 'o': setShowOverlay((v) => !v); break;
        case 'r': resetView(); break;
        case 'k': handleFlagKeyImage(); break;
        case '3': setLayout('mpr3'); setShowCrosshair(true); break;
        case '4': setLayout('mpr3d'); setShowCrosshair(true); break;
        case '[': setRotation((r) => (r + 270) % 360); break;
        case ']': setRotation((r) => (r + 90) % 360); break;
        case 'arrowup':
        case 'arrowleft':
          e.preventDefault();
          setSlices((p) => ({ ...p, [activePlane]: Math.max(0, cur - 1) }));
          break;
        case 'arrowdown':
        case 'arrowright':
          e.preventDefault();
          setSlices((p) => ({ ...p, [activePlane]: Math.min(geom.maxSlice, cur + 1) }));
          break;
        case 'home':
          setSlices((p) => ({ ...p, [activePlane]: 0 }));
          break;
        case 'end':
          setSlices((p) => ({ ...p, [activePlane]: geom.maxSlice }));
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [volume, activePlane, slices, resetView]);

  // Local DICOM Part 10 Upload Handler (multi-series + multi-syntax)
  const handleLocalDicomUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setLoadProgress(25);
    const res = await parseDicomFiles(Array.from(fileList));
    setLoadProgress(85);
    if (res.seriesGroups.length > 0) {
      const nextMap: Record<string, Volume3D> = {};
      const nextSeriesRows: SeriesRecord[] = res.seriesGroups.map((g, idx) => {
        nextMap[g.seriesInstanceUid] = g.volume;
        if (studyData?.study.studyInstanceUid) {
          registerUploadedSeriesVolume(studyData.study.studyInstanceUid, g.seriesInstanceUid, g.volume);
        }
        const firstInst = g.instances[0];
        return {
          id: 9000 + idx,
          studyId: studyData?.study.id || 0,
          seriesInstanceUid: g.seriesInstanceUid,
          seriesNumber: g.seriesNumber,
          seriesDescription: g.seriesDescription,
          modality: g.modality,
          plane: g.plane,
          instanceCount: g.sliceCount,
          sliceThickness: g.volume.sliceThickness,
          pixelSpacingX: g.volume.pixelSpacingX,
          pixelSpacingY: g.volume.pixelSpacingY,
          windowWidth: g.volume.defaultWW,
          windowCenter: g.volume.defaultWL,
          trMs: firstInst?.trMs ?? null,
          teMs: firstInst?.teMs ?? null,
          tiMs: null,
          kvp: firstInst?.kvp ?? null,
          orientationCosines: firstInst?.orientationCosines || '1\\0\\0\\0\\1\\0',
          transferSyntaxUid: g.transferSyntaxUid,
          photometricInterpretation: g.photometricInterpretation,
          isRealDicom: true,
          studyDateDicom: firstInst?.studyDate || '',
        };
      });

      const primary = res.seriesGroups[0].volume;
      setSeriesVolumes(nextMap);
      setCustomSeriesList(nextSeriesRows);
      setCustomVolume(primary);
      setActiveSeriesIdx(0);
      setStreamingError(null);
      setWw(primary.defaultWW);
      setWl(primary.defaultWL);
      setLayout(primary.depth <= 2 ? '1x1' : 'mpr3d');
      setSlices({
        Axial: Math.floor(primary.depth / 2),
        Sagittal: Math.floor(primary.width / 2),
        Coronal: Math.floor(primary.height / 2),
      });
      setCrosshairVoxel({
        x: Math.floor(primary.width / 2),
        y: Math.floor(primary.height / 2),
        z: Math.floor(primary.depth / 2),
      });
      const totalSlices = res.seriesGroups.reduce((acc, g) => acc + g.sliceCount, 0);
      setBannerMsg({
        type: res.corrupted > 0 || res.mismatchedPatients ? 'warn' : 'info',
        text: `Loaded ${res.seriesGroups.length} real DICOM series (${totalSlices} frames)${res.duplicates ? ` · ${res.duplicates} dup skipped` : ''}${res.corrupted ? ` · ${res.corrupted} skipped` : ''}`,
      });
    } else {
      const firstErr = res.parsed.find((p) => !p.valid)?.error || 'No supported DICOM image frames found in selection.';
      setBannerMsg({ type: 'err', text: firstErr });
    }
    setLoadProgress(null);
  };

  if (loading || !studyData || !volume) {
    return (
      <div className="min-h-screen bg-[#031522] text-white flex flex-col items-center justify-center p-6 text-center max-w-lg mx-auto">
        {loading && <div className="w-12 h-12 rounded-full border-4 border-[#00D9F5] border-t-transparent animate-spin mb-4" />}
        <p className={`font-mono text-sm ${streamingError ? 'text-red-300' : 'text-[#00D9F5]'}`}>
          {loading
            ? `Streaming & decoding DICOM volume${loadProgress ? ` (${loadProgress}%)` : ''}…`
            : streamingError || 'DICOM Study not found or access restricted.'}
        </p>
        {!loading && (
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="mt-4 px-4 py-2 rounded-lg bg-[#087CF0] text-xs font-semibold hover:bg-[#00D9F5] hover:text-[#031522]"
          >
            Go Back
          </button>
        )}
      </div>
    );
  }

  const patientInfo = {
    name: studyData.patient.fullName,
    id: studyData.patient.patientCode,
    ageSex: `${studyData.patient.age}Y / ${studyData.patient.sex}`,
    accession: studyData.order.accessionNumber,
    studyDate: new Date(studyData.order.studyDate).toLocaleDateString('en-IN'),
    studyDesc: studyData.order.studyDescription,
  };

  const activeGeom = getPlaneGeometry(volume, activePlane);
  const activeSliceValues = extractSlice2D(volume, activePlane, slices[activePlane], projection, slabThickness).values;

  const renderTileCanvas = (
    tileIndex: number,
    tilePlane: PlaneType,
    compact = false,
    overrideSlice?: number,
    tileVolume: Volume3D = volume,
    isCprTile = false,
  ) => {
    const geom = getPlaneGeometry(tileVolume, tilePlane);
    const sIdx =
      overrideSlice !== undefined
        ? Math.max(0, Math.min(geom.maxSlice, overrideSlice))
        : Math.max(0, Math.min(geom.maxSlice, slices[tilePlane]));
    return (
      <DicomViewportCanvas
        key={`tile-${tileIndex}-${tilePlane}-${tileVolume.id}-${isCprTile ? 'cpr' : '2d'}`}
        volume={tileVolume}
        plane={tilePlane}
        sliceIndex={sIdx}
        onSliceChange={(next) => {
          setActiveTileIdx(tileIndex);
          setActivePlane(tilePlane);
          setSlices((prev) => ({ ...prev, [tilePlane]: next }));
        }}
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
        onCrosshairMove={(next) => {
          setCrosshairVoxel(next);
          setSlices({ Axial: next.z, Sagittal: next.x, Coronal: next.y });
        }}
        measurements={localMeasurements}
        onAddMeasurement={handleAddMeasurement}
        patientInfo={patientInfo}
        seriesInfo={effectiveSeriesList[activeSeriesIdx]}
        compact={compact}
        isActive={activeTileIdx === tileIndex}
        onActivate={() => {
          setActiveTileIdx(tileIndex);
          setActivePlane(tilePlane);
        }}
        imageSettings={imageSettings}
        obliquePitch={tileIndex === 0 ? obliquePitch : 0}
        obliqueRoll={tileIndex === 0 ? obliqueRoll : 0}
        isCPR={isCprTile}
        cprPath={cprPath}
        onUpdateCprPath={setCprPath}
        showReferenceRuler={showReferenceRuler}
        segMask={segMaskRef.current}
        segMaskVersion={segMaskVersion}
        segColor={segColor}
        segOpacity={segOpacity}
        segBrushRadius={segBrushRadius}
        onPaintSegmentation={handlePaintSegmentation}
        onSeedRegionGrow={handleSeedRegionGrow}
        onCalibrateSpacing={(factor) => {
          setSpacingMultiplier((m) => m * factor);
          setBannerMsg({ type: 'info', text: `Recalibrated pixel spacing (×${factor.toFixed(3)}).` });
        }}
        fusionVolume={tileIndex === 0 ? priorVolume : null}
        fusionOpacity={tileIndex === 0 ? fusionOpacity : 0}
        fusionOffset={fusionOffset}
        onDropSeries={(seriesIdx, droppedPlane) => {
          setActiveSeriesIdx(seriesIdx);
          setTilePlanes((p) => ({ ...p, [tileIndex]: droppedPlane }));
          setActivePlane(droppedPlane);
          const s = effectiveSeriesList[seriesIdx];
          const nextVol = (s && seriesVolumes[s.seriesInstanceUid]) || volume;
          setSlices({
            Axial: Math.floor(nextVol.depth / 2),
            Sagittal: Math.floor(nextVol.width / 2),
            Coronal: Math.floor(nextVol.height / 2),
          });
          setWw(s?.windowWidth || nextVol.defaultWW);
          setWl(s?.windowCenter || nextVol.defaultWL);
        }}
        canvasExportRef={exportCanvasRef}
      />
    );
  };

  return (
    <div
      ref={rootRef}
      className="h-screen w-screen bg-[#031522] text-slate-100 flex flex-col overflow-hidden"
    >
      {/* Row 1: Top Brand + Modality Strip + Quick Actions */}
      <ViewerTopBar
        activeModality={studyData.order.modality}
        studyDescription={studyData.order.studyDescription}
        accessionNumber={studyData.order.accessionNumber}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
        onOpenLayoutMenu={() => setExternalOpenMenu('Layout')}
        onOpenRegistryModal={() => setShowRegistryModal(true)}
        onUploadLocalDicom={handleLocalDicomUpload}
        userName={user?.fullName || 'Dr. Radiologist'}
        userRole={user?.role || 'Radiologist'}
        notificationCount={studyData.order.criticalFinding ? 1 : 0}
      />

      {/* Row 2: Compact Single-Row Dropdown Menu Toolbar */}
      <ViewerDropdownToolbar
        activeToolId={activeTool}
        studyModality={studyData.order.modality}
        favorites={favorites}
        recentTools={recentTools}
        hiddenGroups={hiddenGroups}
        externalOpenGroup={externalOpenMenu}
        onExternalOpenHandled={() => setExternalOpenMenu(null)}
        onToggleFavorite={(toolId) => {
          setFavorites((prev) => {
            const next = prev.includes(toolId) ? prev.filter((x) => x !== toolId) : [...prev, toolId];
            localStorage.setItem('bongo_viewer_favorites', JSON.stringify(next));
            return next;
          });
        }}
        onToggleGroupVisibility={(g) => {
          setHiddenGroups((prev) => {
            const next = prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g];
            localStorage.setItem('bongo_viewer_hidden_menus', JSON.stringify(next));
            return next;
          });
        }}
        onSelectTool={handleSelectRegistryTool}
        onNavigateHome={() => navigate(-1)}
      />

      {/* Non-intrusive Status / Calibration Notice Banner */}
      {bannerMsg && (
        <div
          className={`px-3 py-1 text-xs flex items-center justify-between gap-2 shrink-0 border-b ${
            bannerMsg.type === 'err'
              ? 'bg-red-950/80 border-red-500/40 text-red-200'
              : bannerMsg.type === 'warn'
                ? 'bg-amber-950/80 border-amber-500/40 text-amber-200'
                : 'bg-[#082B40] border-[#00D9F5]/40 text-[#00D9F5]'
          }`}
        >
          <span>{bannerMsg.text}</span>
          <button type="button" onClick={() => setBannerMsg(null)} className="hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main 3-Column Workspace matching Poster */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* LEFT PANEL */}
        <ViewerLeftPanel
          collapsed={leftCollapsed}
          onToggleCollapse={() => setLeftCollapsed((v) => !v)}
          widthPx={leftWidth}
          onResizeWidth={setLeftWidth}
          volume={volume}
          patient={studyData.patient}
          order={studyData.order}
          seriesList={effectiveSeriesList}
          seriesVolumes={seriesVolumes}
          isDemoVolume={!volume.isRealDicom}
          activeSeriesIdx={activeSeriesIdx}
          onSelectSeries={(idx, plane) => {
            setActiveSeriesIdx(idx);
            setActivePlane(plane);
            setTilePlanes((p) => ({ ...p, [activeTileIdx]: plane }));
            const s = effectiveSeriesList[idx];
            const nextVol = (s && seriesVolumes[s.seriesInstanceUid]) || volume;
            setSlices({
              Axial: Math.floor(nextVol.depth / 2),
              Sagittal: Math.floor(nextVol.width / 2),
              Coronal: Math.floor(nextVol.height / 2),
            });
            setCrosshairVoxel({
              x: Math.floor(nextVol.width / 2),
              y: Math.floor(nextVol.height / 2),
              z: Math.floor(nextVol.depth / 2),
            });
            setWw(s?.windowWidth || nextVol.defaultWW);
            setWl(s?.windowCenter || nextVol.defaultWL);
          }}
          priorStudies={studyData.priorStudies || []}
          activePriorStudyId={activePrior?.study.id ?? null}
          onSelectPriorStudy={handleSelectPriorStudy}
          onNavigateStudy={(id) => navigate(`/viewer/${id}`)}
          onToggle3DLayout={() => setLayout((l) => (l === 'mpr3d' ? '1x1' : 'mpr3d'))}
          is3DActive={layout === 'mpr3d'}
        />

        {/* CENTER PURE BLACK DIAGNOSTIC VIEWPORT GRID */}
        <main className="flex-1 bg-black p-1.5 min-w-0 min-h-0 overflow-hidden">
          {layout === '1x1' && (
            <div className="w-full h-full">
              {renderTileCanvas(0, tilePlanes[0] || activePlane, false)}
            </div>
          )}

          {layout === '1x2' && (
            <div className="w-full h-full grid grid-cols-2 gap-1.5">
              {renderTileCanvas(0, 'Axial', false)}
              {activePrior && priorVolume
                ? renderTileCanvas(1, syncComparison ? activePlane : 'Axial', false, undefined, priorVolume)
                : activeTool === 'cpr_path'
                  ? renderTileCanvas(1, 'Coronal', false, undefined, volume, true)
                  : renderTileCanvas(1, 'Sagittal', false)}
            </div>
          )}

          {layout === '2x1' && (
            <div className="w-full h-full grid grid-rows-2 gap-1.5">
              {renderTileCanvas(0, 'Axial', true)}
              {renderTileCanvas(1, 'Coronal', true)}
            </div>
          )}

          {layout === '2x2' && (
            <div className="w-full h-full grid grid-cols-2 grid-rows-2 gap-1.5">
              {renderTileCanvas(0, tilePlanes[0] || 'Axial', true)}
              {renderTileCanvas(1, tilePlanes[1] || 'Sagittal', true)}
              {renderTileCanvas(2, tilePlanes[2] || 'Coronal', true)}
              {renderTileCanvas(3, 'Axial', true, Math.max(0, slices.Axial - 2))}
            </div>
          )}

          {layout === '2x3' && (
            <div className="w-full h-full grid grid-cols-3 grid-rows-2 gap-1.5">
              {[0, 1, 2, 3, 4, 5].map((idx) =>
                renderTileCanvas(idx, activePlane, true, Math.min(activeGeom.maxSlice, slices[activePlane] + idx - 2)),
              )}
            </div>
          )}

          {layout === '3x3' && (
            <div className="w-full h-full grid grid-cols-3 grid-rows-3 gap-1">
              {Array.from({ length: 9 }, (_, idx) =>
                renderTileCanvas(idx, activePlane, true, Math.max(0, Math.min(activeGeom.maxSlice, slices[activePlane] + idx - 4))),
              )}
            </div>
          )}

          {layout === 'mpr3' && (
            <div className="w-full h-full grid grid-cols-12 gap-1.5">
              <div className="col-span-7 h-full">{renderTileCanvas(0, 'Axial', false)}</div>
              <div className="col-span-5 grid grid-rows-2 gap-1.5 h-full">
                {renderTileCanvas(1, 'Sagittal', true)}
                {renderTileCanvas(2, 'Coronal', true)}
              </div>
            </div>
          )}

          {layout === 'mpr3d' && (
            <div className="w-full h-full grid grid-cols-12 gap-1.5">
              {/* Primary Diagnostic Viewport matching Poster */}
              <div className="col-span-12 md:col-span-8 lg:col-span-8 h-full min-h-0">
                {renderTileCanvas(0, tilePlanes[0] || activePlane, false)}
              </div>
              {/* Right Secondary Stack: Axial / Sagittal / Coronal / 3D Volume matching Poster */}
              <div className="hidden md:grid md:col-span-4 lg:col-span-4 grid-rows-4 gap-1.5 h-full min-h-0">
                {renderTileCanvas(1, 'Axial', true)}
                {renderTileCanvas(2, 'Sagittal', true)}
                {renderTileCanvas(3, 'Coronal', true)}
                <Volume3DViewport
                  volume={volume}
                  preset={preset3D}
                  onChangePreset={setPreset3D}
                  surfaceMode={surfaceMode3D}
                  onToggleSurfaceMode={setSurfaceMode3D}
                  clipZ={clipZ3D}
                  onChangeClipZ={setClipZ3D}
                  clipX={clipX3D}
                  onChangeClipX={setClipX3D}
                  opacityScale={opacity3D}
                  onChangeOpacityScale={setOpacity3D}
                  compact
                />
              </div>
            </div>
          )}
        </main>

        {/* RIGHT INFO & ANALYSIS PANEL */}
        <ViewerRightPanel
          collapsed={rightCollapsed}
          onToggleCollapse={() => setRightCollapsed((v) => !v)}
          widthPx={rightWidth}
          onResizeWidth={setRightWidth}
          openSections={openRightSections}
          onToggleSection={(sec) =>
            setOpenRightSections((p) => (p.includes(sec) ? p.filter((x) => x !== sec) : [...p, sec]))
          }
          volume={volume}
          activePlane={activePlane}
          sliceIndex={slices[activePlane]}
          sliceValues={activeSliceValues}
          activeToolId={activeTool}
          measurements={localMeasurements}
          canUndo={localMeasurements.length > 0 && !localMeasurements[0]?.locked}
          canRedo={redoStack.length > 0}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onSelectTool={(id) => setActiveTool(id as DicomTool)}
          onUpdateMeasurement={handleUpdateMeasurement}
          onDeleteMeasurement={handleDeleteMeasurement}
          onJumpToMeasurement={(m) => {
            setActivePlane(m.plane);
            setSlices((p) => ({ ...p, [m.plane]: m.sliceIndex }));
          }}
          onSendSelectedToReport={handleSendToReportDraft}
          canSendToReport={Boolean(user?.canAccessRadiologist || user?.canAccessAdmin)}
          keyImages={keyImages}
          onFlagKeyImage={handleFlagKeyImage}
          onJumpToKeyImage={(k) => {
            setActivePlane(k.plane);
            setSlices((p) => ({ ...p, [k.plane]: k.sliceIndex }));
            setWw(k.ww);
            setWl(k.wl);
          }}
          onRemoveKeyImage={async (id) => {
            const next = keyImages.filter((k) => k.id !== id);
            setKeyImages(next);
            await saveViewerState(next);
          }}
          imageSettings={imageSettings}
          onChangeImageSettings={(patch) => setImageSettings((s) => ({ ...s, ...patch }))}
          obliquePitch={obliquePitch}
          obliqueRoll={obliqueRoll}
          onChangeOblique={(p, r) => {
            setObliquePitch(p);
            setObliqueRoll(r);
          }}
          showReferenceRuler={showReferenceRuler}
          onToggleReferenceRuler={() => setShowReferenceRuler((v) => !v)}
          segBrushRadius={segBrushRadius}
          onChangeSegBrushRadius={setSegBrushRadius}
          segOpacity={segOpacity}
          onChangeSegOpacity={setSegOpacity}
          segColor={segColor}
          onChangeSegColor={setSegColor}
          segThreshMin={segThreshMin}
          segThreshMax={segThreshMax}
          onChangeSegThresh={(min, max) => {
            setSegThreshMin(min);
            setSegThreshMax(max);
          }}
          segGrowTolerance={segGrowTol}
          onChangeSegGrowTolerance={setSegGrowTol}
          segStats={segStats}
          onApplyThresholdSeg={(sliceOnly) => {
            const mask = ensureSegMask();
            if (!mask || !volume) return;
            const added = applyThresholdSegmentation(
              volume,
              mask,
              segThreshMin,
              segThreshMax,
              1,
              sliceOnly ? { plane: activePlane, sliceIndex: slices[activePlane] } : undefined,
            );
            setSegMaskVersion((v) => v + 1);
            setBannerMsg({ type: 'info', text: `Threshold segmented ${added.toLocaleString()} voxels.` });
          }}
          onInterpolateSeg={() => {
            const mask = ensureSegMask();
            if (!mask || !volume) return;
            const added = interpolateAxialMaskSlices(volume, mask, 1);
            setSegMaskVersion((v) => v + 1);
            setBannerMsg({ type: 'info', text: `Interpolated ${added.toLocaleString()} intermediate voxels across Z slices.` });
          }}
          onClearSeg={() => {
            if (segMaskRef.current) segMaskRef.current.fill(0);
            setSegMaskVersion((v) => v + 1);
          }}
          onExportSegJson={() => {
            const mask = ensureSegMask();
            if (!mask || !volume) return;
            const payload = exportSegmentationJson(volume, mask);
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `BongoIQ_SEG_${studyData.order.accessionNumber}.json`;
            a.click();
            logExportAudit('EXPORT_SEG_JSON');
          }}
          hasPriorVolume={Boolean(priorVolume)}
          syncComparison={syncComparison}
          onToggleSyncComparison={() => setSyncComparison((v) => !v)}
          fusionOpacity={fusionOpacity}
          onChangeFusionOpacity={setFusionOpacity}
          fusionOffset={fusionOffset}
          onChangeFusionOffset={setFusionOffset}
          priorMeasurements={priorMeasurements.map((m) => ({
            id: m.id,
            toolType: m.toolType,
            valueDisplay: m.valueDisplay,
            plane: m.plane,
          }))}
          patientInfo={patientInfo}
          seriesMeta={effectiveSeriesList[activeSeriesIdx]}
          validationNotes={studyData.study.validationNotes}
          onOpenMetadataModal={() => setShowMetadataModal(true)}
          onOpenRegistryModal={() => setShowRegistryModal(true)}
        />
      </div>

      {/* Bottom Cine & Status Bar matching Poster */}
      <ViewerCineBar
        currentSlice={slices[activePlane]}
        totalSlices={activeGeom.maxSlice + 1}
        onSliceChange={(next) => setSlices((p) => ({ ...p, [activePlane]: next }))}
        cinePlaying={cinePlaying}
        onToggleCine={() => setCinePlaying((p) => !p)}
        onStopCine={() => {
          setCinePlaying(false);
          setSlices((p) => ({ ...p, [activePlane]: 0 }));
        }}
        cineMode={cineMode}
        onChangeCineMode={setCineMode}
        cineFps={cineFps}
        onChangeCineFps={setCineFps}
        projection={projection}
        onChangeProjection={setProjection}
        layout={layout}
        onChangeLayout={(l) => {
          setLayout(l);
          if (l === 'mpr3' || l === 'mpr3d') setShowCrosshair(true);
        }}
        onToggleFullscreen={toggleFullscreen}
        studyTitle={studyData.order.studyDescription}
        patientCode={studyData.patient.patientCode}
        calibrated={volume.calibrated}
        loadingProgress={loadProgress}
      />

      {/* DICOM Metadata Inspector Modal */}
      {showMetadataModal && (() => {
        const curSeries = effectiveSeriesList[activeSeriesIdx];
        const tsUid = volume.transferSyntaxUid || curSeries?.transferSyntaxUid || studyData.study.transferSyntaxUid || '1.2.840.10008.1.2.1';
        const curInst = studyData.instances?.find((inst) => inst.seriesId === curSeries?.id) || studyData.instances?.[0];
        return (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-2xl bg-[#031522] border border-[#00D9F5]/40 rounded-2xl p-5 text-xs space-y-3 max-h-[85vh] overflow-auto">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <div>
                  <h3 className="font-display font-bold text-sm text-white">DICOM Part 10 Metadata Inspector</h3>
                  <div className="text-[10px] font-mono text-slate-400">
                    {volume.isRealDicom ? 'Real Clinical DICOM Part 10' : 'Demo Volume'}
                    {studyData.study.isAnonymized ? ' · PHI Anonymized' : ''}
                  </div>
                </div>
                <button type="button" onClick={() => setShowMetadataModal(false)} className="text-slate-400 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px] bg-[#061E30] p-3 rounded-xl border border-white/10">
                <div>(0010,0020) Patient ID: <span className="text-white">{studyData.study.isAnonymized ? 'ANON-REDACTED' : studyData.patient.patientCode}</span></div>
                <div>(0010,0010) Patient: <span className="text-white">{studyData.study.isAnonymized ? 'DE-IDENTIFIED' : `${studyData.patient.fullName} (${studyData.patient.age}${studyData.patient.sex})`}</span></div>
                <div>(0008,0020) Study Date: <span className="text-slate-200">{volume.studyDate || curSeries?.studyDateDicom || patientInfo.studyDate}</span></div>
                <div>(0008,0060) Modality: <span className="text-[#00D9F5]">{volume.modality}</span></div>
                <div className="sm:col-span-2">(0008,1030) Study Desc: <span className="text-slate-200">{volume.studyDescription || patientInfo.studyDesc}</span></div>
                <div className="sm:col-span-2">(0008,103E) Series Desc: <span className="text-slate-200">{curSeries?.seriesDescription || '—'}</span></div>
                <div>(0018,0050) Slice Thickness: <span className="text-[#FFAA00]">{volume.sliceThickness.toFixed(2)} mm</span></div>
                <div>(0028,0030) Pixel Spacing: <span className="text-[#FFAA00]">{volume.pixelSpacingX.toFixed(3)} \ {volume.pixelSpacingY.toFixed(3)} mm</span></div>
                <div>(0028,0004) Photometric: <span className="text-slate-200">{volume.photometricInterpretation || curSeries?.photometricInterpretation || 'MONOCHROME2'}</span></div>
                <div>Matrix Volume: <span className="text-slate-200">{volume.width} × {volume.height} × {volume.depth}</span></div>
                <div className="sm:col-span-2">(0002,0010) Transfer Syntax: <span className="text-[#00D9F5]">{tsUid} ({describeTransferSyntax(tsUid)})</span></div>
                <div className="sm:col-span-2">(0020,0037) Image Orientation: <span className="text-slate-300">{curSeries?.orientationCosines || volume.orientationCosines.join('\\')}</span></div>
                <div className="sm:col-span-2">(0020,0032) Image Position: <span className="text-slate-300">{curInst?.imagePositionPatient || volume.imagePositionPatient || '—'}</span></div>
                <div className="sm:col-span-2">(0020,000D) Study UID: <span className="text-slate-300 break-all">{studyData.study.studyInstanceUid}</span></div>
                <div className="sm:col-span-2">(0020,000E) Series UID: <span className="text-slate-300 break-all">{curSeries?.seriesInstanceUid || volume.seriesInstanceUid || '—'}</span></div>
              </div>
              <pre className="p-3 rounded-xl bg-black border border-white/10 text-[10px] font-mono text-slate-300 overflow-x-auto">
                {studyData.study.metadataJson}
              </pre>
            </div>
          </div>
        );
      })()}

      {/* Tool Validation Registry Modal */}
      <ToolRegistryModal open={showRegistryModal} onClose={() => setShowRegistryModal(false)} />
    </div>
  );
}
