// src/pages/CustomerModulesPage.tsx
import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarCheck2,
  CalendarPlus,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  HelpCircle,
  Phone,
  Printer,
  Save,
  Search,
  Send,
  ShieldCheck,
  UserCircle2,
  XCircle,
} from 'lucide-react';
import { PortalLayout } from '../components/PortalLayout';
import { useAuth } from '../context/AuthContext';
import { authFetch } from '../lib/firebase';
import type { AppointmentRecord, SupportTicketRecord } from '../types/bongo';

export type CustomerModuleView = 'appointments' | 'verify' | 'billing' | 'profile' | 'support';

interface VerifiedReportResult {
  verified: boolean;
  message?: string;
  record?: {
    orderId: number;
    accessionNumber: string;
    verificationHash: string;
    studyDescription: string;
    modality: string;
    patientName: string;
    patientAge: number;
    patientSex: string;
    organizationName: string;
    reportStatus: string;
    version: number;
    signedByName: string;
    signedByCredentials: string;
    signedAt: string | null;
    impressionPreview: string;
  };
}

interface LinkedPatient {
  id: number;
  fullName: string;
  patientCode: string;
  age: number;
  sex: string;
  phone: string;
}

export function CustomerModulesPage({ view }: { view: CustomerModuleView }) {
  const { profile, refreshProfile, lang } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // Shared states
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [linkedPatients, setLinkedPatients] = useState<LinkedPatient[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Verify Report states
  const [verifyInput, setVerifyInput] = useState(searchParams.get('q') || '');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifiedReportResult | null>(null);

  // Billing Receipt preview modal state
  const [selectedReceipt, setSelectedReceipt] = useState<AppointmentRecord | null>(null);

  // Profile form state
  const [fullNameInput, setFullNameInput] = useState(profile?.fullName || '');
  const [phoneInput, setPhoneInput] = useState(profile?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Support ticket form state
  const [ticketCategory, setTicketCategory] = useState('Report Inquiry');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketAccession, setTicketAccession] = useState('');
  const [ticketPhone, setTicketPhone] = useState(profile?.phone || '');
  const [ticketMessage, setTicketMessage] = useState('');
  const [submittingTicket, setSubmittingTicket] = useState(false);

  useEffect(() => {
    setFullNameInput(profile?.fullName || '');
    setPhoneInput(profile?.phone || '');
    setTicketPhone(profile?.phone || '');
  }, [profile]);

  const loadViewData = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      if (view === 'appointments' || view === 'billing') {
        const res = await authFetch('/api/customer/appointments');
        if (res.ok) {
          const data = await res.json();
          setAppointments(data.appointments || []);
        }
      } else if (view === 'profile') {
        const res = await authFetch('/api/customer/overview');
        if (res.ok) {
          const data = await res.json();
          setLinkedPatients(data.patients || []);
        }
      } else if (view === 'support') {
        const res = await authFetch('/api/customer/tickets');
        if (res.ok) {
          const data = await res.json();
          setTickets(data.tickets || []);
        }
      }
    } catch (err) {
      console.error(err);
      setErrorMsg('Unable to load records from Bongo IQ server.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setStatusMsg(null);
    setErrorMsg(null);
    loadViewData();
  }, [view]);

  // Auto-run verify if query string ?q=... is provided
  useEffect(() => {
    const initialQ = searchParams.get('q');
    if (view === 'verify' && initialQ && initialQ.trim().length >= 4) {
      setVerifyInput(initialQ);
      runVerify(initialQ);
    }
  }, [view, searchParams]);

  const runVerify = async (raw: string) => {
    const q = raw.trim();
    if (!q) return;
    setVerifying(true);
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/customer/verify?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Verification failed');
        setVerifyResult(null);
      } else {
        setVerifyResult(data);
      }
    } catch {
      setErrorMsg('Failed to reach verification server.');
    } finally {
      setVerifying(false);
    }
  };

  const handleUpdateAppointment = async (
    id: number,
    patch: { status?: string; paymentStatus?: string; preferredDate?: string },
    msg: string,
  ) => {
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/customer/appointments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Update failed');
      }
      setStatusMsg(msg);
      await loadViewData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update appointment.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await authFetch('/api/customer/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName: fullNameInput, phone: phoneInput }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update profile');
      await refreshProfile();
      setStatusMsg('Customer profile updated and saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingTicket(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await authFetch('/api/customer/tickets', {
        method: 'POST',
        body: JSON.stringify({
          category: ticketCategory,
          subject: ticketSubject,
          accessionNumber: ticketAccession,
          phone: ticketPhone,
          message: ticketMessage,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to submit support request');
      setTicketSubject('');
      setTicketAccession('');
      setTicketMessage('');
      setStatusMsg(`Support ticket ${data.ticket.ticketCode} submitted. Our team will reach out shortly.`);
      await loadViewData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit ticket.');
    } finally {
      setSubmittingTicket(false);
    }
  };

  const headerMeta: Record<CustomerModuleView, { title: string; subtitle: string }> = {
    appointments: {
      title: lang === 'bn' ? 'আমার অ্যাপয়েন্টমেন্টসমূহ' : 'My Scan Appointments',
      subtitle: 'Manage scheduled imaging visits, view preparation steps, or reschedule',
    },
    verify: {
      title: lang === 'bn' ? 'রিপোর্ট সত্যতা যাচাই' : 'Verify Report Authenticity',
      subtitle: 'Validate any Bongo IQ report using its Accession Number or SHA-256 QR Hash',
    },
    billing: {
      title: lang === 'bn' ? 'বিল ও পেমেন্ট রসিদ' : 'My Bills & Payment Receipts',
      subtitle: 'Download scan receipts and track payment status across visits',
    },
    profile: {
      title: lang === 'bn' ? 'আমার প্রোফাইল ও পরিবার' : 'Profile & Family Health Vault',
      subtitle: 'Manage your contact details and linked family patient records',
    },
    support: {
      title: lang === 'bn' ? 'হেল্পডেস্ক ও কাস্টমার সাপোর্ট' : 'Customer Helpdesk & Support',
      subtitle: 'Direct assistance from Bongo IQ Care Team · +91 9002413094',
    },
  };

  return (
    <PortalLayout
      mode="customer"
      title={headerMeta[view].title}
      subtitle={headerMeta[view].subtitle}
      actions={
        view === 'appointments' || view === 'billing' ? (
          <Link
            to="/customer/book"
            className="px-3.5 py-2 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            <span>Book a Scan</span>
          </Link>
        ) : undefined
      }
    >
      <div className="max-w-[1320px] mx-auto space-y-5">
        {statusMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#EF4444] shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* VIEW 1: APPOINTMENTS */}
        {view === 'appointments' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-sm text-slate-900">Scheduled &amp; Past Appointments</h2>
                <p className="text-xs text-slate-500">All scan bookings synced with Bongo IQ diagnostic centers</p>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums">{appointments.length} bookings</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="py-3 px-4">Booking Code</th>
                    <th className="py-3 px-4">Patient</th>
                    <th className="py-3 px-4">Scan &amp; Center</th>
                    <th className="py-3 px-4">Date &amp; Slot</th>
                    <th className="py-3 px-4">Fee &amp; Payment</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {appointments.map((appt) => {
                    const isActive = appt.status === 'Confirmed' || appt.status === 'Scheduled';
                    return (
                      <tr key={appt.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-[#061E30] tabular-nums">
                          {appt.bookingCode}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{appt.patientName}</div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {appt.patientAge}/{appt.patientSex} · {appt.patientPhone || 'No phone'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{appt.studyDescription}</div>
                          <div className="text-[11px] text-slate-500">
                            {appt.organizationName}
                            {appt.branchName ? ` · ${appt.branchName}` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 tabular-nums">
                          <div className="font-semibold text-slate-800">{appt.preferredDate}</div>
                          <div className="text-[11px] text-slate-500">{appt.timeSlot}</div>
                        </td>
                        <td className="py-3.5 px-4 tabular-nums">
                          <div className="font-mono font-bold text-slate-900">
                            ₹{appt.estimatedAmountInr.toLocaleString('en-IN')}
                          </div>
                          <div
                            className={`text-[11px] font-semibold ${
                              appt.paymentStatus === 'Paid' ? 'text-[#10B981]' : 'text-amber-600'
                            }`}
                          >
                            {appt.paymentStatus}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`font-semibold ${
                              appt.status === 'Completed' || appt.status === 'Confirmed'
                                ? 'text-[#10B981]'
                                : appt.status === 'Cancelled'
                                  ? 'text-red-600'
                                  : 'text-[#087CF0]'
                            }`}
                          >
                            {appt.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {isActive && appt.paymentStatus !== 'Paid' && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateAppointment(
                                    appt.id,
                                    { paymentStatus: 'Paid', status: 'Confirmed' },
                                    `Payment recorded for ${appt.bookingCode}. Digital receipt is now available in Bills & Receipts.`,
                                  )
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white font-semibold whitespace-nowrap"
                              >
                                Mark Paid
                              </button>
                            )}
                            {isActive && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateAppointment(
                                    appt.id,
                                    { status: 'Cancelled' },
                                    `Appointment ${appt.bookingCode} has been cancelled.`,
                                  )
                                }
                                className="px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 font-semibold flex items-center gap-1 whitespace-nowrap"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Cancel</span>
                              </button>
                            )}
                            {!isActive && (
                              <button
                                type="button"
                                onClick={() => navigate('/customer/billing')}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold whitespace-nowrap"
                              >
                                Receipt
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!loading && appointments.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-500">
                        You have no scan appointments yet. Click <strong>Book a Scan</strong> to schedule your visit.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* VIEW 2: VERIFY REPORT AUTHENTICITY */}
        {view === 'verify' && (
          <div className="max-w-3xl mx-auto space-y-5">
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-xl bg-blue-50 text-[#087CF0] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="font-display font-bold text-base text-[#061E30]">
                    Bongo IQ Report Verification Console
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Every signed Bongo IQ radiology PDF embeds a unique SHA-256 verification hash and QR code. Enter
                    either the Accession Number (e.g., <span className="font-mono text-slate-700">BQ-000782</span> or{' '}
                    <span className="font-mono text-slate-700">BQ-000780</span>) or the verification hash (
                    <span className="font-mono text-slate-700">BIQ-...</span>) below to verify authenticity directly
                    against the central server.
                  </p>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runVerify(verifyInput);
                }}
                className="flex flex-col sm:flex-row gap-2.5 pt-2"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={verifyInput}
                    onChange={(e) => setVerifyInput(e.target.value)}
                    placeholder="Enter Accession No. (BQ-000782) or Verification Hash (BIQ-...)"
                    className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-[#087CF0] text-xs font-mono uppercase"
                  />
                </div>
                <button
                  type="submit"
                  disabled={verifying}
                  className="px-6 py-2.5 rounded-xl bg-[#087CF0] hover:bg-[#0668CC] text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {verifying ? 'Verifying...' : 'Verify Report'}
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                <span>Sample codes to test:</span>
                {['BQ-000782', 'BQ-000780', 'BQ-000778'].map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setVerifyInput(code);
                      runVerify(code);
                    }}
                    className="font-mono font-semibold text-[#087CF0] hover:underline"
                  >
                    {code}
                  </button>
                ))}
              </div>
            </div>

            {verifyResult && (
              <div
                className={`bg-white rounded-xl border p-6 space-y-4 ${
                  verifyResult.verified ? 'border-emerald-300' : 'border-amber-300'
                }`}
              >
                {verifyResult.verified && verifyResult.record ? (
                  <>
                    <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                      <div className="flex items-center gap-2.5">
                        <CheckCircle2 className="w-6 h-6 text-[#10B981]" />
                        <div>
                          <div className="font-display font-bold text-base text-[#061E30]">
                            Verified Authentic Clinical Report
                          </div>
                          <div className="text-xs font-mono text-slate-500">
                            SHA-256 Code: {verifyResult.record.verificationHash}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate(`/customer/reports/${verifyResult.record!.orderId}`)}
                        className="px-3.5 py-2 rounded-lg bg-[#061E30] hover:bg-[#0B344D] text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5 text-[#00D9F5]" />
                        <span>Open Full Report</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                      <div>
                        <div className="text-slate-400">Accession Number</div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5">
                          {verifyResult.record.accessionNumber}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">Patient</div>
                        <div className="font-semibold text-slate-900 mt-0.5">
                          {verifyResult.record.patientName} ({verifyResult.record.patientAge}/
                          {verifyResult.record.patientSex})
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">Study</div>
                        <div className="font-semibold text-slate-900 mt-0.5">
                          {verifyResult.record.studyDescription}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">Diagnostic Center</div>
                        <div className="font-semibold text-slate-900 mt-0.5">
                          {verifyResult.record.organizationName}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">Signed By</div>
                        <div className="font-semibold text-slate-900 mt-0.5">{verifyResult.record.signedByName}</div>
                        <div className="text-[11px] text-slate-500">{verifyResult.record.signedByCredentials}</div>
                      </div>
                      <div>
                        <div className="text-slate-400">Signed Timestamp</div>
                        <div className="font-mono text-slate-800 mt-0.5 tabular-nums">
                          {verifyResult.record.signedAt
                            ? new Date(verifyResult.record.signedAt).toLocaleString('en-IN')
                            : 'Finalized'}
                        </div>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 text-xs">
                      <div className="font-bold text-[#061E30] mb-1">Verified Impression Summary</div>
                      <p className="text-slate-800 leading-relaxed">{verifyResult.record.impressionPreview}</p>
                    </div>
                  </>
                ) : (
                  <div className="flex items-start gap-3 text-xs text-amber-800">
                    <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-sm text-slate-900">Report Not Found or Still In Progress</div>
                      <p className="mt-1 text-slate-600">{verifyResult.message}</p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* VIEW 3: BILLS & RECEIPTS */}
        {view === 'billing' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {(() => {
                const paidTotal = appointments
                  .filter((a) => a.paymentStatus === 'Paid' && a.status !== 'Cancelled')
                  .reduce((s, a) => s + a.estimatedAmountInr, 0);
                const pendingTotal = appointments
                  .filter((a) => a.paymentStatus !== 'Paid' && a.status !== 'Cancelled')
                  .reduce((s, a) => s + a.estimatedAmountInr, 0);
                return [
                  {
                    label: 'Total Paid Receipts',
                    val: `₹${paidTotal.toLocaleString('en-IN')}`,
                    accent: 'text-[#10B981]',
                  },
                  {
                    label: 'Pending Scan Dues',
                    val: `₹${pendingTotal.toLocaleString('en-IN')}`,
                    accent: 'text-amber-600',
                  },
                  {
                    label: 'Total Visits Billed',
                    val: String(appointments.filter((a) => a.status !== 'Cancelled').length),
                    accent: 'text-[#061E30]',
                  },
                ];
              })().map((stat) => (
                <div key={stat.label} className="bg-white rounded-xl border border-slate-200 p-5">
                  <div className="text-xs text-slate-500 font-medium">{stat.label}</div>
                  <div className={`text-2xl font-display font-extrabold mt-1 tabular-nums ${stat.accent}`}>
                    {loading ? '—' : stat.val}
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="font-display font-bold text-sm text-slate-900">Scan Payment Receipts</h2>
                <span className="text-xs text-slate-500">Click any receipt to view or print</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="py-3 px-4">Receipt / Booking</th>
                      <th className="py-3 px-4">Patient</th>
                      <th className="py-3 px-4">Scan &amp; Center</th>
                      <th className="py-3 px-4">Visit Date</th>
                      <th className="py-3 px-4 text-right">Amount (INR)</th>
                      <th className="py-3 px-4">Payment</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {appointments
                      .filter((a) => a.status !== 'Cancelled')
                      .map((appt) => (
                        <tr key={appt.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3.5 px-4 font-mono font-bold text-[#061E30] tabular-nums">
                            {appt.bookingCode}
                          </td>
                          <td className="py-3.5 px-4 font-medium text-slate-900">{appt.patientName}</td>
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-slate-800">{appt.studyDescription}</div>
                            <div className="text-[11px] text-slate-500">{appt.organizationName}</div>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-slate-600 tabular-nums">{appt.preferredDate}</td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900 tabular-nums">
                            ₹{appt.estimatedAmountInr.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`font-semibold ${
                                appt.paymentStatus === 'Paid' ? 'text-[#10B981]' : 'text-amber-600'
                              }`}
                            >
                              {appt.paymentStatus}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              {appt.paymentStatus !== 'Paid' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateAppointment(
                                      appt.id,
                                      { paymentStatus: 'Paid', status: 'Confirmed' },
                                      `Payment confirmed for ${appt.bookingCode}.`,
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white font-semibold"
                                >
                                  Pay Now
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setSelectedReceipt(appt)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold flex items-center gap-1"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>Receipt</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    {!loading && appointments.filter((a) => a.status !== 'Cancelled').length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-500">
                          No billing receipts found yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {selectedReceipt && (
              <div
                className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
                onClick={() => setSelectedReceipt(null)}
              >
                <div
                  className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 space-y-5 shadow-2xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start justify-between border-b border-slate-200 pb-4">
                    <div>
                      <div className="text-xs font-mono font-bold text-[#087CF0]">BONGO IQ · DIGITAL RECEIPT</div>
                      <h3 className="font-display font-bold text-lg text-[#061E30] mt-0.5">
                        {selectedReceipt.organizationName}
                      </h3>
                      <div className="text-xs text-slate-500">Booking Ref: {selectedReceipt.bookingCode}</div>
                    </div>
                    <CreditCard className="w-6 h-6 text-[#087CF0]" />
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <div className="text-slate-400">Patient Name</div>
                      <div className="font-semibold text-slate-900">{selectedReceipt.patientName}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Visit Date</div>
                      <div className="font-mono text-slate-800">{selectedReceipt.preferredDate}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Study / Procedure</div>
                      <div className="font-semibold text-slate-900">{selectedReceipt.studyDescription}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Payment Status</div>
                      <div className="font-bold text-[#10B981]">{selectedReceipt.paymentStatus}</div>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">Total Amount</span>
                    <span className="text-xl font-display font-extrabold text-[#061E30] tabular-nums">
                      ₹{selectedReceipt.estimatedAmountInr.toLocaleString('en-IN')}
                    </span>
                  </div>

                  <div className="text-[11px] text-slate-500">
                    Bongo IQ Helpdesk: +91 9002413094 · Owner: Srikrishna bar
                  </div>

                  <div className="flex items-center justify-end gap-2 no-print">
                    <button
                      type="button"
                      onClick={() => setSelectedReceipt(null)}
                      className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-4 py-2 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print Receipt</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* VIEW 4: PROFILE & FAMILY HEALTH VAULT */}
        {view === 'profile' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleSaveProfile}
              className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-6 space-y-4"
            >
              <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                <div className="w-11 h-11 rounded-xl bg-blue-50 text-[#087CF0] flex items-center justify-center">
                  <UserCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="font-display font-bold text-sm text-[#061E30]">Account Details</h2>
                  <p className="text-xs text-slate-500">{profile?.email}</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullNameInput}
                  onChange={(e) => setFullNameInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-[#087CF0]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Registered Mobile Number</label>
                <input
                  type="tel"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="Used to automatically match your lab reports"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 tabular-nums focus:bg-white focus:outline-none focus:border-[#087CF0]"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Matching your diagnostic center registration phone links new reports automatically.
                </p>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-4 py-2 rounded-lg bg-[#087CF0] hover:bg-[#0668CC] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingProfile ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </form>

            <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h2 className="font-display font-bold text-sm text-slate-900">Linked Patient &amp; Family Records</h2>
                  <p className="text-xs text-slate-500">Patient profiles accessible under your Bongo IQ account</p>
                </div>
                <span className="text-xs font-mono text-slate-500 tabular-nums">{linkedPatients.length} profiles</span>
              </div>
              <div className="divide-y divide-slate-100">
                {linkedPatients.map((p) => (
                  <div key={p.id} className="px-5 py-3.5 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">{p.fullName}</div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                        {p.patientCode} · {p.age} yrs / {p.sex} · {p.phone || 'No mobile'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/customer/reports')}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 hover:border-[#087CF0] text-[#061E30] font-semibold whitespace-nowrap"
                    >
                      View Scans
                    </button>
                  </div>
                ))}
                {!loading && linkedPatients.length === 0 && (
                  <div className="p-8 text-center text-xs text-slate-500">
                    No linked patient records found yet. Book a scan or update your registered mobile number.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* VIEW 5: CUSTOMER HELP & SUPPORT */}
        {view === 'support' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleCreateTicket}
              className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-6 space-y-4"
            >
              <div className="border-b border-slate-100 pb-3">
                <h2 className="font-display font-bold text-sm text-[#061E30]">Submit a Support / Callback Request</h2>
                <p className="text-xs text-slate-500">
                  Need help downloading a report, opening DICOM images, or rescheduling? Send a request to our care desk.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Category</label>
                  <select
                    value={ticketCategory}
                    onChange={(e) => setTicketCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="Report Inquiry">Report Inquiry</option>
                    <option value="Appointment">Appointment &amp; Slot</option>
                    <option value="DICOM Access">DICOM Images Access</option>
                    <option value="Billing">Billing &amp; Receipt</option>
                    <option value="Technical">Technical Help</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Accession / Booking Code (Optional)
                  </label>
                  <input
                    type="text"
                    value={ticketAccession}
                    onChange={(e) => setTicketAccession(e.target.value)}
                    placeholder="e.g., BQ-000782"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Subject *</label>
                  <input
                    type="text"
                    required
                    value={ticketSubject}
                    onChange={(e) => setTicketSubject(e.target.value)}
                    placeholder="Brief summary of your question"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-[#087CF0]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Callback Phone</label>
                  <input
                    type="tel"
                    value={ticketPhone}
                    onChange={(e) => setTicketPhone(e.target.value)}
                    placeholder="Your mobile number"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Detailed Message *</label>
                <textarea
                  rows={3}
                  required
                  value={ticketMessage}
                  onChange={(e) => setTicketMessage(e.target.value)}
                  placeholder="Describe how our team can assist you..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-[#087CF0]"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submittingTicket}
                  className="px-5 py-2.5 rounded-xl bg-[#087CF0] hover:bg-[#0668CC] text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submittingTicket ? 'Submitting...' : 'Submit Support Request'}</span>
                </button>
              </div>

              {/* Ticket History */}
              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <h3 className="font-display font-bold text-xs text-slate-700 uppercase tracking-wide">
                  Recent Support Tickets ({tickets.length})
                </h3>
                {tickets.map((t) => (
                  <div key={t.id} className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#061E30]">
                        {t.ticketCode} · {t.category}
                      </span>
                      <span
                        className={`font-semibold ${
                          t.status === 'Resolved' ? 'text-[#10B981]' : 'text-[#087CF0]'
                        }`}
                      >
                        {t.status}
                      </span>
                    </div>
                    <div className="font-semibold text-slate-900">{t.subject}</div>
                    <p className="text-slate-600">{t.message}</p>
                    {t.resolutionNote && (
                      <div className="text-[11px] text-emerald-700 pt-1 border-t border-slate-200/70">
                        Resolution: {t.resolutionNote}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </form>

            {/* Right 5 Cols: Direct Helpdesk & Compliance */}
            <div className="lg:col-span-5 space-y-5">
              <div className="bg-[#061E30] text-white rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2.5">
                  <HelpCircle className="w-5 h-5 text-[#00D9F5]" />
                  <h3 className="font-display font-bold text-base">Bongo IQ Patient Helpdesk</h3>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Reach our regional radiology support team directly for urgent report assistance, DICOM image sharing,
                  or appointment coordination.
                </p>
                <div className="space-y-2 text-xs pt-1">
                  <div className="flex items-center justify-between py-2 border-b border-white/10">
                    <span className="text-slate-400">Platform Owner</span>
                    <span className="font-semibold">Srikrishna bar</span>
                  </div>
                  <div className="flex items-center justify-between py-2 border-b border-white/10">
                    <span className="text-slate-400">Direct Helpline</span>
                    <a
                      href="tel:9002413094"
                      className="font-mono font-bold text-[#FFAA00] hover:underline flex items-center gap-1.5"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>+91 9002413094</span>
                    </a>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <span className="text-slate-400">Version</span>
                    <span className="font-mono text-[#00D9F5]">1.0.0</span>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 text-xs">
                <h3 className="font-display font-bold text-sm text-[#061E30] flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#087CF0]" />
                  <span>Quick Patient FAQs</span>
                </h3>
                <div className="space-y-2.5 text-slate-600 leading-relaxed">
                  <div>
                    <div className="font-semibold text-slate-900">When will my report be available?</div>
                    <div>Reports appear automatically once signed by a specialist radiologist (typically 1–3 hours).</div>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-900">How do I share images with my doctor?</div>
                    <div>
                      Download the verified PDF report (with embedded QR code) or open the full-screen DICOM viewer from
                      My Reports.
                    </div>
                  </div>
                </div>
                <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500">
                  Clinical use is prohibited until the required technical, security, clinical and regulatory validation
                  has been completed.
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </PortalLayout>
  );
}
