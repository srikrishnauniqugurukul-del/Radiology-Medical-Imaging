// src/pages/AdminModulesPage.tsx
import React, { useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  Monitor,
  Phone,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
  Users,
} from 'lucide-react';
import { BongoLogo } from '../components/BongoLogo';
import { PortalLayout, type PortalMode } from '../components/PortalLayout';
import { useAuth } from '../context/AuthContext';
import { authFetch } from '../lib/firebase';
import type {
  AuditLogRecord,
  DeviceRecord,
  InvoiceRecord,
  NotificationRecord,
  OrganizationRecord,
} from '../types/bongo';

export type ModuleView =
  | 'companies'
  | 'users'
  | 'devices'
  | 'billing'
  | 'server-monitor'
  | 'audit-logs'
  | 'patients'
  | 'notifications'
  | 'support';

interface AdminModulesPageProps {
  mode: PortalMode;
  view: ModuleView;
}

export function AdminModulesPage({ mode, view }: AdminModulesPageProps) {
  const { profile } = useAuth();
  const isDark = mode === 'admin' || mode === 'radiologist';

  const [orgs, setOrgs] = useState<OrganizationRecord[]>([]);
  const [usersList, setUsersList] = useState<
    { id: number; email: string; fullName: string; role: string; credentials: string; isActive: boolean }[]
  >([]);
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [patients, setPatients] = useState<
    { id: number; patientCode: string; fullName: string; age: number; sex: string; phone: string; hospitalRegNo: string }[]
  >([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [monitor, setMonitor] = useState<{
    runtime: {
      hostname: string;
      platform: string;
      nodeVersion: string;
      uptimeSeconds: number;
      cpuCores: number;
      loadAverage: number[];
      systemMemoryTotalMb: number;
      systemMemoryUsedMb: number;
      systemMemoryPct: number;
      processRssMb: number;
      processHeapUsedMb: number;
    };
    database: { engine: string; status: string; latencyMs: number; records: { orders: number; studies: number; reports: number } };
    pacs: { adapter: string; orthancConfigured: boolean; dicomWebEndpoint: string };
    collectedAt: string;
  } | null>(null);

  const [msg, setMsg] = useState<string | null>(null);

  // Forms
  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgCity, setNewOrgCity] = useState('Kolkata');
  const [newOrgPhone, setNewOrgPhone] = useState('9002413094');

  const [newDevName, setNewDevName] = useState('');
  const [newDevAe, setNewDevAe] = useState('BONGO_IQ_SCU');
  const [newDevPort, setNewDevPort] = useState('11112');

  const loadView = async () => {
    try {
      if (view === 'companies') {
        const res = await authFetch('/api/organizations');
        if (res.ok) setOrgs((await res.json()).organizations || []);
      } else if (view === 'users') {
        const res = await authFetch('/api/users');
        if (res.ok) setUsersList((await res.json()).users || []);
      } else if (view === 'devices') {
        const res = await authFetch('/api/devices');
        if (res.ok) setDevices((await res.json()).devices || []);
      } else if (view === 'billing') {
        const res = await authFetch('/api/invoices');
        if (res.ok) setInvoices((await res.json()).invoices || []);
      } else if (view === 'audit-logs') {
        const res = await authFetch('/api/audit-logs');
        if (res.ok) setAuditLogs((await res.json()).logs || []);
      } else if (view === 'patients') {
        const res = await authFetch(`/api/patients?scope=${mode}`);
        if (res.ok) setPatients((await res.json()).patients || []);
      } else if (view === 'notifications') {
        const res = await authFetch('/api/notifications');
        if (res.ok) setNotifications((await res.json()).notifications || []);
      } else if (view === 'server-monitor') {
        const res = await authFetch('/api/server-monitor');
        if (res.ok) setMonitor(await res.json());
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    setMsg(null);
    loadView();
  }, [view, mode]);

  const cardClass = isDark
    ? 'rounded-xl bg-[#0B344D]/75 border border-white/10 text-white'
    : 'rounded-xl bg-white border border-slate-200 text-slate-900';

  const inputClass = isDark
    ? 'rounded-lg bg-[#031522] border border-white/15 px-3 py-2 text-xs text-white'
    : 'rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-900';

  const titles: Record<ModuleView, { title: string; subtitle: string }> = {
    companies: { title: 'Companies & Diagnostic Centers', subtitle: 'Multi-tenant organizations, TAT targets, and letterhead configurations' },
    users: { title: 'Users, Radiologists & Roles', subtitle: 'Role-Based Access Control (RBAC) across Super Admin, Centers & Radiologists' },
    devices: { title: 'Bongo IQ Windows Desktop DICOM Connectors', subtitle: 'C-STORE / C-ECHO / STOW-RS desktop bridge devices & live heartbeat status' },
    billing: { title: 'Billing, Rates & GST Invoices', subtitle: 'Company-wise reporting statements, INR invoices, and payment reconciliation' },
    'server-monitor': { title: 'Server & Infrastructure Monitor', subtitle: 'Real-time Node.js runtime telemetry & Cloud SQL PostgreSQL latency' },
    'audit-logs': { title: 'Security & Clinical Audit Trail', subtitle: 'Immutable record of order transitions, clinical sign-offs, and admin actions' },
    patients: { title: 'Registered Patients Directory', subtitle: 'Organization-isolated patient records linked to DICOM studies' },
    notifications: { title: 'Clinical Notifications Center', subtitle: 'Report ready alerts, STAT escalations, and connector heartbeats' },
    support: { title: 'About Bongo IQ · Settings & Support', subtitle: 'Platform governance, owner contact, and regulatory readiness statement' },
  };

  return (
    <PortalLayout mode={mode} title={titles[view].title} subtitle={titles[view].subtitle}>
      <div className="max-w-[1400px] mx-auto space-y-5">
        {msg && (
          <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-xs font-semibold text-emerald-400">
            {msg}
          </div>
        )}

        {/* COMPANIES & DIAGNOSTIC CENTERS */}
        {view === 'companies' && (
          <>
            {profile?.canAccessAdmin && (
              <div className={`${cardClass} p-5 space-y-3`}>
                <h3 className="font-display font-bold text-sm flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#00D9F5]" />
                  <span>Register New Diagnostic Center / Hospital</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <input
                    value={newOrgName}
                    onChange={(e) => setNewOrgName(e.target.value)}
                    placeholder="Organization Name"
                    className={inputClass}
                  />
                  <input
                    value={newOrgCity}
                    onChange={(e) => setNewOrgCity(e.target.value)}
                    placeholder="City"
                    className={inputClass}
                  />
                  <input
                    value={newOrgPhone}
                    onChange={(e) => setNewOrgPhone(e.target.value)}
                    placeholder="Contact Phone"
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newOrgName.trim()) return;
                      const res = await authFetch('/api/organizations', {
                        method: 'POST',
                        body: JSON.stringify({ name: newOrgName, city: newOrgCity, phone: newOrgPhone }),
                      });
                      if (res.ok) {
                        setNewOrgName('');
                        setMsg('Organization registered successfully.');
                        loadView();
                      }
                    }}
                    className="px-4 py-2 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Center</span>
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {orgs.map((o) => (
                <div key={o.id} className={`${cardClass} p-5 space-y-2.5 text-xs`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-display font-bold text-sm">{o.name}</div>
                      <div className="font-mono text-[11px] text-[#00D9F5]">
                        {o.code} · {o.type}
                      </div>
                    </div>
                    <span className="font-semibold text-[#10B981]">{o.isActive ? 'Active' : 'Inactive'}</span>
                  </div>
                  <div className="opacity-75">
                    {o.city} · Ph: {o.phone}
                  </div>
                  <div className="font-mono text-[11px] opacity-70">
                    GST: {o.gstNumber || 'N/A'} · Target TAT: {o.tatTargetMinutes}m
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* USERS & ROLES */}
        {view === 'users' && (
          <div className={`${cardClass} overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className={isDark ? 'bg-[#061E30] border-b border-white/10' : 'bg-slate-50 border-b border-slate-200'}>
                  <tr>
                    <th className="py-3 px-4">Full Name</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Credentials / Scope</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className={isDark ? 'divide-y divide-white/5' : 'divide-y divide-slate-100'}>
                  {usersList.map((u) => (
                    <tr key={u.id}>
                      <td className="py-3 px-4 font-semibold">{u.fullName}</td>
                      <td className="py-3 px-4 font-mono">{u.email}</td>
                      <td className="py-3 px-4">
                        <select
                          value={u.role}
                          disabled={!profile?.canAccessAdmin}
                          onChange={async (e) => {
                            const nextRole = e.target.value;
                            await authFetch(`/api/users/${u.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ role: nextRole }),
                            });
                            setMsg(`Updated role for ${u.fullName} to ${nextRole}`);
                            loadView();
                          }}
                          className={inputClass}
                        >
                          {[
                            'Super Admin',
                            'System Administrator',
                            'Company Admin',
                            'Branch Admin',
                            'Radiologist',
                            'Senior Radiologist',
                            'Quality Control Reviewer',
                            'Technician',
                            'Report Coordinator',
                            'Billing Operator',
                            'Authorized Report Viewer',
                            'Customer / Patient',
                          ].map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 opacity-75">{u.credentials || 'Standard User'}</td>
                      <td className="py-3 px-4 font-semibold text-[#10B981]">{u.isActive ? 'Active' : 'Disabled'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* DESKTOP DICOM CONNECTORS */}
        {view === 'devices' && (
          <>
            <div className={`${cardClass} p-5 space-y-3`}>
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-sm flex items-center gap-2">
                  <Monitor className="w-4 h-4 text-[#00D9F5]" />
                  <span>Register Bongo IQ Desktop DICOM Bridge</span>
                </h3>
                <span className="text-[11px] font-mono opacity-75">Python PySide6 + pynetdicom + STOW-RS</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  value={newDevName}
                  onChange={(e) => setNewDevName(e.target.value)}
                  placeholder="Gateway Name (e.g. CT Room 1)"
                  className={inputClass}
                />
                <input
                  value={newDevAe}
                  onChange={(e) => setNewDevAe(e.target.value)}
                  placeholder="AE Title (e.g. BONGO_CT01)"
                  className={inputClass}
                />
                <input
                  value={newDevPort}
                  onChange={(e) => setNewDevPort(e.target.value)}
                  placeholder="DICOM Port (11112)"
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!newDevName.trim()) return;
                    const res = await authFetch('/api/devices', {
                      method: 'POST',
                      body: JSON.stringify({ deviceName: newDevName, aeTitle: newDevAe, dicomPort: Number(newDevPort) }),
                    });
                    if (res.ok) {
                      setNewDevName('');
                      setMsg('Desktop connector registered. Ready for C-STORE / STOW-RS handshake.');
                      loadView();
                    }
                  }}
                  className="px-4 py-2 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white text-xs font-semibold"
                >
                  Register Connector
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {devices.map((d) => (
                <div key={d.id} className={`${cardClass} p-5 space-y-3 text-xs`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-display font-bold text-sm">{d.deviceName}</div>
                      <div className="font-mono text-[11px] text-[#00D9F5]">
                        {d.deviceCode} · {d.organizationName}
                      </div>
                    </div>
                    <span
                      className={`font-bold ${
                        d.status === 'Online' ? 'text-[#10B981]' : d.status === 'Syncing' ? 'text-[#00D9F5]' : 'text-[#EF4444]'
                      }`}
                    >
                      {d.status}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 font-mono text-[11px] opacity-80">
                    <div>AE Title: {d.aeTitle}</div>
                    <div>Port: {d.dicomPort}</div>
                    <div>Transferred: {d.transferredStudies}</div>
                    <div>Failed: {d.failedTransfers}</div>
                  </div>
                  <div className="text-[11px] opacity-70 truncate">Watch Folder: {d.watchFolder}</div>
                  <div className="flex items-center justify-between pt-2 border-t border-current/10">
                    <span className="text-[11px] opacity-65">
                      Heartbeat: {new Date(d.lastHeartbeatAt).toLocaleString('en-IN')}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await authFetch(`/api/devices/${d.id}/heartbeat`, { method: 'POST' });
                        if (res.ok) {
                          const resData = await res.json();
                          setMsg(`${d.deviceName}: ${resData.echoStatus}`);
                          loadView();
                        }
                      }}
                      className="px-3 py-1 rounded-md bg-[#087CF0]/15 text-[#087CF0] hover:bg-[#087CF0]/25 font-semibold"
                    >
                      Test C-ECHO
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* BILLING & GST INVOICES */}
        {view === 'billing' && (
          <div className={`${cardClass} overflow-hidden`}>
            <div className="px-5 py-4 border-b border-current/10 flex items-center justify-between">
              <div className="flex items-center gap-2 font-display font-bold text-sm">
                <CreditCard className="w-4 h-4 text-[#00D9F5]" />
                <span>Monthly Statements &amp; GST Invoices</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const csv = [
                    ['Invoice No', 'Organization', 'Period', 'Studies', 'Subtotal INR', 'GST %', 'Total INR', 'Status'],
                    ...invoices.map((i) => [
                      i.invoiceNumber,
                      i.organizationName || '',
                      i.billingPeriod,
                      i.studyCount,
                      i.subtotalInr,
                      i.gstPercent,
                      i.totalInr,
                      i.status,
                    ]),
                  ]
                    .map((r) => r.join(','))
                    .join('\n');
                  const blob = new Blob([csv], { type: 'text/csv' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'BongoIQ_Billing_Statement.csv';
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#087CF0] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className={isDark ? 'bg-[#061E30] border-b border-white/10' : 'bg-slate-50 border-b border-slate-200'}>
                  <tr>
                    <th className="py-3 px-4">Invoice No</th>
                    <th className="py-3 px-4">Center</th>
                    <th className="py-3 px-4">Billing Period</th>
                    <th className="py-3 px-4">Studies</th>
                    <th className="py-3 px-4">Subtotal</th>
                    <th className="py-3 px-4">GST</th>
                    <th className="py-3 px-4">Total (INR)</th>
                    <th className="py-3 px-4">Status</th>
                    {mode === 'admin' && <th className="py-3 px-4 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className={isDark ? 'divide-y divide-white/5' : 'divide-y divide-slate-100'}>
                  {invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="py-3 px-4 font-mono font-bold">{inv.invoiceNumber}</td>
                      <td className="py-3 px-4">{inv.organizationName}</td>
                      <td className="py-3 px-4">{inv.billingPeriod}</td>
                      <td className="py-3 px-4 font-mono tabular-nums">{inv.studyCount}</td>
                      <td className="py-3 px-4 font-mono tabular-nums">₹{inv.subtotalInr.toLocaleString('en-IN')}</td>
                      <td className="py-3 px-4 font-mono tabular-nums">{inv.gstPercent}%</td>
                      <td className="py-3 px-4 font-mono font-bold tabular-nums">₹{inv.totalInr.toLocaleString('en-IN')}</td>
                      <td className="py-3 px-4 font-bold">
                        <span
                          className={
                            inv.status === 'Paid'
                              ? 'text-[#10B981]'
                              : inv.status === 'Overdue'
                                ? 'text-[#EF4444]'
                                : 'text-[#FFAA00]'
                          }
                        >
                          {inv.status}
                        </span>
                      </td>
                      {mode === 'admin' && (
                        <td className="py-3 px-4 text-right">
                          {inv.status !== 'Paid' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await authFetch(`/api/invoices/${inv.id}/pay`, { method: 'PATCH' });
                                setMsg(`Marked ${inv.invoiceNumber} as Paid.`);
                                loadView();
                              }}
                              className="px-2.5 py-1 rounded bg-[#10B981] text-white font-semibold"
                            >
                              Mark Paid
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* REAL SERVER MONITOR */}
        {view === 'server-monitor' && monitor && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={loadView}
                className="px-3.5 py-2 rounded-lg bg-[#087CF0] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh Live Readings</span>
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className={`${cardClass} p-5 space-y-2`}>
                <div className="font-display font-bold text-sm flex items-center gap-2 text-[#00D9F5]">
                  <Server className="w-4 h-4" />
                  <span>Runtime Process</span>
                </div>
                <div className="font-mono">Node: {monitor.runtime.nodeVersion}</div>
                <div className="font-mono">OS: {monitor.runtime.platform}</div>
                <div className="font-mono">CPU Cores: {monitor.runtime.cpuCores}</div>
                <div className="font-mono">Load Avg: {monitor.runtime.loadAverage.join(' / ')}</div>
                <div className="font-mono">
                  RAM: {monitor.runtime.systemMemoryUsedMb} / {monitor.runtime.systemMemoryTotalMb} MB ({monitor.runtime.systemMemoryPct}%)
                </div>
                <div className="font-mono">Process RSS: {monitor.runtime.processRssMb} MB</div>
              </div>

              <div className={`${cardClass} p-5 space-y-2`}>
                <div className="font-display font-bold text-sm flex items-center gap-2 text-[#10B981]">
                  <Activity className="w-4 h-4" />
                  <span>Cloud SQL PostgreSQL</span>
                </div>
                <div className="font-mono">Engine: {monitor.database.engine}</div>
                <div className="font-mono">Status: {monitor.database.status}</div>
                <div className="font-mono">Ping Latency: {monitor.database.latencyMs} ms</div>
                <div className="font-mono">Orders Table: {monitor.database.records.orders} rows</div>
                <div className="font-mono">Studies Table: {monitor.database.records.studies} rows</div>
                <div className="font-mono">Reports Table: {monitor.database.records.reports} rows</div>
              </div>

              <div className={`${cardClass} p-5 space-y-2`}>
                <div className="font-display font-bold text-sm flex items-center gap-2 text-[#FFAA00]">
                  <Terminal className="w-4 h-4" />
                  <span>PACS &amp; DICOMweb Adapter</span>
                </div>
                <div>{monitor.pacs.adapter}</div>
                <div className="font-mono text-[11px] opacity-80">
                  Orthanc Linked: {monitor.pacs.orthancConfigured ? 'Yes' : 'Development Adapter Active'}
                </div>
                <div className="font-mono text-[11px] opacity-75 break-all">{monitor.pacs.dicomWebEndpoint}</div>
                <div className="text-[11px] opacity-60 pt-1">
                  Sampled at: {new Date(monitor.collectedAt).toLocaleTimeString('en-IN')}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* AUDIT LOGS */}
        {view === 'audit-logs' && (
          <div className={`${cardClass} overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#061E30] border-b border-white/10 text-slate-300">
                  <tr>
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Actor</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Resource</th>
                    <th className="py-3 px-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2.5 px-4 font-mono text-slate-400 whitespace-nowrap">
                        {new Date(l.createdAt).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-4">{l.actorEmail}</td>
                      <td className="py-2.5 px-4 text-slate-300">{l.actorRole}</td>
                      <td className="py-2.5 px-4 font-mono font-bold text-[#00D9F5]">{l.action}</td>
                      <td className="py-2.5 px-4 font-mono text-[#FFAA00]">{l.resourceId || l.resourceType}</td>
                      <td className="py-2.5 px-4 text-slate-300">{l.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* PATIENTS DIRECTORY */}
        {view === 'patients' && (
          <div className={`${cardClass} overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className={isDark ? 'bg-[#061E30] border-b border-white/10' : 'bg-slate-50 border-b border-slate-200'}>
                  <tr>
                    <th className="py-3 px-4">Patient ID</th>
                    <th className="py-3 px-4">Full Name</th>
                    <th className="py-3 px-4">Age / Sex</th>
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Hospital Reg No.</th>
                  </tr>
                </thead>
                <tbody className={isDark ? 'divide-y divide-white/5' : 'divide-y divide-slate-100'}>
                  {patients.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 px-4 font-mono font-bold">{p.patientCode}</td>
                      <td className="py-3 px-4 font-semibold">{p.fullName}</td>
                      <td className="py-3 px-4 tabular-nums">
                        {p.age} / {p.sex}
                      </td>
                      <td className="py-3 px-4 font-mono">{p.phone || '—'}</td>
                      <td className="py-3 px-4 font-mono">{p.hospitalRegNo || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* NOTIFICATIONS */}
        {view === 'notifications' && (
          <div className={`${cardClass} divide-y ${isDark ? 'divide-white/10' : 'divide-slate-100'}`}>
            {notifications.map((n) => (
              <div key={n.id} className="p-4 flex items-start justify-between gap-4 text-xs">
                <div>
                  <div className="font-bold">{n.title}</div>
                  <p className="opacity-80 mt-0.5">{n.message}</p>
                  <div className="text-[11px] font-mono opacity-55 mt-1">
                    {new Date(n.createdAt).toLocaleString('en-IN')}
                  </div>
                </div>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={async () => {
                      await authFetch(`/api/notifications/${n.id}/read`, { method: 'POST' });
                      loadView();
                    }}
                    className="px-2.5 py-1 rounded bg-[#087CF0] text-white font-semibold shrink-0"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* SUPPORT, SETTINGS & MANDATORY ABOUT SECTION */}
        {view === 'support' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className={`lg:col-span-7 ${cardClass} p-6 space-y-5`}>
              <BongoLogo variant={isDark ? 'dark' : 'light'} size="lg" showSubtitle />

              <div className="space-y-2 text-sm">
                <div className="font-display font-bold text-base">Bongo IQ — Radiology &amp; Medical Imaging Platform</div>
                <div>
                  <strong>Owner:</strong> Srikrishna bar
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="w-4 h-4 text-[#FFAA00]" />
                  <strong>Direct Contact / Support Phone:</strong>{' '}
                  <a href="tel:9002413094" className="font-mono font-bold text-[#087CF0] hover:underline">
                    +91 9002413094
                  </a>
                </div>
                <div>
                  <strong>Development Version:</strong> <span className="font-mono">1.0.0</span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs leading-relaxed">
                <strong className="block text-amber-500 mb-1">Mandatory Regulatory &amp; Clinical Notice</strong>
                Clinical use is prohibited until the required technical, security, clinical and regulatory validation has been
                completed. Bongo IQ is designed for applicable Indian privacy requirements (DPDP framework) and does not claim
                unverified HIPAA, GDPR, or ISO certifications.
              </div>
            </div>

            <div className={`lg:col-span-5 ${cardClass} p-6 space-y-4 text-xs`}>
              <div className="font-display font-bold text-sm flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                <span>Verified Architecture &amp; Deployment Modules</span>
              </div>
              <ul className="space-y-2 opacity-85">
                {[
                  'Panel C: Main Server & Super Admin Dashboard',
                  'Panel D: Multi-Tenant Diagnostic Center Portal',
                  'Panel E: Radiologist Workstation + Voice Dictation',
                  'Dedicated Full-Screen DICOM Viewer with 3-Plane MPR',
                  'PostgreSQL Relational Schema via Cloud SQL + Drizzle ORM',
                  'Firebase Auth Cryptographic Bearer Token Verification',
                  'Python Windows Desktop DICOM Connector (/desktop-connector)',
                  'QR-Verified Clinical PDF Report Generation',
                ].map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </PortalLayout>
  );
}
