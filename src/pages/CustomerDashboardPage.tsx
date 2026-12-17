// src/pages/CustomerDashboardPage.tsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CalendarCheck2,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FileText,
  LayoutGrid,
  Maximize2,
  Phone,
  Search,
  ShieldCheck,
  UserCircle2,
} from 'lucide-react';
import { DoctorImageReviewDrawer } from '../components/DoctorImageReviewDrawer';
import { PortalLayout } from '../components/PortalLayout';
import { useAuth } from '../context/AuthContext';
import { authFetch } from '../lib/firebase';
import type { AppointmentRecord, OrderRecord } from '../types/bongo';

interface CustomerPatientSummary {
  id: number;
  fullName: string;
  patientCode: string;
  age: number;
  sex: string;
  phone: string;
}

interface CustomerOverviewPayload {
  metrics: {
    totalScans: number;
    reportsReady: number;
    upcomingAppointments: number;
    inProgress: number;
  };
  orders: OrderRecord[];
  patients: CustomerPatientSummary[];
  appointments: AppointmentRecord[];
}

function getStageIndex(status: string, hasReport: boolean): number {
  if (hasReport || ['Signed', 'Report Ready', 'Delivered', 'Amended'].includes(status)) return 3;
  if (['Assigned', 'In Reporting', 'Draft Saved', 'Quality Review'].includes(status)) return 2;
  if (['Uploaded', 'Validation', 'Received', 'Queued'].includes(status)) return 1;
  return 0;
}

export function CustomerDashboardPage() {
  const { profile, lang } = useAuth();
  const navigate = useNavigate();

  const [data, setData] = useState<CustomerOverviewPayload | null>(null);
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [trackedOrderId, setTrackedOrderId] = useState<number | null>(null);
  const [lookupCode, setLookupCode] = useState('');
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [tableFilter, setTableFilter] = useState<'all' | 'ready' | 'progress'>('all');
  const [showAllRows, setShowAllRows] = useState(false);
  const [selectedReviewOrder, setSelectedReviewOrder] = useState<OrderRecord | null>(null);

  const tableRef = useRef<HTMLDivElement | null>(null);
  const reviewRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const qs = selectedPatientId ? `?patientId=${encodeURIComponent(selectedPatientId)}` : '';
    authFetch(`/api/customer/overview${qs}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((res: CustomerOverviewPayload | null) => {
        if (!active || !res) return;
        setData(res);
        if (res.orders.length > 0) {
          setTrackedOrderId((prev) =>
            prev && res.orders.some((o) => o.id === prev) ? prev : res.orders[0].id,
          );
        } else {
          setTrackedOrderId(null);
        }
      })
      .catch(console.error)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPatientId]);

  const metrics = data?.metrics ?? {
    totalScans: 0,
    reportsReady: 0,
    upcomingAppointments: 0,
    inProgress: 0,
  };

  const trackedOrder = useMemo(() => {
    if (!data?.orders.length) return null;
    return data.orders.find((o) => o.id === trackedOrderId) ?? data.orders[0];
  }, [data, trackedOrderId]);

  const nextAppointment = useMemo(() => {
    const activeAppts = (data?.appointments ?? []).filter(
      (a) => a.status === 'Confirmed' || a.status === 'Scheduled',
    );
    return activeAppts[0] ?? null;
  }, [data]);

  const filteredTableOrders = useMemo(() => {
    return (data?.orders ?? []).filter((ord) => {
      const isReady = Boolean(ord.reportId) || ['Delivered', 'Report Ready', 'Signed'].includes(ord.status);
      if (tableFilter === 'ready') return isReady;
      if (tableFilter === 'progress') return !isReady;
      return true;
    });
  }, [data?.orders, tableFilter]);

  const displayedTableOrders = showAllRows ? filteredTableOrders : filteredTableOrders.slice(0, 8);

  const openInlinePreview = (ord: OrderRecord) => {
    setSelectedReviewOrder(ord);
    window.setTimeout(() => {
      reviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleQuickLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = lookupCode.trim();
    if (!cleaned) return;
    const match = (data?.orders ?? []).find(
      (o) =>
        o.accessionNumber.toLowerCase() === cleaned.toLowerCase() ||
        (o.reportVerificationHash && o.reportVerificationHash.toLowerCase() === cleaned.toLowerCase()),
    );
    if (match) {
      navigate(`/customer/reports/${match.id}`);
    } else {
      navigate(`/customer/verify?q=${encodeURIComponent(cleaned)}`);
    }
  };

  const handleCopyCode = (order: OrderRecord) => {
    const text = order.reportVerificationHash
      ? `${order.accessionNumber} · Hash: ${order.reportVerificationHash}`
      : order.accessionNumber;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(order.id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  const stageSteps = [
    { label: lang === 'bn' ? 'অর্ডার নিবন্ধিত' : 'Order Registered', desc: 'Patient & scan logged' },
    { label: lang === 'bn' ? 'ডাইকম আপলোড' : 'DICOM Uploaded', desc: 'Images verified on PACS' },
    { label: lang === 'bn' ? 'ডাক্তার পর্যালোচনা' : 'Radiologist Review', desc: 'Specialist interpretation' },
    { label: lang === 'bn' ? 'রিপোর্ট প্রস্তুত' : 'Report Ready', desc: 'Signed PDF & QR verified' },
  ];

  const activeStage = trackedOrder ? getStageIndex(trackedOrder.status, Boolean(trackedOrder.reportId)) : 0;

  return (
    <PortalLayout
      mode="customer"
      title={lang === 'bn' ? 'কাস্টমার ও পেশেন্ট প্যানেল' : 'Customer & Patient Portal'}
      subtitle={
        profile
          ? `${profile.fullName} · ${lang === 'bn' ? 'আপনার স্ক্যান, রিপোর্ট ও অ্যাপয়েন্টমেন্ট' : 'Your Radiology Reports, Scans & Appointments'}`
          : 'Bongo IQ Patient Access'
      }
      actions={
        <Link
          to="/customer/book"
          className="px-3.5 py-2 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <CalendarPlus className="w-3.5 h-3.5" />
          <span>{lang === 'bn' ? 'নতুন স্ক্যান বুক করুন' : 'Book a Scan'}</span>
        </Link>
      }
    >
      <div className="space-y-6 max-w-[1400px] mx-auto">
        {/* Top Instant Lookup & Family Profile Filter Bar */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <form onSubmit={handleQuickLookup} className="flex-1 flex items-center gap-2">
            <div className="relative flex-1 max-w-xl">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value)}
                placeholder={
                  lang === 'bn'
                    ? 'Accession No. (যেমন BQ-000782) বা Verification Hash লিখে রিপোর্ট খুঁজুন...'
                    : 'Track or verify by Accession No. (e.g., BQ-000782) or Verification Hash (BIQ-...)...'
                }
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-[#087CF0] text-slate-900"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#061E30] hover:bg-[#0B344D] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'bn' ? 'রিপোর্ট খুঁজুন' : 'Track / Verify'}
            </button>
          </form>

          {data && data.patients.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              <UserCircle2 className="w-4 h-4 text-[#087CF0] shrink-0" />
              <select
                value={selectedPatientId}
                onChange={(e) => setSelectedPatientId(e.target.value)}
                aria-label="Filter by Patient Profile"
                className="text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800 focus:outline-none focus:border-[#087CF0]"
              >
                <option value="">All Linked Profiles ({data.patients.length})</option>
                {data.patients.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.fullName} ({p.age}/{p.sex}) · {p.patientCode}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* 4 Primary Clickable Customer KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[
            {
              id: 'all' as const,
              label: lang === 'bn' ? 'মোট স্ক্যান' : 'My Total Scans',
              value: metrics.totalScans,
              icon: FileText,
              iconBg: 'bg-blue-50 text-[#087CF0]',
            },
            {
              id: 'ready' as const,
              label: lang === 'bn' ? 'প্রস্তুত রিপোর্ট' : 'Reports Ready',
              value: metrics.reportsReady,
              icon: CheckCircle2,
              iconBg: 'bg-emerald-50 text-[#10B981]',
            },
            {
              id: 'appointments' as const,
              label: lang === 'bn' ? 'আসন্ন অ্যাপয়েন্টমেন্ট' : 'Upcoming Appointments',
              value: metrics.upcomingAppointments,
              icon: CalendarCheck2,
              iconBg: 'bg-cyan-50 text-[#0099B8]',
            },
            {
              id: 'progress' as const,
              label: lang === 'bn' ? 'রিপোর্টিং চলছে' : 'In Progress',
              value: metrics.inProgress,
              icon: Clock,
              iconBg: 'bg-amber-50 text-[#F59E0B]',
            },
          ].map((kpi) => {
            const Icon = kpi.icon;
            const isActive = kpi.id !== 'appointments' && tableFilter === kpi.id;
            return (
              <button
                key={kpi.label}
                type="button"
                onClick={() => {
                  if (kpi.id === 'appointments') {
                    navigate('/customer/appointments');
                  } else {
                    setTableFilter(kpi.id);
                    setShowAllRows(true);
                    tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                  }
                }}
                className={`text-left bg-white rounded-xl border p-5 flex items-center justify-between gap-3 transition-all cursor-pointer ${
                  isActive
                    ? 'border-[#087CF0] ring-2 ring-[#087CF0]/20 shadow-sm'
                    : 'border-slate-200 hover:border-[#087CF0]/50'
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
                    <div className="text-xs font-medium text-slate-500 mt-0.5">{kpi.label}</div>
                  </div>
                </div>
                <span className="text-[10px] font-semibold text-[#087CF0] opacity-80">
                  {kpi.id === 'appointments' ? 'Open' : isActive ? 'Expanded' : 'View'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Inline Doctor Image Arrangement & Report Preview Workspace */}
        {selectedReviewOrder && (
          <div ref={reviewRef}>
            <DoctorImageReviewDrawer
              order={selectedReviewOrder}
              mode="customer"
              onClose={() => setSelectedReviewOrder(null)}
            />
          </div>
        )}

        {/* Middle Row: Live Scan Tracker (7 cols) + Upcoming Appointment & Helpdesk (5 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Live Scan Progress Tracker */}
          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="font-display font-bold text-sm text-slate-900">
                    {lang === 'bn' ? 'লাইভ স্ক্যান ও রিপোর্ট ট্র্যাকার' : 'Live Scan & Report Progress Tracker'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Real-time clinical status from DICOM upload to verified radiologist sign-off
                  </p>
                </div>
                {data && data.orders.length > 1 && (
                  <select
                    value={trackedOrder?.id ?? ''}
                    onChange={(e) => setTrackedOrderId(Number(e.target.value))}
                    className="text-xs font-mono rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-700"
                    aria-label="Select study to track"
                  >
                    {data.orders.slice(0, 8).map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.accessionNumber} · {o.studyDescription}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {trackedOrder ? (
                <div className="pt-4 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <span className="font-mono font-bold text-[#061E30]">{trackedOrder.accessionNumber}</span>
                      <span className="mx-2 text-slate-300">·</span>
                      <span className="font-semibold text-slate-900">{trackedOrder.studyDescription}</span>
                      <span className="mx-2 text-slate-300">·</span>
                      <span className="text-slate-600">{trackedOrder.patientName}</span>
                    </div>
                    <div className="text-slate-500">{trackedOrder.organizationName}</div>
                  </div>

                  {/* 4-Stage Milestone Bar */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {stageSteps.map((step, idx) => {
                      const completed = idx <= activeStage;
                      const current = idx === activeStage;
                      return (
                        <div
                          key={step.label}
                          className={`p-3 rounded-lg border transition-colors ${
                            completed
                              ? current
                                ? 'bg-blue-50/70 border-[#087CF0]'
                                : 'bg-emerald-50/50 border-emerald-200'
                              : 'bg-slate-50 border-slate-200 opacity-70'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] font-mono mb-1">
                            <span className={completed ? 'text-[#061E30] font-bold' : 'text-slate-400'}>
                              0{idx + 1}
                            </span>
                            {completed && (
                              <CheckCircle2
                                className={`w-3.5 h-3.5 ${current ? 'text-[#087CF0]' : 'text-[#10B981]'}`}
                              />
                            )}
                          </div>
                          <div className="text-xs font-semibold text-slate-900 leading-snug">{step.label}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{step.desc}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="py-10 text-center text-xs text-slate-500">
                  No scans recorded yet. Book your first scan appointment to track progress live.
                </div>
              )}
            </div>

            {trackedOrder && (
              <div className="pt-4 mt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                  Assigned Specialist:{' '}
                  <span className="font-semibold text-slate-900">{trackedOrder.assignedRadiologistName}</span>
                  <span className="mx-2 text-slate-300">·</span>
                  <span className="font-mono tabular-nums">{trackedOrder.imageCount} DICOM images</span>
                </div>
                <div className="flex items-center gap-2">
                  {trackedOrder.studyId && (
                    <button
                      type="button"
                      onClick={() => navigate(`/viewer/${trackedOrder.studyId}`)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 hover:border-[#087CF0] text-xs font-semibold text-[#061E30] flex items-center gap-1.5 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#087CF0]" />
                      <span>View Images</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate(`/customer/reports/${trackedOrder.id}`)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{trackedOrder.reportId ? 'Open Signed Report' : 'View Status'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Next Scheduled Appointment & Customer Support */}
          <div className="lg:col-span-5 flex flex-col gap-5">
            <div className="bg-white rounded-xl border border-slate-200 p-5 flex-1 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-display font-bold text-sm text-slate-900">
                    {lang === 'bn' ? 'পরবর্তী অ্যাপয়েন্টমেন্ট' : 'Next Scheduled Appointment'}
                  </h2>
                  <Link to="/customer/appointments" className="text-xs font-semibold text-[#087CF0] hover:underline">
                    Manage All
                  </Link>
                </div>

                {nextAppointment ? (
                  <div className="space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-[#087CF0]">{nextAppointment.bookingCode}</span>
                      <span className="font-semibold text-[#10B981]">{nextAppointment.status}</span>
                    </div>
                    <div>
                      <div className="font-display font-bold text-base text-slate-900">
                        {nextAppointment.studyDescription}
                      </div>
                      <div className="text-slate-600 mt-0.5">
                        {nextAppointment.organizationName}
                        {nextAppointment.branchName ? ` · ${nextAppointment.branchName}` : ''}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                      <div>
                        <div className="text-slate-400">Date &amp; Slot</div>
                        <div className="font-semibold text-slate-800 tabular-nums mt-0.5">
                          {nextAppointment.preferredDate}
                        </div>
                        <div className="text-slate-500">{nextAppointment.timeSlot}</div>
                      </div>
                      <div>
                        <div className="text-slate-400">Patient &amp; Fee</div>
                        <div className="font-semibold text-slate-800 mt-0.5">{nextAppointment.patientName}</div>
                        <div className="font-mono tabular-nums text-slate-600">
                          ₹{nextAppointment.estimatedAmountInr.toLocaleString('en-IN')} · {nextAppointment.paymentStatus}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="py-6 text-center space-y-2">
                    <p className="text-xs text-slate-500">No upcoming scan appointments scheduled.</p>
                    <Link
                      to="/customer/book"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#087CF0] text-white text-xs font-semibold"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      <span>Schedule a Scan</span>
                    </Link>
                  </div>
                )}
              </div>

              <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-xs">
                <Link to="/customer/verify" className="text-[#061E30] font-semibold hover:text-[#087CF0] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#087CF0]" />
                  <span>Verify Report QR / Hash</span>
                </Link>
                <a
                  href="tel:9002413094"
                  className="text-[#061E30] font-semibold hover:text-[#087CF0] flex items-center gap-1.5 tabular-nums"
                >
                  <Phone className="w-3.5 h-3.5 text-[#FFAA00]" />
                  <span>+91 9002413094</span>
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Recent Scans & Verified Reports Table */}
        <div ref={tableRef} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-sm text-slate-900">
                {lang === 'bn' ? 'সাম্প্রতিক স্ক্যান ও রিপোর্টসমূহ' : 'My Scans & Verified Reports'} ({filteredTableOrders.length})
              </h2>
              <p className="text-xs text-slate-500">
                Click any scan row to preview image arrangement &amp; report summary, or expand to view all reports
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAllRows((v) => !v)}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#061E30] text-xs font-semibold flex items-center gap-1"
              >
                <Maximize2 className="w-3.5 h-3.5 text-[#087CF0]" />
                <span>{showAllRows ? 'Compact (8)' : `Expand All (${filteredTableOrders.length})`}</span>
              </button>
              <Link to="/customer/reports" className="text-xs font-semibold text-[#087CF0] hover:underline whitespace-nowrap">
                Full Reports Page
              </Link>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="py-3 px-4">Accession No.</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Scan / Modality</th>
                  <th className="py-3 px-4">Diagnostic Center</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Verification Code</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedTableOrders.map((ord) => {
                  const isReady = Boolean(ord.reportId) || ['Delivered', 'Report Ready', 'Signed'].includes(ord.status);
                  const isSelected = selectedReviewOrder?.id === ord.id;
                  return (
                    <tr
                      key={ord.id}
                      onClick={() => openInlinePreview(ord)}
                      className={`cursor-pointer transition-colors ${isSelected ? 'bg-blue-50/80' : 'hover:bg-slate-50/80'}`}
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-[#061E30] tabular-nums">
                        {ord.accessionNumber}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {ord.patientName}{' '}
                        <span className="text-slate-400 font-normal tabular-nums">
                          ({ord.patientAge}/{ord.patientSex})
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <span className="font-semibold text-slate-900">{ord.studyDescription}</span>
                        <span className="text-slate-400 ml-1.5">· {ord.modality}</span>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{ord.organizationName}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            isReady
                              ? 'text-[#10B981]'
                              : ['In Reporting', 'Draft Saved', 'Assigned'].includes(ord.status)
                                ? 'text-[#F59E0B]'
                                : 'text-[#087CF0]'
                          }`}
                        >
                          {isReady ? 'Report Ready' : ord.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                        {ord.reportVerificationHash ? ord.reportVerificationHash : 'Pending sign-off'}
                      </td>
                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openInlinePreview(ord)}
                            title="Preview Image Layout & Report"
                            className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition-colors ${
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
                              title="Open Full-Screen DICOM Viewer"
                              className="p-1.5 rounded-lg text-[#087CF0] hover:bg-blue-50 transition-colors"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => navigate(`/customer/reports/${ord.id}`)}
                            title={isReady ? 'View Report & Download PDF' : 'View Live Timeline'}
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyCode(ord)}
                            title="Copy Accession / Verification Code"
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 transition-colors"
                          >
                            {copiedId === ord.id ? (
                              <Check className="w-4 h-4 text-[#10B981]" />
                            ) : (
                              <Copy className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!loading && displayedTableOrders.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No diagnostic scans found for this section yet. Click <strong>Book a Scan</strong> to schedule an
                      imaging visit.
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
