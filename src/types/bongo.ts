// src/types/bongo.ts

export type Language = 'en' | 'bn';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: string;
  organizationId: number | null;
  branchId: number | null;
  credentials: string;
  phone?: string;
  isOwner: boolean;
  canAccessAdmin: boolean;
  canAccessRadiologist: boolean;
  canAccessClient: boolean;
  canAccessCustomer: boolean;
}

export interface OrganizationRecord {
  id: number;
  code: string;
  name: string;
  type: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  gstNumber: string;
  tatTargetMinutes: number;
  letterheadTitle: string;
  letterheadSubtitle: string;
  ratesJson: string;
  isActive: boolean;
  createdAt: string;
}

export interface BranchRecord {
  id: number;
  organizationId: number;
  code: string;
  name: string;
  city: string;
  phone: string;
  isActive: boolean;
}

export interface OrderRecord {
  id: number;
  orderCode: string;
  accessionNumber: string;
  organizationId: number;
  organizationName: string;
  branchId: number | null;
  patientId: number;
  patientName: string;
  patientCode: string;
  patientAge: number;
  patientSex: string;
  patientPhone: string;
  modality: string;
  bodyPart: string;
  studyDescription: string;
  referringPhysician: string;
  clinicalHistory: string;
  indication: string;
  contrastInfo: string;
  priority: 'Routine' | 'Urgent' | 'STAT' | string;
  status: string;
  reportStatus: string;
  studyDate: string;
  uploadedAt: string;
  imageCount: number;
  assignedRadiologistId: number | null;
  assignedRadiologistName: string;
  turnaroundMinutes: number;
  studyId: number | null;
  studyInstanceUid: string | null;
  volumeProfile: string;
  reportId: number | null;
  reportVerificationHash: string;
  criticalFinding: boolean;
  createdAt: string;
}

export interface SeriesRecord {
  id: number;
  studyId: number;
  seriesInstanceUid: string;
  seriesNumber: number;
  seriesDescription: string;
  modality: string;
  plane: 'Axial' | 'Sagittal' | 'Coronal' | string;
  instanceCount: number;
  sliceThickness: number;
  pixelSpacingX: number;
  pixelSpacingY: number;
  windowWidth: number;
  windowCenter: number;
  trMs: number | null;
  teMs: number | null;
  tiMs: number | null;
  kvp: number | null;
  orientationCosines: string;
  transferSyntaxUid?: string;
  photometricInterpretation?: string;
  isRealDicom?: boolean;
  studyDateDicom?: string;
}

export interface DicomInstanceRecord {
  id: number;
  studyId: number;
  seriesId: number;
  sopInstanceUid: string;
  instanceNumber: number;
  sliceLocation: number | null;
  imagePositionPatient: string;
  imageOrientationPatient: string;
  transferSyntaxUid: string;
  photometricInterpretation: string;
  rows: number;
  columns: number;
  bitsAllocated: number;
  numberOfFrames: number;
  pixelSpacingX: number;
  pixelSpacingY: number;
  sliceThickness: number;
  fileName: string;
  fileSizeBytes: number;
  sha256Hash: string;
  isAnonymized: boolean;
}

export interface MeasurementRecord {
  id: number;
  studyId: number;
  seriesId: number | null;
  plane: string;
  sliceIndex: number;
  toolType: string;
  label: string;
  valueDisplay: string;
  units: string;
  geometryJson: string;
  createdAt: string;
}

export interface ReportRecord {
  id: number;
  orderId: number;
  studyId: number;
  status: 'Draft' | 'Quality Review' | 'Finalized' | 'Amended' | string;
  version: number;
  clinicalInfo: string;
  indication: string;
  technique: string;
  comparison: string;
  findings: string;
  impression: string;
  recommendations: string;
  criticalFinding: boolean;
  criticalFindingNote: string;
  criticalAcknowledgedBy: string;
  criticalAcknowledgedAt: string | null;
  signedByUserId: number | null;
  signedByName: string;
  signedByCredentials: string;
  signedAt: string | null;
  verificationHash: string;
  updatedAt: string;
}

export interface ReportVersionRecord {
  id: number;
  reportId: number;
  version: number;
  changeType: string;
  changeReason: string;
  snapshotJson: string;
  authorName: string;
  createdAt: string;
}

export interface TemplateRecord {
  id: number;
  modality: string;
  bodyPart: string;
  title: string;
  isFavorite: boolean;
  techniqueText: string;
  findingsStructure: string;
  impressionPlaceholder: string;
}

export interface TimelineRecord {
  id: number;
  orderId: number;
  previousStatus: string;
  newStatus: string;
  actorName: string;
  note: string;
  createdAt: string;
}

export interface DeviceRecord {
  id: number;
  deviceCode: string;
  deviceName: string;
  organizationId: number;
  organizationName?: string;
  aeTitle: string;
  dicomPort: number;
  pacsDestination: string;
  watchFolder: string;
  status: string;
  transferredStudies: number;
  failedTransfers: number;
  connectorVersion: string;
  lastHeartbeatAt: string;
}

export interface InvoiceRecord {
  id: number;
  invoiceNumber: string;
  organizationId: number;
  organizationName?: string;
  billingPeriod: string;
  studyCount: number;
  subtotalInr: number;
  gstPercent: number;
  totalInr: number;
  status: string;
  dueDate: string;
  paidAt: string | null;
}

export interface NotificationRecord {
  id: number;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  relatedOrderId: number | null;
  createdAt: string;
}

export interface AuditLogRecord {
  id: number;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details: string;
  createdAt: string;
}

export interface AppointmentRecord {
  id: number;
  bookingCode: string;
  userId: number | null;
  organizationId: number;
  organizationName?: string;
  branchId: number | null;
  branchName?: string;
  patientName: string;
  patientAge: number;
  patientSex: string;
  patientPhone: string;
  modality: string;
  bodyPart: string;
  studyDescription: string;
  referringPhysician: string;
  clinicalNotes: string;
  preferredDate: string;
  timeSlot: string;
  estimatedAmountInr: number;
  paymentStatus: 'Pending' | 'Paid' | string;
  status: 'Scheduled' | 'Confirmed' | 'Completed' | 'Cancelled' | string;
  createdAt: string;
}

export interface SupportTicketRecord {
  id: number;
  ticketCode: string;
  userId: number | null;
  organizationId: number | null;
  category: string;
  subject: string;
  message: string;
  accessionNumber: string;
  phone: string;
  status: 'Open' | 'In Progress' | 'Resolved' | string;
  resolutionNote: string;
  createdAt: string;
}

