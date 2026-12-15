// src/pages/RadiologistWorklistPage.tsx
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Eye,
  FileEdit,
  Search,
  Star,
  UserCheck,
} from 'lucide-react';
import { PortalLayout } from '../components/PortalLayout';
import { authFetch } from '../lib/firebase';
import type { OrderRecord, TemplateRecord } from '../types/bongo';

interface RadiologistWorklistPageProps {
  section: 'dashboard' | 'worklist' | 'templates' | 'history';
}

export function RadiologistWorklistPage({ section }: RadiologistWorklistPageProps) {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [templates, setTemplates] = useState<TemplateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'active' | 'unassigned' | 'stat' | 'completed'>('active');

  const load = async () => {
    setLoading(true);
    try {
      const [ordRes, tplRes] = await Promise.all([
        authFetch('/api/orders?scope=radiologist'),
        section === 'templates' ? authFetch('/api/templates') : Promise.resolve(null),
      ]);
      const ordData = await ordRes.json();
      setOrders(ordData.orders || []);
      if (tplRes && tplRes.ok) {
        const tplData = await tplRes.json();
        setTemplates(tplData.templates || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [section]);

  const claimCase = async (orderId: number) => {
    const res = await authFetch(`/api/orders/${orderId}/assign`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    if (res.ok) {
      await load();
      navigate(`/radiologist/report/${orderId}`);
    }
  };

  // Bongo Smart Worklist Priority Sorting: STAT > Urgent > Routine, then oldest first
  const priorityWeight = (p: string) => (p === 'STAT' ? 0 : p === 'Urgent' ? 1 : 2);

  const visibleOrders = useMemo(() => {
    return orders
      .filter((o) => {
        if (section === 'history' || filter === 'completed') {
          return ['Signed', 'Report Ready', 'Delivered', 'Amended'].includes(o.status);
        }
        if (filter === 'unassigned') return o.assignedRadiologistName === 'Unassigned';
        if (filter === 'stat') return o.priority === 'STAT' || o.priority === 'Urgent';
        return !['Signed', 'Report Ready', 'Delivered', 'Cancelled'].includes(o.status);
      })
      .filter((o) => {
        if (!search.trim()) return true;
        return `${o.accessionNumber} ${o.patientName} ${o.studyDescription} ${o.modality}`
          .toLowerCase()
          .includes(search.toLowerCase());
      })
      .sort((a, b) => priorityWeight(a.priority) - priorityWeight(b.priority));
  }, [orders, section, filter, search]);

  if (section === 'templates') {
    return (
      <PortalLayout
        mode="radiologist"
        title="Bongo Personalized Reporting Templates"
        subtitle="Structured MRI, CT, and X-Ray frameworks (strictly free of unverified normal defaults)"
      >
        <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {templates.map((t) => (
            <div key={t.id} className="rounded-xl bg-[#0B344D]/80 border border-white/10 p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-display font-bold text-sm text-white">{t.title}</div>
                  <div className="text-xs font-mono text-[#00D9F5]">
                    {t.modality} · {t.bodyPart}
                  </div>
                </div>
                {t.isFavorite && <Star className="w-4 h-4 fill-[#FFAA00] text-[#FFAA00] shrink-0" />}
              </div>
              <pre className="text-[11px] text-slate-300 whitespace-pre-wrap font-sans bg-[#031522] p-2.5 rounded-lg border border-white/5 max-h-36 overflow-y-auto">
                {t.findingsStructure}
              </pre>
            </div>
          ))}
        </div>
      </PortalLayout>
    );
  }

  const statCount = orders.filter((o) => (o.priority === 'STAT' || o.priority === 'Urgent') && o.reportStatus !== 'Finalized').length;
  const activeCount = orders.filter((o) => !['Signed', 'Report Ready', 'Delivered', 'Cancelled'].includes(o.status)).length;
  const completedCount = orders.filter((o) => ['Signed', 'Report Ready', 'Delivered', 'Amended'].includes(o.status)).length;

  return (
    <PortalLayout
      mode="radiologist"
      title={section === 'history' ? 'Completed Reporting History' : 'Bongo Smart Worklist'}
      subtitle="STAT-first clinical reading queue with instant DICOM viewer and structured report editor"
    >
      <div className="max-w-[1400px] mx-auto space-y-5">
        {/* KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl bg-[#0B344D]/75 border border-white/10 p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-400">Active Reading Queue</div>
              <div className="text-2xl font-display font-extrabold text-white tabular-nums mt-0.5">{activeCount}</div>
            </div>
            <Clock className="w-7 h-7 text-[#00D9F5]" />
          </div>
          <div className="rounded-xl bg-[#0B344D]/75 border border-white/10 p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-400">STAT / Urgent Cases</div>
              <div className="text-2xl font-display font-extrabold text-[#FFAA00] tabular-nums mt-0.5">{statCount}</div>
            </div>
            <FileEdit className="w-7 h-7 text-[#FFAA00]" />
          </div>
          <div className="rounded-xl bg-[#0B344D]/75 border border-white/10 p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-400">Finalized Reports</div>
              <div className="text-2xl font-display font-extrabold text-[#10B981] tabular-nums mt-0.5">{completedCount}</div>
            </div>
            <CheckCircle2 className="w-7 h-7 text-[#10B981]" />
          </div>
        </div>

        {/* Filter & Search Bar */}
        {section !== 'history' && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0B344D]/60 border border-white/10 rounded-xl p-3.5">
            <div className="flex items-center gap-1 p-1 bg-[#031522] rounded-lg">
              {[
                { id: 'active' as const, label: 'Active Queue' },
                { id: 'stat' as const, label: 'STAT / Urgent' },
                { id: 'unassigned' as const, label: 'Unassigned Pool' },
                { id: 'completed' as const, label: 'Completed' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    filter === f.id ? 'bg-[#087CF0] text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="relative min-w-[240px]">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Accession, Patient, Modality..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#031522] border border-white/15 text-xs text-white"
              />
            </div>
          </div>
        )}

        {/* Smart Worklist Table */}
        <div className="rounded-xl bg-[#0B344D]/70 border border-white/10 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#061E30] border-b border-white/10 text-slate-300 font-semibold">
                <tr>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Accession</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Study &amp; Center</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Assigned To</th>
                  <th className="py-3 px-4 text-right">Workstation Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {visibleOrders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-[#082B40]/70 transition-colors">
                    <td className="py-3 px-4 font-bold">
                      <span
                        className={
                          ord.priority === 'STAT'
                            ? 'text-[#EF4444]'
                            : ord.priority === 'Urgent'
                              ? 'text-[#FFAA00]'
                              : 'text-slate-400'
                        }
                      >
                        {ord.priority}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-[#00D9F5]">{ord.accessionNumber}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-white">{ord.patientName}</div>
                      <div className="text-[11px] text-slate-400">
                        {ord.patientAge}Y / {ord.patientSex} · {ord.imageCount} imgs
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-white">{ord.studyDescription}</div>
                      <div className="text-[11px] text-slate-400">{ord.organizationName}</div>
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-200">{ord.status}</td>
                    <td className="py-3 px-4 text-slate-300">{ord.assignedRadiologistName}</td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        {ord.studyId && (
                          <button
                            type="button"
                            onClick={() => navigate(`/viewer/${ord.studyId}`)}
                            title="Open Image-Only DICOM Viewer"
                            className="p-1.5 rounded-lg bg-[#031522] border border-white/15 text-[#00D9F5] hover:border-[#00D9F5]"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        )}
                        {ord.assignedRadiologistName === 'Unassigned' ? (
                          <button
                            type="button"
                            onClick={() => claimCase(ord.id)}
                            className="px-3 py-1.5 rounded-lg bg-[#FFAA00] text-[#031522] font-bold flex items-center gap-1"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Claim &amp; Report</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => navigate(`/radiologist/report/${ord.id}`)}
                            className="px-3 py-1.5 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white font-semibold"
                          >
                            {['Finalized', 'Amended'].includes(ord.reportStatus) ? 'Review / Amend' : 'Open Editor'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!loading && visibleOrders.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      No studies in this queue view.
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
