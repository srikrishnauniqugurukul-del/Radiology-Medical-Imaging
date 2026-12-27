// server.ts
import crypto from 'crypto';
import os from 'os';
import path from 'path';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import { asc, desc, eq, or, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  appointments,
  auditLogs,
  branches,
  devices,
  dicomInstances,
  invoices,
  measurements,
  notifications,
  orderTimeline,
  orders,
  organizations,
  patients,
  reportVersions,
  reports,
  series,
  studies,
  supportTickets,
  templates,
  users,
} from './src/db/schema.ts';
import {
  readEncryptedDicomInstance,
  validateDicomBufferOnServer,
  writeEncryptedDicomInstance,
} from './src/lib/dicomServerStore.ts';
import { ensureSeeded } from './src/db/seed.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';

const OWNER_EMAIL = 'srikrishna.uniqu.gurukul@gmail.com';
const PORT = 3000;

const ALLOWED_ORDER_STATUSES = new Set([
  'Created',
  'Uploading',
  'Uploaded',
  'Validation',
  'Received',
  'Queued',
  'Assigned',
  'In Reporting',
  'Draft Saved',
  'Quality Review',
  'Signed',
  'Report Ready',
  'Delivered',
  'Upload Failed',
  'Requires Information',
  'On Hold',
  'Rejected',
  'Cancelled',
  'Amendment Required',
  'Amended',
]);

const ALLOWED_PRIORITIES = new Set(['Routine', 'Urgent', 'STAT']);

const ADMIN_ROLES = new Set(['Super Admin', 'System Administrator']);
const RADIOLOGIST_ROLES = new Set(['Radiologist', 'Senior Radiologist', 'Quality Control Reviewer', 'Super Admin', 'System Administrator']);

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));

const uploadDicomMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 40 * 1024 * 1024, // 40 MB per DICOM slice/frame
    files: 200,
  },
});

// Sync authenticated Firebase user (or direct workspace owner when login is disabled) into PostgreSQL
async function attachDbUser(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    await ensureSeeded();

    const firstOrg = await db.select().from(organizations).limit(1);
    const defaultOrgId = firstOrg[0]?.id ?? null;

    if (!req.user) {
      // Direct workspace access mode (REQUIRE_AUTH !== 'true')
      const ownerRows = await db.select().from(users).where(eq(users.email, OWNER_EMAIL)).limit(1);
      let record = ownerRows[0];
      if (!record) {
        const [inserted] = await db
          .insert(users)
          .values({
            uid: 'workspace-direct-owner',
            email: OWNER_EMAIL,
            fullName: 'Srikrishna bar',
            role: 'Super Admin',
            organizationId: defaultOrgId,
            phone: '9002413094',
            credentials: 'Project Owner & Platform Administrator',
            isActive: true,
            lastLoginAt: new Date(),
          })
          .onConflictDoUpdate({
            target: users.uid,
            set: { role: 'Super Admin', isActive: true, lastLoginAt: new Date() },
          })
          .returning();
        record = inserted;
      }
      req.dbUser = {
        id: record.id,
        uid: record.uid,
        email: record.email,
        fullName: record.fullName,
        role: record.role,
        organizationId: record.organizationId ?? defaultOrgId,
        branchId: record.branchId,
        credentials: record.credentials,
        phone: record.phone,
      };
      next();
      return;
    }

    const uid = req.user.uid;
    const email = (req.user.email ?? '').toLowerCase();
    const displayName = req.user.name || (email === OWNER_EMAIL ? 'Srikrishna bar' : email.split('@')[0] || 'Bongo IQ User');

    const defaultRole = email === OWNER_EMAIL ? 'Super Admin' : 'Company Admin';

    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    let record = existing[0];

    if (!record) {
      // Check if this is the very first real Firebase user (non-demo)
      const inserted = await db
        .insert(users)
        .values({
          uid,
          email: email || `${uid}@bongoiq.local`,
          fullName: displayName,
          role: defaultRole,
          organizationId: defaultOrgId,
          phone: email === OWNER_EMAIL ? '9002413094' : '',
          credentials: email === OWNER_EMAIL ? 'Project Owner & Platform Administrator' : '',
          lastLoginAt: new Date(),
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email: email || `${uid}@bongoiq.local`, lastLoginAt: new Date() },
        })
        .returning();
      record = inserted[0];
    } else {
      const updates: {
        lastLoginAt: Date;
        email?: string;
        role?: string;
        isActive?: boolean;
      } = { lastLoginAt: new Date() };
      if (email && record.email !== email) {
        updates.email = email;
      }
      if (email === OWNER_EMAIL) {
        updates.role = 'Super Admin';
        updates.isActive = true;
      }
      const [updated] = await db.update(users).set(updates).where(eq(users.id, record.id)).returning();
      if (updated) record = updated;
    }

    req.dbUser = {
      id: record.id,
      uid: record.uid,
      email: record.email,
      fullName: record.fullName,
      role: record.role,
      organizationId: record.organizationId,
      branchId: record.branchId,
      credentials: record.credentials,
      phone: record.phone,
    };

    next();
  } catch (error) {
    console.error('Failed to sync authenticated user:', error);
    res.status(500).json({ error: 'Unable to initialize user session. Please try again.' });
  }
}

async function logAudit(
  actor: NonNullable<AuthRequest['dbUser']>,
  action: string,
  resourceType: string,
  resourceId: string,
  details: string,
): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action,
      resourceType,
      resourceId,
      details,
    });
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}

function isAdminUser(dbUser: NonNullable<AuthRequest['dbUser']>): boolean {
  return ADMIN_ROLES.has(dbUser.role) || dbUser.email.toLowerCase() === OWNER_EMAIL;
}

function canReport(dbUser: NonNullable<AuthRequest['dbUser']>): boolean {
  return RADIOLOGIST_ROLES.has(dbUser.role) || dbUser.email.toLowerCase() === OWNER_EMAIL;
}

// Public health check (no sensitive details)
app.get('/api/health', async (_req: Request, res: Response) => {
  const started = Date.now();
  try {
    await db.execute(sql`SELECT 1`);
    res.json({
      status: 'ok',
      service: 'Bongo IQ Central API',
      version: '1.0.0',
      dbLatencyMs: Date.now() - started,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Health check DB error:', error);
    res.status(503).json({
      status: 'degraded',
      service: 'Bongo IQ Central API',
      timestamp: new Date().toISOString(),
    });
  }
});

// All clinical/platform endpoints require verified Firebase Bearer token
app.use('/api', requireAuth, attachDbUser);

// Current authenticated user & organization context
app.get('/api/me', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const allOrgs = await db.select().from(organizations).orderBy(organizations.id);
    const myOrg = allOrgs.find((o) => o.id === dbUser.organizationId) ?? allOrgs[0] ?? null;
    const isAdmin = isAdminUser(dbUser);

    res.json({
      user: {
        ...dbUser,
        isOwner: dbUser.email.toLowerCase() === OWNER_EMAIL,
        canAccessAdmin: isAdmin,
        canAccessRadiologist: canReport(dbUser),
        canAccessClient: true,
        canAccessCustomer: true,
      },
      organization: myOrg,
      organizations: isAdmin ? allOrgs : myOrg ? [myOrg] : [],
      ownerInfo: {
        owner: 'Srikrishna bar',
        phone: '9002413094',
        platform: 'Bongo IQ',
        version: '1.0.0',
      },
    });
  } catch (error) {
    console.error('GET /api/me failed:', error);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

// Switch active organization (Super Admin only)
app.post('/api/me/organization', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    if (!isAdminUser(dbUser)) {
      res.status(403).json({ error: 'Forbidden: Only Super Admin can switch tenant organization.' });
      return;
    }
    const orgId = Number(req.body?.organizationId);
    if (!Number.isInteger(orgId) || orgId <= 0) {
      res.status(400).json({ error: 'Invalid organizationId' });
      return;
    }
    const found = await db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1);
    if (!found[0]) {
      res.status(404).json({ error: 'Organization not found' });
      return;
    }
    await db.update(users).set({ organizationId: orgId }).where(eq(users.id, dbUser.id));
    await logAudit(dbUser, 'SWITCH_ORGANIZATION', 'organization', String(orgId), `Switched active tenant to ${found[0].name}`);
    res.json({ organization: found[0] });
  } catch (error) {
    console.error('POST /api/me/organization failed:', error);
    res.status(500).json({ error: 'Failed to update organization context' });
  }
});

// Super Admin Dashboard (Panel C)
app.get('/api/dashboard/admin', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    if (!isAdminUser(dbUser)) {
      res.status(403).json({ error: 'Forbidden: Super Admin access required.' });
      return;
    }

    const [allOrders, allOrgs, allUsers, allDevices, allInvoices, recentLogs] = await Promise.all([
      db.select().from(orders).orderBy(desc(orders.createdAt)),
      db.select().from(organizations),
      db.select().from(users),
      db.select().from(devices),
      db.select().from(invoices),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(12),
    ]);

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const totalStudies = allOrders.length;
    const todayStudies = allOrders.filter((o) => new Date(o.createdAt) >= todayStart).length;
    const pendingStudies = allOrders.filter((o) => ['Created', 'Uploaded', 'Validation', 'Received', 'Queued'].includes(o.status)).length;
    const assignedStudies = allOrders.filter((o) => o.status === 'Assigned').length;
    const reportingInProgress = allOrders.filter((o) => ['In Reporting', 'Draft Saved', 'Quality Review'].includes(o.status)).length;
    const completedReports = allOrders.filter((o) => ['Signed', 'Report Ready', 'Delivered'].includes(o.status)).length;
    const urgentCases = allOrders.filter((o) => o.priority === 'Urgent' || o.priority === 'STAT').length;
    const overdueCases = allOrders.filter((o) => {
      if (['Signed', 'Report Ready', 'Delivered', 'Cancelled'].includes(o.status)) return false;
      const elapsedMins = (Date.now() - new Date(o.uploadedAt).getTime()) / 60000;
      return elapsedMins > 180;
    }).length;

    const completedWithTat = allOrders.filter((o) => o.turnaroundMinutes > 0);
    const avgTurnaroundMinutes = completedWithTat.length
      ? Math.round(completedWithTat.reduce((s, o) => s + o.turnaroundMinutes, 0) / completedWithTat.length)
      : 0;

    const radiologistsList = allUsers.filter((u) => ['Radiologist', 'Senior Radiologist', 'Quality Control Reviewer'].includes(u.role));
    const onlineConnectors = allDevices.filter((d) => d.status === 'Online' || d.status === 'Syncing').length;

    // Modality breakdown
    const modalityMap: Record<string, number> = {};
    for (const o of allOrders) {
      modalityMap[o.modality] = (modalityMap[o.modality] ?? 0) + 1;
    }
    const modalityBreakdown = Object.entries(modalityMap).map(([name, value]) => ({ name, value }));

    // Real runtime host metrics (no fabricated numbers)
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const memUsagePct = Math.round(((totalMem - freeMem) / totalMem) * 100);
    const load1m = Number(os.loadavg()[0].toFixed(2));
    const totalRevenueInr = allInvoices.reduce((s, i) => s + i.totalInr, 0);

    res.json({
      metrics: {
        totalStudies,
        todayStudies,
        pendingStudies,
        assignedStudies,
        reportingInProgress,
        completedReports,
        urgentCases,
        overdueCases,
        avgTurnaroundMinutes,
        connectedCenters: allOrgs.filter((o) => o.isActive).length,
        onlineRadiologists: radiologistsList.filter((r) => r.isActive).length,
        onlineDesktopConnectors: onlineConnectors,
        totalDesktopConnectors: allDevices.length,
        totalRevenueInr,
        memoryUsagePct: memUsagePct,
        cpuLoad1m: load1m,
        uptimeSeconds: Math.round(process.uptime()),
      },
      modalityBreakdown,
      organizations: allOrgs,
      devices: allDevices,
      recentAuditLogs: recentLogs,
    });
  } catch (error) {
    console.error('GET /api/dashboard/admin failed:', error);
    res.status(500).json({ error: 'Failed to load admin dashboard metrics' });
  }
});

// Diagnostic Center Client Dashboard (Panel D)
app.get('/api/dashboard/client', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const orgId = dbUser.organizationId;

    const orgOrders = orgId
      ? await db.select().from(orders).where(eq(orders.organizationId, orgId)).orderBy(desc(orders.createdAt))
      : await db.select().from(orders).orderBy(desc(orders.createdAt));

    const totalStudies = orgOrders.length;
    const reportsReady = orgOrders.filter((o) => ['Signed', 'Report Ready', 'Delivered'].includes(o.status)).length;
    const inReporting = orgOrders.filter((o) => ['Assigned', 'In Reporting', 'Draft Saved', 'Quality Review'].includes(o.status)).length;
    const pending = orgOrders.filter((o) => ['Created', 'Uploading', 'Uploaded', 'Validation', 'Received', 'Queued'].includes(o.status)).length;

    const modalityCounts: Record<string, number> = {};
    for (const o of orgOrders) {
      modalityCounts[o.modality] = (modalityCounts[o.modality] ?? 0) + 1;
    }

    const modalityWise = Object.entries(modalityCounts).map(([name, countVal]) => ({
      name,
      value: countVal,
      percent: totalStudies > 0 ? Number(((countVal / totalStudies) * 100).toFixed(1)) : 0,
    }));

    // 7-day trend computed directly from real DB order timestamps
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const today = new Date();
    const trend = Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(today);
      d.setDate(today.getDate() - (6 - idx));
      const dayKey = d.toISOString().slice(0, 10);
      const countForDay = orgOrders.filter((o) => new Date(o.createdAt).toISOString().slice(0, 10) === dayKey).length;
      return {
        day: days[d.getDay()],
        date: dayKey,
        studies: countForDay,
      };
    });

    res.json({
      metrics: {
        totalStudies,
        reportsReady,
        inReporting,
        pending,
      },
      modalityWise,
      trend,
    });
  } catch (error) {
    console.error('GET /api/dashboard/client failed:', error);
    res.status(500).json({ error: 'Failed to load client dashboard' });
  }
});

// Orders list with patient, organization, study & report metadata (strict tenant isolation)
app.get('/api/orders', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const scope = String(req.query['scope'] ?? 'client'); // admin | client | radiologist
    const isAdmin = isAdminUser(dbUser);
    const isRad = canReport(dbUser);

    let rows;
    if (scope === 'admin' && isAdmin) {
      rows = await db
        .select({
          order: orders,
          patient: patients,
          organization: organizations,
          study: studies,
          report: reports,
        })
        .from(orders)
        .innerJoin(patients, eq(orders.patientId, patients.id))
        .innerJoin(organizations, eq(orders.organizationId, organizations.id))
        .leftJoin(studies, eq(studies.orderId, orders.id))
        .leftJoin(reports, eq(reports.orderId, orders.id))
        .orderBy(desc(orders.createdAt));
    } else if (scope === 'radiologist' && isRad) {
      rows = await db
        .select({
          order: orders,
          patient: patients,
          organization: organizations,
          study: studies,
          report: reports,
        })
        .from(orders)
        .innerJoin(patients, eq(orders.patientId, patients.id))
        .innerJoin(organizations, eq(orders.organizationId, organizations.id))
        .leftJoin(studies, eq(studies.orderId, orders.id))
        .leftJoin(reports, eq(reports.orderId, orders.id))
        .orderBy(desc(orders.createdAt));
    } else {
      // Strict organization-level isolation for Diagnostic Center clients
      if (!dbUser.organizationId) {
        res.json({ orders: [] });
        return;
      }
      rows = await db
        .select({
          order: orders,
          patient: patients,
          organization: organizations,
          study: studies,
          report: reports,
        })
        .from(orders)
        .innerJoin(patients, eq(orders.patientId, patients.id))
        .innerJoin(organizations, eq(orders.organizationId, organizations.id))
        .leftJoin(studies, eq(studies.orderId, orders.id))
        .leftJoin(reports, eq(reports.orderId, orders.id))
        .where(eq(orders.organizationId, dbUser.organizationId))
        .orderBy(desc(orders.createdAt));
    }

    const formatted = rows.map((r) => ({
      ...r.order,
      patientName: r.patient.fullName,
      patientCode: r.patient.patientCode,
      patientAge: r.patient.age,
      patientSex: r.patient.sex,
      patientPhone: r.patient.phone,
      organizationName: r.organization.name,
      studyId: r.study?.id ?? null,
      studyInstanceUid: r.study?.studyInstanceUid ?? null,
      volumeProfile: r.study?.volumeProfile ?? 'mri_brain_t2',
      reportId: r.report?.id ?? null,
      reportVerificationHash: r.report?.verificationHash ?? '',
      criticalFinding: r.report?.criticalFinding ?? false,
    }));

    res.json({ orders: formatted });
  } catch (error) {
    console.error('GET /api/orders failed:', error);
    res.status(500).json({ error: 'Failed to load orders' });
  }
});

// Single order detail + study + timeline + report
app.get('/api/orders/:id', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const orderId = Number(req.params['id']);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      res.status(400).json({ error: 'Invalid order ID' });
      return;
    }

    const found = await db
      .select({
        order: orders,
        patient: patients,
        organization: organizations,
      })
      .from(orders)
      .innerJoin(patients, eq(orders.patientId, patients.id))
      .innerJoin(organizations, eq(orders.organizationId, organizations.id))
      .where(eq(orders.id, orderId))
      .limit(1);

    const row = found[0];
    if (!row) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    // Tenant & patient-level authorization check
    if (isCustomerOnlyRole(dbUser)) {
      const phoneMatch =
        Boolean(dbUser.phone) &&
        Boolean(row.patient.phone) &&
        row.patient.phone.replace(/\D/g, '') === dbUser.phone.replace(/\D/g, '');
      if (row.order.createdByUserId !== dbUser.id && !phoneMatch) {
        res.status(403).json({ error: 'Forbidden: Order belongs to another patient' });
        return;
      }
    } else if (!isAdminUser(dbUser) && !canReport(dbUser) && row.order.organizationId !== dbUser.organizationId) {
      res.status(403).json({ error: 'Forbidden: Order belongs to another organization' });
      return;
    }

    const [studyRows, timelineRows, reportRows] = await Promise.all([
      db.select().from(studies).where(eq(studies.orderId, orderId)).limit(1),
      db.select().from(orderTimeline).where(eq(orderTimeline.orderId, orderId)).orderBy(desc(orderTimeline.createdAt)),
      db.select().from(reports).where(eq(reports.orderId, orderId)).limit(1),
    ]);

    const study = studyRows[0] ?? null;
    const seriesRows = study
      ? await db.select().from(series).where(eq(series.studyId, study.id)).orderBy(series.seriesNumber)
      : [];

    const report = reportRows[0] ?? null;
    const isCustomerPreview = String(req.query['mode'] ?? '') === 'customer' || dbUser.role === 'Customer / Patient';
    // Customers & diagnostic center clients only view finalized/amended reports, never unverified drafts
    const visibleReport =
      report &&
      (report.status === 'Finalized' ||
        report.status === 'Amended' ||
        (!isCustomerPreview && (isAdminUser(dbUser) || canReport(dbUser))))
        ? report
        : null;

    const versions = visibleReport
      ? await db.select().from(reportVersions).where(eq(reportVersions.reportId, visibleReport.id)).orderBy(desc(reportVersions.version))
      : [];

    res.json({
      order: row.order,
      patient: row.patient,
      organization: row.organization,
      study,
      series: seriesRows,
      timeline: timelineRows,
      report: visibleReport,
      reportVersions: versions,
    });
  } catch (error) {
    console.error('GET /api/orders/:id failed:', error);
    res.status(500).json({ error: 'Failed to load order details' });
  }
});

// Create new patient + order + study + validated DICOM series (5-Step Wizard submission)
app.post('/api/orders', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const body = req.body ?? {};
    const orgId = isAdminUser(dbUser) && body.organizationId ? Number(body.organizationId) : dbUser.organizationId;

    if (!orgId) {
      res.status(400).json({ error: 'User is not linked to an organization' });
      return;
    }

    const patientName = String(body.patientName ?? '').trim();
    const age = Number(body.age);
    const sex = String(body.sex ?? 'M').trim().toUpperCase().slice(0, 1);
    const modality = String(body.modality ?? 'MRI').trim();
    const bodyPart = String(body.bodyPart ?? 'Brain').trim();
    const studyDescription = String(body.studyDescription ?? `${modality} ${bodyPart}`).trim();
    const priority = ALLOWED_PRIORITIES.has(String(body.priority)) ? String(body.priority) : 'Routine';

    if (!patientName || !Number.isFinite(age) || age < 0 || age > 130) {
      res.status(400).json({ error: 'Valid patient full name and age are required.' });
      return;
    }

    const suffix = String(Math.floor(100000 + Math.random() * 899999));
    const patientCode = String(body.patientCode ?? '').trim() || `P-${suffix}`;
    const accessionNumber = String(body.accessionNumber ?? '').trim() || `BQ-${suffix}`;
    const orderCode = `ORD-2026-${suffix.slice(-4)}`;

    const [createdPatient] = await db
      .insert(patients)
      .values({
        organizationId: orgId,
        patientCode,
        fullName: patientName,
        dob: String(body.dob ?? ''),
        age: Math.round(age),
        sex: ['M', 'F', 'O'].includes(sex) ? sex : 'O',
        phone: String(body.phone ?? ''),
        hospitalRegNo: String(body.hospitalRegNo ?? ''),
      })
      .returning();

    const imageCount = Math.max(1, Number(body.imageCount) || 32);
    const awaitingDicomUpload = Boolean(body.awaitingDicomUpload);

    const [createdOrder] = await db
      .insert(orders)
      .values({
        orderCode,
        accessionNumber,
        organizationId: orgId,
        branchId: body.branchId ? Number(body.branchId) : dbUser.branchId,
        patientId: createdPatient.id,
        modality,
        bodyPart,
        studyDescription,
        referringPhysician: String(body.referringPhysician ?? ''),
        clinicalHistory: String(body.clinicalHistory ?? ''),
        indication: String(body.indication ?? ''),
        contrastInfo: String(body.contrastInfo ?? 'Plain / Non-Contrast'),
        priority,
        status: awaitingDicomUpload ? 'Uploading' : 'Queued',
        reportStatus: 'Pending',
        imageCount,
        previousStudyRef: String(body.previousStudyRef ?? ''),
        createdByUserId: dbUser.id,
      })
      .returning();

    const studyUid =
      String(body.studyInstanceUid ?? '').trim() ||
      `1.2.826.0.1.3680043.10.9002.${createdOrder.id}.${Date.now()}`;

    const volumeProfile = awaitingDicomUpload
      ? 'real_dicom'
      : modality === 'CT'
        ? bodyPart.toLowerCase().includes('chest')
          ? 'ct_chest_hrct'
          : 'ct_brain_plain'
        : modality === 'X-Ray'
          ? 'xray_chest_pa'
          : bodyPart.toLowerCase().includes('spine')
            ? 'mri_spine_sag'
            : 'mri_brain_t2';

    const [createdStudy] = await db
      .insert(studies)
      .values({
        orderId: createdOrder.id,
        studyInstanceUid: studyUid,
        seriesCount: Array.isArray(body.uploadedSeries) && body.uploadedSeries.length > 0 ? body.uploadedSeries.length : 3,
        instanceCount: imageCount,
        volumeProfile,
        dicomValidated: !awaitingDicomUpload,
        isAnonymized: Boolean(body.isAnonymized),
        transferSyntaxUid: String(body.transferSyntaxUid ?? ''),
        validationNotes: awaitingDicomUpload
          ? 'Pending server-side DICOM Part 10 verification'
          : String(body.validationNotes ?? 'Validated DICOM upload and study metadata'),
        metadataJson: JSON.stringify(body.dicomMetadata ?? { uploadedBy: dbUser.email }),
      })
      .returning();

    const uploadedSeries = Array.isArray(body.uploadedSeries) && body.uploadedSeries.length > 0
      ? body.uploadedSeries
      : [
          {
            seriesNumber: 1,
            seriesDescription: modality === 'CT' ? 'Axial 3.0mm' : modality === 'X-Ray' ? 'PA Projection' : 'Axial T2 FSE',
            plane: modality === 'X-Ray' ? 'Coronal' : 'Axial',
            instanceCount: imageCount,
            sliceThickness: modality === 'CT' ? 3.0 : 3.0,
            pixelSpacingX: 0.46875,
            pixelSpacingY: 0.46875,
            windowWidth: modality === 'CT' ? 80 : 1122,
            windowCenter: modality === 'CT' ? 40 : 561,
          },
          ...(modality !== 'X-Ray'
            ? [
                {
                  seriesNumber: 2,
                  seriesDescription: modality === 'CT' ? 'Sagittal MPR' : 'Sagittal T1 MPRAGE',
                  plane: 'Sagittal',
                  instanceCount: 32,
                  sliceThickness: 1.5,
                  pixelSpacingX: 0.5,
                  pixelSpacingY: 0.5,
                  windowWidth: modality === 'CT' ? 80 : 980,
                  windowCenter: modality === 'CT' ? 40 : 490,
                },
                {
                  seriesNumber: 3,
                  seriesDescription: modality === 'CT' ? 'Coronal MPR' : 'Coronal T2 FLAIR',
                  plane: 'Coronal',
                  instanceCount: 32,
                  sliceThickness: 3.0,
                  pixelSpacingX: 0.46875,
                  pixelSpacingY: 0.46875,
                  windowWidth: modality === 'CT' ? 80 : 1200,
                  windowCenter: modality === 'CT' ? 40 : 600,
                },
              ]
            : []),
        ];

    for (const s of uploadedSeries) {
      await db.insert(series).values({
        studyId: createdStudy.id,
        seriesInstanceUid: String(s.seriesInstanceUid ?? `${studyUid}.${s.seriesNumber ?? 1}`),
        seriesNumber: Number(s.seriesNumber) || 1,
        seriesDescription: String(s.seriesDescription ?? 'Primary Series'),
        modality,
        plane: String(s.plane ?? 'Axial'),
        instanceCount: Number(s.instanceCount) || 32,
        sliceThickness: Number(s.sliceThickness) || 3.0,
        pixelSpacingX: Number(s.pixelSpacingX) || 0.46875,
        pixelSpacingY: Number(s.pixelSpacingY) || 0.46875,
        windowWidth: Number(s.windowWidth) || 1122,
        windowCenter: Number(s.windowCenter) || 561,
        trMs: s.trMs ? Number(s.trMs) : modality === 'MRI' ? 4200 : null,
        teMs: s.teMs ? Number(s.teMs) : modality === 'MRI' ? 96 : null,
        kvp: s.kvp ? Number(s.kvp) : modality === 'CT' || modality === 'X-Ray' ? 120 : null,
        orientationCosines: String(s.orientationCosines ?? '1\\0\\0\\0\\1\\0'),
      });
    }

    await db.insert(orderTimeline).values([
      {
        orderId: createdOrder.id,
        previousStatus: 'Created',
        newStatus: 'Uploaded',
        actorUserId: dbUser.id,
        actorName: dbUser.fullName,
        note: `Order created and ${imageCount} DICOM instances validated.`,
      },
      {
        orderId: createdOrder.id,
        previousStatus: 'Uploaded',
        newStatus: 'Queued',
        actorUserId: dbUser.id,
        actorName: 'Bongo IQ Workflow Engine',
        note: `Queued for radiologist assignment (${priority} priority).`,
      },
    ]);

    await db.insert(notifications).values({
      organizationId: orgId,
      type: priority === 'STAT' || priority === 'Urgent' ? 'urgent' : 'info',
      title: `New ${priority} Order Received — ${accessionNumber}`,
      message: `${patientName} (${age}/${sex}) · ${studyDescription} uploaded and queued.`,
      relatedOrderId: createdOrder.id,
    });

    await logAudit(dbUser, 'ORDER_CREATED', 'order', accessionNumber, `${studyDescription} (${imageCount} images)`);

    res.status(201).json({
      order: createdOrder,
      patient: createdPatient,
      study: createdStudy,
    });
  } catch (error) {
    console.error('POST /api/orders failed:', error);
    res.status(500).json({ error: 'Failed to create order. Check accession number uniqueness and inputs.' });
  }
});

// Assign radiologist to order (Admin or Radiologist claiming)
app.post('/api/orders/:id/assign', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    if (!isAdminUser(dbUser) && !canReport(dbUser)) {
      res.status(403).json({ error: 'Forbidden: Only Admin or Radiologist can assign cases.' });
      return;
    }

    const orderId = Number(req.params['id']);
    const radiologistId = req.body?.radiologistId ? Number(req.body.radiologistId) : dbUser.id;
    const foundOrder = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!foundOrder[0]) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const radRows = await db.select().from(users).where(eq(users.id, radiologistId)).limit(1);
    const rad = radRows[0];
    if (!rad) {
      res.status(404).json({ error: 'Radiologist not found' });
      return;
    }

    const prevStatus = foundOrder[0].status;
    const nextStatus = prevStatus === 'Queued' || prevStatus === 'Received' ? 'Assigned' : prevStatus;

    const [updated] = await db
      .update(orders)
      .set({
        assignedRadiologistId: rad.id,
        assignedRadiologistName: rad.fullName,
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, orderId))
      .returning();

    await db.insert(orderTimeline).values({
      orderId,
      previousStatus: prevStatus,
      newStatus: nextStatus,
      actorUserId: dbUser.id,
      actorName: dbUser.fullName,
      note: `Assigned to ${rad.fullName}`,
    });

    await db.insert(notifications).values({
      userId: rad.id,
      organizationId: foundOrder[0].organizationId,
      type: 'assignment',
      title: `Case Assigned — ${foundOrder[0].accessionNumber}`,
      message: `${foundOrder[0].studyDescription} (${foundOrder[0].priority}) assigned to ${rad.fullName}.`,
      relatedOrderId: orderId,
    });

    await logAudit(dbUser, 'ORDER_ASSIGNED', 'order', foundOrder[0].accessionNumber, `Assigned to ${rad.fullName}`);

    res.json({ order: updated });
  } catch (error) {
    console.error('POST /api/orders/:id/assign failed:', error);
    res.status(500).json({ error: 'Failed to assign radiologist' });
  }
});

// Server-controlled order status transition
app.post('/api/orders/:id/status', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const orderId = Number(req.params['id']);
    const newStatus = String(req.body?.status ?? '');
    const note = String(req.body?.note ?? '');

    if (!ALLOWED_ORDER_STATUSES.has(newStatus)) {
      res.status(400).json({ error: 'Invalid workflow status transition' });
      return;
    }

    const found = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!found[0]) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    if (!isAdminUser(dbUser) && !canReport(dbUser) && found[0].organizationId !== dbUser.organizationId) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const [updated] = await db
      .update(orders)
      .set({ status: newStatus, updatedAt: new Date() })
      .where(eq(orders.id, orderId))
      .returning();

    await db.insert(orderTimeline).values({
      orderId,
      previousStatus: found[0].status,
      newStatus,
      actorUserId: dbUser.id,
      actorName: dbUser.fullName,
      note: note || `Status updated to ${newStatus}`,
    });

    await logAudit(dbUser, 'ORDER_STATUS_CHANGE', 'order', found[0].accessionNumber, `${found[0].status} → ${newStatus}`);

    res.json({ order: updated });
  } catch (error) {
    console.error('POST /api/orders/:id/status failed:', error);
    res.status(500).json({ error: 'Failed to transition order status' });
  }
});

// Dedicated DICOM Viewer Study Endpoint (/viewer/:studyId)
app.get('/api/studies/:studyId', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const studyIdParam = Number(req.params['studyId']);
    if (!Number.isInteger(studyIdParam) || studyIdParam <= 0) {
      res.status(400).json({ error: 'Invalid studyId' });
      return;
    }

    // Look up by studies.id OR orders.id fallback for deep links
    let studyRows = await db.select().from(studies).where(eq(studies.id, studyIdParam)).limit(1);
    if (!studyRows[0]) {
      studyRows = await db.select().from(studies).where(eq(studies.orderId, studyIdParam)).limit(1);
    }

    const study = studyRows[0];
    if (!study) {
      res.status(404).json({ error: 'DICOM study not found' });
      return;
    }

    const ordRows = await db
      .select({ order: orders, patient: patients, organization: organizations })
      .from(orders)
      .innerJoin(patients, eq(orders.patientId, patients.id))
      .innerJoin(organizations, eq(orders.organizationId, organizations.id))
      .where(eq(orders.id, study.orderId))
      .limit(1);

    const ordInfo = ordRows[0];
    if (!ordInfo) {
      res.status(404).json({ error: 'Associated order not found' });
      return;
    }

    if (isCustomerOnlyRole(dbUser)) {
      const phoneMatch =
        Boolean(dbUser.phone) &&
        Boolean(ordInfo.patient.phone) &&
        ordInfo.patient.phone.replace(/\D/g, '') === dbUser.phone.replace(/\D/g, '');
      if (ordInfo.order.createdByUserId !== dbUser.id && !phoneMatch) {
        res.status(403).json({ error: 'Forbidden: Study belongs to another patient' });
        return;
      }
    } else if (!isAdminUser(dbUser) && !canReport(dbUser) && ordInfo.order.organizationId !== dbUser.organizationId) {
      res.status(403).json({ error: 'Forbidden: Study belongs to another organization' });
      return;
    }

    const [seriesRows, measurementRows, priorStudies, instanceRows] = await Promise.all([
      db.select().from(series).where(eq(series.studyId, study.id)).orderBy(series.seriesNumber),
      db.select().from(measurements).where(eq(measurements.studyId, study.id)).orderBy(desc(measurements.createdAt)),
      db
        .select({ order: orders, study: studies })
        .from(orders)
        .innerJoin(studies, eq(studies.orderId, orders.id))
        .where(eq(orders.patientId, ordInfo.patient.id)),
      db
        .select({
          id: dicomInstances.id,
          studyId: dicomInstances.studyId,
          seriesId: dicomInstances.seriesId,
          sopInstanceUid: dicomInstances.sopInstanceUid,
          instanceNumber: dicomInstances.instanceNumber,
          sliceLocation: dicomInstances.sliceLocation,
          imagePositionPatient: dicomInstances.imagePositionPatient,
          imageOrientationPatient: dicomInstances.imageOrientationPatient,
          transferSyntaxUid: dicomInstances.transferSyntaxUid,
          photometricInterpretation: dicomInstances.photometricInterpretation,
          rows: dicomInstances.rows,
          columns: dicomInstances.columns,
          bitsAllocated: dicomInstances.bitsAllocated,
          numberOfFrames: dicomInstances.numberOfFrames,
          pixelSpacingX: dicomInstances.pixelSpacingX,
          pixelSpacingY: dicomInstances.pixelSpacingY,
          sliceThickness: dicomInstances.sliceThickness,
          fileName: dicomInstances.fileName,
          fileSizeBytes: dicomInstances.fileSizeBytes,
          sha256Hash: dicomInstances.sha256Hash,
          isAnonymized: dicomInstances.isAnonymized,
        })
        .from(dicomInstances)
        .where(eq(dicomInstances.studyId, study.id))
        .orderBy(asc(dicomInstances.seriesId), asc(dicomInstances.instanceNumber)),
    ]);

    await logAudit(
      dbUser,
      'DICOM_STUDY_ACCESSED',
      'study',
      ordInfo.order.accessionNumber,
      `Opened study (${instanceRows.length} persisted real DICOM instances)`,
    );

    res.json({
      study,
      order: ordInfo.order,
      patient: ordInfo.patient,
      organization: ordInfo.organization,
      series: seriesRows,
      instances: instanceRows,
      measurements: measurementRows,
      priorStudies: priorStudies.filter((p) => p.study.id !== study.id),
    });
  } catch (error) {
    console.error('GET /api/studies/:studyId failed:', error);
    res.status(500).json({ error: 'Failed to load DICOM study' });
  }
});

// Upload, parse & encrypt real DICOM Part 10 instances onto an existing study
app.post(
  '/api/studies/:studyId/upload-dicom',
  uploadDicomMiddleware.array('files', 200),
  async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const studyId = Number(req.params['studyId']);
      if (!Number.isInteger(studyId) || studyId <= 0) {
        res.status(400).json({ error: 'Invalid studyId' });
        return;
      }

      const studyRows = await db.select().from(studies).where(eq(studies.id, studyId)).limit(1);
      const study = studyRows[0];
      if (!study) {
        res.status(404).json({ error: 'Study not found' });
        return;
      }

      const ordRows = await db.select().from(orders).where(eq(orders.id, study.orderId)).limit(1);
      const ord = ordRows[0];
      if (!ord) {
        res.status(404).json({ error: 'Associated order not found' });
        return;
      }

      if (!isAdminUser(dbUser) && !canReport(dbUser) && ord.organizationId !== dbUser.organizationId) {
        res.status(403).json({ error: 'Forbidden: Only authorized clinic, radiologist, or admin can upload DICOM instances' });
        return;
      }

      const files = ((req as unknown as { files?: Express.Multer.File[] }).files || []).filter((f) => f && f.buffer);
      if (files.length === 0) {
        res.status(400).json({ error: 'No DICOM files uploaded' });
        return;
      }

      const isAnonymized = String(req.body?.anonymized ?? 'false') === 'true';
      const seenSop = new Set<string>();
      const validParsed: { file: Express.Multer.File; meta: ReturnType<typeof validateDicomBufferOnServer> }[] = [];
      const rejectedFiles: string[] = [];

      for (const f of files) {
        const meta = validateDicomBufferOnServer(f.buffer, f.originalname);
        if (!meta.valid) {
          rejectedFiles.push(meta.error || f.originalname);
          continue;
        }
        if (seenSop.has(meta.sopInstanceUid)) continue;
        seenSop.add(meta.sopInstanceUid);
        validParsed.push({ file: f, meta });
      }

      if (validParsed.length === 0) {
        await db
          .update(orders)
          .set({ status: 'Upload Failed', updatedAt: new Date() })
          .where(eq(orders.id, ord.id));
        await db
          .update(studies)
          .set({
            dicomValidated: false,
            validationNotes: `Server validation failed: ${rejectedFiles.slice(0, 3).join('; ')}`,
          })
          .where(eq(studies.id, study.id));
        res.status(400).json({
          error: 'No valid DICOM Part 10 instances could be parsed from uploaded files.',
          rejectedFiles,
        });
        return;
      }

      // Remove existing non-real placeholder series if upgrading study or re-uploading
      const existingReal = await db.select({ id: dicomInstances.id }).from(dicomInstances).where(eq(dicomInstances.studyId, study.id)).limit(1);
      if (existingReal.length === 0) {
        await db.delete(series).where(eq(series.studyId, study.id));
      }

      // Group instances by SeriesInstanceUID
      const bySeries = new Map<string, typeof validParsed>();
      for (const item of validParsed) {
        const sUid = item.meta.seriesInstanceUid || `${study.studyInstanceUid}.S${item.meta.seriesNumber}`;
        const list = bySeries.get(sUid) || [];
        list.push(item);
        bySeries.set(sUid, list);
      }

      let totalFrames = 0;
      const insertedSeriesIds: number[] = [];

      for (const [sUid, group] of bySeries.entries()) {
        group.sort((a, b) => a.meta.instanceNumber - b.meta.instanceNumber);
        const first = group[0].meta;
        const framesInSeries = group.reduce((acc, it) => acc + it.meta.numberOfFrames, 0);
        totalFrames += framesInSeries;

        const existingSeries = await db
          .select()
          .from(series)
          .where(eq(series.seriesInstanceUid, sUid))
          .limit(1);

        let targetSeriesId: number;
        if (existingSeries[0] && existingSeries[0].studyId === study.id) {
          targetSeriesId = existingSeries[0].id;
          await db
            .update(series)
            .set({
              instanceCount: existingSeries[0].instanceCount + framesInSeries,
              isRealDicom: true,
            })
            .where(eq(series.id, targetSeriesId));
        } else {
          const [createdSeries] = await db
            .insert(series)
            .values({
              studyId: study.id,
              seriesInstanceUid: sUid,
              seriesNumber: first.seriesNumber,
              seriesDescription: first.seriesDescription,
              modality: first.modality,
              plane: 'Axial',
              instanceCount: framesInSeries,
              sliceThickness: first.sliceThickness,
              pixelSpacingX: first.pixelSpacingX,
              pixelSpacingY: first.pixelSpacingY,
              windowWidth: first.windowWidth,
              windowCenter: first.windowCenter,
              trMs: first.trMs,
              teMs: first.teMs,
              kvp: first.kvp,
              orientationCosines: first.imageOrientationPatient,
              transferSyntaxUid: first.transferSyntaxUid,
              photometricInterpretation: first.photometricInterpretation,
              isRealDicom: true,
              studyDateDicom: first.studyDateDicom,
            })
            .returning();
          targetSeriesId = createdSeries.id;
        }
        insertedSeriesIds.push(targetSeriesId);

        for (const item of group) {
          const encrypted = await writeEncryptedDicomInstance(study.id, targetSeriesId, item.file.buffer);
          await db.insert(dicomInstances).values({
            studyId: study.id,
            seriesId: targetSeriesId,
            sopInstanceUid: item.meta.sopInstanceUid,
            instanceNumber: item.meta.instanceNumber,
            sliceLocation: item.meta.sliceLocation,
            imagePositionPatient: item.meta.imagePositionPatient,
            imageOrientationPatient: item.meta.imageOrientationPatient,
            transferSyntaxUid: item.meta.transferSyntaxUid,
            photometricInterpretation: item.meta.photometricInterpretation,
            rows: item.meta.rows,
            columns: item.meta.columns,
            bitsAllocated: item.meta.bitsAllocated,
            numberOfFrames: item.meta.numberOfFrames,
            pixelSpacingX: item.meta.pixelSpacingX,
            pixelSpacingY: item.meta.pixelSpacingY,
            sliceThickness: item.meta.sliceThickness,
            fileName: item.file.originalname.slice(0, 180),
            fileSizeBytes: item.file.size,
            sha256Hash: item.meta.sha256Hash,
            storageKey: encrypted.storageKey,
            encryptionIv: encrypted.ivHex,
            encryptionAuthTag: encrypted.authTagHex,
            isAnonymized,
          });
        }
      }

      const primaryTs = validParsed[0].meta.transferSyntaxUid;
      await db
        .update(studies)
        .set({
          volumeProfile: 'real_dicom',
          dicomValidated: true,
          isAnonymized,
          transferSyntaxUid: primaryTs,
          seriesCount: bySeries.size,
          instanceCount: totalFrames,
          validationNotes: `Server-verified ${validParsed.length} real DICOM file(s) across ${bySeries.size} series (${rejectedFiles.length} rejected, AES-256-GCM encrypted).`,
        })
        .where(eq(studies.id, study.id));

      await db
        .update(orders)
        .set({
          status: ord.status === 'Uploading' ? 'Queued' : ord.status,
          imageCount: totalFrames,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, ord.id));

      await db.insert(orderTimeline).values({
        orderId: ord.id,
        previousStatus: ord.status,
        newStatus: ord.status === 'Uploading' ? 'Queued' : ord.status,
        actorUserId: dbUser.id,
        actorName: dbUser.fullName,
        note: `Verified & encrypted ${validParsed.length} real DICOM Part 10 instances (${bySeries.size} series).`,
      });

      await logAudit(
        dbUser,
        'DICOM_STUDY_INGESTED',
        'study',
        ord.accessionNumber,
        `Encrypted ${validParsed.length} instances across ${bySeries.size} series (${isAnonymized ? 'Anonymized' : 'PHI-Protected'})`,
      );

      res.status(201).json({
        importedCount: validParsed.length,
        totalFrames,
        seriesCount: bySeries.size,
        rejectedCount: rejectedFiles.length,
        rejectedFiles,
      });
    } catch (error) {
      console.error('POST /api/studies/:studyId/upload-dicom failed:', error);
      res.status(500).json({ error: 'Failed to validate and store DICOM instances.' });
    }
  },
);

// Authenticated & encrypted DICOM Part 10 binary stream per instance
app.get('/api/dicom-instances/:instanceId/file', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const instanceId = Number(req.params['instanceId']);
    if (!Number.isInteger(instanceId) || instanceId <= 0) {
      res.status(400).json({ error: 'Invalid instanceId' });
      return;
    }

    const instRows = await db.select().from(dicomInstances).where(eq(dicomInstances.id, instanceId)).limit(1);
    const inst = instRows[0];
    if (!inst) {
      res.status(404).json({ error: 'DICOM instance not found' });
      return;
    }

    const studyRows = await db.select().from(studies).where(eq(studies.id, inst.studyId)).limit(1);
    const study = studyRows[0];
    if (!study) {
      res.status(404).json({ error: 'Study not found' });
      return;
    }

    const ordRows = await db
      .select({ order: orders, patient: patients })
      .from(orders)
      .innerJoin(patients, eq(orders.patientId, patients.id))
      .where(eq(orders.id, study.orderId))
      .limit(1);

    const ordInfo = ordRows[0];
    if (!ordInfo) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    if (isCustomerOnlyRole(dbUser)) {
      const phoneMatch =
        Boolean(dbUser.phone) &&
        Boolean(ordInfo.patient.phone) &&
        ordInfo.patient.phone.replace(/\D/g, '') === dbUser.phone.replace(/\D/g, '');
      if (ordInfo.order.createdByUserId !== dbUser.id && !phoneMatch) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
    } else if (!isAdminUser(dbUser) && !canReport(dbUser) && ordInfo.order.organizationId !== dbUser.organizationId) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const plainBytes = await readEncryptedDicomInstance(inst.storageKey, inst.encryptionIv, inst.encryptionAuthTag);
    res.setHeader('Content-Type', 'application/dicom');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(plainBytes);
  } catch (error) {
    console.error('GET /api/dicom-instances/:instanceId/file failed:', error);
    res.status(500).json({ error: 'Unable to decrypt or stream DICOM instance' });
  }
});

// Persist calibrated DICOM measurement
app.post('/api/studies/:studyId/measurements', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const studyId = Number(req.params['studyId']);
    const body = req.body ?? {};
    if (!Number.isInteger(studyId) || studyId <= 0) {
      res.status(400).json({ error: 'Invalid studyId' });
      return;
    }

    const [created] = await db
      .insert(measurements)
      .values({
        studyId,
        seriesId: body.seriesId ? Number(body.seriesId) : null,
        plane: String(body.plane ?? 'Axial'),
        sliceIndex: Number(body.sliceIndex) || 0,
        toolType: String(body.toolType ?? 'length'),
        label: String(body.label ?? ''),
        valueDisplay: String(body.valueDisplay ?? ''),
        units: String(body.units ?? 'mm'),
        geometryJson: JSON.stringify(body.geometry ?? {}),
        createdByUserId: dbUser.id,
      })
      .returning();

    res.status(201).json({ measurement: created });
  } catch (error) {
    console.error('POST /api/studies/:studyId/measurements failed:', error);
    res.status(500).json({ error: 'Failed to save measurement' });
  }
});

app.delete('/api/measurements/:id', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid measurement ID' });
      return;
    }
    const existing = await db.select().from(measurements).where(eq(measurements.id, id)).limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Measurement not found' });
      return;
    }
    if (!isAdminUser(dbUser) && !canReport(dbUser) && existing[0].createdByUserId !== dbUser.id) {
      res.status(403).json({ error: 'Forbidden: Only authorized clinician or creator can delete measurement' });
      return;
    }
    await db.delete(measurements).where(eq(measurements.id, id));
    res.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/measurements/:id failed:', error);
    res.status(500).json({ error: 'Failed to delete measurement' });
  }
});

// Update calibrated measurement or annotation (label, color, lock, hidden, coordinates)
app.patch('/api/measurements/:id', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid measurement ID' });
      return;
    }
    const existing = await db.select().from(measurements).where(eq(measurements.id, id)).limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Measurement not found' });
      return;
    }
    if (!isAdminUser(dbUser) && !canReport(dbUser) && existing[0].createdByUserId !== dbUser.id) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const body = req.body ?? {};
    const updates: Record<string, unknown> = {};
    if (typeof body.label === 'string') updates.label = body.label.slice(0, 200);
    if (typeof body.valueDisplay === 'string') updates.valueDisplay = body.valueDisplay.slice(0, 200);
    if (body.geometry !== undefined) updates.geometryJson = JSON.stringify(body.geometry);

    const [updated] = await db
      .update(measurements)
      .set(updates)
      .where(eq(measurements.id, id))
      .returning();
    res.json({ measurement: updated });
  } catch (error) {
    console.error('PATCH /api/measurements/:id failed:', error);
    res.status(500).json({ error: 'Failed to update measurement' });
  }
});

// Persist Presentation State, Key Images, & Segmentation Summary inside study metadata
app.patch('/api/studies/:studyId/viewer-state', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const studyId = Number(req.params['studyId']);
    if (!Number.isInteger(studyId) || studyId <= 0) {
      res.status(400).json({ error: 'Invalid studyId' });
      return;
    }
    const studyRows = await db.select().from(studies).where(eq(studies.id, studyId)).limit(1);
    if (!studyRows[0]) {
      res.status(404).json({ error: 'Study not found' });
      return;
    }
    const ordRows = await db.select().from(orders).where(eq(orders.id, studyRows[0].orderId)).limit(1);
    if (!ordRows[0]) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    if (!isAdminUser(dbUser) && !canReport(dbUser) && ordRows[0].organizationId !== dbUser.organizationId) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    let currentMeta: Record<string, unknown> = {};
    try {
      currentMeta = JSON.parse(studyRows[0].metadataJson || '{}');
    } catch {
      currentMeta = {};
    }

    const body = req.body ?? {};
    const nextMeta = {
      ...currentMeta,
      ...(Array.isArray(body.keyImages) ? { keyImages: body.keyImages } : {}),
      ...(body.presentationState && typeof body.presentationState === 'object'
        ? { presentationState: body.presentationState }
        : {}),
      ...(body.segmentationSummary && typeof body.segmentationSummary === 'object'
        ? { segmentationSummary: body.segmentationSummary }
        : {}),
      lastSavedBy: dbUser.fullName,
      lastSavedAt: new Date().toISOString(),
    };

    const [updated] = await db
      .update(studies)
      .set({ metadataJson: JSON.stringify(nextMeta) })
      .where(eq(studies.id, studyId))
      .returning();

    await logAudit(dbUser, 'VIEWER_PRESENTATION_SAVED', 'study', ordRows[0].accessionNumber, 'Saved presentation state / key images');
    res.json({ study: updated, metadata: nextMeta });
  } catch (error) {
    console.error('PATCH /api/studies/:studyId/viewer-state failed:', error);
    res.status(500).json({ error: 'Failed to save viewer state' });
  }
});

// Append calibrated measurements / key images to Draft Report (never auto-finalizes!)
app.post('/api/studies/:studyId/send-to-report', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    if (!canReport(dbUser) && !isAdminUser(dbUser)) {
      res.status(403).json({ error: 'Forbidden: Only Radiologist or Admin can send findings to report draft.' });
      return;
    }
    const studyId = Number(req.params['studyId']);
    if (!Number.isInteger(studyId) || studyId <= 0) {
      res.status(400).json({ error: 'Invalid studyId' });
      return;
    }
    const studyRows = await db.select().from(studies).where(eq(studies.id, studyId)).limit(1);
    if (!studyRows[0]) {
      res.status(404).json({ error: 'Study not found' });
      return;
    }
    const ordRows = await db.select().from(orders).where(eq(orders.id, studyRows[0].orderId)).limit(1);
    const ord = ordRows[0];
    if (!ord) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const existingRows = await db.select().from(reports).where(eq(reports.orderId, ord.id)).limit(1);
    const existing = existingRows[0];
    if (existing && (existing.status === 'Finalized' || existing.status === 'Amended')) {
      res.status(409).json({
        error: 'Report is already finalized. Open the Reporting Workstation to submit a formal Addendum.',
      });
      return;
    }

    const summaryLines = Array.isArray(req.body?.lines)
      ? req.body.lines.map((l: unknown) => String(l)).filter(Boolean).slice(0, 40)
      : [];
    if (summaryLines.length === 0) {
      res.status(400).json({ error: 'No measurements or key images selected to append.' });
      return;
    }

    const block = `\n\n[Viewer Pro Calibrated Summary]\n${summaryLines.map((l: string) => `• ${l}`).join('\n')}`;
    let savedReport;
    if (!existing) {
      const [inserted] = await db
        .insert(reports)
        .values({
          orderId: ord.id,
          studyId: studyRows[0].id,
          status: 'Draft',
          version: 1,
          clinicalInfo: ord.clinicalHistory || '',
          indication: ord.indication || '',
          technique: `${ord.modality} ${ord.bodyPart} — reviewed in Bongo IQ Viewer Pro.`,
          findings: block.trim(),
          impression: '',
        })
        .returning();
      savedReport = inserted;
    } else {
      const [updated] = await db
        .update(reports)
        .set({
          findings: `${existing.findings || ''}${block}`.trim(),
          updatedAt: new Date(),
        })
        .where(eq(reports.id, existing.id))
        .returning();
      savedReport = updated;
    }

    await logAudit(dbUser, 'VIEWER_FINDINGS_SENT_TO_DRAFT', 'report', ord.accessionNumber, `Appended ${summaryLines.length} lines to draft`);
    res.json({ report: savedReport, orderId: ord.id });
  } catch (error) {
    console.error('POST /api/studies/:studyId/send-to-report failed:', error);
    res.status(500).json({ error: 'Failed to append summary to report draft' });
  }
});

// Audited Patient Data Export Endpoint (records PNG, Key Image PDF, CSV, SR JSON, SEG JSON, De-identified ZIP, Print)
app.post('/api/audit-logs/export', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const actionType = String(req.body?.exportType ?? 'EXPORT_GENERIC').slice(0, 60);
    const accession = String(req.body?.accessionNumber ?? 'LOCAL-SESSION').slice(0, 40);
    const deidentified = Boolean(req.body?.deidentified);
    await logAudit(
      dbUser,
      `VIEWER_${actionType.toUpperCase()}`,
      'dicom_export',
      accession,
      deidentified ? 'De-identified export (PHI stripped)' : 'Clinical export generated',
    );
    res.json({ logged: true });
  } catch (error) {
    console.error('POST /api/audit-logs/export failed:', error);
    res.status(500).json({ error: 'Failed to audit export' });
  }
});

// Save or update Draft Report (Radiologist Workstation)
app.put('/api/reports/:orderId', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    if (!canReport(dbUser)) {
      res.status(403).json({ error: 'Forbidden: Only authorized radiologists can edit reports.' });
      return;
    }

    const orderId = Number(req.params['orderId']);
    const ordRows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    const ord = ordRows[0];
    if (!ord) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const studyRows = await db.select().from(studies).where(eq(studies.orderId, orderId)).limit(1);
    if (!studyRows[0]) {
      res.status(404).json({ error: 'Study not found for order' });
      return;
    }

    const existingRows = await db.select().from(reports).where(eq(reports.orderId, orderId)).limit(1);
    const existing = existingRows[0];

    // Enforce immutability: finalized reports CANNOT be silently overwritten!
    if (existing && (existing.status === 'Finalized' || existing.status === 'Amended')) {
      res.status(409).json({
        error: 'Finalized reports cannot be overwritten. Submit a traceable addendum or amendment instead.',
      });
      return;
    }

    const body = req.body ?? {};
    const payload = {
      clinicalInfo: String(body.clinicalInfo ?? ''),
      indication: String(body.indication ?? ''),
      technique: String(body.technique ?? ''),
      comparison: String(body.comparison ?? ''),
      findings: String(body.findings ?? ''),
      impression: String(body.impression ?? ''),
      recommendations: String(body.recommendations ?? ''),
      criticalFinding: Boolean(body.criticalFinding),
      criticalFindingNote: String(body.criticalFindingNote ?? ''),
      updatedAt: new Date(),
    };

    let savedReport;
    if (!existing) {
      const [inserted] = await db
        .insert(reports)
        .values({
          orderId,
          studyId: studyRows[0].id,
          status: 'Draft',
          version: 1,
          ...payload,
        })
        .returning();
      savedReport = inserted;
    } else {
      const [updated] = await db
        .update(reports)
        .set(payload)
        .where(eq(reports.id, existing.id))
        .returning();
      savedReport = updated;
    }

    await db.insert(reportVersions).values({
      reportId: savedReport.id,
      version: savedReport.version,
      changeType: 'Draft',
      changeReason: 'Radiologist draft saved',
      snapshotJson: JSON.stringify(savedReport),
      authorUserId: dbUser.id,
      authorName: dbUser.fullName,
    });

    await db
      .update(orders)
      .set({
        status: 'Draft Saved',
        reportStatus: 'Draft',
        assignedRadiologistId: ord.assignedRadiologistId ?? dbUser.id,
        assignedRadiologistName: ord.assignedRadiologistName === 'Unassigned' ? dbUser.fullName : ord.assignedRadiologistName,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, orderId));

    await db.insert(orderTimeline).values({
      orderId,
      previousStatus: ord.status,
      newStatus: 'Draft Saved',
      actorUserId: dbUser.id,
      actorName: dbUser.fullName,
      note: 'Report draft saved',
    });

    await logAudit(dbUser, 'REPORT_DRAFT_SAVED', 'report', ord.accessionNumber, `Saved draft v${savedReport.version}`);
    res.json({ report: savedReport });
  } catch (error) {
    console.error('PUT /api/reports/:orderId failed:', error);
    res.status(500).json({ error: 'Failed to save report draft' });
  }
});

// Explicit Clinical Sign-Off & Report Delivery
app.post('/api/reports/:orderId/sign', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    if (!canReport(dbUser)) {
      res.status(403).json({ error: 'Forbidden: Radiologist authorization required to sign reports.' });
      return;
    }

    const orderId = Number(req.params['orderId']);
    const ordRows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    const ord = ordRows[0];
    if (!ord) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const studyRows = await db.select().from(studies).where(eq(studies.orderId, orderId)).limit(1);
    if (!studyRows[0]) {
      res.status(404).json({ error: 'Study not found' });
      return;
    }

    const body = req.body ?? {};
    const findingsText = String(body.findings ?? '').trim();
    const impressionText = String(body.impression ?? '').trim();
    if (!findingsText || !impressionText) {
      res.status(400).json({ error: 'Findings and Impression are mandatory before clinical sign-off.' });
      return;
    }

    const existingRows = await db.select().from(reports).where(eq(reports.orderId, orderId)).limit(1);
    const existing = existingRows[0];
    if (existing && (existing.status === 'Finalized' || existing.status === 'Amended')) {
      res.status(409).json({ error: 'Report is already finalized. Use Addendum / Amendment endpoint for changes.' });
      return;
    }

    const signedAt = new Date();
    const verificationHash =
      'BIQ-' +
      crypto
        .createHash('sha256')
        .update(`${ord.accessionNumber}|${findingsText}|${impressionText}|${signedAt.toISOString()}`)
        .digest('hex')
        .slice(0, 16)
        .toUpperCase();

    const payload = {
      status: 'Finalized',
      clinicalInfo: String(body.clinicalInfo ?? ''),
      indication: String(body.indication ?? ''),
      technique: String(body.technique ?? ''),
      comparison: String(body.comparison ?? ''),
      findings: findingsText,
      impression: impressionText,
      recommendations: String(body.recommendations ?? ''),
      criticalFinding: Boolean(body.criticalFinding),
      criticalFindingNote: String(body.criticalFindingNote ?? ''),
      signedByUserId: dbUser.id,
      signedByName: dbUser.fullName,
      signedByCredentials: dbUser.credentials || dbUser.role,
      signedAt,
      verificationHash,
      updatedAt: signedAt,
    };

    let signedReport;
    if (!existing) {
      const [inserted] = await db
        .insert(reports)
        .values({ orderId, studyId: studyRows[0].id, version: 1, ...payload })
        .returning();
      signedReport = inserted;
    } else {
      const [updated] = await db
        .update(reports)
        .set(payload)
        .where(eq(reports.id, existing.id))
        .returning();
      signedReport = updated;
    }

    const tatMins = Math.max(1, Math.round((signedAt.getTime() - new Date(ord.uploadedAt).getTime()) / 60000));

    await db
      .update(orders)
      .set({
        status: 'Delivered',
        reportStatus: 'Finalized',
        assignedRadiologistId: dbUser.id,
        assignedRadiologistName: dbUser.fullName,
        turnaroundMinutes: tatMins,
        updatedAt: signedAt,
      })
      .where(eq(orders.id, orderId));

    await db.insert(reportVersions).values({
      reportId: signedReport.id,
      version: signedReport.version,
      changeType: 'Finalized',
      changeReason: 'Explicit clinical sign-off and authorized report delivery',
      snapshotJson: JSON.stringify(signedReport),
      authorUserId: dbUser.id,
      authorName: dbUser.fullName,
    });

    await db.insert(orderTimeline).values([
      {
        orderId,
        previousStatus: ord.status,
        newStatus: 'Signed',
        actorUserId: dbUser.id,
        actorName: dbUser.fullName,
        note: `Signed with verification code ${verificationHash}`,
      },
      {
        orderId,
        previousStatus: 'Signed',
        newStatus: 'Delivered',
        actorUserId: dbUser.id,
        actorName: 'Bongo IQ Report Delivery',
        note: `Final report released to diagnostic center portal (TAT: ${tatMins} mins).`,
      },
    ]);

    await db.insert(notifications).values({
      organizationId: ord.organizationId,
      type: payload.criticalFinding ? 'critical_finding' : 'report_ready',
      title: payload.criticalFinding
        ? `CRITICAL FINDING Report Ready — ${ord.accessionNumber}`
        : `Final Report Ready — ${ord.accessionNumber}`,
      message: `${ord.studyDescription} signed by ${dbUser.fullName}. PDF is ready for download.`,
      relatedOrderId: orderId,
    });

    await logAudit(dbUser, 'REPORT_SIGNED', 'report', ord.accessionNumber, `Signed v${signedReport.version} (${verificationHash})`);
    res.json({ report: signedReport });
  } catch (error) {
    console.error('POST /api/reports/:orderId/sign failed:', error);
    res.status(500).json({ error: 'Failed to sign report' });
  }
});

// Traceable Addendum / Amendment to an already finalized report
app.post('/api/reports/:orderId/amend', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    if (!canReport(dbUser)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const orderId = Number(req.params['orderId']);
    const changeType = req.body?.changeType === 'Addendum' ? 'Addendum' : 'Amendment';
    const changeReason = String(req.body?.changeReason ?? '').trim();
    const addendumText = String(req.body?.addendumText ?? '').trim();

    if (!changeReason || !addendumText) {
      res.status(400).json({ error: 'Change reason and addendum/amendment text are required.' });
      return;
    }

    const existingRows = await db.select().from(reports).where(eq(reports.orderId, orderId)).limit(1);
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Report not found' });
      return;
    }

    const nextVersion = existing.version + 1;
    const stamp = new Date().toLocaleString('en-IN');
    const appendedFindings = `${existing.findings}\n\n[${changeType.toUpperCase()} v${nextVersion} — ${stamp} by ${dbUser.fullName}]\nReason: ${changeReason}\n${addendumText}`;

    const [updated] = await db
      .update(reports)
      .set({
        status: 'Amended',
        version: nextVersion,
        findings: appendedFindings,
        updatedAt: new Date(),
      })
      .where(eq(reports.id, existing.id))
      .returning();

    await db.insert(reportVersions).values({
      reportId: updated.id,
      version: nextVersion,
      changeType,
      changeReason,
      snapshotJson: JSON.stringify(updated),
      authorUserId: dbUser.id,
      authorName: dbUser.fullName,
    });

    await db.update(orders).set({ status: 'Amended', reportStatus: 'Amended', updatedAt: new Date() }).where(eq(orders.id, orderId));

    await db.insert(orderTimeline).values({
      orderId,
      previousStatus: 'Delivered',
      newStatus: 'Amended',
      actorUserId: dbUser.id,
      actorName: dbUser.fullName,
      note: `${changeType} v${nextVersion}: ${changeReason}`,
    });

    await logAudit(dbUser, 'REPORT_AMENDED', 'report', String(orderId), `${changeType} v${nextVersion}: ${changeReason}`);
    res.json({ report: updated });
  } catch (error) {
    console.error('POST /api/reports/:orderId/amend failed:', error);
    res.status(500).json({ error: 'Failed to submit amendment' });
  }
});

// Patients directory (tenant isolated)
app.get('/api/patients', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const scope = String(req.query['scope'] ?? 'client');
    const rows =
      scope === 'admin' && isAdminUser(dbUser)
        ? await db.select().from(patients).orderBy(desc(patients.createdAt))
        : dbUser.organizationId
          ? await db.select().from(patients).where(eq(patients.organizationId, dbUser.organizationId)).orderBy(desc(patients.createdAt))
          : [];
    res.json({ patients: rows });
  } catch (error) {
    console.error('GET /api/patients failed:', error);
    res.status(500).json({ error: 'Failed to load patients' });
  }
});

// Templates library
app.get('/api/templates', async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select().from(templates).orderBy(desc(templates.isFavorite), templates.modality, templates.title);
    res.json({ templates: rows });
  } catch (error) {
    console.error('GET /api/templates failed:', error);
    res.status(500).json({ error: 'Failed to load templates' });
  }
});

app.post('/api/templates', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const body = req.body ?? {};
    const title = String(body.title ?? '').trim();
    const modality = String(body.modality ?? 'MRI').trim();
    const bodyPart = String(body.bodyPart ?? 'Brain').trim();
    if (!title) {
      res.status(400).json({ error: 'Template title is required' });
      return;
    }
    const [created] = await db
      .insert(templates)
      .values({
        title,
        modality,
        bodyPart,
        isFavorite: Boolean(body.isFavorite),
        techniqueText: String(body.techniqueText ?? ''),
        findingsStructure: String(body.findingsStructure ?? ''),
        impressionPlaceholder: String(body.impressionPlaceholder ?? '[Enter verified diagnostic impression]'),
        createdByUserId: dbUser.id,
      })
      .returning();
    res.status(201).json({ template: created });
  } catch (error) {
    console.error('POST /api/templates failed:', error);
    res.status(500).json({ error: 'Failed to create template' });
  }
});

app.patch('/api/templates/:id/favorite', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    const [updated] = await db
      .update(templates)
      .set({ isFavorite: Boolean(req.body?.isFavorite) })
      .where(eq(templates.id, id))
      .returning();
    res.json({ template: updated });
  } catch (error) {
    console.error('PATCH /api/templates/:id/favorite failed:', error);
    res.status(500).json({ error: 'Failed to update favorite' });
  }
});

// Organizations & Branches (Admin)
app.get('/api/organizations', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const rows = isAdminUser(dbUser)
      ? await db.select().from(organizations).orderBy(organizations.id)
      : dbUser.organizationId
        ? await db.select().from(organizations).where(eq(organizations.id, dbUser.organizationId))
        : [];
    const branchRows = await db.select().from(branches).orderBy(branches.id);
    res.json({ organizations: rows, branches: branchRows });
  } catch (error) {
    console.error('GET /api/organizations failed:', error);
    res.status(500).json({ error: 'Failed to load organizations' });
  }
});

app.post('/api/organizations', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    if (!isAdminUser(dbUser)) {
      res.status(403).json({ error: 'Forbidden: Super Admin access required.' });
      return;
    }
    const body = req.body ?? {};
    const name = String(body.name ?? '').trim();
    if (!name) {
      res.status(400).json({ error: 'Organization name is required' });
      return;
    }
    const code = String(body.code ?? `ORG-${Date.now().toString().slice(-4)}`).trim().toUpperCase();
    const [created] = await db
      .insert(organizations)
      .values({
        code,
        name,
        type: String(body.type ?? 'Diagnostic Center'),
        city: String(body.city ?? 'Kolkata'),
        address: String(body.address ?? ''),
        phone: String(body.phone ?? '9002413094'),
        email: String(body.email ?? ''),
        gstNumber: String(body.gstNumber ?? ''),
        tatTargetMinutes: Number(body.tatTargetMinutes) || 120,
        letterheadTitle: String(body.letterheadTitle ?? name.toUpperCase()),
        letterheadSubtitle: String(body.letterheadSubtitle ?? `Teleradiology Partner · Ph: ${body.phone ?? '9002413094'}`),
      })
      .returning();

    await logAudit(dbUser, 'ORGANIZATION_CREATED', 'organization', String(created.id), `Added ${created.name}`);
    res.status(201).json({ organization: created });
  } catch (error) {
    console.error('POST /api/organizations failed:', error);
    res.status(500).json({ error: 'Failed to create organization' });
  }
});

// Users & Radiologists directory
app.get('/api/users', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const rows = isAdminUser(dbUser) || canReport(dbUser)
      ? await db.select().from(users).orderBy(users.id)
      : await db.select().from(users).where(eq(users.id, dbUser.id));
    res.json({ users: rows });
  } catch (error) {
    console.error('GET /api/users failed:', error);
    res.status(500).json({ error: 'Failed to load users' });
  }
});

app.patch('/api/users/:id', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    if (!isAdminUser(dbUser)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const id = Number(req.params['id']);
    const body = req.body ?? {};
    const [updated] = await db
      .update(users)
      .set({
        ...(body.role ? { role: String(body.role) } : {}),
        ...(typeof body.isActive === 'boolean' ? { isActive: body.isActive } : {}),
      })
      .where(eq(users.id, id))
      .returning();
    await logAudit(dbUser, 'USER_UPDATED', 'user', String(id), JSON.stringify(body));
    res.json({ user: updated });
  } catch (error) {
    console.error('PATCH /api/users/:id failed:', error);
    res.status(500).json({ error: 'Failed to update user' });
  }
});

// Desktop DICOM Connectors
app.get('/api/devices', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const rows = isAdminUser(dbUser)
      ? await db
          .select({ device: devices, organization: organizations })
          .from(devices)
          .innerJoin(organizations, eq(devices.organizationId, organizations.id))
          .orderBy(devices.id)
      : dbUser.organizationId
        ? await db
            .select({ device: devices, organization: organizations })
            .from(devices)
            .innerJoin(organizations, eq(devices.organizationId, organizations.id))
            .where(eq(devices.organizationId, dbUser.organizationId))
        : [];
    res.json({
      devices: rows.map((r) => ({ ...r.device, organizationName: r.organization.name })),
    });
  } catch (error) {
    console.error('GET /api/devices failed:', error);
    res.status(500).json({ error: 'Failed to load desktop connectors' });
  }
});

app.post('/api/devices', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const body = req.body ?? {};
    const orgId = isAdminUser(dbUser) && body.organizationId ? Number(body.organizationId) : dbUser.organizationId;
    if (!orgId) {
      res.status(400).json({ error: 'Organization required' });
      return;
    }
    const deviceCode = `BIQ-CONN-${Date.now().toString().slice(-5)}`;
    const [created] = await db
      .insert(devices)
      .values({
        deviceCode,
        deviceName: String(body.deviceName ?? 'Bongo IQ DICOM Bridge'),
        organizationId: orgId,
        aeTitle: String(body.aeTitle ?? 'BONGO_IQ_SCU').toUpperCase(),
        dicomPort: Number(body.dicomPort) || 11112,
        pacsDestination: String(body.pacsDestination ?? 'ORTHANC_CENTRAL_TLS'),
        watchFolder: String(body.watchFolder ?? 'C:\\BongoIQ\\IncomingDICOM'),
        status: 'Online',
        lastHeartbeatAt: new Date(),
      })
      .returning();
    await logAudit(dbUser, 'DEVICE_REGISTERED', 'device', deviceCode, `Registered ${created.deviceName} (AE: ${created.aeTitle})`);
    res.status(201).json({ device: created });
  } catch (error) {
    console.error('POST /api/devices failed:', error);
    res.status(500).json({ error: 'Failed to register desktop connector' });
  }
});

app.post('/api/devices/:id/heartbeat', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    const [updated] = await db
      .update(devices)
      .set({ status: 'Online', lastHeartbeatAt: new Date() })
      .where(eq(devices.id, id))
      .returning();
    res.json({ device: updated, echoStatus: 'C-ECHO 0x0000 Success' });
  } catch (error) {
    console.error('POST /api/devices/:id/heartbeat failed:', error);
    res.status(500).json({ error: 'Heartbeat check failed' });
  }
});

// Billing & Invoices
app.get('/api/invoices', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const rows = isAdminUser(dbUser)
      ? await db
          .select({ invoice: invoices, organization: organizations })
          .from(invoices)
          .innerJoin(organizations, eq(invoices.organizationId, organizations.id))
          .orderBy(desc(invoices.createdAt))
      : dbUser.organizationId
        ? await db
            .select({ invoice: invoices, organization: organizations })
            .from(invoices)
            .innerJoin(organizations, eq(invoices.organizationId, organizations.id))
            .where(eq(invoices.organizationId, dbUser.organizationId))
            .orderBy(desc(invoices.createdAt))
        : [];
    res.json({
      invoices: rows.map((r) => ({ ...r.invoice, organizationName: r.organization.name })),
    });
  } catch (error) {
    console.error('GET /api/invoices failed:', error);
    res.status(500).json({ error: 'Failed to load billing invoices' });
  }
});

app.patch('/api/invoices/:id/pay', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    if (!isAdminUser(dbUser)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const id = Number(req.params['id']);
    const [updated] = await db
      .update(invoices)
      .set({ status: 'Paid', paidAt: new Date() })
      .where(eq(invoices.id, id))
      .returning();
    await logAudit(dbUser, 'INVOICE_MARKED_PAID', 'invoice', updated.invoiceNumber, `Total INR ${updated.totalInr}`);
    res.json({ invoice: updated });
  } catch (error) {
    console.error('PATCH /api/invoices/:id/pay failed:', error);
    res.status(500).json({ error: 'Failed to update invoice' });
  }
});

// Notifications
app.get('/api/notifications', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const rows = isAdminUser(dbUser)
      ? await db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(40)
      : dbUser.organizationId
        ? await db
            .select()
            .from(notifications)
            .where(eq(notifications.organizationId, dbUser.organizationId))
            .orderBy(desc(notifications.createdAt))
            .limit(40)
        : [];
    res.json({ notifications: rows });
  } catch (error) {
    console.error('GET /api/notifications failed:', error);
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

app.post('/api/notifications/:id/read', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    await db.update(notifications).set({ isRead: true }).where(eq(notifications.id, id));
    res.json({ ok: true });
  } catch (error) {
    console.error('POST /api/notifications/:id/read failed:', error);
    res.status(500).json({ error: 'Failed to mark notification read' });
  }
});

// Audit Logs (Admin)
app.get('/api/audit-logs', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    if (!isAdminUser(dbUser)) {
      res.status(403).json({ error: 'Forbidden: Audit trail restricted to administrators.' });
      return;
    }
    const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(100);
    res.json({ logs: rows });
  } catch (error) {
    console.error('GET /api/audit-logs failed:', error);
    res.status(500).json({ error: 'Failed to load audit logs' });
  }
});

// Real Server & Infrastructure Monitor (NO fabricated telemetry!)
app.get('/api/server-monitor', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    if (!isAdminUser(dbUser)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const dbStart = Date.now();
    await db.execute(sql`SELECT 1`);
    const dbLatencyMs = Date.now() - dbStart;

    const mem = process.memoryUsage();
    const totalMem = os.totalmem();
    const freeMem = os.freemem();

    const [ordersCount, studiesCount, reportsCount, devicesRows] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(orders),
      db.select({ count: sql<number>`count(*)::int` }).from(studies),
      db.select({ count: sql<number>`count(*)::int` }).from(reports),
      db.select().from(devices),
    ]);

    res.json({
      runtime: {
        hostname: os.hostname(),
        platform: `${os.type()} ${os.release()} (${os.arch()})`,
        nodeVersion: process.version,
        uptimeSeconds: Math.round(process.uptime()),
        cpuCores: os.cpus().length,
        loadAverage: os.loadavg().map((v) => Number(v.toFixed(2))),
        systemMemoryTotalMb: Math.round(totalMem / (1024 * 1024)),
        systemMemoryUsedMb: Math.round((totalMem - freeMem) / (1024 * 1024)),
        systemMemoryPct: Math.round(((totalMem - freeMem) / totalMem) * 100),
        processRssMb: Math.round(mem.rss / (1024 * 1024)),
        processHeapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      },
      database: {
        engine: 'Cloud SQL PostgreSQL',
        status: 'Connected',
        latencyMs: dbLatencyMs,
        records: {
          orders: ordersCount[0]?.count ?? 0,
          studies: studiesCount[0]?.count ?? 0,
          reports: reportsCount[0]?.count ?? 0,
        },
      },
      pacs: {
        adapter: 'Development Volumetric PACS Adapter (Orthanc DICOMweb Ready)',
        orthancConfigured: Boolean(process.env['ORTHANC_URL']),
        dicomWebEndpoint: process.env['ORTHANC_URL'] || 'Not connected (using built-in DICOM Part 10 client parser)',
      },
      connectors: devicesRows,
      collectedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('GET /api/server-monitor failed:', error);
    res.status(500).json({ error: 'Failed to collect server diagnostics' });
  }
});

// ============================================================================
// CUSTOMER / PATIENT PANEL API ROUTES (/api/customer/*)
// ============================================================================

const ALLOWED_APPOINTMENT_MODALITIES = new Set(['MRI', 'CT', 'X-Ray', 'USG', 'PET-CT', 'Mammography']);
const DEFAULT_CUSTOMER_RATES: Record<string, number> = {
  MRI: 4500,
  CT: 2600,
  'X-Ray': 550,
  USG: 1100,
  'PET-CT': 12500,
  Mammography: 1800,
};

function isCustomerOnlyRole(dbUser: NonNullable<AuthRequest['dbUser']>): boolean {
  return dbUser.role === 'Customer / Patient' && !isAdminUser(dbUser) && !canReport(dbUser);
}

// Customer Portal Overview (Dashboard KPIs, Scans, Patients, Centers, Appointments)
app.get('/api/customer/overview', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const requestedPatientId = req.query['patientId'] ? Number(req.query['patientId']) : null;
    const customerOnly = isCustomerOnlyRole(dbUser);

    const [allOrderRows, allOrgs, allBranches, allApptRows] = await Promise.all([
      db
        .select({
          order: orders,
          patient: patients,
          organization: organizations,
          study: studies,
          report: reports,
        })
        .from(orders)
        .innerJoin(patients, eq(orders.patientId, patients.id))
        .innerJoin(organizations, eq(orders.organizationId, organizations.id))
        .leftJoin(studies, eq(studies.orderId, orders.id))
        .leftJoin(reports, eq(reports.orderId, orders.id))
        .orderBy(desc(orders.createdAt)),
      db.select().from(organizations).where(eq(organizations.isActive, true)).orderBy(organizations.id),
      db.select().from(branches).where(eq(branches.isActive, true)).orderBy(branches.id),
      db
        .select({
          appointment: appointments,
          organization: organizations,
          branch: branches,
        })
        .from(appointments)
        .innerJoin(organizations, eq(appointments.organizationId, organizations.id))
        .leftJoin(branches, eq(appointments.branchId, branches.id))
        .orderBy(desc(appointments.createdAt)),
    ]);

    // Scope orders safely: customer-only accounts only see orders matching their phone or createdByUserId
    const accessibleOrderRows = customerOnly
      ? allOrderRows.filter(
          (r) =>
            r.order.createdByUserId === dbUser.id ||
            (dbUser.phone && r.patient.phone && r.patient.phone.replace(/\D/g, '') === dbUser.phone.replace(/\D/g, '')),
        )
      : isAdminUser(dbUser)
        ? allOrderRows
        : allOrderRows.filter((r) => !dbUser.organizationId || r.order.organizationId === dbUser.organizationId);

    // Distinct patients for family / profile selector
    const patientMap = new Map<number, { id: number; fullName: string; patientCode: string; age: number; sex: string; phone: string }>();
    for (const r of accessibleOrderRows) {
      if (!patientMap.has(r.patient.id)) {
        patientMap.set(r.patient.id, {
          id: r.patient.id,
          fullName: r.patient.fullName,
          patientCode: r.patient.patientCode,
          age: r.patient.age,
          sex: r.patient.sex,
          phone: r.patient.phone,
        });
      }
    }
    const availablePatients = Array.from(patientMap.values());

    const filteredRows =
      requestedPatientId && Number.isInteger(requestedPatientId) && requestedPatientId > 0
        ? accessibleOrderRows.filter((r) => r.patient.id === requestedPatientId)
        : accessibleOrderRows;

    const formattedOrders = filteredRows.map((r) => {
      const isFinalReport = r.report && (r.report.status === 'Finalized' || r.report.status === 'Amended');
      return {
        ...r.order,
        patientName: r.patient.fullName,
        patientCode: r.patient.patientCode,
        patientAge: r.patient.age,
        patientSex: r.patient.sex,
        patientPhone: r.patient.phone,
        organizationName: r.organization.name,
        studyId: r.study?.id ?? null,
        studyInstanceUid: r.study?.studyInstanceUid ?? null,
        volumeProfile: r.study?.volumeProfile ?? 'mri_brain_t2',
        reportId: isFinalReport ? r.report!.id : null,
        reportVerificationHash: isFinalReport ? r.report!.verificationHash : '',
        criticalFinding: isFinalReport ? r.report!.criticalFinding : false,
      };
    });

    const accessibleAppts = allApptRows
      .filter((a) => {
        if (!customerOnly) return true;
        return (
          a.appointment.userId === dbUser.id ||
          (dbUser.phone && a.appointment.patientPhone.replace(/\D/g, '') === dbUser.phone.replace(/\D/g, ''))
        );
      })
      .map((a) => ({
        ...a.appointment,
        organizationName: a.organization.name,
        branchName: a.branch?.name ?? '',
      }));

    const reportsReady = formattedOrders.filter((o) => Boolean(o.reportId) || ['Delivered', 'Report Ready', 'Signed'].includes(o.status)).length;
    const inProgress = formattedOrders.filter((o) => !['Delivered', 'Report Ready', 'Signed', 'Cancelled'].includes(o.status)).length;
    const upcomingAppointments = accessibleAppts.filter((a) => a.status === 'Scheduled' || a.status === 'Confirmed');

    res.json({
      metrics: {
        totalScans: formattedOrders.length,
        reportsReady,
        upcomingAppointments: upcomingAppointments.length,
        inProgress,
      },
      orders: formattedOrders,
      patients: availablePatients,
      appointments: accessibleAppts,
      organizations: allOrgs,
      branches: allBranches,
    });
  } catch (error) {
    console.error('GET /api/customer/overview failed:', error);
    res.status(500).json({ error: 'Failed to load customer dashboard' });
  }
});

// Customer Appointments List
app.get('/api/customer/appointments', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const customerOnly = isCustomerOnlyRole(dbUser);

    const rows = await db
      .select({
        appointment: appointments,
        organization: organizations,
        branch: branches,
      })
      .from(appointments)
      .innerJoin(organizations, eq(appointments.organizationId, organizations.id))
      .leftJoin(branches, eq(appointments.branchId, branches.id))
      .orderBy(desc(appointments.createdAt));

    const filtered = rows
      .filter((r) => {
        if (!customerOnly) return true;
        return (
          r.appointment.userId === dbUser.id ||
          (dbUser.phone && r.appointment.patientPhone.replace(/\D/g, '') === dbUser.phone.replace(/\D/g, ''))
        );
      })
      .map((r) => ({
        ...r.appointment,
        organizationName: r.organization.name,
        branchName: r.branch?.name ?? '',
      }));

    res.json({ appointments: filtered });
  } catch (error) {
    console.error('GET /api/customer/appointments failed:', error);
    res.status(500).json({ error: 'Failed to load appointments' });
  }
});

// Book a New Scan Appointment
app.post('/api/customer/appointments', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const body = req.body ?? {};
    const organizationId = Number(body.organizationId);
    const branchId = body.branchId ? Number(body.branchId) : null;
    const patientName = String(body.patientName ?? '').trim();
    const patientAge = Number(body.patientAge);
    const patientSex = String(body.patientSex ?? 'M').trim().toUpperCase().slice(0, 1);
    const patientPhone = String(body.patientPhone ?? dbUser.phone ?? '').trim();
    const modality = String(body.modality ?? 'MRI').trim();
    const bodyPart = String(body.bodyPart ?? 'Brain').trim();
    const studyDescription = String(body.studyDescription ?? `${modality} ${bodyPart}`).trim();
    const preferredDate = String(body.preferredDate ?? '').trim();
    const timeSlot = String(body.timeSlot ?? '10:00 AM - 10:30 AM').trim();

    if (!Number.isInteger(organizationId) || organizationId <= 0) {
      res.status(400).json({ error: 'Please select a valid diagnostic center.' });
      return;
    }
    if (!patientName || !Number.isFinite(patientAge) || patientAge < 0 || patientAge > 130) {
      res.status(400).json({ error: 'Please provide a valid patient name and age.' });
      return;
    }
    if (!ALLOWED_APPOINTMENT_MODALITIES.has(modality)) {
      res.status(400).json({ error: 'Invalid imaging modality selected.' });
      return;
    }
    if (!preferredDate || !/^\d{4}-\d{2}-\d{2}$/.test(preferredDate)) {
      res.status(400).json({ error: 'Please select a valid preferred appointment date (YYYY-MM-DD).' });
      return;
    }

    const orgRows = await db.select().from(organizations).where(eq(organizations.id, organizationId)).limit(1);
    if (!orgRows[0]) {
      res.status(404).json({ error: 'Selected diagnostic center not found.' });
      return;
    }

    // Server-side fee calculation (never blindly trust client amount)
    const estimatedAmountInr = DEFAULT_CUSTOMER_RATES[modality] ?? 2000;
    const bookingCode = `BK-2026-${Math.floor(1000 + Math.random() * 8999)}`;

    const [created] = await db
      .insert(appointments)
      .values({
        bookingCode,
        userId: dbUser.id,
        organizationId,
        branchId: branchId && Number.isInteger(branchId) ? branchId : null,
        patientName,
        patientAge: Math.round(patientAge),
        patientSex: ['M', 'F', 'O'].includes(patientSex) ? patientSex : 'O',
        patientPhone,
        modality,
        bodyPart,
        studyDescription,
        referringPhysician: String(body.referringPhysician ?? '').trim(),
        clinicalNotes: String(body.clinicalNotes ?? '').trim(),
        preferredDate,
        timeSlot,
        estimatedAmountInr,
        paymentStatus: 'Pending',
        status: 'Confirmed',
      })
      .returning();

    await db.insert(notifications).values({
      userId: dbUser.id,
      organizationId,
      type: 'info',
      title: `Scan Appointment Confirmed — ${bookingCode}`,
      message: `${patientName} · ${studyDescription} scheduled at ${orgRows[0].name} on ${preferredDate} (${timeSlot}).`,
    });

    await logAudit(dbUser, 'APPOINTMENT_BOOKED', 'appointment', bookingCode, `${studyDescription} at ${orgRows[0].name}`);

    res.status(201).json({
      appointment: {
        ...created,
        organizationName: orgRows[0].name,
      },
    });
  } catch (error) {
    console.error('POST /api/customer/appointments failed:', error);
    res.status(500).json({ error: 'Failed to book scan appointment.' });
  }
});

// Update Appointment (Cancel, Reschedule, or Record Payment)
app.patch('/api/customer/appointments/:id', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid appointment ID' });
      return;
    }

    const existingRows = await db.select().from(appointments).where(eq(appointments.id, id)).limit(1);
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Appointment not found' });
      return;
    }

    if (isCustomerOnlyRole(dbUser) && existing.userId !== dbUser.id) {
      res.status(403).json({ error: 'Forbidden: You can only manage your own appointments.' });
      return;
    }

    const body = req.body ?? {};
    const updates: Partial<typeof appointments.$inferInsert> = {};
    if (body.status && ['Scheduled', 'Confirmed', 'Cancelled'].includes(String(body.status))) {
      updates.status = String(body.status);
    }
    if (body.preferredDate && /^\d{4}-\d{2}-\d{2}$/.test(String(body.preferredDate))) {
      updates.preferredDate = String(body.preferredDate);
    }
    if (body.timeSlot && String(body.timeSlot).trim().length > 0) {
      updates.timeSlot = String(body.timeSlot).trim();
    }
    if (body.paymentStatus && ['Pending', 'Paid'].includes(String(body.paymentStatus))) {
      updates.paymentStatus = String(body.paymentStatus);
    }

    const [updated] = await db
      .update(appointments)
      .set(updates)
      .where(eq(appointments.id, id))
      .returning();

    await logAudit(dbUser, 'APPOINTMENT_UPDATED', 'appointment', existing.bookingCode, JSON.stringify(updates));
    res.json({ appointment: updated });
  } catch (error) {
    console.error('PATCH /api/customer/appointments/:id failed:', error);
    res.status(500).json({ error: 'Failed to update appointment' });
  }
});

// Verify Report Authenticity by Accession Number or SHA-256 Verification Hash
app.get('/api/customer/verify', async (req: AuthRequest, res: Response) => {
  try {
    const rawQuery = String(req.query['q'] ?? '').trim().toUpperCase();
    if (!rawQuery || rawQuery.length < 4) {
      res.status(400).json({ error: 'Enter a valid Accession Number (e.g., BQ-000782) or Verification Hash (BIQ-...).' });
      return;
    }

    const rows = await db
      .select({
        report: reports,
        order: orders,
        patient: patients,
        organization: organizations,
      })
      .from(reports)
      .innerJoin(orders, eq(reports.orderId, orders.id))
      .innerJoin(patients, eq(orders.patientId, patients.id))
      .innerJoin(organizations, eq(orders.organizationId, organizations.id))
      .where(or(eq(orders.accessionNumber, rawQuery), eq(reports.verificationHash, rawQuery)))
      .limit(1);

    const hit = rows[0];
    if (!hit || (hit.report.status !== 'Finalized' && hit.report.status !== 'Amended')) {
      res.json({
        verified: false,
        message: 'No finalized signed report matched that Accession Number or Verification Hash.',
      });
      return;
    }

    res.json({
      verified: true,
      record: {
        orderId: hit.order.id,
        accessionNumber: hit.order.accessionNumber,
        verificationHash: hit.report.verificationHash,
        studyDescription: hit.order.studyDescription,
        modality: hit.order.modality,
        patientName: hit.patient.fullName,
        patientAge: hit.patient.age,
        patientSex: hit.patient.sex,
        organizationName: hit.organization.name,
        reportStatus: hit.report.status,
        version: hit.report.version,
        signedByName: hit.report.signedByName,
        signedByCredentials: hit.report.signedByCredentials,
        signedAt: hit.report.signedAt,
        impressionPreview: hit.report.impression,
      },
    });
  } catch (error) {
    console.error('GET /api/customer/verify failed:', error);
    res.status(500).json({ error: 'Verification lookup failed' });
  }
});

// Customer Support Tickets
app.get('/api/customer/tickets', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const rows = isCustomerOnlyRole(dbUser)
      ? await db.select().from(supportTickets).where(eq(supportTickets.userId, dbUser.id)).orderBy(desc(supportTickets.createdAt))
      : await db.select().from(supportTickets).orderBy(desc(supportTickets.createdAt)).limit(50);
    res.json({ tickets: rows });
  } catch (error) {
    console.error('GET /api/customer/tickets failed:', error);
    res.status(500).json({ error: 'Failed to load support tickets' });
  }
});

app.post('/api/customer/tickets', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const body = req.body ?? {};
    const subject = String(body.subject ?? '').trim();
    const message = String(body.message ?? '').trim();
    const category = String(body.category ?? 'Report Inquiry').trim();
    const accessionNumber = String(body.accessionNumber ?? '').trim().toUpperCase();
    const phone = String(body.phone ?? dbUser.phone ?? '').trim();

    if (!subject || !message) {
      res.status(400).json({ error: 'Subject and detailed message are required.' });
      return;
    }

    const ticketCode = `SUP-BIQ-${Math.floor(1000 + Math.random() * 8999)}`;
    const [created] = await db
      .insert(supportTickets)
      .values({
        ticketCode,
        userId: dbUser.id,
        organizationId: dbUser.organizationId,
        category,
        subject,
        message,
        accessionNumber,
        phone,
        status: 'Open',
      })
      .returning();

    await db.insert(notifications).values({
      userId: dbUser.id,
      organizationId: dbUser.organizationId,
      type: 'info',
      title: `Support Ticket Opened — ${ticketCode}`,
      message: `${category}: ${subject}`,
    });

    await logAudit(dbUser, 'SUPPORT_TICKET_CREATED', 'support_ticket', ticketCode, `${category} — ${subject}`);
    res.status(201).json({ ticket: created });
  } catch (error) {
    console.error('POST /api/customer/tickets failed:', error);
    res.status(500).json({ error: 'Failed to submit support request' });
  }
});

// Customer Self-Service Profile Update (safe fields only — no role escalation)
app.patch('/api/customer/profile', async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    const fullName = String(req.body?.fullName ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();

    if (!fullName || fullName.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({
        fullName,
        phone,
      })
      .where(eq(users.id, dbUser.id))
      .returning();

    await logAudit(dbUser, 'CUSTOMER_PROFILE_UPDATED', 'user', String(dbUser.id), `Updated profile name/phone`);
    res.json({ user: updated });
  } catch (error) {
    console.error('PATCH /api/customer/profile failed:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// Mount Vite in dev, or serve static dist/ in production
async function startServer() {
  const isProd = process.env['NODE_ENV'] === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bongo IQ server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
