// src/pages/AdminDashboardPage.tsx
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  HardDrive,
  Monitor,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PortalLayout } from '../components/PortalLayout';
import { authFetch } from '../lib/firebase';
import type { AuditLogRecord, DeviceRecord, OrganizationRecord } from '../types/bongo';

interface AdminDashPayload {
  metrics: {
    totalStudies: number;
    todayStudies: number;
    pendingStudies: number;
    assignedStudies: number;
    reportingInProgress: number;
    completedReports: number;
    urgentCases: number;
    overdueCases: number;
    avgTurnaroundMinutes: number;
    connectedCenters: number;
    onlineRadiologists: number;
    onlineDesktopConnectors: number;
    totalDesktopConnectors: number;
    totalRevenueInr: number;
    memoryUsagePct: number;
    cpuLoad1m: number;
    uptimeSeconds: number;
  };
  modalityBreakdown: { name: string; value: number }[];
  organizations: OrganizationRecord[];
  devices: DeviceRecord[];
  recentAuditLogs: AuditLogRecord[];
}

export function AdminDashboardPage() {
  const [data, setData] = useState<AdminDashPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    authFetch('/api/dashboard/admin')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const m = data?.metrics;

  const kpis = [
    { label: 'Total Studies', value: m?.totalStudies ?? 0, accent: 'text-[#00D9F5]', icon: Database },
    { label: "Today's Studies", value: m?.todayStudies ?? 0, accent: 'text-white', icon: Activity },
    { label: 'Pending / Queued', value: m?.pendingStudies ?? 0, accent: 'text-[#FFAA00]', icon: Clock },
    { label: 'In Reporting', value: m?.reportingInProgress ?? 0, accent: 'text-[#087CF0]', icon: Stethoscope },
    { label: 'Completed Reports', value: m?.completedReports ?? 0, accent: 'text-[#10B981]', icon: CheckCircle2 },
    { label: 'STAT / Urgent', value: m?.urgentCases ?? 0, accent: 'text-[#EF4444]', icon: AlertCircle },
    { label: 'Avg Turnaround', value: m ? `${m.avgTurnaroundMinutes} min` : '—', accent: 'text-[#00D9F5]', icon: Clock },
    { label: 'Connected Centers', value: m?.connectedCenters ?? 0, accent: 'text-white', icon: Building2 },
    { label: 'Active Radiologists', value: m?.onlineRadiologists ?? 0, accent: 'text-[#10B981]', icon: Stethoscope },
    {
      label: 'Desktop Connectors',
      value: m ? `${m.onlineDesktopConnectors}/${m.totalDesktopConnectors}` : '—',
      accent: 'text-[#00D9F5]',
      icon: Monitor,
    },
    { label: 'Host RAM Usage', value: m ? `${m.memoryUsagePct}%` : '—', accent: 'text-[#FFAA00]', icon: Cpu },
    {
      label: 'Billed Volume (INR)',
      value: m ? `₹${m.totalRevenueInr.toLocaleString('en-IN')}` : '—',
      accent: 'text-[#10B981]',
      icon: HardDrive,
    },
  ];

  return (
    <PortalLayout
      mode="admin"
      title="Main Server & Super Admin Dashboard"
      subtitle="Bongo IQ Central Teleradiology Network · Live Cloud SQL PostgreSQL Metrics"
      actions={
        <Link
          to="/admin/server-monitor"
          className="px-3.5 py-2 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white text-xs font-semibold whitespace-nowrap"
        >
          Server Monitor
        </Link>
      }
    >
      <div className="max-w-[1440px] mx-auto space-y-6">
        {/* 12 Technical Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3.5">
          {kpis.map((k) => {
            const Icon = k.icon;
            return (
              <div
                key={k.label}
                className="rounded-xl bg-[#0B344D]/80 border border-white/10 p-4 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-300 font-medium">{k.label}</span>
                  <Icon className="w-4 h-4 text-[#00D9F5]/75 shrink-0" />
                </div>
                <div className={`text-xl font-display font-extrabold tabular-nums ${k.accent}`}>
                  {loading ? '—' : k.value}
                </div>
              </div>
            );
          })}
        </div>

        {/* Analytics Chart + Center Health Monitor */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-xl bg-[#0B344D]/75 border border-white/10 p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-display font-bold text-sm text-white">Network Volume by Modality</h2>
                <p className="text-xs text-slate-400">Aggregated live from PostgreSQL study orders</p>
              </div>
              <Link to="/admin/orders" className="text-xs text-[#00D9F5] hover:underline">
                Manage All Orders
              </Link>
            </div>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.modalityBreakdown || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#94A3B8' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#94A3B8' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#061E30',
                      border: '1px solid rgba(0,217,245,0.3)',
                      borderRadius: 8,
                      fontSize: 12,
                      color: '#fff',
                    }}
                  />
                  <Bar dataKey="value" fill="#00D9F5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl bg-[#0B344D]/75 border border-white/10 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-sm text-white">Bongo Center Health Monitor</h2>
              <Link to="/admin/devices" className="text-xs text-[#00D9F5] hover:underline">
                Connectors
              </Link>
            </div>
            <div className="space-y-2.5">
              {(data?.devices || []).map((d) => (
                <div
                  key={d.id}
                  className="p-3 rounded-lg bg-[#031522]/85 border border-white/10 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">{d.deviceName}</div>
                    <div className="text-[11px] font-mono text-slate-400">
                      AE: {d.aeTitle} · Port {d.dicomPort} · {d.transferredStudies} studies
                    </div>
                  </div>
                  <span
                    className={`font-bold shrink-0 ${
                      d.status === 'Online'
                        ? 'text-[#10B981]'
                        : d.status === 'Syncing'
                          ? 'text-[#00D9F5]'
                          : 'text-[#EF4444]'
                    }`}
                  >
                    {d.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Security & Clinical Audit Trail Feed */}
        <div className="rounded-xl bg-[#0B344D]/75 border border-white/10 overflow-hidden">
          <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#00D9F5]" />
              <h2 className="font-display font-bold text-sm text-white">Recent Immutable Audit Events</h2>
            </div>
            <Link to="/admin/audit-logs" className="text-xs text-[#00D9F5] hover:underline">
              Full Audit Trail
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#061E30] text-slate-300 border-b border-white/10">
                <tr>
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4">Actor</th>
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-4">Resource</th>
                  <th className="py-2.5 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {(data?.recentAuditLogs || []).map((log) => (
                  <tr key={log.id} className="hover:bg-[#082B40]/50">
                    <td className="py-2.5 px-4 font-mono text-slate-400 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-4 text-slate-200">{log.actorEmail}</td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-[#00D9F5]">{log.action}</td>
                    <td className="py-2.5 px-4 font-mono text-[#FFAA00]">{log.resourceId || log.resourceType}</td>
                    <td className="py-2.5 px-4 text-slate-300">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </PortalLayout>
  );
}
