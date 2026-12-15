// src/pages/CustomerBookScanPage.tsx
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Info,
  ShieldCheck,
} from 'lucide-react';
import { PortalLayout } from '../components/PortalLayout';
import { useAuth } from '../context/AuthContext';
import { authFetch } from '../lib/firebase';
import type { AppointmentRecord, BranchRecord, OrganizationRecord } from '../types/bongo';

const MODALITIES = [
  {
    id: 'MRI',
    label: 'MRI (3T / 1.5T)',
    fee: 4500,
    parts: ['Brain (Neuro)', 'Cervical Spine', 'Lumbar Spine', 'Knee Joint', 'Shoulder Joint', 'MR Angiography'],
    prep: [
      'Remove all metallic ornaments, watches, hearing aids, and bank cards before entering the MRI suite.',
      'Inform the technologist if you have a cardiac pacemaker, cochlear implant, or metallic clips.',
      'Arrive 15 minutes early with any prior scan CDs or doctor prescriptions.',
    ],
  },
  {
    id: 'CT',
    label: 'CT Scan (Multi-Slice)',
    fee: 2600,
    parts: ['Brain (Plain)', 'HRCT Chest', 'Abdomen & Pelvis', 'KUB Stone Protocol', 'Cervical Spine'],
    prep: [
      'For contrast CT studies, maintain 4 hours of fasting and bring a recent serum creatinine report.',
      'Wear loose, metal-free clothing around the target scan region.',
      'Inform staff immediately if you are pregnant or have known contrast allergies.',
    ],
  },
  {
    id: 'X-Ray',
    label: 'Digital X-Ray',
    fee: 550,
    parts: ['Chest PA View', 'Lumbar Spine (AP/Lat)', 'Knee (AP/Lat)', 'Cervical Spine', 'KUB Erect'],
    prep: [
      'No fasting required; walk-in digital acquisition takes 5–10 minutes.',
      'Remove necklaces, buttons, or metallic pins over the area being imaged.',
      'Notify the radiographer if there is any possibility of pregnancy.',
    ],
  },
  {
    id: 'USG',
    label: 'Ultrasound (USG)',
    fee: 1100,
    parts: ['Whole Abdomen', 'KUB & Pelvis', 'Thyroid / Neck', 'Obstetric / Anomaly', 'Carotid Doppler'],
    prep: [
      'For Whole Abdomen USG, fast for 6 hours prior to your scheduled slot.',
      'For Pelvis / KUB USG, drink 3–4 glasses of water 1 hour before the exam to ensure a full bladder.',
      'Continue regular prescribed medications with small sips of water unless advised otherwise.',
    ],
  },
  {
    id: 'PET-CT',
    label: 'PET-CT Whole Body',
    fee: 12500,
    parts: ['Whole Body Oncology', 'Brain FDG-PET', 'Cardiac Viability'],
    prep: [
      'Strict 6-hour fasting (plain water only) and avoid strenuous exercise for 24 hours before the scan.',
      'Bring recent blood glucose, creatinine, histopathology, and prior CT/MRI records.',
      'Plan for approximately 2.5–3 hours total visit time including tracer uptake.',
    ],
  },
];

const TIME_SLOTS = [
  '08:30 AM - 09:00 AM',
  '10:00 AM - 10:30 AM',
  '11:30 AM - 12:00 PM',
  '02:00 PM - 02:30 PM',
  '04:00 PM - 04:30 PM',
  '06:00 PM - 06:30 PM',
];

export function CustomerBookScanPage() {
  const { profile, lang } = useAuth();
  const navigate = useNavigate();

  const [organizations, setOrganizations] = useState<OrganizationRecord[]>([]);
  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [loadingOrgs, setLoadingOrgs] = useState(true);

  const [organizationId, setOrganizationId] = useState<string>('');
  const [branchId, setBranchId] = useState<string>('');
  const [modality, setModality] = useState<string>('MRI');
  const [bodyPart, setBodyPart] = useState<string>('Brain (Neuro)');
  const [patientName, setPatientName] = useState<string>(profile?.fullName || '');
  const [patientAge, setPatientAge] = useState<string>('35');
  const [patientSex, setPatientSex] = useState<string>('M');
  const [patientPhone, setPatientPhone] = useState<string>(profile?.phone || '');
  const [referringPhysician, setReferringPhysician] = useState<string>('');
  const [clinicalNotes, setClinicalNotes] = useState<string>('');
  const [preferredDate, setPreferredDate] = useState<string>(() => {
    const t = new Date(Date.now() + 24 * 3600 * 1000);
    return t.toISOString().slice(0, 10);
  });
  const [timeSlot, setTimeSlot] = useState<string>(TIME_SLOTS[1]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<AppointmentRecord | null>(null);

  useEffect(() => {
    let active = true;
    authFetch('/api/customer/overview')
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (!active || !res) return;
        const orgs: OrganizationRecord[] = res.organizations || [];
        const brs: BranchRecord[] = res.branches || [];
        setOrganizations(orgs);
        setBranches(brs);
        if (orgs[0]) {
          setOrganizationId(String(orgs[0].id));
          const b = brs.find((x) => x.organizationId === orgs[0].id);
          if (b) setBranchId(String(b.id));
        }
      })
      .catch(console.error)
      .finally(() => {
        if (active) setLoadingOrgs(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const modalityMeta = useMemo(
    () => MODALITIES.find((m) => m.id === modality) ?? MODALITIES[0],
    [modality],
  );

  const availableBranches = useMemo(
    () => branches.filter((b) => String(b.organizationId) === organizationId),
    [branches, organizationId],
  );

  const selectedOrg = useMemo(
    () => organizations.find((o) => String(o.id) === organizationId) ?? null,
    [organizations, organizationId],
  );

  const handleModalityChange = (nextMod: string) => {
    setModality(nextMod);
    const meta = MODALITIES.find((m) => m.id === nextMod);
    if (meta && meta.parts[0]) {
      setBodyPart(meta.parts[0]);
    }
  };

  const handleOrgChange = (nextOrgId: string) => {
    setOrganizationId(nextOrgId);
    const firstBranch = branches.find((b) => String(b.organizationId) === nextOrgId);
    setBranchId(firstBranch ? String(firstBranch.id) : '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await authFetch('/api/customer/appointments', {
        method: 'POST',
        body: JSON.stringify({
          organizationId: Number(organizationId),
          branchId: branchId ? Number(branchId) : null,
          patientName,
          patientAge: Number(patientAge),
          patientSex,
          patientPhone,
          modality,
          bodyPart,
          studyDescription: `${modality} ${bodyPart}`,
          referringPhysician,
          clinicalNotes,
          preferredDate,
          timeSlot,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not confirm booking.');
      }
      setConfirmed(data.appointment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Booking submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PortalLayout
      mode="customer"
      title={lang === 'bn' ? 'নতুন রেডিওলজি স্ক্যান বুকিং' : 'Book a Radiology Scan'}
      subtitle="Schedule MRI, CT, X-Ray, USG, or PET-CT at a verified Bongo IQ diagnostic center"
    >
      <div className="max-w-6xl mx-auto">
        {confirmed ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 max-w-2xl mx-auto text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-[#10B981] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <div className="text-xs font-mono font-bold text-[#087CF0]">{confirmed.bookingCode}</div>
              <h2 className="font-display font-bold text-2xl text-[#061E30] mt-1">
                Scan Appointment Confirmed
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Your appointment pass is saved. Present your booking code at the diagnostic center reception desk.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 text-left bg-slate-50 border border-slate-200 rounded-xl p-5 text-xs">
              <div>
                <div className="text-slate-400">Patient</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {confirmed.patientName} ({confirmed.patientAge}/{confirmed.patientSex})
                </div>
              </div>
              <div>
                <div className="text-slate-400">Scan Selected</div>
                <div className="font-semibold text-slate-900 mt-0.5">{confirmed.studyDescription}</div>
              </div>
              <div>
                <div className="text-slate-400">Diagnostic Center</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {confirmed.organizationName || selectedOrg?.name}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Date &amp; Time Slot</div>
                <div className="font-semibold text-slate-900 mt-0.5 tabular-nums">
                  {confirmed.preferredDate} · {confirmed.timeSlot}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Estimated Fee</div>
                <div className="font-mono font-bold text-[#061E30] mt-0.5 tabular-nums">
                  ₹{confirmed.estimatedAmountInr.toLocaleString('en-IN')}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Payment Status</div>
                <div className="font-semibold text-amber-600 mt-0.5">{confirmed.paymentStatus}</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate('/customer/appointments')}
                className="px-5 py-2.5 rounded-xl bg-[#087CF0] hover:bg-[#0668CC] text-white text-xs font-semibold"
              >
                View My Appointments
              </button>
              <button
                type="button"
                onClick={() => setConfirmed(null)}
                className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
              >
                Book Another Scan
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 7 Cols: Booking Form */}
            <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-6 space-y-6">
              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
              )}

              {/* Step 1: Center & Modality */}
              <div className="space-y-4">
                <h2 className="font-display font-bold text-sm text-[#061E30] border-b border-slate-100 pb-2">
                  01. Select Diagnostic Center &amp; Imaging Modality
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Diagnostic Center</label>
                    <select
                      required
                      disabled={loadingOrgs}
                      value={organizationId}
                      onChange={(e) => handleOrgChange(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-[#087CF0]"
                    >
                      {organizations.map((o) => (
                        <option key={o.id} value={String(o.id)}>
                          {o.name} ({o.city})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Branch / Unit</label>
                    <select
                      value={branchId}
                      onChange={(e) => setBranchId(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-[#087CF0]"
                    >
                      {availableBranches.length === 0 ? (
                        <option value="">Main Center Reception</option>
                      ) : (
                        availableBranches.map((b) => (
                          <option key={b.id} value={String(b.id)}>
                            {b.name} · {b.city}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Imaging Modality</label>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {MODALITIES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleModalityChange(m.id)}
                        className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                          modality === m.id
                            ? 'bg-[#087CF0] border-[#087CF0] text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {m.id}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Body Part / Scan Package</label>
                  <select
                    value={bodyPart}
                    onChange={(e) => setBodyPart(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-[#087CF0]"
                  >
                    {modalityMeta.parts.map((part) => (
                      <option key={part} value={part}>
                        {modality} {part}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Step 2: Patient Details */}
              <div className="space-y-4">
                <h2 className="font-display font-bold text-sm text-[#061E30] border-b border-slate-100 pb-2">
                  02. Patient Details
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                  <div className="sm:col-span-6">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Patient Full Name *</label>
                    <input
                      type="text"
                      required
                      value={patientName}
                      onChange={(e) => setPatientName(e.target.value)}
                      placeholder="e.g., Suman Chatterjee"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-[#087CF0]"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Age *</label>
                    <input
                      type="number"
                      required
                      min={0}
                      max={120}
                      value={patientAge}
                      onChange={(e) => setPatientAge(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 tabular-nums focus:bg-white focus:outline-none focus:border-[#087CF0]"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Sex</label>
                    <select
                      value={patientSex}
                      onChange={(e) => setPatientSex(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
                    >
                      <option value="M">Male</option>
                      <option value="F">Female</option>
                      <option value="O">Other</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Mobile Number *</label>
                    <input
                      type="tel"
                      required
                      value={patientPhone}
                      onChange={(e) => setPatientPhone(e.target.value)}
                      placeholder="10-digit mobile number"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 tabular-nums focus:bg-white focus:outline-none focus:border-[#087CF0]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Referring Doctor (Optional)
                    </label>
                    <input
                      type="text"
                      value={referringPhysician}
                      onChange={(e) => setReferringPhysician(e.target.value)}
                      placeholder="e.g., Dr. S. Mukherjee"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-[#087CF0]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Clinical Symptoms / Prescription Notes
                  </label>
                  <textarea
                    rows={2}
                    value={clinicalNotes}
                    onChange={(e) => setClinicalNotes(e.target.value)}
                    placeholder="Briefly describe symptoms or doctor instructions..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-[#087CF0]"
                  />
                </div>
              </div>

              {/* Step 3: Preferred Date & Slot */}
              <div className="space-y-4">
                <h2 className="font-display font-bold text-sm text-[#061E30] border-b border-slate-100 pb-2">
                  03. Preferred Date &amp; Time Slot
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Appointment Date *</label>
                    <input
                      type="date"
                      required
                      value={preferredDate}
                      onChange={(e) => setPreferredDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 tabular-nums focus:bg-white focus:outline-none focus:border-[#087CF0]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {TIME_SLOTS.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setTimeSlot(slot)}
                      className={`py-2 px-2.5 rounded-lg border text-xs font-medium transition-colors tabular-nums ${
                        timeSlot === slot
                          ? 'bg-[#061E30] border-[#061E30] text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/customer/dashboard')}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || loadingOrgs}
                  className="px-6 py-2.5 rounded-xl bg-[#087CF0] hover:bg-[#0668CC] text-white text-xs font-semibold flex items-center gap-2 transition-colors disabled:opacity-60"
                >
                  <CalendarCheck2 className="w-4 h-4" />
                  <span>{submitting ? 'Confirming Booking...' : 'Confirm Scan Appointment'}</span>
                </button>
              </div>
            </div>

            {/* Right 5 Cols: Fee Summary & Modality Preparation Guide */}
            <div className="lg:col-span-5 space-y-5">
              <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="font-display font-bold text-sm text-[#061E30]">Booking Summary</h3>
                  <span className="font-mono text-xs text-[#087CF0] font-semibold">{modalityMeta.label}</span>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-slate-500 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-slate-400" />
                      Center
                    </span>
                    <span className="font-semibold text-slate-900 text-right">
                      {selectedOrg?.name || 'Loading...'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Selected Scan</span>
                    <span className="font-semibold text-slate-900">
                      {modality} {bodyPart}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      Slot
                    </span>
                    <span className="font-mono text-slate-800 tabular-nums">
                      {preferredDate} · {timeSlot}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Expected Report TAT</span>
                    <span className="font-semibold text-[#10B981] tabular-nums">
                      ~{selectedOrg?.tatTargetMinutes ?? 120} mins after scan
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-baseline justify-between">
                  <div>
                    <div className="text-xs font-semibold text-slate-700">Estimated Scan Fee</div>
                    <div className="text-[11px] text-slate-400">Pay at center or via digital receipt</div>
                  </div>
                  <div className="text-xl font-display font-extrabold text-[#061E30] tabular-nums">
                    ₹{modalityMeta.fee.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                <div className="flex items-center gap-2 text-[#061E30]">
                  <Info className="w-4 h-4 text-[#087CF0]" />
                  <h3 className="font-display font-bold text-sm">{modality} Pre-Scan Preparation</h3>
                </div>
                <ul className="space-y-2 text-xs text-slate-600 leading-relaxed">
                  {modalityMeta.prep.map((tip) => (
                    <li key={tip} className="flex items-start gap-2">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#10B981] shrink-0 mt-0.5" />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </form>
        )}
      </div>
    </PortalLayout>
  );
}
