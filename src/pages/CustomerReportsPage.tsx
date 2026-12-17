// src/pages/CustomerReportsPage.tsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CalendarPlus,
  Download,
  Eye,
  FileText,
  LayoutGrid,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { DoctorImageReviewDrawer } from '../components/DoctorImageReviewDrawer';
import { PortalLayout } from '../components/PortalLayout';
import { useAuth } from '../context/AuthContext';
import { authFetch } from '../lib/firebase';
import { generateClinicalReportPdf } from '../lib/pdfReport';
import type { OrderRecord } from '../types/bongo';

export function CustomerReportsPage() {
  const { lang } = useAuth();
  const navigate = useNavigate();

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'ready' | 'progress'>('all');
  const [modalityFilter, setModalityFilter] = useState<string>('ALL');
  const [query, setQuery] = useState('');
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [selectedReviewOrder, setSelectedReviewOrder] = useState<OrderRecord | null>(null);
  const reviewRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    authFetch('/api/customer/overview')
      .then((r) => (r.ok ? r.json() : { orders: [] }))
      .then((res) => {
        if (active) setOrders(res.orders || []);
      })
      .catch(console.error)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      const isReady = Boolean(o.reportId) || ['Delivered', 'Report Ready', 'Signed'].includes(o.status);
      if (statusFilter === 'ready' && !isReady) return false;
      if (statusFilter === 'progress' && isReady) return false;
      if (modalityFilter !== 'ALL' && o.modality !== modalityFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        const hay = `${o.accessionNumber} ${o.patientName} ${o.studyDescription} ${o.organizationName} ${o.reportVerificationHash}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, statusFilter, modalityFilter, query]);

  const counts = useMemo(() => {
    const ready = orders.filter((o) => Boolean(o.reportId) || ['Delivered', 'Report Ready', 'Signed'].includes(o.status)).length;
    return {
      all: orders.length,
      ready,
      progress: orders.length - ready,
    };
  }, [orders]);

  const handleDirectPdf = async (order: OrderRecord) => {
    setDownloadingId(order.id);
    try {
      const res = await authFetch(`/api/orders/${order.id}?mode=customer`);
      if (!res.ok) return;
      const detail = await res.json();
      if (!detail.report) {
        navigate(`/customer/reports/${order.id}`);
        return;
      }
      await generateClinicalReportPdf({
        order,
        report: detail.report,
        organization: detail.organization,
      });
    } catch (err) {
      console.error('Direct PDF download failed:', err);
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <PortalLayout
      mode="customer"
      title={lang === 'bn' ? 'আমার রিপোর্ট ও স্ক্যান' : 'My Reports & Scans'}
      subtitle="View finalized radiology reports, download verified PDFs, and inspect DICOM images"
      actions={
        <Link
          to="/customer/book"
          className="px-3.5 py-2 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <CalendarPlus className="w-3.5 h-3.5" />
          <span>Book a Scan</span>
        </Link>
      }
    >
      <div className="space-y-5 max-w-[1400px] mx-auto">
        {/* Filter & Search Toolbar */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            {[
              { id: 'all' as const, label: `All Scans (${counts.all})` },
              { id: 'ready' as const, label: `Reports Ready (${counts.ready})` },
              { id: 'progress' as const, label: `In Progress (${counts.progress})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  statusFilter === tab.id ? 'bg-white text-[#061E30] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={modalityFilter}
              onChange={(e) => setModalityFilter(e.target.value)}
              aria-label="Filter by Modality"
              className="text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700"
            >
              <option value="ALL">All Modalities</option>
              <option value="MRI">MRI</option>
              <option value="CT">CT</option>
              <option value="X-Ray">X-Ray</option>
              <option value="USG">USG</option>
            </select>

            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by Accession No., patient, scan..."
                className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-[#087CF0]"
              />
            </div>
          </div>
        </div>

        {selectedReviewOrder && (
          <div ref={reviewRef}>
            <DoctorImageReviewDrawer
              order={selectedReviewOrder}
              mode="customer"
              onClose={() => setSelectedReviewOrder(null)}
            />
          </div>
        )}

        {/* Reports Table */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="py-3 px-4">Accession No.</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Study &amp; Modality</th>
                  <th className="py-3 px-4">Diagnostic Center</th>
                  <th className="py-3 px-4">Specialist</th>
                  <th className="py-3 px-4">Report Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((ord) => {
                  const isReady = Boolean(ord.reportId) || ['Delivered', 'Report Ready', 'Signed'].includes(ord.status);
                  const isSelected = selectedReviewOrder?.id === ord.id;
                  return (
                    <tr
                      key={ord.id}
                      onClick={() => {
                        setSelectedReviewOrder(ord);
                        window.setTimeout(() => {
                          reviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        }, 60);
                      }}
                      className={`cursor-pointer transition-colors ${isSelected ? 'bg-blue-50/80' : 'hover:bg-slate-50/80'}`}
                    >
                      <td className="py-3.5 px-4 font-mono font-bold text-[#061E30] tabular-nums">
                        <div>{ord.accessionNumber}</div>
                        <div className="text-[11px] font-normal text-slate-400 mt-0.5">
                          {new Date(ord.studyDate).toLocaleDateString('en-IN')}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">{ord.patientName}</div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {ord.patientAge} yrs · {ord.patientSex} · {ord.patientCode}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">{ord.studyDescription}</div>
                        <div className="text-[11px] text-slate-500">
                          {ord.modality} · {ord.imageCount} images
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700">{ord.organizationName}</td>
                      <td className="py-3.5 px-4 text-slate-600">{ord.assignedRadiologistName}</td>
                      <td className="py-3.5 px-4">
                        <div className={`font-semibold ${isReady ? 'text-[#10B981]' : 'text-[#F59E0B]'}`}>
                          {isReady ? 'Final Report Ready' : ord.status}
                        </div>
                        {ord.reportVerificationHash && (
                          <div className="text-[11px] font-mono text-slate-400 flex items-center gap-1 mt-0.5">
                            <ShieldCheck className="w-3 h-3 text-[#087CF0]" />
                            <span>{ord.reportVerificationHash}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedReviewOrder(ord);
                              window.setTimeout(() => {
                                reviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                              }, 60);
                            }}
                            className={`px-2.5 py-1.5 rounded-lg border font-semibold flex items-center gap-1 transition-colors whitespace-nowrap ${
                              isSelected
                                ? 'bg-[#087CF0] border-[#087CF0] text-white'
                                : 'border-slate-200 hover:border-[#087CF0] text-[#061E30]'
                            }`}
                          >
                            <LayoutGrid className="w-3.5 h-3.5" />
                            <span>Preview</span>
                          </button>
                          {ord.studyId && (
                            <button
                              type="button"
                              onClick={() => navigate(`/viewer/${ord.studyId}`)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-[#087CF0] text-[#061E30] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#087CF0]" />
                              <span>Images</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => navigate(`/customer/reports/${ord.id}`)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold flex items-center gap-1 transition-colors whitespace-nowrap"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Details</span>
                          </button>
                          {isReady && (
                            <button
                              type="button"
                              disabled={downloadingId === ord.id}
                              onClick={() => handleDirectPdf(ord)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white font-semibold flex items-center gap-1 transition-colors whitespace-nowrap disabled:opacity-60"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>{downloadingId === ord.id ? 'Generating...' : 'PDF'}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!loading && filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-500">
                      No scans matched your current filter. Try clearing the search box or book a new diagnostic scan.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </PortalLayout>
  );
}
