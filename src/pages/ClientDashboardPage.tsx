// src/pages/ClientDashboardPage.tsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Eye,
  FilePlus2,
  FileText,
  Layers,
  LayoutGrid,
  Maximize2,
  UploadCloud,
} from 'lucide-react';
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DoctorImageReviewDrawer } from '../components/DoctorImageReviewDrawer';
import { PortalLayout } from '../components/PortalLayout';
import { useAuth } from '../context/AuthContext';
import { authFetch } from '../lib/firebase';
import type { OrderRecord } from '../types/bongo';

const MODALITY_COLORS = ['#087CF0', '#00D9F5', '#10B981', '#8B5CF6', '#FFAA00', '#EF4444'];

type DashboardSectionFilter = 'all' | 'reports_ready' | 'in_reporting' | 'pending';

interface ClientDashboardData {
  metrics: {
    totalStudies: number;
    reportsReady: number;
    inReporting: number;
    pending: number;
  };
  modalityWise: { name: string; value: number; percent: number }[];
  trend: { day: string; date: string; studies: number }[];
}

export function ClientDashboardPage() {
  const { organization } = useAuth();
  const navigate = useNavigate();

  const [data, setData] = useState<ClientDashboardData | null>(null);
  const [allOrders, setAllOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeSection, setActiveSection] = useState<DashboardSectionFilter>('all');
  const [modalityFilter, setModalityFilter] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState<number>(6);
  const [selectedReviewOrder, setSelectedReviewOrder] = useState<OrderRecord | null>(null);

  const tableRef = useRef<HTMLDivElement | null>(null);
  const reviewRef = useRef<HTMLDivElement | null>(null);

  const loadDashboard = async () => {
    try {
      const [dash, ord] = await Promise.all([
        authFetch('/api/dashboard/client').then((r) => r.json()),
        authFetch('/api/orders?scope=client').then((r) => r.json()),
      ]);
      setData(dash);
      setAllOrders(ord.orders || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    loadDashboard();
  }, [organization?.id]);

  const metrics = data?.metrics ?? { totalStudies: 0, reportsReady: 0, inReporting: 0, pending: 0 };

  const filteredOrders = useMemo(() => {
    return allOrders.filter((o) => {
      if (activeSection === 'reports_ready' && !['Signed', 'Report Ready', 'Delivered', 'Amended'].includes(o.status)) {
        return false;
      }
      if (activeSection === 'in_reporting' && !['Assigned', 'In Reporting', 'Draft Saved', 'Quality Review'].includes(o.status)) {
        return false;
      }
      if (activeSection === 'pending' && !['Created', 'Uploading', 'Uploaded', 'Validation', 'Received', 'Queued'].includes(o.status)) {
        return false;
      }
      if (modalityFilter && o.modality !== modalityFilter) {
        return false;
      }
      return true;
    });
  }, [allOrders, activeSection, modalityFilter]);

  const displayedOrders = useMemo(() => {
    if (visibleLimit === -1) return filteredOrders;
    return filteredOrders.slice(0, visibleLimit);
  }, [filteredOrders, visibleLimit]);

  const handleSelectSection = (section: DashboardSectionFilter) => {
    setActiveSection(section);
    setVisibleLimit((prev) => (prev < 20 ? 20 : prev));
    tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handleToggleModality = (mod: string) => {
    setModalityFilter((prev) => (prev === mod ? null : mod));
    setVisibleLimit((prev) => (prev < 20 ? 20 : prev));
    tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const openInlineReview = (ord: OrderRecord) => {
    setSelectedReviewOrder(ord);
    window.setTimeout(() => {
      reviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  return (
    <PortalLayout
      mode="client"
      title="Diagnostic Center Dashboard"
      subtitle={organization?.name || 'City Neuro Diagnostic Center'}
      actions={
        <Link
          to="/client/orders/new"
          className="px-3.5 py-2 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <FilePlus2 className="w-3.5 h-3.5" />
          <span>New Study</span>
        </Link>
      }
    >
      <div className="space-y-6 max-w-[1440px] mx-auto">
        {/* 4 Primary Clickable KPI Section Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[
            {
              id: 'all' as DashboardSectionFilter,
              label: 'Total Studies',
              value: metrics.totalStudies,
              icon: FileText,
              iconBg: 'bg-blue-50 text-[#087CF0]',
            },
            {
              id: 'reports_ready' as DashboardSectionFilter,
              label: 'Reports Ready',
              value: metrics.reportsReady,
              icon: CheckCircle2,
              iconBg: 'bg-emerald-50 text-[#10B981]',
            },
            {
              id: 'in_reporting' as DashboardSectionFilter,
              label: 'In Reporting',
              value: metrics.inReporting,
              icon: Clock,
              iconBg: 'bg-amber-50 text-[#F59E0B]',
            },
            {
              id: 'pending' as DashboardSectionFilter,
              label: 'Pending',
              value: metrics.pending,
              icon: Layers,
              iconBg: 'bg-red-50 text-[#EF4444]',
            },
          ].map((kpi) => {
            const Icon = kpi.icon;
            const isActive = activeSection === kpi.id;
            return (
              <button
                key={kpi.label}
                type="button"
                onClick={() => handleSelectSection(kpi.id)}
                className={`text-left bg-white rounded-xl border p-5 flex items-center justify-between gap-3 transition-all cursor-pointer ${
                  isActive
                    ? 'border-[#087CF0] ring-2 ring-[#087CF0]/20 shadow-sm'
                    : 'border-slate-200 hover:border-[#087CF0]/50 hover:shadow-xs'
                }`}
              >
                <div className="flex items-center gap-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${kpi.iconBg}`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-2xl font-display font-extrabold text-slate-900 tabular-nums">
                      {loading ? '—' : kpi.value}
                    </div>
                    <div className="text-xs font-medium text-slate-600 mt-0.5">{kpi.label}</div>
                  </div>
                </div>
                <span className="text-[10px] font-semibold text-[#087CF0] opacity-80">
                  {isActive ? 'Expanded' : 'View'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Inline Doctor Image Arrangement & Report Review Workspace */}
        {selectedReviewOrder && (
          <div ref={reviewRef}>
            <DoctorImageReviewDrawer
              order={selectedReviewOrder}
              mode="client"
              onClose={() => setSelectedReviewOrder(null)}
              onOrderUpdated={loadDashboard}
            />
          </div>
        )}

        {/* Study Trend & Modality Wise Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-display font-bold text-sm text-slate-900">Study Trend</h2>
                <p className="text-xs text-slate-500">Studies uploaded over the last 7 days</p>
              </div>
              <span className="text-xs text-slate-500 font-mono">Last 7 Days</span>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data?.trend || []} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748B' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 10,
                      border: '1px solid #E2E8F0',
                      fontSize: 12,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="studies"
                    stroke="#087CF0"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#087CF0', strokeWidth: 2, stroke: '#fff' }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h2 className="font-display font-bold text-sm text-slate-900">Modality Wise (Click to Filter)</h2>
                <p className="text-xs text-slate-500">Click any modality row to filter &amp; expand reports below</p>
              </div>
              {modalityFilter && (
                <button
                  type="button"
                  onClick={() => setModalityFilter(null)}
                  className="text-[11px] font-semibold text-[#087CF0] hover:underline"
                >
                  Clear ({modalityFilter})
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-4 flex-1">
              <div className="h-52 relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data?.modalityWise || []}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={2}
                      onClick={(entry) => {
                        if (entry?.name) handleToggleModality(entry.name);
                      }}
                    >
                      {(data?.modalityWise || []).map((_, idx) => (
                        <Cell key={idx} fill={MODALITY_COLORS[idx % MODALITY_COLORS.length]} className="cursor-pointer" />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xl font-display font-extrabold text-slate-900 tabular-nums">
                    {metrics.totalStudies}
                  </span>
                  <span className="text-[11px] text-slate-500">Studies</span>
                </div>
              </div>
              <div className="space-y-1.5">
                {(data?.modalityWise || []).map((m, idx) => {
                  const selected = modalityFilter === m.name;
                  return (
                    <button
                      key={m.name}
                      type="button"
                      onClick={() => handleToggleModality(m.name)}
                      className={`w-full flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg border transition-colors ${
                        selected
                          ? 'bg-blue-50 border-[#087CF0] text-[#061E30]'
                          : 'border-transparent hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: MODALITY_COLORS[idx % MODALITY_COLORS.length] }}
                        />
                        <span className="font-semibold">{m.name}</span>
                      </div>
                      <span className="font-mono tabular-nums text-slate-600">
                        {m.value} ({m.percent}%)
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Expandable Diagnostic Orders & Inline Image Arrangement Section */}
        <div ref={tableRef} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-sm text-slate-900">
                Diagnostic Orders &amp; Reports ({filteredOrders.length})
              </h2>
              <p className="text-xs text-slate-500">
                Click any row or <strong>Arrange &amp; Review</strong> to preview/arrange DICOM slots and review clinical findings in place
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 text-[11px] font-semibold">
                {[
                  { limit: 6, label: 'Show 6' },
                  { limit: 20, label: 'Show 20' },
                  { limit: -1, label: `Show All (${filteredOrders.length})` },
                ].map((opt) => (
                  <button
                    key={opt.limit}
                    type="button"
                    onClick={() => setVisibleLimit(opt.limit)}
                    className={`px-2.5 py-1 rounded-md transition-colors flex items-center gap-1 ${
                      visibleLimit === opt.limit ? 'bg-white text-[#061E30] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.limit === -1 && <Maximize2 className="w-3 h-3 text-[#087CF0]" />}
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
              <Link
                to="/client/upload"
                className="text-xs font-semibold text-slate-600 hover:text-[#087CF0] flex items-center gap-1 px-2"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>Quick Upload</span>
              </Link>
              <Link to="/client/orders" className="text-xs font-semibold text-[#087CF0] hover:underline">
                Full Worklist
              </Link>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="py-3 px-4">Accession No.</th>
                  <th className="py-3 px-4">Patient Name</th>
                  <th className="py-3 px-4">Age / Sex</th>
                  <th className="py-3 px-4">Study</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedOrders.map((ord) => {
                  const isSelected = selectedReviewOrder?.id === ord.id;
                  return (
                    <tr
                      key={ord.id}
                      onClick={() => openInlineReview(ord)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-blue-50/80' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-[#061E30] tabular-nums">
                        {ord.accessionNumber}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{ord.patientName}</td>
                      <td className="py-3 px-4 text-slate-600 tabular-nums">
                        {ord.patientAge} / {ord.patientSex}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <span className="font-medium">{ord.studyDescription}</span>
                        <span className="text-slate-400 ml-1.5">· {ord.modality}</span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            ord.priority === 'STAT'
                              ? 'text-[#EF4444]'
                              : ord.priority === 'Urgent'
                                ? 'text-[#F59E0B]'
                                : 'text-slate-500'
                          }`}
                        >
                          {ord.priority}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            ['Delivered', 'Report Ready', 'Signed'].includes(ord.status)
                              ? 'text-[#10B981]'
                              : ['In Reporting', 'Draft Saved', 'Assigned'].includes(ord.status)
                                ? 'text-[#F59E0B]'
                                : 'text-[#087CF0]'
                          }`}
                        >
                          {ord.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openInlineReview(ord)}
                            title="Arrange DICOM Images & Review Report"
                            className={`px-2.5 py-1 rounded-lg border font-semibold flex items-center gap-1 transition-colors ${
                              isSelected
                                ? 'bg-[#087CF0] border-[#087CF0] text-white'
                                : 'border-slate-200 hover:border-[#087CF0] text-[#061E30]'
                            }`}
                          >
                            <LayoutGrid className="w-3.5 h-3.5" />
                            <span>Arrange &amp; Review</span>
                          </button>
                          {ord.studyId && (
                            <button
                              type="button"
                              onClick={() => navigate(`/viewer/${ord.studyId}`)}
                              title="Open Dedicated DICOM Viewer"
                              className="p-1.5 rounded-lg text-[#087CF0] hover:bg-blue-50 transition-colors"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => navigate(`/client/reports/${ord.id}`)}
                            title="Open Report & Timeline"
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!loading && displayedOrders.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No diagnostic studies match this section filter. Click <strong>Total Studies</strong> or{' '}
                      <strong>New Study</strong>.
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
