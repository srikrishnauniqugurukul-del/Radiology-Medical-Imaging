// src/pages/ClientDashboardPage.tsx
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Eye,
  FilePlus2,
  FileText,
  Layers,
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
import { PortalLayout } from '../components/PortalLayout';
import { useAuth } from '../context/AuthContext';
import { authFetch } from '../lib/firebase';
import type { OrderRecord } from '../types/bongo';

const MODALITY_COLORS = ['#087CF0', '#00D9F5', '#10B981', '#8B5CF6', '#FFAA00', '#EF4444'];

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
  const [recentOrders, setRecentOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      authFetch('/api/dashboard/client').then((r) => r.json()),
      authFetch('/api/orders?scope=client').then((r) => r.json()),
    ])
      .then(([dash, ord]) => {
        if (!active) return;
        setData(dash);
        setRecentOrders((ord.orders || []).slice(0, 6));
      })
      .catch(console.error)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [organization?.id]);

  const metrics = data?.metrics ?? { totalStudies: 0, reportsReady: 0, inReporting: 0, pending: 0 };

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
      <div className="space-y-6 max-w-[1400px] mx-auto">
        {/* 4 Primary KPI Cards matching Poster Screen 02 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[
            {
              label: 'Total Studies',
              value: metrics.totalStudies,
              icon: FileText,
              iconBg: 'bg-blue-50 text-[#087CF0]',
            },
            {
              label: 'Reports Ready',
              value: metrics.reportsReady,
              icon: CheckCircle2,
              iconBg: 'bg-emerald-50 text-[#10B981]',
            },
            {
              label: 'In Reporting',
              value: metrics.inReporting,
              icon: Clock,
              iconBg: 'bg-amber-50 text-[#F59E0B]',
            },
            {
              label: 'Pending',
              value: metrics.pending,
              icon: Layers,
              iconBg: 'bg-red-50 text-[#EF4444]',
            },
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className="bg-white rounded-xl border border-slate-200 p-5 flex items-center gap-4"
              >
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${kpi.iconBg}`}>
                  <Icon className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-2xl font-display font-extrabold text-slate-900 tabular-nums">
                    {loading ? '—' : kpi.value}
                  </div>
                  <div className="text-xs font-medium text-slate-500 mt-0.5">{kpi.label}</div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Study Trend & Modality Wise Charts matching Poster Screen 02 */}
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
                <h2 className="font-display font-bold text-sm text-slate-900">Modality Wise</h2>
                <p className="text-xs text-slate-500">Distribution across imaging modalities</p>
              </div>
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
                    >
                      {(data?.modalityWise || []).map((_, idx) => (
                        <Cell key={idx} fill={MODALITY_COLORS[idx % MODALITY_COLORS.length]} />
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
              <div className="space-y-2">
                {(data?.modalityWise || []).map((m, idx) => (
                  <div key={m.name} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: MODALITY_COLORS[idx % MODALITY_COLORS.length] }}
                      />
                      <span className="font-medium text-slate-700">{m.name}</span>
                    </div>
                    <span className="font-mono tabular-nums text-slate-600">
                      {m.value} ({m.percent}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Recent Orders Operational Feed */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="font-display font-bold text-sm text-slate-900">Recent Diagnostic Orders</h2>
              <p className="text-xs text-slate-500">Click the eye icon to open the dedicated full-screen DICOM viewer</p>
            </div>
            <div className="flex items-center gap-3">
              <Link
                to="/client/upload"
                className="text-xs font-semibold text-slate-600 hover:text-[#087CF0] flex items-center gap-1"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>Quick Upload</span>
              </Link>
              <Link to="/client/orders" className="text-xs font-semibold text-[#087CF0] hover:underline">
                View All Orders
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
                {recentOrders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-[#061E30] tabular-nums">
                      {ord.accessionNumber}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">{ord.patientName}</td>
                    <td className="py-3 px-4 text-slate-600 tabular-nums">
                      {ord.patientAge} / {ord.patientSex}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{ord.studyDescription}</td>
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
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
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
                ))}
                {!loading && recentOrders.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No diagnostic studies uploaded yet. Click <strong>New Study</strong> to register a patient and upload DICOM files.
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
