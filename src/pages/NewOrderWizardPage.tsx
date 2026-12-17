// src/pages/NewOrderWizardPage.tsx
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  FileCheck2,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { PortalLayout } from '../components/PortalLayout';
import { authFetch } from '../lib/firebase';
import {
  parseDicomFiles,
  registerUploadedSeriesVolume,
  registerUploadedVolume,
  type ParsedDicomFile,
  type ParsedSeriesGroup,
} from '../lib/dicomEngine';

const MODALITIES = ['MRI', 'CT', 'X-Ray', 'USG', 'Mammography', 'PET-CT', 'Angiography', 'Fluoroscopy'];

export function NewOrderWizardPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);

  // Step 1: Patient Info
  const [patientName, setPatientName] = useState('');
  const [patientCode, setPatientCode] = useState('');
  const [dob, setDob] = useState('');
  const [age, setAge] = useState('45');
  const [sex, setSex] = useState('M');
  const [phone, setPhone] = useState('');
  const [hospitalRegNo, setHospitalRegNo] = useState('');

  // Step 2: Study Info
  const [accessionNumber, setAccessionNumber] = useState(`BQ-${Math.floor(100000 + Math.random() * 899999)}`);
  const [modality, setModality] = useState('MRI');
  const [bodyPart, setBodyPart] = useState('Brain (Neuro)');
  const [studyDescription, setStudyDescription] = useState('MRI Brain (Plain)');
  const [referringPhysician, setReferringPhysician] = useState('');
  const [clinicalHistory, setClinicalHistory] = useState('');
  const [indication, setIndication] = useState('');
  const [contrastInfo, setContrastInfo] = useState('Plain / Non-Contrast');
  const [priority, setPriority] = useState<'Routine' | 'Urgent' | 'STAT'>('Routine');
  const [previousStudyRef, setPreviousStudyRef] = useState('');

  // Step 3 & 4: Real DICOM Part 10 parsing & validation
  const [parsing, setParsing] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [anonymizeOnImport, setAnonymizeOnImport] = useState(false);
  const [parsedFiles, setParsedFiles] = useState<ParsedDicomFile[]>([]);
  const [seriesGroups, setSeriesGroups] = useState<ParsedSeriesGroup[]>([]);
  const [validationStats, setValidationStats] = useState({
    duplicates: 0,
    corrupted: 0,
    mismatchedPatients: false,
    studyUids: [] as string[],
  });
  const [useSyntheticDemoDicom, setUseSyntheticDemoDicom] = useState(false);

  // Step 5: Submission state
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{ orderId: number; studyId: number; accessionNumber: string } | null>(
    null,
  );

  const handleFileSelection = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setParsing(true);
    setError(null);
    setUseSyntheticDemoDicom(false);
    try {
      const files = Array.from(fileList);
      const res = await parseDicomFiles(files, { anonymize: anonymizeOnImport });
      setParsedFiles(res.parsed);
      setSeriesGroups(res.seriesGroups);
      setValidationStats({
        duplicates: res.duplicates,
        corrupted: res.corrupted,
        mismatchedPatients: res.mismatchedPatients,
        studyUids: res.studyUids,
      });

      const firstValid = res.parsed.find((p) => p.valid);
      if (firstValid) {
        if (anonymizeOnImport) {
          setPatientName(firstValid.patientName || 'ANON PATIENT');
          setPatientCode(firstValid.patientId || `ANON-${Math.floor(100000 + Math.random() * 899999)}`);
          setDob('1900-01-01');
        } else {
          if (!patientName && firstValid.patientName) setPatientName(firstValid.patientName);
          if (!patientCode && firstValid.patientId) setPatientCode(firstValid.patientId);
        }
        if (firstValid.modality) {
          const mapped =
            firstValid.modality === 'MR'
              ? 'MRI'
              : firstValid.modality === 'DX' || firstValid.modality === 'CR'
                ? 'X-Ray'
                : firstValid.modality;
          setModality(mapped);
        }
        if (firstValid.bodyPart && firstValid.bodyPart !== 'GENERAL') setBodyPart(firstValid.bodyPart);
        if (firstValid.studyDescription) {
          setStudyDescription(firstValid.studyDescription);
        } else if (firstValid.seriesDescription) {
          setStudyDescription(`${firstValid.modality} ${firstValid.seriesDescription}`);
        }
      }
      setStep(4);
    } catch {
      setError('Failed to parse uploaded DICOM files.');
    } finally {
      setParsing(false);
    }
  };

  const validDicoms = parsedFiles.filter((p) => p.valid);

  const handleSubmitOrder = async () => {
    if (!useSyntheticDemoDicom && validDicoms.length === 0) {
      setError('Upload and validate real DICOM (.dcm / .zip) files or explicitly select the demo volume before submitting.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setUploadProgress(15);
    try {
      const hasRealDicoms = validDicoms.length > 0 && !useSyntheticDemoDicom;
      const studyUid =
        validationStats.studyUids[0] || `1.2.826.0.1.3680043.10.9002.${Date.now()}`;

      const uploadedSeries =
        hasRealDicoms && seriesGroups.length > 0
          ? seriesGroups.map((g) => ({
              seriesNumber: g.seriesNumber,
              seriesDescription: g.seriesDescription,
              seriesInstanceUid: g.seriesInstanceUid,
              plane: g.plane,
              instanceCount: g.sliceCount,
              sliceThickness: g.volume.sliceThickness,
              pixelSpacingX: g.volume.pixelSpacingX,
              pixelSpacingY: g.volume.pixelSpacingY,
              windowWidth: Math.round(g.volume.defaultWW),
              windowCenter: Math.round(g.volume.defaultWL),
              trMs: g.instances[0]?.trMs,
              teMs: g.instances[0]?.teMs,
              kvp: g.instances[0]?.kvp,
              orientationCosines: g.volume.orientationCosines.join('\\'),
            }))
          : undefined;

      const totalInstances = hasRealDicoms
        ? seriesGroups.reduce((sum, g) => sum + g.sliceCount, 0) || validDicoms.length
        : 32;

      const res = await authFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          patientName: patientName.trim(),
          patientCode: patientCode.trim(),
          dob,
          age: Number(age),
          sex,
          phone,
          hospitalRegNo,
          accessionNumber: accessionNumber.trim(),
          modality,
          bodyPart,
          studyDescription,
          referringPhysician,
          clinicalHistory,
          indication,
          contrastInfo,
          priority,
          previousStudyRef,
          studyInstanceUid: studyUid,
          imageCount: totalInstances,
          uploadedSeries,
          awaitingDicomUpload: hasRealDicoms,
          isAnonymized: anonymizeOnImport,
          transferSyntaxUid: validDicoms[0]?.transferSyntaxUid || '',
          validationNotes: hasRealDicoms
            ? `Validating ${validDicoms.length} real DICOM instances across ${seriesGroups.length} series`
            : 'Synthetic de-identified demonstration volume attached for testing',
        }),
      });

      setUploadProgress(45);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create study order');
      }

      if (hasRealDicoms) {
        const form = new FormData();
        form.append('anonymized', String(anonymizeOnImport));
        let appended = 0;
        for (const inst of validDicoms) {
          if (inst.rawBytes && inst.rawBytes.byteLength > 0) {
            const safeName = inst.fileName.split('/').pop() || `slice_${appended + 1}.dcm`;
            const copyBuf = new Uint8Array(inst.rawBytes.byteLength);
            copyBuf.set(inst.rawBytes);
            form.append('files', new Blob([copyBuf.buffer], { type: 'application/dicom' }), safeName);
            appended++;
          }
        }
        if (appended === 0) {
          throw new Error('No raw DICOM pixel buffers found to persist.');
        }

        setUploadProgress(70);
        const upRes = await authFetch(`/api/studies/${data.study.id}/upload-dicom`, {
          method: 'POST',
          body: form,
        });
        const upData = await upRes.json();
        if (!upRes.ok) {
          throw new Error(upData.error || 'Server rejected DICOM binary verification.');
        }

        // Register all grouped series volumes into client session cache for instant launch
        for (const grp of seriesGroups) {
          registerUploadedSeriesVolume(studyUid, grp.seriesInstanceUid, grp.volume);
        }
        if (seriesGroups[0]) {
          registerUploadedVolume(studyUid, seriesGroups[0].volume);
        }
      }

      setUploadProgress(100);
      setCreatedResult({
        orderId: data.order.id,
        studyId: data.study.id,
        accessionNumber: data.order.accessionNumber,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please retry.');
      setUploadProgress(0);
    } finally {
      setSubmitting(false);
    }
  };

  const stepsMeta = [
    { num: 1, label: 'Patient Info' },
    { num: 2, label: 'Study Details' },
    { num: 3, label: 'DICOM Upload' },
    { num: 4, label: 'Validation' },
    { num: 5, label: 'Review & Submit' },
  ];

  return (
    <PortalLayout
      mode="client"
      title="Create New Study & DICOM Upload"
      subtitle="5-step patient registration, study metadata, DICOM Part 10 validation, and PACS ingestion"
      actions={
        <button
          type="button"
          onClick={() => navigate('/client/orders')}
          className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Orders</span>
        </button>
      }
    >
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Step Indicator matching Poster Screen 04 */}
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between gap-2 overflow-x-auto">
            {stepsMeta.map((s, idx) => {
              const active = step === s.num;
              const done = step > s.num || Boolean(createdResult);
              return (
                <React.Fragment key={s.num}>
                  <button
                    type="button"
                    onClick={() => !createdResult && setStep(s.num as 1 | 2 | 3 | 4 | 5)}
                    className="flex items-center gap-2 shrink-0 text-left"
                  >
                    <span
                      className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center tabular-nums ${
                        done
                          ? 'bg-[#10B981] text-white'
                          : active
                            ? 'bg-[#087CF0] text-white'
                            : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {done ? '✓' : s.num}
                    </span>
                    <span className={`text-xs font-semibold ${active ? 'text-[#061E30]' : 'text-slate-500'}`}>
                      {s.label}
                    </span>
                  </button>
                  {idx < stepsMeta.length - 1 && <div className="flex-1 h-px bg-slate-200 min-w-[20px]" />}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
            {error}
          </div>
        )}

        {/* Confirmation Screen after Successful Order Creation */}
        {createdResult ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-5">
            <div className="w-14 h-14 rounded-full bg-emerald-50 text-[#10B981] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <h2 className="font-display font-bold text-xl text-slate-900">Study Uploaded &amp; Order Queued</h2>
              <p className="text-sm text-slate-600 mt-1">
                Accession Number: <strong className="font-mono text-[#061E30]">{createdResult.accessionNumber}</strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate(`/viewer/${createdResult.studyId}`)}
                className="px-5 py-2.5 rounded-lg bg-[#061E30] text-white text-xs font-semibold flex items-center gap-2 hover:bg-[#082B40]"
              >
                <Eye className="w-4 h-4 text-[#00D9F5]" />
                <span>Open Dedicated DICOM Viewer</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/client/orders')}
                className="px-5 py-2.5 rounded-lg bg-[#087CF0] text-white text-xs font-semibold hover:bg-[#0668CC]"
              >
                View in Orders Worklist
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-6">
            {/* STEP 1 — Patient Info */}
            {step === 1 && (
              <div className="space-y-4">
                <h2 className="font-display font-bold text-base text-[#061E30]">Step 1 · Patient Details</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Patient Full Name *</label>
                    <input
                      type="text"
                      value={patientName}
                      onChange={(e) => setPatientName(e.target.value)}
                      placeholder="e.g. Suman Chatterjee"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#087CF0]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Age (Years) *</label>
                      <input
                        type="number"
                        min={0}
                        max={125}
                        value={age}
                        onChange={(e) => setAge(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-[#087CF0]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Sex *</label>
                      <select
                        value={sex}
                        onChange={(e) => setSex(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#087CF0]"
                      >
                        <option value="M">Male</option>
                        <option value="F">Female</option>
                        <option value="O">Other</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Patient ID (Optional)</label>
                    <input
                      type="text"
                      value={patientCode}
                      onChange={(e) => setPatientCode(e.target.value)}
                      placeholder="Auto-generated if blank (e.g. P-1005678)"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#087CF0]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Date of Birth</label>
                    <input
                      type="date"
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#087CF0]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile / Contact</label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="10-digit mobile number"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#087CF0]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Hospital Registration No.</label>
                    <input
                      type="text"
                      value={hospitalRegNo}
                      onChange={(e) => setHospitalRegNo(e.target.value)}
                      placeholder="Optional MRN / IPD / OPD number"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#087CF0]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2 — Study Details */}
            {step === 2 && (
              <div className="space-y-4">
                <h2 className="font-display font-bold text-base text-[#061E30]">Step 2 · Study &amp; Clinical Information</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Accession Number *</label>
                    <input
                      type="text"
                      value={accessionNumber}
                      onChange={(e) => setAccessionNumber(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#087CF0]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Priority *</label>
                    <select
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as 'Routine' | 'Urgent' | 'STAT')}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#087CF0]"
                    >
                      <option value="Routine">Routine (Standard TAT)</option>
                      <option value="Urgent">Urgent (Priority Queue)</option>
                      <option value="STAT">STAT (Emergency — Immediate Alert)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Modality *</label>
                    <select
                      value={modality}
                      onChange={(e) => {
                        setModality(e.target.value);
                        setStudyDescription(`${e.target.value} ${bodyPart}`);
                      }}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#087CF0]"
                    >
                      {MODALITIES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Body Part *</label>
                    <input
                      type="text"
                      value={bodyPart}
                      onChange={(e) => setBodyPart(e.target.value)}
                      placeholder="e.g. Brain (Neuro), Cervical Spine, Chest"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#087CF0]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Study Description *</label>
                    <input
                      type="text"
                      value={studyDescription}
                      onChange={(e) => setStudyDescription(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#087CF0]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Contrast Protocol</label>
                    <input
                      type="text"
                      value={contrastInfo}
                      onChange={(e) => setContrastInfo(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#087CF0]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Referring Physician</label>
                    <input
                      type="text"
                      value={referringPhysician}
                      onChange={(e) => setReferringPhysician(e.target.value)}
                      placeholder="e.g. Dr. S. Mukherjee"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#087CF0]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Previous Study Reference</label>
                    <input
                      type="text"
                      value={previousStudyRef}
                      onChange={(e) => setPreviousStudyRef(e.target.value)}
                      placeholder="Prior accession number (optional)"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#087CF0]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Clinical History &amp; Indication</label>
                  <textarea
                    rows={3}
                    value={clinicalHistory}
                    onChange={(e) => {
                      setClinicalHistory(e.target.value);
                      setIndication(e.target.value);
                    }}
                    placeholder="e.g. Headache with dizziness for 3 weeks. Neurological evaluation advised."
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#087CF0]"
                  />
                </div>
              </div>
            )}

            {/* STEP 3 — Upload DICOM Files / ZIP */}
            {step === 3 && (
              <div className="space-y-4">
                <h2 className="font-display font-bold text-base text-[#061E30]">Step 3 · Upload DICOM Study</h2>

                <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <div className="flex items-center gap-2.5">
                    <ShieldCheck className="w-5 h-5 text-[#087CF0] shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-slate-800">Anonymize Patient PHI Before Upload (Testing Mode)</div>
                      <p className="text-[11px] text-slate-500">
                        Scrubs Patient Name, ID, Birth Date, Institution &amp; Physician inside local .dcm headers before transmission.
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={anonymizeOnImport}
                    onChange={(e) => setAnonymizeOnImport(e.target.checked)}
                    className="w-4 h-4 accent-[#087CF0]"
                  />
                </label>

                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    handleFileSelection(e.dataTransfer.files);
                  }}
                  className={`block border-2 border-dashed rounded-xl p-10 text-center transition-colors cursor-pointer ${
                    dragActive
                      ? 'border-[#087CF0] bg-blue-50/70'
                      : 'border-[#087CF0]/40 hover:border-[#087CF0] bg-blue-50/30'
                  }`}
                >
                  <input
                    type="file"
                    multiple
                    accept=".dcm,.dicom,.zip"
                    onChange={(e) => handleFileSelection(e.target.files)}
                    className="hidden"
                  />
                  <UploadCloud className="w-10 h-10 text-[#087CF0] mx-auto mb-3" />
                  <div className="font-display font-bold text-sm text-[#061E30]">
                    {parsing
                      ? 'Decoding & Validating Real DICOM Part 10 Pixel Data...'
                      : 'Drag & drop DICOM (.dcm) files or .zip study archives, or click to browse'}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Supports multi-series CT, MRI, and X-Ray (.dcm / .zip) across Uncompressed, RLE Lossless, JPEG Baseline, and JPEG Lossless Transfer Syntaxes.
                  </p>
                </label>

                <div className="flex items-center justify-between p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <div>
                    <div className="text-xs font-semibold text-slate-800">Testing without local DICOM files?</div>
                    <p className="text-xs text-slate-500">
                      Attach a de-identified calibrated 3D demonstration volume matching your selected modality ({modality}).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUseSyntheticDemoDicom(true);
                      setStep(4);
                    }}
                    className="px-3.5 py-2 rounded-lg bg-[#061E30] text-white text-xs font-semibold hover:bg-[#082B40] whitespace-nowrap"
                  >
                    Use Calibrated Demo Volume
                  </button>
                </div>
              </div>
            )}

            {/* STEP 4 — Validation */}
            {step === 4 && (
              <div className="space-y-4">
                <h2 className="font-display font-bold text-base text-[#061E30]">Step 4 · DICOM Metadata &amp; Series Validation</h2>

                {useSyntheticDemoDicom && parsedFiles.length === 0 ? (
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <FileCheck2 className="w-4 h-4 text-[#10B981]" />
                      <span>De-identified Calibrated 3D Demo Volume Selected</span>
                    </div>
                    <p>
                      Modality: <strong>{modality}</strong> · Plane: <strong>Axial / Sagittal / Coronal MPR Ready</strong> ·
                      Spatial Calibration: <strong>Verified (mm)</strong>
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-lg font-bold text-[#10B981] tabular-nums">{validDicoms.length}</div>
                        <div className="text-[11px] text-slate-500">Valid Instances</div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-lg font-bold text-[#087CF0] tabular-nums">{seriesGroups.length}</div>
                        <div className="text-[11px] text-slate-500">Grouped Series</div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-lg font-bold text-amber-600 tabular-nums">{validationStats.duplicates}</div>
                        <div className="text-[11px] text-slate-500">Duplicates Skipped</div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-lg font-bold text-red-600 tabular-nums">{validationStats.corrupted}</div>
                        <div className="text-[11px] text-slate-500">Corrupted / Unsupported</div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-lg font-bold text-slate-900 tabular-nums">
                          {validationStats.studyUids.length || 1}
                        </div>
                        <div className="text-[11px] text-slate-500">Study UIDs</div>
                      </div>
                    </div>

                    {validationStats.mismatchedPatients && (
                      <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>Warning: Multiple Patient IDs detected across uploaded DICOM files. Verify identity before submission.</span>
                      </div>
                    )}

                    {/* Grouped Series Summary */}
                    {seriesGroups.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          Detected DICOM Series (Spatially Sorted)
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {seriesGroups.map((sg) => (
                            <div
                              key={sg.seriesInstanceUid}
                              className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-[#061E30] truncate">
                                  S{sg.seriesNumber}: {sg.seriesDescription}
                                </span>
                                <span className="font-mono text-[#087CF0] font-semibold shrink-0">
                                  {sg.modality} · {sg.sliceCount} slices
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-600 font-mono">
                                {sg.columns}×{sg.rows} · {sg.volume.pixelSpacingX.toFixed(2)}×{sg.volume.pixelSpacingY.toFixed(2)}mm · Thk {sg.volume.sliceThickness.toFixed(1)}mm
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono truncate">
                                TS: {sg.transferSyntaxUid} · {sg.photometricInterpretation}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200">
                          <tr>
                            <th className="py-2 px-3">File</th>
                            <th className="py-2 px-3">Modality</th>
                            <th className="py-2 px-3">Matrix</th>
                            <th className="py-2 px-3">Transfer Syntax</th>
                            <th className="py-2 px-3">Validation</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {parsedFiles.slice(0, 30).map((f, i) => (
                            <tr key={i}>
                              <td className="py-2 px-3 font-mono truncate max-w-[160px]">{f.fileName}</td>
                              <td className="py-2 px-3">{f.modality || '—'}</td>
                              <td className="py-2 px-3 font-mono">
                                {f.rows ? `${f.columns}×${f.rows}` : '—'}
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px] truncate max-w-[160px]">
                                {f.transferSyntaxName || f.transferSyntaxUid || '—'}
                              </td>
                              <td className="py-2 px-3">
                                {f.valid ? (
                                  <span className="text-[#10B981] font-semibold">
                                    Valid {f.anonymized ? '(Anonymized)' : ''}
                                  </span>
                                ) : (
                                  <span className="text-[#EF4444] font-semibold">{f.error}</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* STEP 5 — Order Summary & Secure Submission */}
            {step === 5 && (
              <div className="space-y-4">
                <h2 className="font-display font-bold text-base text-[#061E30]">Step 5 · Review &amp; Submit Order</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div className="space-y-1.5">
                    <div className="text-slate-500 font-semibold">Patient Summary</div>
                    <div>Name: <strong>{patientName || 'Not provided'}</strong></div>
                    <div>Age / Sex: <strong>{age} Y / {sex}</strong></div>
                    <div>Patient ID: <strong className="font-mono">{patientCode || 'Auto-generated'}</strong></div>
                    <div>Phone: <strong className="font-mono">{phone || '—'}</strong></div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-slate-500 font-semibold">Study Summary</div>
                    <div>Accession No: <strong className="font-mono">{accessionNumber}</strong></div>
                    <div>Study: <strong>{studyDescription} ({modality})</strong></div>
                    <div>Priority: <strong>{priority}</strong></div>
                    <div>DICOM Instances: <strong>{validDicoms.length > 0 ? validDicoms.length : '32 (Calibrated Demo Volume)'}</strong></div>
                  </div>
                </div>

                {submitting && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-medium text-slate-600">
                      <span>Uploading study securely to Bongo IQ PostgreSQL &amp; PACS...</span>
                      <span className="font-mono tabular-nums">{uploadProgress}%</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full bg-[#087CF0] transition-all duration-300"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Wizard Navigation Controls */}
            <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
              <button
                type="button"
                disabled={step === 1 || submitting}
                onClick={() => setStep((s) => Math.max(1, s - 1) as 1 | 2 | 3 | 4 | 5)}
                className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>

              {step < 5 ? (
                <button
                  type="button"
                  onClick={() => {
                    if (step === 1 && !patientName.trim()) {
                      setError('Please enter the patient full name before proceeding.');
                      return;
                    }
                    setError(null);
                    setStep((s) => Math.min(5, s + 1) as 1 | 2 | 3 | 4 | 5);
                  }}
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-[#087CF0] hover:bg-[#0668CC] text-white flex items-center gap-1.5"
                >
                  <span>Continue</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting || !patientName.trim()}
                  onClick={handleSubmitOrder}
                  className="px-6 py-2.5 rounded-lg text-xs font-semibold bg-[#087CF0] hover:bg-[#0668CC] text-white disabled:opacity-50"
                >
                  {submitting ? 'Submitting Study...' : 'Submit Study & Queue Order'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </PortalLayout>
  );
}
