// src/components/DoctorImageReviewDrawer.tsx
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileEdit,
  FileText,
  History,
  LayoutGrid,
  Maximize2,
  Minimize2,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  SunMedium,
  X,
} from 'lucide-react';
import { DicomViewportCanvas, type LocalMeasurement } from './DicomViewportCanvas';
import { useAuth } from '../context/AuthContext';
import {
  buildSeriesVolumesFromParsedDicoms,
  getOrBuildVolume,
  getPlaneGeometry,
  getUploadedVolume,
  parseSingleDicomBytes,
  registerUploadedSeriesVolume,
  type ParsedDicomFile,
  type PlaneType,
  type Volume3D,
} from '../lib/dicomEngine';
import { authFetch } from '../lib/firebase';
import { generateClinicalReportPdf } from '../lib/pdfReport';
import type {
  DicomInstanceRecord,
  OrderRecord,
  OrganizationRecord,
  ReportRecord,
  ReportVersionRecord,
  SeriesRecord,
  TimelineRecord,
} from '../types/bongo';

type HangingLayout = '1x1' | '1x2' | '2x2';

interface TileAssignment {
  seriesIdx: number;
  plane: PlaneType;
}

interface DoctorImageReviewDrawerProps {
  order: OrderRecord;
  mode?: 'admin' | 'client' | 'radiologist' | 'customer';
  onClose: () => void;
  onOrderUpdated?: () => void;
}

const PRESETS = [
  { label: 'Default', ww: 0, wl: 0 },
  { label: 'Brain', ww: 80, wl: 40 },
  { label: 'Bone', ww: 2500, wl: 480 },
  { label: 'Lung', ww: 1500, wl: -600 },
  { label: 'Soft', ww: 400, wl: 40 },
];

export function DoctorImageReviewDrawer({
  order,
  mode = 'client',
  onClose,
  onOrderUpdated,
}: DoctorImageReviewDrawerProps) {
  const { profile } = useAuth();
  const navigate = useNavigate();

  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [streamError, setStreamError] = useState<string | null>(null);

  const [patient, setPatient] = useState<{
    fullName: string;
    patientCode: string;
    age: number;
    sex: string;
    phone: string;
  } | null>(null);
  const [organization, setOrganization] = useState<OrganizationRecord | null>(null);
  const [study, setStudy] = useState<{ id: number; studyInstanceUid: string; volumeProfile: string } | null>(null);
  const [arrangedSeries, setArrangedSeries] = useState<SeriesRecord[]>([]);
  const [seriesVolumes, setSeriesVolumes] = useState<Record<string, Volume3D>>({});
  const [report, setReport] = useState<ReportRecord | null>(null);
  const [timeline, setTimeline] = useState<TimelineRecord[]>([]);
  const [reportVersions, setReportVersions] = useState<ReportVersionRecord[]>([]);

  // Image arrangement state
  const [hangingLayout, setHangingLayout] = useState<HangingLayout>('1x2');
  const [activeSlot, setActiveSlot] = useState(0);
  const [tileAssignments, setTileAssignments] = useState<TileAssignment[]>([
    { seriesIdx: 0, plane: 'Axial' },
    { seriesIdx: 0, plane: 'Sagittal' },
    { seriesIdx: 0, plane: 'Coronal' },
    { seriesIdx: 0, plane: 'Axial' },
  ]);
  const [sliceMap, setSliceMap] = useState<Record<number, number>>({ 0: 32, 1: 64, 2: 64, 3: 32 });
  const [ww, setWw] = useState(400);
  const [wl, setWl] = useState(40);
  const [invert, setInvert] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [localMeasurements] = useState<LocalMeasurement[]>([]);

  // Doctor report review / inline editing state
  const [rightTab, setRightTab] = useState<'review' | 'timeline' | 'versions'>('review');
  const [editFindings, setEditFindings] = useState('');
  const [editImpression, setEditImpression] = useState('');
  const [editRecommendations, setEditRecommendations] = useState('');
  const [confirmReviewSign, setConfirmReviewSign] = useState(false);
  const [savingReport, setSavingReport] = useState(false);
  const [reviewMsg, setReviewMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const canDoctorReview = Boolean(profile?.canAccessRadiologist);
  const isFinalized = report?.status === 'Finalized' || report?.status === 'Amended';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setStreamError(null);
    setReviewMsg(null);
    setConfirmReviewSign(false);

    (async () => {
      try {
        const qs = mode === 'customer' ? '?mode=customer' : '';
        const ordRes = await authFetch(`/api/orders/${order.id}${qs}`);
        if (!ordRes.ok) throw new Error('Unable to load order & report details.');
        const data = await ordRes.json();
        if (!active) return;

        setPatient(data.patient);
        setOrganization(data.organization);
        setStudy(data.study);
        const sList: SeriesRecord[] = data.series || [];
        setArrangedSeries(sList);
        setReport(data.report);
        setTimeline(data.timeline || []);
        setReportVersions(data.reportVersions || []);

        setEditFindings(data.report?.findings || '');
        setEditImpression(data.report?.impression || '');
        setEditRecommendations(data.report?.recommendations || '');

        // Initialize 4 viewport slots cleanly across available series/planes
        const defaultPlanes: PlaneType[] = ['Axial', 'Sagittal', 'Coronal', 'Axial'];
        setTileAssignments(
          [0, 1, 2, 3].map((slot) => {
            const targetSeriesIdx = sList.length > 1 ? slot % sList.length : 0;
            const targetPlane = (sList[targetSeriesIdx]?.plane as PlaneType) || defaultPlanes[slot];
            return { seriesIdx: targetSeriesIdx, plane: sList.length > 1 ? targetPlane : defaultPlanes[slot] };
          }),
        );

        const volMap: Record<string, Volume3D> = {};
        if (data.study) {
          for (const s of sList) {
            const cached = getUploadedVolume(data.study.studyInstanceUid, s.seriesInstanceUid);
            if (cached) volMap[s.seriesInstanceUid] = cached;
          }

          if (data.study.volumeProfile === 'real_dicom') {
            const missing = sList.length === 0 || sList.some((s) => !volMap[s.seriesInstanceUid]);
            if (missing) {
              const stRes = await authFetch(`/api/studies/${data.study.id}`);
              if (stRes.ok) {
                const stData = await stRes.json();
                const insts: DicomInstanceRecord[] = stData.instances || [];
                const parsed: ParsedDicomFile[] = [];
                for (let i = 0; i < insts.length; i += 6) {
                  const batch = insts.slice(i, i + 6);
                  const res = await Promise.all(
                    batch.map(async (inst) => {
                      const fr = await authFetch(`/api/dicom-instances/${inst.id}/file`);
                      if (!fr.ok) throw new Error(`Stream error (${fr.status})`);
                      const buf = await fr.arrayBuffer();
                      return parseSingleDicomBytes(new Uint8Array(buf), inst.fileName);
                    }),
                  );
                  parsed.push(...res);
                }
                const groups = buildSeriesVolumesFromParsedDicoms(parsed);
                for (const g of groups) {
                  volMap[g.seriesInstanceUid] = g.volume;
                  registerUploadedSeriesVolume(data.study.studyInstanceUid, g.seriesInstanceUid, g.volume);
                }
              }
            }
            if (Object.keys(volMap).length === 0) {
              setStreamError('Real DICOM files not available in vault for this study.');
            }
          } else {
            const demoVol = getOrBuildVolume(data.study.volumeProfile, data.study.studyInstanceUid);
            for (const s of sList) {
              volMap[s.seriesInstanceUid] = demoVol;
            }
          }

          if (!active) return;
          setSeriesVolumes(volMap);

          const firstVol =
            (sList[0] && volMap[sList[0].seriesInstanceUid]) ||
            Object.values(volMap)[0] ||
            (data.study.volumeProfile !== 'real_dicom'
              ? getOrBuildVolume(data.study.volumeProfile, data.study.studyInstanceUid)
              : null);

          if (firstVol) {
            setWw(sList[0]?.windowWidth || firstVol.defaultWW);
            setWl(sList[0]?.windowCenter || firstVol.defaultWL);
            setSliceMap({
              0: Math.floor(getPlaneGeometry(firstVol, 'Axial').maxSlice / 2),
              1: Math.floor(getPlaneGeometry(firstVol, 'Sagittal').maxSlice / 2),
              2: Math.floor(getPlaneGeometry(firstVol, 'Coronal').maxSlice / 2),
              3: Math.floor(getPlaneGeometry(firstVol, 'Axial').maxSlice / 2),
            });
          }
        }
      } catch (err) {
        if (active) {
          setStreamError(err instanceof Error ? err.message : 'Unable to load review panel');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [order.id, mode]);

  const primaryVolume: Volume3D | null = useMemo(() => {
    const firstSeries = arrangedSeries[0];
    if (firstSeries && seriesVolumes[firstSeries.seriesInstanceUid]) {
      return seriesVolumes[firstSeries.seriesInstanceUid];
    }
    const anyVol = Object.values(seriesVolumes)[0];
    if (anyVol) return anyVol;
    if (study && study.volumeProfile !== 'real_dicom') {
      return getOrBuildVolume(study.volumeProfile, study.studyInstanceUid);
    }
    return null;
  }, [arrangedSeries, seriesVolumes, study]);

  const moveSeries = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= arrangedSeries.length) return;
    const copy = [...arrangedSeries];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    setArrangedSeries(copy);
  };

  const assignSeriesToActiveSlot = (seriesIdx: number) => {
    const s = arrangedSeries[seriesIdx];
    const plane = (s?.plane as PlaneType) || 'Axial';
    setTileAssignments((prev) => prev.map((t, i) => (i === activeSlot ? { seriesIdx, plane } : t)));
    const vol = (s && seriesVolumes[s.seriesInstanceUid]) || primaryVolume;
    if (vol) {
      const g = getPlaneGeometry(vol, plane);
      setSliceMap((prev) => ({ ...prev, [activeSlot]: Math.floor(g.maxSlice / 2) }));
      setWw(s?.windowWidth || vol.defaultWW);
      setWl(s?.windowCenter || vol.defaultWL);
    }
  };

  const setActiveSlotPlane = (plane: PlaneType) => {
    setTileAssignments((prev) => prev.map((t, i) => (i === activeSlot ? { ...t, plane } : t)));
    const slotSeries = arrangedSeries[tileAssignments[activeSlot]?.seriesIdx ?? 0];
    const vol = (slotSeries && seriesVolumes[slotSeries.seriesInstanceUid]) || primaryVolume;
    if (vol) {
      const g = getPlaneGeometry(vol, plane);
      setSliceMap((prev) => ({ ...prev, [activeSlot]: Math.floor(g.maxSlice / 2) }));
    }
  };

  const applyPreset = (p: { label: string; ww: number; wl: number }) => {
    if (p.label === 'Default' && primaryVolume) {
      setWw(primaryVolume.defaultWW);
      setWl(primaryVolume.defaultWL);
    } else {
      setWw(p.ww);
      setWl(p.wl);
    }
  };

  const openArrangedInViewer = () => {
    if (!study) return;
    const slotSeries = arrangedSeries[tileAssignments[activeSlot]?.seriesIdx ?? 0];
    const qp = new URLSearchParams({
      layout: hangingLayout,
      ...(slotSeries ? { seriesUid: slotSeries.seriesInstanceUid } : {}),
    });
    navigate(`/viewer/${study.id}?${qp.toString()}`);
  };

  const handleSaveDoctorDraft = async () => {
    if (!canDoctorReview || isFinalized) return;
    setSavingReport(true);
    setReviewMsg(null);
    try {
      const res = await authFetch(`/api/reports/${order.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          clinicalInfo: report?.clinicalInfo || order.clinicalHistory || '',
          indication: report?.indication || order.indication || '',
          technique: report?.technique || `${order.modality} multiplanar acquisition`,
          comparison: report?.comparison || 'None available.',
          findings: editFindings,
          impression: editImpression,
          recommendations: editRecommendations,
          criticalFinding: report?.criticalFinding || false,
          criticalFindingNote: report?.criticalFindingNote || '',
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to save draft');
      setReport(d.report);
      setReviewMsg({ type: 'ok', text: 'Doctor review draft saved to Cloud SQL.' });
      onOrderUpdated?.();
    } catch (e) {
      setReviewMsg({ type: 'err', text: e instanceof Error ? e.message : 'Save failed' });
    } finally {
      setSavingReport(false);
    }
  };

  const handleDoctorSignOff = async () => {
    if (!canDoctorReview || isFinalized) return;
    if (!confirmReviewSign) {
      setReviewMsg({ type: 'err', text: 'Please check the clinical sign-off confirmation box first.' });
      return;
    }
    if (!editFindings.trim() || !editImpression.trim()) {
      setReviewMsg({ type: 'err', text: 'Findings and Impression are required to finalize & sign.' });
      return;
    }
    setSavingReport(true);
    setReviewMsg(null);
    try {
      const res = await authFetch(`/api/reports/${order.id}/sign`, {
        method: 'POST',
        body: JSON.stringify({
          clinicalInfo: report?.clinicalInfo || order.clinicalHistory || '',
          indication: report?.indication || order.indication || '',
          technique: report?.technique || `${order.modality} multiplanar acquisition`,
          comparison: report?.comparison || 'None available.',
          findings: editFindings,
          impression: editImpression,
          recommendations: editRecommendations,
          criticalFinding: report?.criticalFinding || false,
          criticalFindingNote: report?.criticalFindingNote || '',
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Sign-off failed');
      setReport(d.report);
      setReviewMsg({
        type: 'ok',
        text: `Report finalized & signed (${d.report.verificationHash}).`,
      });
      onOrderUpdated?.();
    } catch (e) {
      setReviewMsg({ type: 'err', text: e instanceof Error ? e.message : 'Sign-off failed' });
    } finally {
      setSavingReport(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!report) return;
    await generateClinicalReportPdf({
      order,
      report,
      organization,
    });
  };

  const visibleSlots = hangingLayout === '1x1' ? [0] : hangingLayout === '1x2' ? [0, 1] : [0, 1, 2, 3];

  return (
    <section
      aria-label="Doctor Image Arrangement and Report Review Workspace"
      className={
        expanded
          ? 'fixed inset-3 z-50 rounded-2xl bg-[#031522] border border-[#00D9F5]/45 text-white shadow-2xl flex flex-col overflow-hidden'
          : 'rounded-2xl bg-[#031522] border border-[#00D9F5]/40 text-white shadow-xl flex flex-col overflow-hidden'
      }
    >
      {/* Workspace Header */}
      <div className="px-4 py-3 bg-[#061E30] border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono font-bold text-xs text-[#00D9F5]">{order.accessionNumber}</span>
            <span className="text-sm font-display font-bold text-white truncate">
              {patient?.fullName || order.patientName} · {order.studyDescription}
            </span>
            <span className="text-[11px] font-mono text-slate-300">
              {order.modality} · {arrangedSeries.length} series
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            Doctor Workspace: Arrange DICOM hanging slots &amp; planes on the left, review or sign clinical findings on the right
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {study && (
            <button
              type="button"
              onClick={openArrangedInViewer}
              className="px-3 py-1.5 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Open in Viewer Pro ({hangingLayout})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? 'Dock inside section' : 'Expand full-screen workspace'}
            className="px-2.5 py-1.5 rounded-lg bg-[#082B40] border border-white/15 text-xs font-semibold text-slate-200 hover:text-white flex items-center gap-1"
          >
            {expanded ? <Minimize2 className="w-3.5 h-3.5 text-[#00D9F5]" /> : <Maximize2 className="w-3.5 h-3.5 text-[#00D9F5]" />}
            <span>{expanded ? 'Collapse View' : 'Expand View'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Doctor Review Workspace"
            className="p-1.5 rounded-lg bg-[#082B40] border border-white/15 text-slate-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className={`grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0 ${expanded ? 'overflow-hidden' : 'min-h-[540px]'}`}>
        {/* LEFT (7 cols): Interactive DICOM Image Arrangement Studio */}
        <div className="lg:col-span-7 bg-black flex flex-col border-b lg:border-b-0 lg:border-r border-white/10 min-h-[420px]">
          {/* Arrangement Controls Bar */}
          <div className="px-3 py-2 bg-[#061E30]/95 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            {/* Grid Hanging Selector */}
            <div className="flex items-center gap-1">
              <LayoutGrid className="w-3.5 h-3.5 text-[#00D9F5] mr-1" />
              {(['1x1', '1x2', '2x2'] as HangingLayout[]).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => {
                    setHangingLayout(l);
                    if (activeSlot >= (l === '1x1' ? 1 : l === '1x2' ? 2 : 4)) setActiveSlot(0);
                  }}
                  className={`px-2 py-1 rounded font-mono font-semibold ${
                    hangingLayout === l ? 'bg-[#087CF0] text-white' : 'bg-[#031522] text-slate-300 hover:text-white'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>

            {/* Active Slot Plane Switcher */}
            <div className="flex items-center gap-1">
              <span className="text-slate-400 mr-1">Slot #{activeSlot + 1}:</span>
              {(['Axial', 'Sagittal', 'Coronal'] as PlaneType[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setActiveSlotPlane(p)}
                  className={`px-2 py-1 rounded font-semibold ${
                    tileAssignments[activeSlot]?.plane === p
                      ? 'bg-[#00D9F5] text-[#031522]'
                      : 'bg-[#031522] text-slate-300 hover:text-white'
                  }`}
                >
                  {p.slice(0, 3)}
                </button>
              ))}
            </div>

            {/* Quick WW/WL Presets */}
            <div className="flex items-center gap-1 flex-wrap">
              <SunMedium className="w-3.5 h-3.5 text-[#FFAA00]" />
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className="px-2 py-0.5 rounded bg-[#031522] border border-white/10 text-slate-200 hover:border-[#00D9F5]"
                >
                  {p.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setInvert((v) => !v)}
                className={`px-2 py-0.5 rounded border ${
                  invert ? 'bg-[#FFAA00]/20 border-[#FFAA00] text-[#FFAA00]' : 'bg-[#031522] border-white/10 text-slate-300'
                }`}
              >
                Invert
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                  setInvert(false);
                  if (primaryVolume) {
                    setWw(primaryVolume.defaultWW);
                    setWl(primaryVolume.defaultWL);
                  }
                }}
                title="Reset View"
                className="p-1 rounded bg-[#031522] text-slate-300 hover:text-white"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Series Hanging Queue Strip (Reorder & Pin into Active Slot) */}
          {arrangedSeries.length > 0 && (
            <div className="px-3 py-2 bg-[#041624] border-b border-white/10 flex items-center gap-2 overflow-x-auto text-[11px]">
              <span className="text-slate-400 font-semibold shrink-0 flex items-center gap-1">
                <SlidersHorizontal className="w-3 h-3 text-[#00D9F5]" />
                <span>Arrange Series:</span>
              </span>
              {arrangedSeries.map((s, idx) => {
                const isPinned = tileAssignments[activeSlot]?.seriesIdx === idx;
                return (
                  <div
                    key={s.id}
                    className={`flex items-center gap-1 rounded-lg border px-2 py-1 shrink-0 ${
                      isPinned
                        ? 'bg-[#082B40] border-[#00D9F5] text-white'
                        : 'bg-[#031522] border-white/10 text-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => assignSeriesToActiveSlot(idx)}
                      title={`Assign Series #${s.seriesNumber} to Viewport Slot #${activeSlot + 1}`}
                      className="text-left font-medium hover:text-[#00D9F5]"
                    >
                      <span className="font-mono text-[#00D9F5] mr-1">Se#{s.seriesNumber}</span>
                      <span>{s.seriesDescription}</span>
                      <span className="text-slate-400 ml-1">({s.instanceCount})</span>
                    </button>
                    {arrangedSeries.length > 1 && (
                      <div className="flex items-center border-l border-white/10 pl-1 ml-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveSeries(idx, -1)}
                          title="Move earlier in hanging order"
                          className="p-0.5 hover:text-[#00D9F5] disabled:opacity-30"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === arrangedSeries.length - 1}
                          onClick={() => moveSeries(idx, 1)}
                          title="Move later in hanging order"
                          className="p-0.5 hover:text-[#00D9F5] disabled:opacity-30"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Live Multi-Tile Viewport Grid */}
          <div className="flex-1 p-2 min-h-[300px] overflow-hidden">
            {loading ? (
              <div className="h-full flex items-center justify-center text-xs font-mono text-[#00D9F5]">
                Loading DICOM series &amp; calibrated volume…
              </div>
            ) : streamError || !primaryVolume ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-4 text-xs text-red-300">
                <p>{streamError || 'No image volume attached to this study.'}</p>
              </div>
            ) : (
              <div
                className={`w-full h-full grid gap-1.5 ${
                  hangingLayout === '1x1'
                    ? 'grid-cols-1'
                    : hangingLayout === '1x2'
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : 'grid-cols-2 grid-rows-2'
                }`}
              >
                {visibleSlots.map((slotIdx) => {
                  const assign = tileAssignments[slotIdx] || { seriesIdx: 0, plane: 'Axial' as PlaneType };
                  const slotSeries = arrangedSeries[assign.seriesIdx] || arrangedSeries[0];
                  const tileVol = (slotSeries && seriesVolumes[slotSeries.seriesInstanceUid]) || primaryVolume;
                  const geom = getPlaneGeometry(tileVol, assign.plane);
                  const currentSlice = Math.max(0, Math.min(geom.maxSlice, sliceMap[slotIdx] ?? Math.floor(geom.maxSlice / 2)));

                  return (
                    <div key={slotIdx} className="flex flex-col min-h-[160px] h-full">
                      <div className="flex-1 min-h-0">
                        <DicomViewportCanvas
                          volume={tileVol}
                          plane={assign.plane}
                          sliceIndex={currentSlice}
                          onSliceChange={(next) => setSliceMap((p) => ({ ...p, [slotIdx]: next }))}
                          activeTool="wwwl"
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
                          rotation={0}
                          flipH={false}
                          flipV={false}
                          projection="Normal"
                          slabThickness={1}
                          showOverlay
                          showCrosshair={false}
                          crosshairVoxel={{ x: 64, y: 64, z: currentSlice }}
                          measurements={localMeasurements}
                          onAddMeasurement={() => {}}
                          patientInfo={{
                            name: patient?.fullName || order.patientName,
                            id: patient?.patientCode || order.patientCode,
                            ageSex: `${order.patientAge}/${order.patientSex}`,
                            accession: order.accessionNumber,
                            studyDate: new Date(order.studyDate).toLocaleDateString('en-IN'),
                            studyDesc: order.studyDescription,
                          }}
                          seriesInfo={slotSeries}
                          compact={hangingLayout !== '1x1'}
                          isActive={activeSlot === slotIdx}
                          onActivate={() => setActiveSlot(slotIdx)}
                        />
                      </div>
                      <div className="px-2 py-1 bg-[#061E30] border-x border-b border-white/10 flex items-center gap-2">
                        <span className="text-[10px] font-mono text-[#00D9F5] shrink-0">
                          Slot {slotIdx + 1} · {assign.plane.slice(0, 3)}
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={geom.maxSlice}
                          value={currentSlice}
                          onChange={(e) => setSliceMap((p) => ({ ...p, [slotIdx]: Number(e.target.value) }))}
                          className="flex-1 accent-[#00D9F5]"
                        />
                        <span className="text-[10px] font-mono text-slate-300 tabular-nums shrink-0">
                          {currentSlice + 1}/{geom.maxSlice + 1}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT (5 cols): Doctor Clinical Report Review & Sign-Off Panel */}
        <div className="lg:col-span-5 bg-white text-slate-900 flex flex-col min-h-0 overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg text-[11px] font-semibold">
              {[
                { id: 'review' as const, label: 'Report Review' },
                { id: 'timeline' as const, label: `Timeline (${timeline.length})` },
                { id: 'versions' as const, label: `Versions (${reportVersions.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setRightTab(t.id)}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    rightTab === t.id ? 'bg-white text-[#061E30] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              {canDoctorReview && (
                <button
                  type="button"
                  onClick={() => navigate(`/radiologist/report/${order.id}`)}
                  className="px-2.5 py-1 rounded-lg bg-[#061E30] hover:bg-[#0B344D] text-white text-[11px] font-semibold flex items-center gap-1"
                >
                  <FileEdit className="w-3 h-3 text-[#00D9F5]" />
                  <span>Full Workstation</span>
                </button>
              )}
              {report && isFinalized && (
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="px-2.5 py-1 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white text-[11px] font-semibold flex items-center gap-1"
                >
                  <Download className="w-3 h-3" />
                  <span>PDF</span>
                </button>
              )}
            </div>
          </div>

          {reviewMsg && (
            <div
              className={`px-4 py-2 text-xs font-medium border-b shrink-0 ${
                reviewMsg.type === 'err'
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
              }`}
            >
              {reviewMsg.text}
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
            {rightTab === 'review' && (
              <>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] text-slate-500">Clinical Review Status</div>
                    <div className="font-bold text-[#061E30] flex items-center gap-1.5">
                      {isFinalized ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-[#F59E0B]" />
                      )}
                      <span>{report ? `${report.status} (v${report.version})` : order.status}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-500">Reporting Specialist</div>
                    <div className="font-semibold text-slate-800">
                      {report?.signedByName || order.assignedRadiologistName}
                    </div>
                  </div>
                </div>

                {canDoctorReview && !isFinalized ? (
                  <div className="space-y-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Findings (Doctor Review)</label>
                      <textarea
                        rows={6}
                        value={editFindings}
                        onChange={(e) => setEditFindings(e.target.value)}
                        placeholder="Review arranged DICOM images and document objective findings..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:border-[#087CF0]"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#061E30] mb-1">Impression</label>
                      <textarea
                        rows={3}
                        value={editImpression}
                        onChange={(e) => setEditImpression(e.target.value)}
                        placeholder="Concise diagnostic impression..."
                        className="w-full rounded-lg border border-blue-300 bg-blue-50/40 px-3 py-2 text-xs font-semibold focus:outline-none focus:border-[#087CF0]"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-600 mb-1">Recommendations</label>
                      <textarea
                        rows={2}
                        value={editRecommendations}
                        onChange={(e) => setEditRecommendations(e.target.value)}
                        placeholder="Optional follow-up or clinical correlation..."
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#087CF0]"
                      />
                    </div>

                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={confirmReviewSign}
                          onChange={(e) => setConfirmReviewSign(e.target.checked)}
                          className="rounded border-slate-300 text-[#087CF0]"
                        />
                        <span>Confirm clinical review &amp; digitally sign finalized report</span>
                      </label>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={savingReport}
                          onClick={handleSaveDoctorDraft}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-semibold flex items-center gap-1"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Save Review Draft</span>
                        </button>
                        <button
                          type="button"
                          disabled={savingReport}
                          onClick={handleDoctorSignOff}
                          className="px-3 py-1.5 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white font-semibold flex items-center gap-1 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Sign &amp; Deliver</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : !report ? (
                  <div className="py-10 text-center space-y-2">
                    <Clock className="w-7 h-7 text-amber-500 mx-auto" />
                    <div className="font-display font-bold text-sm text-slate-900">Awaiting Radiologist Review</div>
                    <p className="text-slate-500 max-w-sm mx-auto">
                      This study is currently <strong>{order.status}</strong>. Final signed findings will appear here once approved by the specialist.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {report.technique && (
                      <div>
                        <div className="text-[11px] font-bold text-slate-500 uppercase">Technique</div>
                        <p className="text-slate-800 mt-0.5 whitespace-pre-line">{report.technique}</p>
                      </div>
                    )}
                    <div>
                      <div className="text-[11px] font-bold text-slate-500 uppercase">Findings</div>
                      <div className="text-slate-800 mt-0.5 leading-relaxed whitespace-pre-line">{report.findings}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200">
                      <div className="text-[11px] font-bold text-[#061E30] uppercase">Impression</div>
                      <div className="font-semibold text-[#061E30] mt-0.5 whitespace-pre-line">{report.impression}</div>
                    </div>
                    {report.recommendations && (
                      <div>
                        <div className="text-[11px] font-bold text-slate-500 uppercase">Recommendations</div>
                        <p className="text-slate-800 mt-0.5 whitespace-pre-line">{report.recommendations}</p>
                      </div>
                    )}
                    {report.verificationHash && (
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-mono">
                        <span className="flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-[#087CF0]" />
                          {report.verificationHash}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            navigate(mode === 'customer' ? `/customer/reports/${order.id}` : `/client/reports/${order.id}`)
                          }
                          className="font-sans font-semibold text-[#087CF0] hover:underline flex items-center gap-1"
                        >
                          <FileText className="w-3 h-3" />
                          <span>Full Report Page</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {rightTab === 'timeline' && (
              <div className="space-y-3">
                {timeline.map((item) => (
                  <div key={item.id} className="flex gap-2.5 pb-2.5 border-b border-slate-100 last:border-0">
                    <History className="w-3.5 h-3.5 text-[#087CF0] shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <div className="flex items-center justify-between gap-2 font-semibold text-slate-900">
                        <span>
                          {item.previousStatus ? `${item.previousStatus} → ` : ''}
                          {item.newStatus}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {new Date(item.createdAt).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="text-slate-600 mt-0.5">{item.note}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">Actor: {item.actorName}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {rightTab === 'versions' && (
              <div className="space-y-2.5">
                {reportVersions.length === 0 ? (
                  <div className="text-center text-slate-500 py-8">No signed report revisions yet.</div>
                ) : (
                  reportVersions.map((v) => (
                    <div key={v.id} className="p-3 rounded-lg border border-slate-200 space-y-1">
                      <div className="flex items-center justify-between font-bold text-[#061E30]">
                        <span>
                          Version v{v.version} · {v.changeType}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {new Date(v.createdAt).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="text-slate-600">{v.changeReason}</div>
                      <div className="text-[10px] text-slate-400">Signed by: {v.authorName}</div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
