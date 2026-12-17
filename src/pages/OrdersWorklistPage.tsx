// src/pages/OrdersWorklistPage.tsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Clock,
  Download,
  Eye,
  FilePlus2,
  FileText,
  History,
  LayoutGrid,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import { DoctorImageReviewDrawer } from '../components/DoctorImageReviewDrawer';
import { PortalLayout, type PortalMode } from '../components/PortalLayout';
import { authFetch } from '../lib/firebase';
import { generateClinicalReportPdf } from '../lib/pdfReport';
import type { OrderRecord, TimelineRecord } from '../types/bongo';

interface OrdersWorklistPageProps {
  mode: PortalMode;
}

type StatusTab = 'all' | 'pending' | 'in_reporting' | 'reported';

export function OrdersWorklistPage({ mode }: OrdersWorklistPageProps) {
  const navigate = useNavigate();
  const isDark = mode === 'admin' || mode === 'radiologist';

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [radiologists, setRadiologists] = useState<{ id: number; fullName: string; role: string }[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<StatusTab>('all');
  const [search, setSearch] = useState('');
  const [modalityFilter, setModalityFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [selectedReviewOrder, setSelectedReviewOrder] = useState<OrderRecord | null>(null);
  const reviewRef = useRef<HTMLDivElement | null>(null);

  // Timeline modal state
  const [timelineOrder, setTimelineOrder] = useState<OrderRecord | null>(null);
  const [timelineItems, setTimelineItems] = useState<TimelineRecord[]>([]);
  const [assignModalOrder, setAssignModalOrder] = useState<OrderRecord | null>(null);
  const [selectedRadId, setSelectedRadId] = useState<number>(0);

  const loadData = async () => {
    setLoading(true);
    try {
      const [ordRes, usrRes] = await Promise.all([
        authFetch(`/api/orders?scope=${mode}`),
        mode === 'admin' ? authFetch('/api/users') : Promise.resolve(null),
      ]);
      const ordData = await ordRes.json();
      setOrders(ordData.orders || []);
      if (usrRes && usrRes.ok) {
        const usrData = await usrRes.json();
        const rads = (usrData.users || []).filter((u: { role: string }) =>
          ['Radiologist', 'Senior Radiologist', 'Quality Control Reviewer', 'Super Admin'].includes(u.role),
        );
        setRadiologists(rads);
        if (rads[0]) setSelectedRadId(rads[0].id);
      }
    } catch (err) {
      console.error('Failed to load orders:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [mode]);

  const counts = useMemo(() => {
    const pending = orders.filter((o) =>
      ['Created', 'Uploading', 'Uploaded', 'Validation', 'Received', 'Queued'].includes(o.status),
    ).length;
    const inRep = orders.filter((o) =>
      ['Assigned', 'In Reporting', 'Draft Saved', 'Quality Review'].includes(o.status),
    ).length;
    const reported = orders.filter((o) => ['Signed', 'Report Ready', 'Delivered', 'Amended'].includes(o.status)).length;
    return { all: orders.length, pending, inRep, reported };
  }, [orders]);

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (activeTab === 'pending' && !['Created', 'Uploading', 'Uploaded', 'Validation', 'Received', 'Queued'].includes(o.status)) {
        return false;
      }
      if (activeTab === 'in_reporting' && !['Assigned', 'In Reporting', 'Draft Saved', 'Quality Review'].includes(o.status)) {
        return false;
      }
      if (activeTab === 'reported' && !['Signed', 'Report Ready', 'Delivered', 'Amended'].includes(o.status)) {
        return false;
      }
      if (modalityFilter !== 'ALL' && o.modality !== modalityFilter) return false;
      if (priorityFilter !== 'ALL' && o.priority !== priorityFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${o.patientName} ${o.patientCode} ${o.accessionNumber} ${o.orderCode} ${o.studyDescription} ${o.assignedRadiologistName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, activeTab, modalityFilter, priorityFilter, search]);

  const effectivePageSize = pageSize === -1 ? Math.max(1, filtered.length) : pageSize;
  const totalPages = Math.max(1, Math.ceil(filtered.length / effectivePageSize));
  const paginated = filtered.slice((page - 1) * effectivePageSize, page * effectivePageSize);

  const openInlineReview = (ord: OrderRecord) => {
    setSelectedReviewOrder(ord);
    window.setTimeout(() => {
      reviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const openTimeline = async (ord: OrderRecord) => {
    setTimelineOrder(ord);
    setTimelineItems([]);
    const res = await authFetch(`/api/orders/${ord.id}`);
    if (res.ok) {
      const data = await res.json();
      setTimelineItems(data.timeline || []);
    }
  };

  const handleDownloadReport = async (ord: OrderRecord) => {
    const res = await authFetch(`/api/orders/${ord.id}`);
    if (!res.ok) return;
    const data = await res.json();
    if (!data.report) {
      navigate(`/client/reports/${ord.id}`);
      return;
    }
    await generateClinicalReportPdf({
      order: ord,
      report: data.report,
      organization: data.organization,
    });
  };

  const handleAssignRadiologist = async () => {
    if (!assignModalOrder || !selectedRadId) return;
    const res = await authFetch(`/api/orders/${assignModalOrder.id}/assign`, {
      method: 'POST',
      body: JSON.stringify({ radiologistId: selectedRadId }),
    });
    if (res.ok) {
      setAssignModalOrder(null);
      await loadData();
    }
  };

  const exportCsv = () => {
    const headers = [
      'Order ID',
      'Accession No',
      'Patient Name',
      'Patient ID',
      'Age',
      'Sex',
      'Modality',
      'Study Description',
      'Images',
      'Priority',
      'Status',
      'Radiologist',
      'TAT (min)',
    ];
    const rows = filtered.map((o) => [
      o.orderCode,
      o.accessionNumber,
      o.patientName,
      o.patientCode,
      o.patientAge,
      o.patientSex,
      o.modality,
      o.studyDescription,
      o.imageCount,
      o.priority,
      o.status,
      o.assignedRadiologistName,
      o.turnaroundMinutes,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BongoIQ_Orders_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PortalLayout
      mode={mode}
      title={mode === 'admin' ? 'All Network Orders & Studies' : 'Orders & Worklist'}
      subtitle="Search, filter, inspect DICOM images via the Eye icon, or open finalized reports"
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              isDark
                ? 'bg-[#082B40] border-white/15 text-slate-200 hover:bg-[#0B344D]'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <Link
            to="/client/orders/new"
            className="px-3.5 py-2 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>New Order</span>
          </Link>
        </div>
      }
    >
      <div className="space-y-4 max-w-[1440px] mx-auto">
        {/* Segmented Status Tabs & Search Filters matching Poster Screen 03 */}
        <div
          className={`rounded-xl border p-4 space-y-3 ${
            isDark ? 'bg-[#0B344D]/70 border-white/10' : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              className={`inline-flex items-center gap-1 p-1 rounded-lg ${
                isDark ? 'bg-[#031522]' : 'bg-slate-100'
              }`}
            >
              {[
                { id: 'all' as StatusTab, label: `All Studies (${counts.all})` },
                { id: 'pending' as StatusTab, label: `Pending (${counts.pending})` },
                { id: 'in_reporting' as StatusTab, label: `In Reporting (${counts.inRep})` },
                { id: 'reported' as StatusTab, label: `Reported (${counts.reported})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(t.id);
                    setPage(1);
                    setPageSize((prev) => (prev < 25 ? 25 : prev));
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                    activeTab === t.id
                      ? 'bg-[#087CF0] text-white'
                      : isDark
                        ? 'text-slate-300 hover:text-white'
                        : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
              <div className="relative min-w-[230px] flex-1 sm:flex-initial">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search Patient, ID, Accession..."
                  className={`w-full pl-8 pr-3 py-1.5 rounded-lg text-xs border focus:outline-none focus:border-[#087CF0] ${
                    isDark
                      ? 'bg-[#031522] border-white/15 text-white placeholder-slate-400'
                      : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                  }`}
                />
              </div>

              <select
                value={modalityFilter}
                onChange={(e) => setModalityFilter(e.target.value)}
                className={`px-2.5 py-1.5 rounded-lg text-xs border ${
                  isDark ? 'bg-[#031522] border-white/15 text-white' : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <option value="ALL">All Modalities</option>
                <option value="MRI">MRI</option>
                <option value="CT">CT</option>
                <option value="X-Ray">X-Ray</option>
                <option value="USG">USG</option>
                <option value="PET-CT">PET-CT</option>
              </select>

              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className={`px-2.5 py-1.5 rounded-lg text-xs border ${
                  isDark ? 'bg-[#031522] border-white/15 text-white' : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <option value="ALL">All Priorities</option>
                <option value="STAT">STAT</option>
                <option value="Urgent">Urgent</option>
                <option value="Routine">Routine</option>
              </select>

              <select
                value={pageSize}
                aria-label="Reports View Size"
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${
                  isDark ? 'bg-[#031522] border-white/15 text-[#00D9F5]' : 'bg-slate-50 border-slate-200 text-[#087CF0]'
                }`}
              >
                <option value={10}>View: 10 Rows</option>
                <option value={25}>View: 25 Rows</option>
                <option value={-1}>Expand: Show All ({filtered.length})</option>
              </select>
            </div>
          </div>
        </div>

        {/* Inline Doctor Image Arrangement & Report Review Workspace */}
        {selectedReviewOrder && (
          <div ref={reviewRef}>
            <DoctorImageReviewDrawer
              order={selectedReviewOrder}
              mode={mode === 'customer' ? 'customer' : mode === 'radiologist' ? 'radiologist' : mode === 'admin' ? 'admin' : 'client'}
              onClose={() => setSelectedReviewOrder(null)}
              onOrderUpdated={loadData}
            />
          </div>
        )}

        {/* High-Density Operational Orders Table */}
        <div
          className={`rounded-xl border overflow-hidden ${
            isDark ? 'bg-[#0B344D]/70 border-white/10' : 'bg-white border-slate-200'
          }`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead
                className={`border-b font-semibold ${
                  isDark
                    ? 'bg-[#061E30] border-white/10 text-slate-300'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                <tr>
                  <th className="py-3 px-3">#</th>
                  <th className="py-3 px-3">Accession / Order</th>
                  <th className="py-3 px-3">Patient</th>
                  <th className="py-3 px-3">Age / Sex</th>
                  <th className="py-3 px-3">Modality &amp; Study</th>
                  <th className="py-3 px-3">Imgs</th>
                  <th className="py-3 px-3">Priority</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Radiologist</th>
                  <th className="py-3 px-3">TAT</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isDark ? 'divide-white/5' : 'divide-slate-100'}`}>
                {paginated.map((ord, idx) => {
                  const isSelected = selectedReviewOrder?.id === ord.id;
                  return (
                  <tr
                    key={ord.id}
                    onClick={() => openInlineReview(ord)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? isDark
                          ? 'bg-[#082B40]'
                          : 'bg-blue-50/80'
                        : isDark
                          ? 'hover:bg-[#082B40]/60'
                          : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-3 px-3 tabular-nums opacity-60">{(page - 1) * effectivePageSize + idx + 1}</td>
                    <td className="py-3 px-3">
                      <div className={`font-mono font-bold tabular-nums ${isDark ? 'text-[#00D9F5]' : 'text-[#061E30]'}`}>
                        {ord.accessionNumber}
                      </div>
                      <div className="text-[11px] opacity-65 font-mono">{ord.orderCode}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold">{ord.patientName}</div>
                      <div className="text-[11px] opacity-65 font-mono">
                        {ord.patientCode} {mode === 'admin' ? `· ${ord.organizationName}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-3 tabular-nums whitespace-nowrap">
                      {ord.patientAge} / {ord.patientSex}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium">{ord.studyDescription}</div>
                      <div className="text-[11px] opacity-65">
                        {ord.modality} · {ord.bodyPart} · {new Date(ord.studyDate).toLocaleDateString('en-IN')}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums">{ord.imageCount}</td>
                    <td className="py-3 px-3">
                      <span
                        className={`font-bold ${
                          ord.priority === 'STAT'
                            ? 'text-[#EF4444]'
                            : ord.priority === 'Urgent'
                              ? 'text-[#FFAA00]'
                              : 'opacity-70'
                        }`}
                      >
                        {ord.priority}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`font-semibold whitespace-nowrap ${
                          ['Delivered', 'Report Ready', 'Signed', 'Amended'].includes(ord.status)
                            ? 'text-[#10B981]'
                            : ['In Reporting', 'Draft Saved', 'Assigned'].includes(ord.status)
                              ? 'text-[#F59E0B]'
                              : 'text-[#00D9F5]'
                        }`}
                      >
                        {ord.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 max-w-[150px] truncate">{ord.assignedRadiologistName}</td>
                    <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                      {ord.turnaroundMinutes > 0 ? `${ord.turnaroundMinutes}m` : '—'}
                    </td>
                    <td className="py-3 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openInlineReview(ord)}
                          title="Arrange Images & Review Report"
                          className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                            isSelected
                              ? 'bg-[#087CF0] text-white'
                              : isDark
                                ? 'bg-[#031522] border border-white/15 text-[#00D9F5] hover:border-[#00D9F5]'
                                : 'bg-slate-100 hover:bg-blue-50 text-[#061E30]'
                          }`}
                        >
                          <LayoutGrid className="w-3.5 h-3.5" />
                          <span>Arrange</span>
                        </button>
                        {/* EYE ICON — Opens Dedicated Full-Screen DICOM Image Viewer */}
                        {ord.studyId && (
                          <button
                            type="button"
                            onClick={() => navigate(`/viewer/${ord.studyId}`)}
                            title="Open Dedicated DICOM Image Viewer"
                            className="p-1.5 rounded-lg text-[#00D9F5] bg-[#087CF0]/10 hover:bg-[#087CF0]/20 transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        )}
                        {/* DOCUMENT ICON — Open Report */}
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              mode === 'radiologist' ? `/radiologist/report/${ord.id}` : `/client/reports/${ord.id}`,
                            )
                          }
                          title={mode === 'radiologist' ? 'Open Reporting Editor' : 'View Report'}
                          className={`p-1.5 rounded-lg transition-colors ${
                            isDark ? 'hover:bg-white/10 text-slate-200' : 'hover:bg-slate-100 text-slate-700'
                          }`}
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                        {/* DOWNLOAD ICON — Download Authorized Final PDF */}
                        {['Finalized', 'Amended'].includes(ord.reportStatus) && (
                          <button
                            type="button"
                            onClick={() => handleDownloadReport(ord)}
                            title="Download Finalized Clinical PDF"
                            className="p-1.5 rounded-lg text-[#10B981] hover:bg-emerald-500/10 transition-colors"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        )}
                        {/* TIMELINE ICON — Bongo Study Timeline */}
                        <button
                          type="button"
                          onClick={() => openTimeline(ord)}
                          title="Bongo Study Timeline"
                          className={`p-1.5 rounded-lg transition-colors ${
                            isDark ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-slate-100 text-slate-500'
                          }`}
                        >
                          <History className="w-4 h-4" />
                        </button>
                        {/* ASSIGN ICON (Admin) */}
                        {mode === 'admin' && (
                          <button
                            type="button"
                            onClick={() => setAssignModalOrder(ord)}
                            title="Assign Radiologist"
                            className="p-1.5 rounded-lg text-[#FFAA00] hover:bg-[#FFAA00]/15 transition-colors"
                          >
                            <UserPlus className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
                {!loading && paginated.length === 0 && (
                  <tr>
                    <td colSpan={11} className="py-12 text-center opacity-70">
                      No matching orders found. Adjust filters or create a new order.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div
            className={`px-4 py-3 border-t flex items-center justify-between text-xs ${
              isDark ? 'border-white/10 text-slate-300' : 'border-slate-200 text-slate-600'
            }`}
          >
            <span className="tabular-nums">
              Showing {paginated.length} of {filtered.length} studies
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-2.5 py-1 rounded border border-current/20 disabled:opacity-40"
              >
                Prev
              </button>
              <span className="font-mono tabular-nums">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-2.5 py-1 rounded border border-current/20 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bongo Study Timeline Modal */}
      {timelineOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setTimelineOrder(null)}
        >
          <div
            className="w-full max-w-lg rounded-xl bg-white text-slate-900 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#061E30] text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-sm">Bongo Study Timeline · {timelineOrder.accessionNumber}</h3>
                <p className="text-xs text-slate-300">
                  {timelineOrder.patientName} — {timelineOrder.studyDescription}
                </p>
              </div>
              <button type="button" onClick={() => setTimelineOrder(null)} className="p-1 hover:bg-white/10 rounded">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-96 overflow-y-auto space-y-4">
              {timelineItems.map((item) => (
                <div key={item.id} className="flex gap-3">
                  <div className="mt-1">
                    <Clock className="w-4 h-4 text-[#087CF0]" />
                  </div>
                  <div className="flex-1 pb-3 border-b border-slate-100">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {item.previousStatus ? `${item.previousStatus} → ` : ''}
                        {item.newStatus}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {new Date(item.createdAt).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">{item.note}</p>
                    <div className="text-[11px] text-slate-400 mt-1">Actor: {item.actorName}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Assign Radiologist Modal (Admin) */}
      {assignModalOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setAssignModalOrder(null)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-[#061E30] border border-white/15 text-white p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Assign Radiologist</h3>
              <button type="button" onClick={() => setAssignModalOrder(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <p className="text-xs text-slate-300">
              Study: <strong>{assignModalOrder.accessionNumber}</strong> · {assignModalOrder.patientName} (
              {assignModalOrder.studyDescription})
            </p>
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Select Reporting Radiologist</label>
              <select
                value={selectedRadId}
                onChange={(e) => setSelectedRadId(Number(e.target.value))}
                className="w-full rounded-lg bg-[#031522] border border-white/15 px-3 py-2 text-sm text-white"
              >
                {radiologists.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.fullName} ({r.role})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAssignModalOrder(null)}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/15"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAssignRadiologist}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#087CF0] hover:bg-[#0668CC] text-white"
              >
                Confirm Assignment
              </button>
            </div>
          </div>
        </div>
      )}
    </PortalLayout>
  );
}
