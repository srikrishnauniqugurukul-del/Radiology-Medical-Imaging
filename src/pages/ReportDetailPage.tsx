// src/pages/ReportDetailPage.tsx
import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import { PortalLayout } from '../components/PortalLayout';
import { authFetch } from '../lib/firebase';
import { generateClinicalReportPdf } from '../lib/pdfReport';
import type {
  OrderRecord,
  OrganizationRecord,
  ReportRecord,
  ReportVersionRecord,
  SeriesRecord,
  TimelineRecord,
} from '../types/bongo';

interface OrderDetailPayload {
  order: OrderRecord & { patientId: number };
  patient: { fullName: string; patientCode: string; age: number; sex: string; phone: string };
  organization: OrganizationRecord;
  study: { id: number; studyInstanceUid: string; instanceCount: number; seriesCount: number } | null;
  series: SeriesRecord[];
  timeline: TimelineRecord[];
  report: ReportRecord | null;
  reportVersions: ReportVersionRecord[];
}

export function ReportDetailPage({ mode = 'client' }: { mode?: 'client' | 'customer' }) {
  const { id } = useParams();
  const navigate = useNavigate();

  const [payload, setPayload] = useState<OrderDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'report' | 'images' | 'timeline' | 'audit'>('report');

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    const querySuffix = mode === 'customer' ? '?mode=customer' : '';
    authFetch(`/api/orders/${id}${querySuffix}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setPayload(data))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [id, mode]);

  const handleDownloadPdf = async () => {
    if (!payload?.report) return;
    const mergedOrder: OrderRecord = {
      ...payload.order,
      patientName: payload.patient.fullName,
      patientCode: payload.patient.patientCode,
      patientAge: payload.patient.age,
      patientSex: payload.patient.sex,
      patientPhone: payload.patient.phone,
      organizationName: payload.organization.name,
      studyId: payload.study?.id ?? null,
      studyInstanceUid: payload.study?.studyInstanceUid ?? null,
      volumeProfile: 'mri_brain_t2',
      reportId: payload.report.id,
      reportVerificationHash: payload.report.verificationHash,
      criticalFinding: payload.report.criticalFinding,
    };
    await generateClinicalReportPdf({
      order: mergedOrder,
      report: payload.report,
      organization: payload.organization,
    });
  };

  return (
    <PortalLayout
      mode={mode}
      title={mode === 'customer' ? 'My Radiology Report & Images' : 'Report Details & Delivery'}
      subtitle={payload ? `${payload.order.accessionNumber} · ${payload.patient.fullName}` : 'Loading report...'}
      actions={
        <div className="flex items-center gap-2 no-print">
          <button
            type="button"
            onClick={() => navigate(mode === 'customer' ? '/customer/reports' : '/client/orders')}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{mode === 'customer' ? 'My Reports' : 'Orders'}</span>
          </button>
          {payload?.study && (
            <button
              type="button"
              onClick={() => navigate(`/viewer/${payload.study!.id}`)}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold border border-[#087CF0] text-[#087CF0] bg-blue-50/50 hover:bg-blue-50 flex items-center gap-1.5"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>View Images</span>
            </button>
          )}
          {payload?.report && (
            <>
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#087CF0] hover:bg-[#0668CC] text-white flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="p-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                title="Print Report"
              >
                <Printer className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      }
    >
      {loading ? (
        <div className="p-12 text-center text-sm text-slate-500">Loading study and clinical report...</div>
      ) : !payload ? (
        <div className="p-12 text-center text-sm text-red-600">Study not found or access denied.</div>
      ) : (
        <div className="max-w-5xl mx-auto space-y-5">
          {/* Patient & Study Summary Bar matching Poster Screen 05 */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs">
            <div>
              <div className="text-slate-400 font-medium">Accession No.</div>
              <div className="font-mono font-bold text-[#061E30] mt-0.5">{payload.order.accessionNumber}</div>
            </div>
            <div>
              <div className="text-slate-400 font-medium">Patient</div>
              <div className="font-bold text-slate-900 mt-0.5">{payload.patient.fullName}</div>
            </div>
            <div>
              <div className="text-slate-400 font-medium">Age / Sex</div>
              <div className="font-semibold text-slate-800 mt-0.5 tabular-nums">
                {payload.patient.age} / {payload.patient.sex}
              </div>
            </div>
            <div>
              <div className="text-slate-400 font-medium">Study</div>
              <div className="font-semibold text-slate-800 mt-0.5">{payload.order.studyDescription}</div>
            </div>
            <div>
              <div className="text-slate-400 font-medium">Report Status</div>
              <div className="font-bold text-[#10B981] mt-0.5">
                {payload.report ? `${payload.report.status} (v${payload.report.version})` : payload.order.status}
              </div>
            </div>
          </div>

          {/* Tabs: Report | Images | Timeline | Audit Log */}
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit no-print">
            {[
              { id: 'report' as const, label: 'Report' },
              { id: 'images' as const, label: `Images (${payload.study?.instanceCount ?? 0})` },
              { id: 'timeline' as const, label: 'Timeline' },
              { id: 'audit' as const, label: `Versions (${payload.reportVersions.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  tab === t.id ? 'bg-white text-[#061E30] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* TAB: REPORT */}
          {tab === 'report' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8 bg-white rounded-xl border border-slate-200 p-6 space-y-5">
                {!payload.report ? (
                  <div className="py-12 text-center space-y-2">
                    <Clock className="w-8 h-8 text-amber-500 mx-auto" />
                    <h3 className="font-display font-bold text-base text-slate-900">Report Pending Clinical Sign-Off</h3>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Only finalized, radiologist-signed reports are released to Diagnostic Center viewers. Current status:{' '}
                      <strong>{payload.order.status}</strong>.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="border-b border-slate-200 pb-3 flex items-center justify-between">
                      <h2 className="font-display font-extrabold text-lg text-[#061E30] uppercase">
                        {payload.order.studyDescription}
                      </h2>
                      {payload.report.verificationHash && (
                        <span className="font-mono text-xs text-slate-500">
                          Hash: {payload.report.verificationHash}
                        </span>
                      )}
                    </div>

                    {payload.report.criticalFinding && (
                      <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-1">
                        <div className="font-bold flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-[#EF4444]" />
                          <span>Critical Finding Communicated</span>
                        </div>
                        <p>{payload.report.criticalFindingNote || 'Communicated directly to referring clinician.'}</p>
                      </div>
                    )}

                    {payload.report.clinicalInfo && (
                      <div>
                        <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">Clinical Information</h3>
                        <p className="text-sm text-slate-800 whitespace-pre-line">{payload.report.clinicalInfo}</p>
                      </div>
                    )}

                    {payload.report.technique && (
                      <div>
                        <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">Technique</h3>
                        <p className="text-sm text-slate-800 whitespace-pre-line">{payload.report.technique}</p>
                      </div>
                    )}

                    <div>
                      <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-1.5">Findings</h3>
                      <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                        {payload.report.findings}
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200">
                      <h3 className="text-xs font-bold text-[#061E30] uppercase tracking-wide mb-1">Impression</h3>
                      <p className="text-sm font-semibold text-[#061E30] whitespace-pre-line">
                        {payload.report.impression}
                      </p>
                    </div>

                    {payload.report.recommendations && (
                      <div>
                        <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">Recommendations</h3>
                        <p className="text-sm text-slate-800 whitespace-pre-line">{payload.report.recommendations}</p>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Right Radiologist Verification Column matching Poster Screen 05 */}
              <div className="lg:col-span-4 space-y-4">
                <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
                  <div>
                    <div className="text-xs font-semibold text-slate-400">Reported By</div>
                    <div className="font-display font-bold text-sm text-[#061E30] mt-1">
                      {payload.report?.signedByName || payload.order.assignedRadiologistName}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {payload.report?.signedByCredentials || 'Assigned Radiologist'}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100">
                    <div className="text-xs font-semibold text-slate-400">Report Verification</div>
                    <div className="flex items-center gap-2 mt-1.5 text-xs font-semibold text-[#10B981]">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{payload.report ? `${payload.report.status} · v${payload.report.version}` : 'In Progress'}</span>
                    </div>
                    {payload.report?.signedAt && (
                      <div className="text-[11px] font-mono text-slate-500 mt-1">
                        Signed: {new Date(payload.report.signedAt).toLocaleString('en-IN')}
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500 flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#087CF0] shrink-0 mt-0.5" />
                    <span>
                      Bongo Report Verification embeds a cryptographic SHA-256 verification hash and QR code inside every
                      downloaded PDF.
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: IMAGES & SERIES */}
          {tab === 'images' && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display font-bold text-sm text-slate-900">DICOM Series Inventory</h3>
                  <p className="text-xs text-slate-500 font-mono">Study UID: {payload.study?.studyInstanceUid}</p>
                </div>
                {payload.study && (
                  <button
                    type="button"
                    onClick={() => navigate(`/viewer/${payload.study!.id}`)}
                    className="px-4 py-2 rounded-lg bg-[#061E30] text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#00D9F5]" />
                    <span>Launch Full-Screen Viewer</span>
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {payload.series.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => payload.study && navigate(`/viewer/${payload.study.id}`)}
                    className="p-4 rounded-xl border border-slate-200 hover:border-[#087CF0] cursor-pointer transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-bold text-[#087CF0]">Series #{s.seriesNumber}</span>
                      <span className="text-slate-500">{s.plane}</span>
                    </div>
                    <div className="font-semibold text-sm text-slate-900">{s.seriesDescription}</div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums">
                      {s.instanceCount} slices · {s.sliceThickness}mm · WW/WL {s.windowWidth}/{s.windowCenter}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB: TIMELINE */}
          {tab === 'timeline' && (
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <h3 className="font-display font-bold text-sm text-slate-900">Bongo Study Timeline</h3>
              {payload.timeline.map((item) => (
                <div key={item.id} className="flex items-start gap-3 pb-3 border-b border-slate-100 last:border-0">
                  <Clock className="w-4 h-4 text-[#087CF0] mt-0.5 shrink-0" />
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">
                        {item.previousStatus ? `${item.previousStatus} → ` : ''}
                        {item.newStatus}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {new Date(item.createdAt).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">{item.note}</p>
                    <div className="text-[11px] text-slate-400">By {item.actorName}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB: VERSION & AMENDMENT AUDIT */}
          {tab === 'audit' && (
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
              <h3 className="font-display font-bold text-sm text-slate-900">Immutable Report Version History</h3>
              {payload.reportVersions.length === 0 ? (
                <p className="text-xs text-slate-500">No finalized versions recorded yet.</p>
              ) : (
                payload.reportVersions.map((v) => (
                  <div key={v.id} className="p-3.5 rounded-lg border border-slate-200 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#061E30]">
                        Version v{v.version} · {v.changeType}
                      </span>
                      <span className="font-mono text-slate-500">{new Date(v.createdAt).toLocaleString('en-IN')}</span>
                    </div>
                    <div className="text-slate-600">{v.changeReason}</div>
                    <div className="text-slate-400">Author: {v.authorName}</div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </PortalLayout>
  );
}
