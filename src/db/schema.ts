// src/db/schema.ts
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  doublePrecision,
} from 'drizzle-orm/pg-core';

export const organizations = pgTable('organizations', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  type: text('type').notNull().default('Diagnostic Center'), // Diagnostic Center | Hospital | Teleradiology Group
  city: text('city').notNull().default('Kolkata'),
  address: text('address').notNull().default(''),
  phone: text('phone').notNull().default('9002413094'),
  email: text('email').notNull().default(''),
  gstNumber: text('gst_number').notNull().default(''),
  tatTargetMinutes: integer('tat_target_minutes').notNull().default(120),
  letterheadTitle: text('letterhead_title').notNull().default(''),
  letterheadSubtitle: text('letterhead_subtitle').notNull().default(''),
  ratesJson: text('rates_json').notNull().default('{}'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const branches = pgTable('branches', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  city: text('city').notNull().default('Kolkata'),
  phone: text('phone').notNull().default('9002413094'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  role: text('role').notNull().default('Company Admin'),
  organizationId: integer('organization_id').references(() => organizations.id),
  branchId: integer('branch_id').references(() => branches.id),
  credentials: text('credentials').notNull().default(''),
  phone: text('phone').notNull().default(''),
  twoFactorEnabled: boolean('two_factor_enabled').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  lastLoginAt: timestamp('last_login_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const patients = pgTable('patients', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id')
    .references(() => organizations.id)
    .notNull(),
  patientCode: text('patient_code').notNull(),
  fullName: text('full_name').notNull(),
  dob: text('dob').notNull().default(''),
  age: integer('age').notNull(),
  sex: text('sex').notNull(), // M | F | O
  phone: text('phone').notNull().default(''),
  hospitalRegNo: text('hospital_reg_no').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  orderCode: text('order_code').notNull().unique(),
  accessionNumber: text('accession_number').notNull().unique(),
  organizationId: integer('organization_id')
    .references(() => organizations.id)
    .notNull(),
  branchId: integer('branch_id').references(() => branches.id),
  patientId: integer('patient_id')
    .references(() => patients.id)
    .notNull(),
  modality: text('modality').notNull(), // MRI | CT | X-Ray | USG | PET-CT | Mammography | Angiography
  bodyPart: text('body_part').notNull(),
  studyDescription: text('study_description').notNull(),
  referringPhysician: text('referring_physician').notNull().default(''),
  clinicalHistory: text('clinical_history').notNull().default(''),
  indication: text('indication').notNull().default(''),
  contrastInfo: text('contrast_info').notNull().default('Plain / Non-Contrast'),
  priority: text('priority').notNull().default('Routine'), // Routine | Urgent | STAT
  status: text('status').notNull().default('Queued'), // Server-controlled state machine
  reportStatus: text('report_status').notNull().default('Pending'), // Pending | Draft | In Review | Finalized | Amended
  studyDate: timestamp('study_date').defaultNow().notNull(),
  uploadedAt: timestamp('uploaded_at').defaultNow().notNull(),
  imageCount: integer('image_count').notNull().default(0),
  assignedRadiologistId: integer('assigned_radiologist_id').references(() => users.id),
  assignedRadiologistName: text('assigned_radiologist_name').notNull().default('Unassigned'),
  turnaroundMinutes: integer('turnaround_minutes').notNull().default(0),
  lockedByUserId: integer('locked_by_user_id').references(() => users.id),
  lockedAt: timestamp('locked_at'),
  previousStudyRef: text('previous_study_ref').notNull().default(''),
  createdByUserId: integer('created_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const studies = pgTable('studies', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  studyInstanceUid: text('study_instance_uid').notNull().unique(),
  seriesCount: integer('series_count').notNull().default(1),
  instanceCount: integer('instance_count').notNull().default(28),
  volumeProfile: text('volume_profile').notNull().default('mri_brain_t2'), // synthetic calibrated volume profile or real_dicom
  dicomValidated: boolean('dicom_validated').notNull().default(true),
  isAnonymized: boolean('is_anonymized').notNull().default(false),
  transferSyntaxUid: text('transfer_syntax_uid').notNull().default(''),
  validationNotes: text('validation_notes').notNull().default('Validated DICOM Part 10 metadata'),
  metadataJson: text('metadata_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const series = pgTable('series', {
  id: serial('id').primaryKey(),
  studyId: integer('study_id')
    .references(() => studies.id, { onDelete: 'cascade' })
    .notNull(),
  seriesInstanceUid: text('series_instance_uid').notNull(),
  seriesNumber: integer('series_number').notNull().default(1),
  seriesDescription: text('series_description').notNull(),
  modality: text('modality').notNull(),
  plane: text('plane').notNull().default('Axial'), // Axial | Sagittal | Coronal
  instanceCount: integer('instance_count').notNull().default(28),
  sliceThickness: doublePrecision('slice_thickness').notNull().default(3.0),
  pixelSpacingX: doublePrecision('pixel_spacing_x').notNull().default(0.46875),
  pixelSpacingY: doublePrecision('pixel_spacing_y').notNull().default(0.46875),
  windowWidth: integer('window_width').notNull().default(1122),
  windowCenter: integer('window_center').notNull().default(561),
  trMs: integer('tr_ms'),
  teMs: integer('te_ms'),
  tiMs: integer('ti_ms'),
  kvp: integer('kvp'),
  orientationCosines: text('orientation_cosines').notNull().default('1\\0\\0\\0\\1\\0'),
  transferSyntaxUid: text('transfer_syntax_uid').notNull().default('1.2.840.10008.1.2.1'),
  photometricInterpretation: text('photometric_interpretation').notNull().default('MONOCHROME2'),
  isRealDicom: boolean('is_real_dicom').notNull().default(false),
  studyDateDicom: text('study_date_dicom').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const dicomInstances = pgTable('dicom_instances', {
  id: serial('id').primaryKey(),
  studyId: integer('study_id')
    .references(() => studies.id, { onDelete: 'cascade' })
    .notNull(),
  seriesId: integer('series_id')
    .references(() => series.id, { onDelete: 'cascade' })
    .notNull(),
  sopInstanceUid: text('sop_instance_uid').notNull(),
  instanceNumber: integer('instance_number').notNull().default(1),
  sliceLocation: doublePrecision('slice_location'),
  imagePositionPatient: text('image_position_patient').notNull().default(''),
  imageOrientationPatient: text('image_orientation_patient').notNull().default('1\\0\\0\\0\\1\\0'),
  transferSyntaxUid: text('transfer_syntax_uid').notNull().default('1.2.840.10008.1.2.1'),
  photometricInterpretation: text('photometric_interpretation').notNull().default('MONOCHROME2'),
  rows: integer('rows').notNull().default(0),
  columns: integer('columns').notNull().default(0),
  bitsAllocated: integer('bits_allocated').notNull().default(16),
  numberOfFrames: integer('number_of_frames').notNull().default(1),
  pixelSpacingX: doublePrecision('pixel_spacing_x').notNull().default(1),
  pixelSpacingY: doublePrecision('pixel_spacing_y').notNull().default(1),
  sliceThickness: doublePrecision('slice_thickness').notNull().default(1),
  fileName: text('file_name').notNull().default(''),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  sha256Hash: text('sha256_hash').notNull().default(''),
  storageKey: text('storage_key').notNull(),
  encryptionIv: text('encryption_iv').notNull(),
  encryptionAuthTag: text('encryption_auth_tag').notNull(),
  isAnonymized: boolean('is_anonymized').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const measurements = pgTable('measurements', {
  id: serial('id').primaryKey(),
  studyId: integer('study_id')
    .references(() => studies.id, { onDelete: 'cascade' })
    .notNull(),
  seriesId: integer('series_id').references(() => series.id, { onDelete: 'cascade' }),
  plane: text('plane').notNull().default('Axial'),
  sliceIndex: integer('slice_index').notNull().default(0),
  toolType: text('tool_type').notNull(), // length | angle | cobb | bidirectional | rect | ellipse | circle | freehand | probe | arrow | text
  label: text('label').notNull().default(''),
  valueDisplay: text('value_display').notNull(),
  units: text('units').notNull().default('mm'),
  geometryJson: text('geometry_json').notNull(),
  createdByUserId: integer('created_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const reports = pgTable('reports', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  studyId: integer('study_id')
    .references(() => studies.id, { onDelete: 'cascade' })
    .notNull(),
  status: text('status').notNull().default('Draft'), // Draft | Quality Review | Finalized | Amended
  version: integer('version').notNull().default(1),
  clinicalInfo: text('clinical_info').notNull().default(''),
  indication: text('indication').notNull().default(''),
  technique: text('technique').notNull().default(''),
  comparison: text('comparison').notNull().default('None available.'),
  findings: text('findings').notNull().default(''),
  impression: text('impression').notNull().default(''),
  recommendations: text('recommendations').notNull().default(''),
  criticalFinding: boolean('critical_finding').notNull().default(false),
  criticalFindingNote: text('critical_finding_note').notNull().default(''),
  criticalAcknowledgedBy: text('critical_acknowledged_by').notNull().default(''),
  criticalAcknowledgedAt: timestamp('critical_acknowledged_at'),
  signedByUserId: integer('signed_by_user_id').references(() => users.id),
  signedByName: text('signed_by_name').notNull().default(''),
  signedByCredentials: text('signed_by_credentials').notNull().default(''),
  signedAt: timestamp('signed_at'),
  verificationHash: text('verification_hash').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const reportVersions = pgTable('report_versions', {
  id: serial('id').primaryKey(),
  reportId: integer('report_id')
    .references(() => reports.id, { onDelete: 'cascade' })
    .notNull(),
  version: integer('version').notNull(),
  changeType: text('change_type').notNull().default('Draft'), // Draft | Finalized | Addendum | Amendment
  changeReason: text('change_reason').notNull().default(''),
  snapshotJson: text('snapshot_json').notNull(),
  authorUserId: integer('author_user_id').references(() => users.id),
  authorName: text('author_name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const templates = pgTable('templates', {
  id: serial('id').primaryKey(),
  modality: text('modality').notNull(),
  bodyPart: text('body_part').notNull(),
  title: text('title').notNull(),
  isFavorite: boolean('is_favorite').notNull().default(false),
  organizationId: integer('organization_id').references(() => organizations.id),
  techniqueText: text('technique_text').notNull().default(''),
  findingsStructure: text('findings_structure').notNull().default(''),
  impressionPlaceholder: text('impression_placeholder').notNull().default(''),
  createdByUserId: integer('created_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orderTimeline = pgTable('order_timeline', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  previousStatus: text('previous_status').notNull().default(''),
  newStatus: text('new_status').notNull(),
  actorUserId: integer('actor_user_id').references(() => users.id),
  actorName: text('actor_name').notNull(),
  note: text('note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const devices = pgTable('devices', {
  id: serial('id').primaryKey(),
  deviceCode: text('device_code').notNull().unique(),
  deviceName: text('device_name').notNull(),
  organizationId: integer('organization_id')
    .references(() => organizations.id)
    .notNull(),
  branchId: integer('branch_id').references(() => branches.id),
  aeTitle: text('ae_title').notNull().default('BONGO_IQ_SCU'),
  dicomPort: integer('dicom_port').notNull().default(11112),
  pacsDestination: text('pacs_destination').notNull().default('ORTHANC_CENTRAL'),
  watchFolder: text('watch_folder').notNull().default('C:\\BongoIQ\\IncomingDICOM'),
  status: text('status').notNull().default('Online'), // Online | Offline | Syncing | Error
  transferredStudies: integer('transferred_studies').notNull().default(0),
  failedTransfers: integer('failed_transfers').notNull().default(0),
  connectorVersion: text('connector_version').notNull().default('1.0.0'),
  lastHeartbeatAt: timestamp('last_heartbeat_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const invoices = pgTable('invoices', {
  id: serial('id').primaryKey(),
  invoiceNumber: text('invoice_number').notNull().unique(),
  organizationId: integer('organization_id')
    .references(() => organizations.id)
    .notNull(),
  billingPeriod: text('billing_period').notNull(),
  studyCount: integer('study_count').notNull().default(0),
  subtotalInr: integer('subtotal_inr').notNull().default(0),
  gstPercent: integer('gst_percent').notNull().default(18),
  totalInr: integer('total_inr').notNull().default(0),
  status: text('status').notNull().default('Issued'), // Draft | Issued | Paid | Overdue
  dueDate: text('due_date').notNull(),
  paidAt: timestamp('paid_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  organizationId: integer('organization_id').references(() => organizations.id),
  type: text('type').notNull().default('info'), // info | report_ready | urgent | assignment | device | critical_finding
  title: text('title').notNull(),
  message: text('message').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  relatedOrderId: integer('related_order_id').references(() => orders.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUserId: integer('actor_user_id').references(() => users.id),
  actorEmail: text('actor_email').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  resourceType: text('resource_type').notNull(),
  resourceId: text('resource_id').notNull().default(''),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const appointments = pgTable('appointments', {
  id: serial('id').primaryKey(),
  bookingCode: text('booking_code').notNull().unique(),
  userId: integer('user_id').references(() => users.id),
  organizationId: integer('organization_id')
    .references(() => organizations.id)
    .notNull(),
  branchId: integer('branch_id').references(() => branches.id),
  patientName: text('patient_name').notNull(),
  patientAge: integer('patient_age').notNull(),
  patientSex: text('patient_sex').notNull().default('M'),
  patientPhone: text('patient_phone').notNull().default(''),
  modality: text('modality').notNull(), // MRI | CT | X-Ray | USG | PET-CT
  bodyPart: text('body_part').notNull(),
  studyDescription: text('study_description').notNull(),
  referringPhysician: text('referring_physician').notNull().default(''),
  clinicalNotes: text('clinical_notes').notNull().default(''),
  preferredDate: text('preferred_date').notNull(),
  timeSlot: text('time_slot').notNull(),
  estimatedAmountInr: integer('estimated_amount_inr').notNull().default(0),
  paymentStatus: text('payment_status').notNull().default('Pending'), // Pending | Paid
  status: text('status').notNull().default('Confirmed'), // Scheduled | Confirmed | Completed | Cancelled
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supportTickets = pgTable('support_tickets', {
  id: serial('id').primaryKey(),
  ticketCode: text('ticket_code').notNull().unique(),
  userId: integer('user_id').references(() => users.id),
  organizationId: integer('organization_id').references(() => organizations.id),
  category: text('category').notNull().default('Report Inquiry'), // Report Inquiry | Appointment | Billing | DICOM Access | Technical
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  accessionNumber: text('accession_number').notNull().default(''),
  phone: text('phone').notNull().default(''),
  status: text('status').notNull().default('Open'), // Open | In Progress | Resolved
  resolutionNote: text('resolution_note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

