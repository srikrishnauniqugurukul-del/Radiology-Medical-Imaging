// src/pages/RadiologistWorkstationPage.tsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  FilePlus2,
  FileText,
  Mic,
  MicOff,
  RotateCcw,
  Ruler,
  Save,
  Search,
  Sparkles,
  Star,
  SunMedium,
  ZoomIn,
} from 'lucide-react';
import { BongoLogo } from '../components/BongoLogo';
import { DicomViewportCanvas, type DicomTool, type LocalMeasurement } from '../components/DicomViewportCanvas';
import { authFetch } from '../lib/firebase';
import { getOrBuildVolume, getPlaneGeometry, type PlaneType } from '../lib/dicomEngine';
import { generateClinicalReportPdf } from '../lib/pdfReport';
import type { OrderRecord, OrganizationRecord, ReportRecord, SeriesRecord, TemplateRecord } from '../types/bongo';

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [idx: number]: {
      isFinal: boolean;
      [alt: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const SAVED_PHRASES = [
  'Correlate clinically and with laboratory parameters.',
  'Follow-up imaging recommended after clinical treatment.',
  'No acute intracranial hemorrhage, mass effect, or midline shift.',
  'Disc desiccation with mild posterior annular bulge.',
  'Comparison with prior imaging is advised when available.',
];

export function RadiologistWorkstationPage() {
  const { id } = useParams(); // orderId
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [organization, setOrganization] = useState<OrganizationRecord | null>(null);
  const [study, setStudy] = useState<{ id: number; studyInstanceUid: string; volumeProfile: string } | null>(null);
  const [seriesList, setSeriesList] = useState<SeriesRecord[]>([]);
  const [report, setReport] = useState<ReportRecord | null>(null);
  const [templates, setTemplates] = useState<TemplateRecord[]>([]);

  // Embedded DICOM viewer state
  const [plane, setPlane] = useState<PlaneType>('Axial');
  const [sliceIdx, setSliceIdx] = useState(32);
  const [activeTool, setActiveTool] = useState<DicomTool>('wwwl');
  const [ww, setWw] = useState(1122);
  const [wl, setWl] = useState(561);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [measurements, setMeasurements] = useState<LocalMeasurement[]>([]);

  // Report editor fields
  const [clinicalInfo, setClinicalInfo] = useState('');
  const [indication, setIndication] = useState('');
  const [technique, setTechnique] = useState('');
  const [comparison, setComparison] = useState('None available.');
  const [findings, setFindings] = useState('');
  const [impression, setImpression] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [criticalFinding, setCriticalFinding] = useState(false);
  const [criticalFindingNote, setCriticalFindingNote] = useState('');
  const [confirmSignOff, setConfirmSignOff] = useState(false);

  // Editor utility state
  const [rightTab, setRightTab] = useState<'templates' | 'dictation' | 'phrases' | 'ai'>('templates');
  const [templateSearch, setTemplateSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Amendment modal state (when report is already finalized)
  const [showAmendModal, setShowAmendModal] = useState(false);
  const [amendType, setAmendType] = useState<'Addendum' | 'Amendment'>('Addendum');
  const [amendReason, setAmendReason] = useState('');
  const [amendText, setAmendText] = useState('');

  // Optional disabled-by-default AI formatting assistant toggle
  const [aiHelperEnabled, setAiHelperEnabled] = useState(false);

  // Voice Dictation (Web Speech API + Live Audio Waveform)
  const [dictationLang, setDictationLang] = useState<'en-IN' | 'bn-IN'>('en-IN');
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [dictationDuration, setDictationDuration] = useState(0);
  const [dictationTarget, setDictationTarget] = useState<'findings' | 'impression' | 'recommendations'>('findings');
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!recording) return;
    const t = window.setInterval(() => setDictationDuration((d) => d + 1), 1000);
    return () => window.clearInterval(t);
  }, [recording]);

  const loadWorkstation = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [ordRes, tplRes] = await Promise.all([
        authFetch(`/api/orders/${id}`),
        authFetch('/api/templates'),
      ]);
      if (ordRes.ok) {
        const data = await ordRes.json();
        const mergedOrder: OrderRecord = {
          ...data.order,
          patientName: data.patient.fullName,
          patientCode: data.patient.patientCode,
          patientAge: data.patient.age,
          patientSex: data.patient.sex,
          patientPhone: data.patient.phone,
          organizationName: data.organization.name,
          studyId: data.study?.id ?? null,
          studyInstanceUid: data.study?.studyInstanceUid ?? null,
          volumeProfile: data.study?.volumeProfile ?? 'mri_brain_t2',
          reportId: data.report?.id ?? null,
          reportVerificationHash: data.report?.verificationHash ?? '',
          criticalFinding: data.report?.criticalFinding ?? false,
        };
        setOrder(mergedOrder);
        setOrganization(data.organization);
        setStudy(data.study);
        setSeriesList(data.series || []);
        setReport(data.report);

        const vol = getOrBuildVolume(mergedOrder.volumeProfile, mergedOrder.studyInstanceUid);
        setWw(data.series?.[0]?.windowWidth || vol.defaultWW);
        setWl(data.series?.[0]?.windowCenter || vol.defaultWL);
        setSliceIdx(Math.floor(vol.depth / 2));

        if (data.report) {
          setClinicalInfo(data.report.clinicalInfo || mergedOrder.clinicalHistory || '');
          setIndication(data.report.indication || mergedOrder.indication || '');
          setTechnique(data.report.technique || '');
          setComparison(data.report.comparison || 'None available.');
          setFindings(data.report.findings || '');
          setImpression(data.report.impression || '');
          setRecommendations(data.report.recommendations || '');
          setCriticalFinding(Boolean(data.report.criticalFinding));
          setCriticalFindingNote(data.report.criticalFindingNote || '');
        } else {
          setClinicalInfo(mergedOrder.clinicalHistory || '');
          setIndication(mergedOrder.indication || '');
        }
      }
      if (tplRes.ok) {
        const tplData = await tplRes.json();
        setTemplates(tplData.templates || []);
      }
    } catch (err) {
      console.error('Workstation load failed:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkstation();
  }, [id]);

  const volume = useMemo(() => {
    if (!study) return null;
    return getOrBuildVolume(study.volumeProfile, study.studyInstanceUid);
  }, [study]);

  const isFinalized = report?.status === 'Finalized' || report?.status === 'Amended';

  const handleSaveDraft = async () => {
    if (!order || isFinalized) return;
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await authFetch(`/api/reports/${order.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          clinicalInfo,
          indication,
          technique,
          comparison,
          findings,
          impression,
          recommendations,
          criticalFinding,
          criticalFindingNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save draft');
      setReport(data.report);
      setStatusMessage(`Draft saved at ${new Date().toLocaleTimeString('en-IN')}`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleSignAndDeliver = async () => {
    if (!order || isFinalized) return;
    if (!confirmSignOff) {
      setErrorMessage('Please check "Finalize & Sign Report" to confirm explicit clinical sign-off.');
      return;
    }
    if (!findings.trim() || !impression.trim()) {
      setErrorMessage('Both Findings and Impression are required prior to clinical sign-off.');
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await authFetch(`/api/reports/${order.id}/sign`, {
        method: 'POST',
        body: JSON.stringify({
          clinicalInfo,
          indication,
          technique,
          comparison,
          findings,
          impression,
          recommendations,
          criticalFinding,
          criticalFindingNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Clinical sign-off failed');
      setReport(data.report);
      setStatusMessage(`Report signed & delivered (${data.report.verificationHash}). Diagnostic center notified.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Sign-off failed');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitAmendment = async () => {
    if (!order || !amendReason.trim() || !amendText.trim()) return;
    setSaving(true);
    try {
      const res = await authFetch(`/api/reports/${order.id}/amend`, {
        method: 'POST',
        body: JSON.stringify({
          changeType: amendType,
          changeReason: amendReason,
          addendumText: amendText,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Amendment failed');
      setReport(data.report);
      setFindings(data.report.findings);
      setShowAmendModal(false);
      setAmendReason('');
      setAmendText('');
      setStatusMessage(`${amendType} v${data.report.version} recorded in immutable audit trail.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Amendment failed');
    } finally {
      setSaving(false);
    }
  };

  const applyTemplate = (tpl: TemplateRecord) => {
    if (isFinalized) return;
    setTechnique(tpl.techniqueText);
    setFindings(tpl.findingsStructure);
    setImpression(tpl.impressionPlaceholder);
    setStatusMessage(`Applied structured template "${tpl.title}". Verify and replace bracketed placeholders before signing.`);
  };

  const toggleFavorite = async (tpl: TemplateRecord) => {
    const next = !tpl.isFavorite;
    setTemplates((prev) => prev.map((t) => (t.id === tpl.id ? { ...t, isFavorite: next } : t)));
    await authFetch(`/api/templates/${tpl.id}/favorite`, {
      method: 'PATCH',
      body: JSON.stringify({ isFavorite: next }),
    }).catch(() => {});
  };

  // Start / Stop Voice Dictation (Local Browser Web Speech API + Live Audio Waveform)
  const startDictation = async () => {
    setErrorMessage(null);
    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      setErrorMessage('Speech recognition is not supported in this browser. You can still type or paste dictation text below.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const src = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);

      const dataArr = new Uint8Array(analyser.frequencyBinCount);
      const drawWave = () => {
        const canvas = waveCanvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            analyser.getByteTimeDomainData(dataArr);
            ctx.fillStyle = '#031522';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#00D9F5';
            ctx.beginPath();
            const sliceW = canvas.width / dataArr.length;
            let x = 0;
            for (let i = 0; i < dataArr.length; i++) {
              const v = dataArr[i] / 128.0;
              const y = (v * canvas.height) / 2;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
              x += sliceW;
            }
            ctx.stroke();
          }
        }
        rafRef.current = requestAnimationFrame(drawWave);
      };
      drawWave();

      const rec = new SpeechRecCtor();
      rec.lang = dictationLang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (event) => {
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (event.results[i].isFinal) {
            finalChunk += event.results[i][0].transcript + ' ';
          }
        }
        if (finalChunk) {
          setTranscript((prev) => (prev ? `${prev} ${finalChunk.trim()}` : finalChunk.trim()));
        }
      };
      rec.onend = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        audioCtx.close().catch(() => {});
        setRecording(false);
      };
      rec.start();
      recognitionRef.current = rec;
      setDictationDuration(0);
      setRecording(true);
    } catch {
      setErrorMessage('Microphone permission denied or unavailable.');
    }
  };

  const stopDictation = () => {
    recognitionRef.current?.stop();
    setRecording(false);
  };

  const insertDictationText = () => {
    if (!transcript.trim() || isFinalized) return;
    if (dictationTarget === 'findings') setFindings((p) => (p ? `${p}\n${transcript.trim()}` : transcript.trim()));
    else if (dictationTarget === 'impression') setImpression((p) => (p ? `${p}\n${transcript.trim()}` : transcript.trim()));
    else setRecommendations((p) => (p ? `${p}\n${transcript.trim()}` : transcript.trim()));
    setTranscript('');
    setStatusMessage(`Inserted reviewed dictation into ${dictationTarget}.`);
  };

  // Optional non-clinical formatting/completeness reminder helper (disabled by default!)
  const missingSections = useMemo(() => {
    const missing: string[] = [];
    if (!technique.trim()) missing.push('Technique');
    if (!findings.trim() || findings.includes('[')) missing.push('Verified Findings (remove template placeholders)');
    if (!impression.trim() || impression.includes('[')) missing.push('Verified Impression');
    return missing;
  }, [technique, findings, impression]);

  const filteredTemplates = templates.filter(
    (t) =>
      !templateSearch.trim() ||
      `${t.title} ${t.modality} ${t.bodyPart}`.toLowerCase().includes(templateSearch.toLowerCase()),
  );

  const formatTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  if (loading || !order || !volume) {
    return (
      <div className="h-screen w-screen bg-[#031522] text-white flex flex-col items-center justify-center gap-3">
        <BongoLogo variant="dark" size="md" />
        <div className="text-xs text-slate-400 font-mono">Loading Radiologist Reporting Workstation...</div>
      </div>
    );
  }

  const geom = getPlaneGeometry(volume, plane);

  return (
    <div className="h-screen w-screen bg-[#031522] text-white flex flex-col overflow-hidden">
      {/* Top Workstation Header matching Poster Screen 06 */}
      <header className="h-14 px-4 bg-[#061E30] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/radiologist/worklist')}
            className="p-1.5 rounded-lg bg-[#082B40] hover:bg-[#0B344D] text-slate-200"
            title="Back to Smart Worklist"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <BongoLogo variant="dark" size="sm" />
          <div className="pl-2 border-l border-white/15 min-w-0">
            <div className="text-xs font-bold font-mono text-white truncate">
              {order.accessionNumber} — {order.studyDescription}
            </div>
            <div className="text-[11px] text-slate-300 truncate">
              {order.patientName} · {order.patientAge} / {order.patientSex} · {order.priority}
            </div>
          </div>
        </div>

        {/* Embedded Viewer Quick Tools */}
        <div className="hidden lg:flex items-center gap-1 bg-[#031522] p-1 rounded-lg border border-white/10">
          {[
            { id: 'wwwl' as DicomTool, label: 'W/L', icon: SunMedium },
            { id: 'zoom' as DicomTool, label: 'Zoom', icon: ZoomIn },
            { id: 'length' as DicomTool, label: 'Measure', icon: Ruler },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTool(t.id)}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1 ${
                  activeTool === t.id ? 'bg-[#087CF0] text-white' : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setWw(volume.defaultWW);
              setWl(volume.defaultWL);
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="p-1.5 rounded text-slate-300 hover:bg-white/10"
            title="Reset Viewer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Timer + Full-Screen Image-Only Viewer Launch */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="hidden sm:flex items-center gap-1.5 text-xs font-mono text-[#00D9F5] bg-[#031522] px-2.5 py-1 rounded-md border border-white/10 tabular-nums">
            <span>Timer</span>
            <strong>{formatTimer(elapsedSec)}</strong>
          </div>
          {study && (
            <button
              type="button"
              onClick={() => navigate(`/viewer/${study.id}`)}
              className="px-3 py-1.5 rounded-lg bg-[#082B40] hover:bg-[#0B344D] border border-[#00D9F5]/30 text-xs font-semibold text-[#00D9F5] flex items-center gap-1.5 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Full-Screen Viewer</span>
            </button>
          )}
        </div>
      </header>

      {/* 3-Panel Combined Radiologist Workstation (Left: DICOM Viewport, Center: Report Editor, Right: Templates / Voice Dictation) */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-hidden">
        {/* LEFT PANEL (5 cols): Embedded Diagnostic Viewport & Plane Switcher */}
        <section className="lg:col-span-5 bg-black flex flex-col border-r border-white/10 min-h-[320px] overflow-hidden">
          <div className="px-3 py-2 bg-[#061E30] border-b border-white/10 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1">
              {(['Axial', 'Sagittal', 'Coronal'] as PlaneType[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setPlane(p);
                    const g = getPlaneGeometry(volume, p);
                    setSliceIdx(Math.floor(g.maxSlice / 2));
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-semibold ${
                    plane === p ? 'bg-[#087CF0] text-white' : 'bg-[#031522] text-slate-400 hover:text-white'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <span className="font-mono text-[11px] text-slate-300 tabular-nums">
              Slice {sliceIdx + 1}/{geom.maxSlice + 1}
            </span>
          </div>

          <div className="flex-1 min-h-0">
            <DicomViewportCanvas
              volume={volume}
              plane={plane}
              sliceIndex={sliceIdx}
              onSliceChange={setSliceIdx}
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
              invert={false}
              rotation={0}
              flipH={false}
              flipV={false}
              projection="Normal"
              slabThickness={1}
              showOverlay
              showCrosshair={false}
              crosshairVoxel={{ x: 64, y: 64, z: sliceIdx }}
              measurements={measurements}
              onAddMeasurement={(m) => setMeasurements((p) => [m, ...p])}
              patientInfo={{
                name: order.patientName,
                id: order.patientCode,
                ageSex: `${order.patientAge}/${order.patientSex}`,
                accession: order.accessionNumber,
                studyDate: new Date(order.studyDate).toLocaleDateString('en-IN'),
                studyDesc: order.studyDescription,
              }}
              seriesInfo={seriesList[0]}
              compact
            />
          </div>

          <div className="px-3 py-2 bg-[#061E30] border-t border-white/10 flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={geom.maxSlice}
              value={sliceIdx}
              onChange={(e) => setSliceIdx(Number(e.target.value))}
              className="flex-1 accent-[#00D9F5]"
            />
          </div>
        </section>

        {/* CENTER PANEL (4 cols): Clean Clinical Report Editor matching Poster Screen 06 */}
        <section className="lg:col-span-4 bg-white text-slate-900 flex flex-col border-r border-slate-200 min-h-0 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
            <div>
              <h2 className="font-display font-bold text-sm text-[#061E30]">Report Editor</h2>
              <div className="text-[11px] text-slate-500">
                Status:{' '}
                <strong className={isFinalized ? 'text-[#10B981]' : 'text-[#087CF0]'}>
                  {report ? `${report.status} (v${report.version})` : 'New Draft'}
                </strong>
              </div>
            </div>
            {isFinalized && report && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowAmendModal(true)}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-800 text-[11px] font-semibold flex items-center gap-1"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>Addendum</span>
                </button>
                <button
                  type="button"
                  onClick={() => generateClinicalReportPdf({ order, report, organization })}
                  className="px-2.5 py-1.5 rounded-lg bg-[#061E30] text-white text-[11px] font-semibold flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
              </div>
            )}
          </div>

          {(statusMessage || errorMessage) && (
            <div
              className={`px-4 py-2 text-xs font-medium border-b ${
                errorMessage
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
              }`}
            >
              {errorMessage || statusMessage}
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-4 space-y-3.5 text-xs">
            <div>
              <label className="block font-bold text-slate-600 mb-1">Clinical History &amp; Indication</label>
              <textarea
                rows={2}
                disabled={isFinalized}
                value={clinicalInfo}
                onChange={(e) => setClinicalInfo(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#087CF0] disabled:bg-slate-50"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-600 mb-1">Technique</label>
                <textarea
                  rows={2}
                  disabled={isFinalized}
                  value={technique}
                  onChange={(e) => setTechnique(e.target.value)}
                  placeholder="Imaging protocol / sequences..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#087CF0] disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Comparison</label>
                <textarea
                  rows={2}
                  disabled={isFinalized}
                  value={comparison}
                  onChange={(e) => setComparison(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#087CF0] disabled:bg-slate-50"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Findings *</label>
              <textarea
                rows={8}
                disabled={isFinalized}
                value={findings}
                onChange={(e) => setFindings(e.target.value)}
                placeholder="Enter verified imaging findings or apply a structured template from the right panel..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs leading-relaxed focus:outline-none focus:border-[#087CF0] disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block font-bold text-[#061E30] mb-1">Impression *</label>
              <textarea
                rows={3}
                disabled={isFinalized}
                value={impression}
                onChange={(e) => setImpression(e.target.value)}
                placeholder="Concise diagnostic impression..."
                className="w-full rounded-lg border border-blue-300 bg-blue-50/40 px-3 py-2 text-xs font-semibold text-[#061E30] focus:outline-none focus:border-[#087CF0] disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-600 mb-1">Recommendations</label>
              <textarea
                rows={2}
                disabled={isFinalized}
                value={recommendations}
                onChange={(e) => setRecommendations(e.target.value)}
                placeholder="Follow-up or clinical correlation advice..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#087CF0] disabled:bg-slate-50"
              />
            </div>

            {/* Critical Finding Documentation */}
            <div className="p-3 rounded-lg border border-red-200 bg-red-50/50 space-y-2">
              <label className="flex items-center gap-2 font-bold text-red-800 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isFinalized}
                  checked={criticalFinding}
                  onChange={(e) => setCriticalFinding(e.target.checked)}
                  className="rounded border-red-300 text-red-600"
                />
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Flag Critical Finding Communication</span>
              </label>
              {criticalFinding && (
                <input
                  type="text"
                  disabled={isFinalized}
                  value={criticalFindingNote}
                  onChange={(e) => setCriticalFindingNote(e.target.value)}
                  placeholder="Document clinician notified, method, and timestamp..."
                  className="w-full rounded border border-red-200 bg-white px-2.5 py-1.5 text-xs"
                />
              )}
            </div>
          </div>

          {/* Explicit Clinical Sign-Off Footer matching Poster Screen 06 */}
          {!isFinalized && (
            <div className="p-3.5 border-t border-slate-200 bg-slate-50 space-y-2.5 shrink-0">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmSignOff}
                  onChange={(e) => setConfirmSignOff(e.target.checked)}
                  className="rounded border-slate-300 text-[#087CF0]"
                />
                <span>Finalize &amp; Sign Report (locks record; changes require traceable addendum)</span>
              </label>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveDraft}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Draft</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSignAndDeliver}
                  className="px-4 py-2 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{saving ? 'Processing...' : 'Submit Report'}</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT PANEL (3 cols): Templates, Voice Dictation, Saved Phrases, Optional AI Helper */}
        <aside className="lg:col-span-3 bg-[#061E30] text-white flex flex-col min-h-0 overflow-hidden">
          <div className="grid grid-cols-4 border-b border-white/10 text-[11px] font-semibold shrink-0">
            {[
              { id: 'templates' as const, label: 'Templates' },
              { id: 'dictation' as const, label: 'Dictation' },
              { id: 'phrases' as const, label: 'Phrases' },
              { id: 'ai' as const, label: 'AI Assist' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRightTab(t.id)}
                className={`py-3 text-center border-b-2 transition-colors ${
                  rightTab === t.id
                    ? 'border-[#00D9F5] text-[#00D9F5] bg-[#082B40]/60'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
            {/* TEMPLATES TAB */}
            {rightTab === 'templates' && (
              <>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={templateSearch}
                    onChange={(e) => setTemplateSearch(e.target.value)}
                    placeholder="Filter MRI, CT, X-Ray templates..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#031522] border border-white/15 text-xs text-white placeholder-slate-400"
                  />
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Structured reporting frameworks only — no unverified normal findings are auto-inserted.
                </p>
                <div className="space-y-2">
                  {filteredTemplates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="p-3 rounded-lg bg-[#031522] border border-white/10 hover:border-[#00D9F5]/40 transition-colors space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-white">{tpl.title}</div>
                          <div className="text-[10px] font-mono text-[#00D9F5]">
                            {tpl.modality} · {tpl.bodyPart}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleFavorite(tpl)}
                          className="text-slate-400 hover:text-[#FFAA00]"
                          title="Toggle Favorite"
                        >
                          <Star className={`w-3.5 h-3.5 ${tpl.isFavorite ? 'fill-[#FFAA00] text-[#FFAA00]' : ''}`} />
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={isFinalized}
                        onClick={() => applyTemplate(tpl)}
                        className="w-full py-1.5 rounded bg-[#082B40] hover:bg-[#087CF0] text-[11px] font-semibold transition-colors disabled:opacity-40"
                      >
                        Insert Structure
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* VOICE DICTATION TAB */}
            {rightTab === 'dictation' && (
              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-[#031522] border border-white/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">Voice Dictation</span>
                    <select
                      value={dictationLang}
                      onChange={(e) => setDictationLang(e.target.value as 'en-IN' | 'bn-IN')}
                      className="bg-[#082B40] border border-white/15 rounded px-2 py-0.5 text-[11px]"
                    >
                      <option value="en-IN">English (Medical)</option>
                      <option value="bn-IN">বাংলা (Bengali)</option>
                    </select>
                  </div>

                  <canvas
                    ref={waveCanvasRef}
                    width={260}
                    height={54}
                    className="w-full h-14 rounded-md border border-white/10 bg-[#031522]"
                  />

                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                      Duration: {formatTimer(dictationDuration)}
                    </span>
                    <button
                      type="button"
                      onClick={recording ? stopDictation : startDictation}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                        recording ? 'bg-[#EF4444] text-white' : 'bg-[#087CF0] text-white'
                      }`}
                    >
                      {recording ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                      <span>{recording ? 'Stop Recording' : 'Start Dictation'}</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">
                    Review &amp; Edit Transcription Before Inserting
                  </label>
                  <textarea
                    rows={5}
                    value={transcript}
                    onChange={(e) => setTranscript(e.target.value)}
                    placeholder="Dictated text appears here for mandatory radiologist verification..."
                    className="w-full rounded-lg bg-[#031522] border border-white/15 p-2.5 text-xs text-white"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={dictationTarget}
                    onChange={(e) => setDictationTarget(e.target.value as 'findings' | 'impression' | 'recommendations')}
                    className="flex-1 bg-[#031522] border border-white/15 rounded-lg px-2 py-1.5 text-xs"
                  >
                    <option value="findings">Insert into Findings</option>
                    <option value="impression">Insert into Impression</option>
                    <option value="recommendations">Insert into Recommendations</option>
                  </select>
                  <button
                    type="button"
                    disabled={!transcript.trim() || isFinalized}
                    onClick={insertDictationText}
                    className="px-3 py-1.5 rounded-lg bg-[#10B981] text-white font-semibold disabled:opacity-40"
                  >
                    Insert
                  </button>
                </div>
              </div>
            )}

            {/* SAVED PHRASES TAB */}
            {rightTab === 'phrases' && (
              <div className="space-y-2">
                <div className="text-[11px] text-slate-400">Click any saved clinical phrase to append to Findings:</div>
                {SAVED_PHRASES.map((phrase) => (
                  <button
                    key={phrase}
                    type="button"
                    disabled={isFinalized}
                    onClick={() => setFindings((p) => (p ? `${p}\n• ${phrase}` : `• ${phrase}`))}
                    className="w-full text-left p-2.5 rounded-lg bg-[#031522] border border-white/10 hover:border-[#00D9F5]/50 text-slate-200 transition-colors disabled:opacity-40"
                  >
                    {phrase}
                  </button>
                ))}
              </div>
            )}

            {/* OPTIONAL AI ASSISTANCE TAB (Strictly Disabled By Default per Section 18) */}
            {rightTab === 'ai' && (
              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-[#031522] border border-white/10 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#FFAA00]" />
                      <span>Workflow Formatting Helper</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={aiHelperEnabled}
                      onChange={(e) => setAiHelperEnabled(e.target.checked)}
                      className="rounded"
                    />
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Disabled by default. Clinical image analysis, diagnostic scoring, and automated signing are strictly disabled
                    pending validated clinical regulatory approval.
                  </p>
                </div>

                {aiHelperEnabled && (
                  <div className="p-3 rounded-lg bg-[#082B40]/70 border border-[#00D9F5]/25 space-y-2">
                    <div className="font-semibold text-[#00D9F5]">Missing Section Completeness Check</div>
                    {missingSections.length === 0 ? (
                      <div className="text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>All core clinical report sections are populated.</span>
                      </div>
                    ) : (
                      <ul className="list-disc pl-4 space-y-1 text-amber-300">
                        {missingSections.map((m) => (
                          <li key={m}>{m}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Addendum / Amendment Modal */}
      {showAmendModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setShowAmendModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl bg-white text-slate-900 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display font-bold text-base text-[#061E30]">Issue Traceable Addendum / Amendment</h3>
            <div className="grid grid-cols-2 gap-2">
              {(['Addendum', 'Amendment'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setAmendType(t)}
                  className={`py-2 rounded-lg text-xs font-semibold border ${
                    amendType === t ? 'bg-[#087CF0] text-white border-[#087CF0]' : 'border-slate-200 text-slate-700'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reason for {amendType} *</label>
              <input
                type="text"
                value={amendReason}
                onChange={(e) => setAmendReason(e.target.value)}
                placeholder="e.g. Additional prior study comparison received"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{amendType} Clinical Text *</label>
              <textarea
                rows={4}
                value={amendText}
                onChange={(e) => setAmendText(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAmendModal(false)}
                className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || !amendReason.trim() || !amendText.trim()}
                onClick={handleSubmitAmendment}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#087CF0] text-white disabled:opacity-50"
              >
                Record {amendType}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
