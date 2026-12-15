// src/db/seed.ts
import crypto from 'crypto';
import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  appointments,
  auditLogs,
  branches,
  devices,
  invoices,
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
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

export function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runIdempotentSeed().catch((err) => {
      seedPromise = null;
      console.error('Seed check error:', err);
      throw err;
    });
  }
  return seedPromise;
}

async function runIdempotentSeed(): Promise<void> {
  const existingOrgs = await db.select({ value: count() }).from(organizations);
  if ((existingOrgs[0]?.value ?? 0) > 0) {
    await ensureCustomerSeedData();
    return;
  }

  // 1. Organizations
  const [cityNeuro, bengalApex, howrahImaging] = await db
    .insert(organizations)
    .values([
      {
        code: 'ORG-CNC',
        name: 'City Neuro Diagnostic Center',
        type: 'Diagnostic Center',
        city: 'Kolkata',
        address: '42 Park Street, Kolkata, West Bengal 700016',
        phone: '9002413094',
        email: 'ops@cityneuro.bongoiq.local',
        gstNumber: '19AABCC1234D1Z5',
        tatTargetMinutes: 90,
        letterheadTitle: 'CITY NEURO DIAGNOSTIC CENTER',
        letterheadSubtitle: 'Advanced MRI, CT & Neuroimaging Unit · Kolkata · Ph: +91 9002413094',
        ratesJson: JSON.stringify({ MRI: 650, CT: 450, 'X-Ray': 120, USG: 200, 'PET-CT': 1200 }),
      },
      {
        code: 'ORG-BAI',
        name: 'Bengal Apex Imaging & Scans',
        type: 'Hospital',
        city: 'Salt Lake, Kolkata',
        address: 'Sector V, Bidhannagar, Kolkata 700091',
        phone: '9002413094',
        email: 'radiology@bengalapex.bongoiq.local',
        gstNumber: '19AADCB7890K1Z2',
        tatTargetMinutes: 120,
        letterheadTitle: 'BENGAL APEX IMAGING & SCANS',
        letterheadSubtitle: '24×7 Multi-Slice CT & 3T MRI Center · Ph: +91 9002413094',
        ratesJson: JSON.stringify({ MRI: 600, CT: 420, 'X-Ray': 110, USG: 190, 'PET-CT': 1150 }),
      },
      {
        code: 'ORG-HIC',
        name: 'Howrah Neuro & Spine Diagnostics',
        type: 'Diagnostic Center',
        city: 'Howrah',
        address: '18 GT Road, Howrah, West Bengal 711101',
        phone: '9002413094',
        email: 'desk@howrahneuro.bongoiq.local',
        gstNumber: '19AAECH4421M1Z8',
        tatTargetMinutes: 150,
        letterheadTitle: 'HOWRAH NEURO & SPINE DIAGNOSTICS',
        letterheadSubtitle: 'Digital Radiology & Teleradiology Partner · Ph: +91 9002413094',
        ratesJson: JSON.stringify({ MRI: 620, CT: 430, 'X-Ray': 100, USG: 180 }),
      },
    ])
    .returning();

  // 2. Branches
  const [branchMain, branchSouth, branchSaltLake, branchHowrah] = await db
    .insert(branches)
    .values([
      {
        organizationId: cityNeuro.id,
        code: 'CNC-MAIN',
        name: 'Park Street Main Unit',
        city: 'Kolkata',
        phone: '9002413094',
      },
      {
        organizationId: cityNeuro.id,
        code: 'CNC-SOUTH',
        name: 'Gariahat Neuro Wing',
        city: 'Kolkata',
        phone: '9002413094',
      },
      {
        organizationId: bengalApex.id,
        code: 'BAI-SL5',
        name: 'Salt Lake Sector V',
        city: 'Kolkata',
        phone: '9002413094',
      },
      {
        organizationId: howrahImaging.id,
        code: 'HIC-GT',
        name: 'GT Road Central',
        city: 'Howrah',
        phone: '9002413094',
      },
    ])
    .returning();

  // 3. Synthetic demo clinical staff accounts (non-login directory profiles)
  const [radArindam, radAnanya, radDebashis] = await db
    .insert(users)
    .values([
      {
        uid: 'demo-rad-arindam',
        email: 'arindam.saha@demo.bongoiq.local',
        fullName: 'Dr. Arindam Saha (Demo Profile)',
        role: 'Senior Radiologist',
        organizationId: cityNeuro.id,
        branchId: branchMain.id,
        credentials: 'Demo Consultant Radiologist — Neuroimaging',
        phone: '9002413094',
      },
      {
        uid: 'demo-rad-ananya',
        email: 'ananya.sen@demo.bongoiq.local',
        fullName: 'Dr. Ananya Sen (Demo Profile)',
        role: 'Radiologist',
        organizationId: cityNeuro.id,
        branchId: branchSouth.id,
        credentials: 'Demo Radiologist — Cross-Sectional CT & MRI',
        phone: '9002413094',
      },
      {
        uid: 'demo-rad-debashis',
        email: 'debashis.roy@demo.bongoiq.local',
        fullName: 'Dr. Debashis Roy (Demo Profile)',
        role: 'Quality Control Reviewer',
        organizationId: bengalApex.id,
        branchId: branchSaltLake.id,
        credentials: 'Demo QC Reviewer — General & MSK Radiology',
        phone: '9002413094',
      },
    ])
    .returning();

  // 4. Synthetic De-identified Demonstration Patients (matching approved UI poster)
  const [pAmit, pRina, pSubho, pMili, pPradip, pSuman, pKajal, pTapan] = await db
    .insert(patients)
    .values([
      {
        organizationId: cityNeuro.id,
        patientCode: 'P-1005684',
        fullName: 'Amit Das',
        dob: '1984-05-14',
        age: 42,
        sex: 'M',
        phone: '9830100784',
        hospitalRegNo: 'HRN-2026-0784',
      },
      {
        organizationId: cityNeuro.id,
        patientCode: 'P-1005683',
        fullName: 'Rina Sarkar',
        dob: '1990-08-22',
        age: 36,
        sex: 'F',
        phone: '9830100783',
        hospitalRegNo: 'HRN-2026-0783',
      },
      {
        organizationId: cityNeuro.id,
        patientCode: 'P-1005682',
        fullName: 'Subho Mitra',
        dob: '1968-02-11',
        age: 58,
        sex: 'M',
        phone: '9830100782',
        hospitalRegNo: 'HRN-2026-0782',
      },
      {
        organizationId: cityNeuro.id,
        patientCode: 'P-1005681',
        fullName: 'Mili Roy',
        dob: '1997-11-04',
        age: 29,
        sex: 'F',
        phone: '9830100781',
        hospitalRegNo: 'HRN-2026-0781',
      },
      {
        organizationId: cityNeuro.id,
        patientCode: 'P-1005680',
        fullName: 'Pradip Sen',
        dob: '1959-07-19',
        age: 67,
        sex: 'M',
        phone: '9830100780',
        hospitalRegNo: 'HRN-2026-0780',
      },
      {
        organizationId: cityNeuro.id,
        patientCode: 'P-1005678',
        fullName: 'Suman Chatterjee',
        dob: '1976-03-09',
        age: 50,
        sex: 'M',
        phone: '9876543210',
        hospitalRegNo: 'HRN-2026-0778',
      },
      {
        organizationId: bengalApex.id,
        patientCode: 'P-2004102',
        fullName: 'Kajal Banerjee',
        dob: '1972-09-25',
        age: 54,
        sex: 'F',
        phone: '9831122001',
        hospitalRegNo: 'BAI-2026-4102',
      },
      {
        organizationId: howrahImaging.id,
        patientCode: 'P-3001905',
        fullName: 'Tapan Ghosh',
        dob: '1964-01-12',
        age: 62,
        sex: 'M',
        phone: '9832200905',
        hospitalRegNo: 'HIC-2026-1905',
      },
    ])
    .returning();

  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000);

  // 5. Orders
  const insertedOrders = await db
    .insert(orders)
    .values([
      {
        orderCode: 'ORD-2026-0784',
        accessionNumber: 'BQ-000784',
        organizationId: cityNeuro.id,
        branchId: branchMain.id,
        patientId: pAmit.id,
        modality: 'MRI',
        bodyPart: 'Brain (Neuro)',
        studyDescription: 'MRI Brain (Neuro)',
        referringPhysician: 'Dr. S. Mukherjee',
        clinicalHistory: 'Progressive occipital headache with intermittent dizziness over 3 weeks.',
        indication: 'Rule out intracranial space-occupying lesion or demyelination.',
        contrastInfo: 'Plain / Non-Contrast',
        priority: 'Urgent',
        status: 'In Reporting',
        reportStatus: 'Draft',
        studyDate: hoursAgo(2.2),
        uploadedAt: hoursAgo(2.0),
        imageCount: 84,
        assignedRadiologistId: radArindam.id,
        assignedRadiologistName: radArindam.fullName,
        turnaroundMinutes: 48,
      },
      {
        orderCode: 'ORD-2026-0783',
        accessionNumber: 'BQ-000783',
        organizationId: cityNeuro.id,
        branchId: branchMain.id,
        patientId: pRina.id,
        modality: 'MRI',
        bodyPart: 'Cervical Spine',
        studyDescription: 'MRI Spine (Cervical)',
        referringPhysician: 'Dr. P. Bhattacharya',
        clinicalHistory: 'Neck pain radiating to left upper limb with C6 paresthesia.',
        indication: 'Evaluate cervical disc herniation and foraminal stenosis.',
        contrastInfo: 'Plain / Non-Contrast',
        priority: 'Routine',
        status: 'Queued',
        reportStatus: 'Pending',
        studyDate: hoursAgo(3.1),
        uploadedAt: hoursAgo(2.9),
        imageCount: 64,
        assignedRadiologistId: null,
        assignedRadiologistName: 'Unassigned',
        turnaroundMinutes: 0,
      },
      {
        orderCode: 'ORD-2026-0782',
        accessionNumber: 'BQ-000782',
        organizationId: cityNeuro.id,
        branchId: branchMain.id,
        patientId: pSubho.id,
        modality: 'CT',
        bodyPart: 'Brain',
        studyDescription: 'CT Brain (Plain)',
        referringPhysician: 'Dr. R. Bose',
        clinicalHistory: 'Sudden transient confusion episode; history of controlled hypertension.',
        indication: 'Exclude acute intracranial hemorrhage or territorial infarct.',
        contrastInfo: 'Plain / Non-Contrast',
        priority: 'STAT',
        status: 'Delivered',
        reportStatus: 'Finalized',
        studyDate: hoursAgo(5.5),
        uploadedAt: hoursAgo(5.2),
        imageCount: 36,
        assignedRadiologistId: radArindam.id,
        assignedRadiologistName: radArindam.fullName,
        turnaroundMinutes: 34,
      },
      {
        orderCode: 'ORD-2026-0781',
        accessionNumber: 'BQ-000781',
        organizationId: cityNeuro.id,
        branchId: branchSouth.id,
        patientId: pMili.id,
        modality: 'MRI',
        bodyPart: 'Brain (Epilepsy)',
        studyDescription: 'MRI Brain (Epilepsy Protocol)',
        referringPhysician: 'Dr. K. Dutta',
        clinicalHistory: 'New-onset focal impaired awareness seizures; EEG temporal spikes.',
        indication: 'Assess mesial temporal sclerosis or cortical dysplasia.',
        contrastInfo: 'Plain / Non-Contrast',
        priority: 'Urgent',
        status: 'In Reporting',
        reportStatus: 'Draft',
        studyDate: hoursAgo(6.4),
        uploadedAt: hoursAgo(6.0),
        imageCount: 96,
        assignedRadiologistId: radAnanya.id,
        assignedRadiologistName: radAnanya.fullName,
        turnaroundMinutes: 62,
      },
      {
        orderCode: 'ORD-2026-0780',
        accessionNumber: 'BQ-000780',
        organizationId: cityNeuro.id,
        branchId: branchMain.id,
        patientId: pPradip.id,
        modality: 'CT',
        bodyPart: 'Brain (Stroke)',
        studyDescription: 'CT Brain (Stroke Protocol)',
        referringPhysician: 'Dr. A. Chatterjee',
        clinicalHistory: 'Acute right-sided hemiparesis onset 90 minutes prior to scan.',
        indication: 'Acute stroke workup — rule out hemorrhage before thrombolysis.',
        contrastInfo: 'Plain / Non-Contrast',
        priority: 'STAT',
        status: 'Report Ready',
        reportStatus: 'Finalized',
        studyDate: hoursAgo(18.5),
        uploadedAt: hoursAgo(18.2),
        imageCount: 48,
        assignedRadiologistId: radArindam.id,
        assignedRadiologistName: radArindam.fullName,
        turnaroundMinutes: 22,
      },
      {
        orderCode: 'ORD-2026-0779',
        accessionNumber: 'BQ-000779',
        organizationId: bengalApex.id,
        branchId: branchSaltLake.id,
        patientId: pKajal.id,
        modality: 'CT',
        bodyPart: 'Chest',
        studyDescription: 'HRCT Chest',
        referringPhysician: 'Dr. N. Paul',
        clinicalHistory: 'Dry cough and exertional dyspnea for 4 weeks.',
        indication: 'Evaluate interstitial lung pattern and parenchymal nodules.',
        contrastInfo: 'Plain / Non-Contrast',
        priority: 'Routine',
        status: 'Assigned',
        reportStatus: 'Pending',
        studyDate: hoursAgo(7.0),
        uploadedAt: hoursAgo(6.8),
        imageCount: 120,
        assignedRadiologistId: radAnanya.id,
        assignedRadiologistName: radAnanya.fullName,
        turnaroundMinutes: 0,
      },
      {
        orderCode: 'ORD-2026-0778',
        accessionNumber: 'BQ-000778',
        organizationId: howrahImaging.id,
        branchId: branchHowrah.id,
        patientId: pTapan.id,
        modality: 'X-Ray',
        bodyPart: 'Chest',
        studyDescription: 'X-Ray Chest PA View',
        referringPhysician: 'Dr. B. Nandy',
        clinicalHistory: 'Pre-operative evaluation for orthopedic procedure.',
        indication: 'Cardiopulmonary screening.',
        contrastInfo: 'N/A',
        priority: 'Routine',
        status: 'Delivered',
        reportStatus: 'Finalized',
        studyDate: hoursAgo(26.0),
        uploadedAt: hoursAgo(25.8),
        imageCount: 2,
        assignedRadiologistId: radDebashis.id,
        assignedRadiologistName: radDebashis.fullName,
        turnaroundMinutes: 41,
      },
      {
        orderCode: 'ORD-2026-0777',
        accessionNumber: 'BQ-000777',
        organizationId: cityNeuro.id,
        branchId: branchSouth.id,
        patientId: pSuman.id,
        modality: 'MRI',
        bodyPart: 'Brain (Neuro)',
        studyDescription: 'MRI Brain with MRA',
        referringPhysician: 'Dr. S. Mukherjee',
        clinicalHistory: 'Headache with dizziness for 3 weeks. Neurological evaluation advised.',
        indication: 'Evaluate intracranial parenchyma and circle of Willis.',
        contrastInfo: 'Plain + TOF MRA',
        priority: 'Routine',
        status: 'Received',
        reportStatus: 'Pending',
        studyDate: hoursAgo(1.2),
        uploadedAt: hoursAgo(1.0),
        imageCount: 72,
        assignedRadiologistId: null,
        assignedRadiologistName: 'Unassigned',
        turnaroundMinutes: 0,
      },
    ])
    .returning();

  // 6. Studies & Multi-Plane Series Metadata (real spatially calibrated geometry)
  const volumeProfiles: Record<string, string> = {
    'BQ-000784': 'mri_brain_t2',
    'BQ-000783': 'mri_spine_sag',
    'BQ-000782': 'ct_brain_plain',
    'BQ-000781': 'mri_brain_flair',
    'BQ-000780': 'ct_brain_stroke',
    'BQ-000779': 'ct_chest_hrct',
    'BQ-000778': 'xray_chest_pa',
    'BQ-000777': 'mri_brain_t2',
  };

  const studyByAccession: Record<string, typeof studies.$inferSelect> = {};

  for (const ord of insertedOrders) {
    const profile = volumeProfiles[ord.accessionNumber] ?? 'mri_brain_t2';
    const isCT = ord.modality === 'CT';
    const isXRay = ord.modality === 'X-Ray';

    const [st] = await db
      .insert(studies)
      .values({
        orderId: ord.id,
        studyInstanceUid: `1.2.826.0.1.3680043.10.9002.${ord.id}.${Date.now().toString().slice(-6)}`,
        seriesCount: isXRay ? 1 : 3,
        instanceCount: ord.imageCount,
        volumeProfile: profile,
        dicomValidated: true,
        validationNotes: 'Synthetic de-identified calibrated volumetric dataset ready for MPR',
        metadataJson: JSON.stringify({
          manufacturer: isCT ? 'SIEMENS SOMATOM Definition' : isXRay ? 'FUJIFILM FDR D-EVO' : 'GE SIGNA Architect 3.0T',
          institutionName: 'City Neuro Diagnostic Center',
          transferSyntax: '1.2.840.10008.1.2.1 (Explicit VR Little Endian)',
          sopClass: isCT ? 'CT Image Storage' : isXRay ? 'Digital X-Ray Image Storage' : 'MR Image Storage',
          syntheticDeidentified: true,
        }),
      })
      .returning();

    studyByAccession[ord.accessionNumber] = st;

    if (isXRay) {
      await db.insert(series).values([
        {
          studyId: st.id,
          seriesInstanceUid: `${st.studyInstanceUid}.1`,
          seriesNumber: 1,
          seriesDescription: 'PA Erect Chest',
          modality: 'DX',
          plane: 'Coronal',
          instanceCount: 2,
          sliceThickness: 1.0,
          pixelSpacingX: 0.15,
          pixelSpacingY: 0.15,
          windowWidth: 2500,
          windowCenter: 1250,
          kvp: 120,
          orientationCosines: '1\\0\\0\\0\\0\\-1',
        },
      ]);
    } else if (isCT) {
      await db.insert(series).values([
        {
          studyId: st.id,
          seriesInstanceUid: `${st.studyInstanceUid}.1`,
          seriesNumber: 1,
          seriesDescription: ord.bodyPart.includes('Chest') ? 'HRCT Lung Axial 1.0mm' : 'Axial Brain 3.0mm Soft',
          modality: 'CT',
          plane: 'Axial',
          instanceCount: 32,
          sliceThickness: ord.bodyPart.includes('Chest') ? 1.25 : 3.0,
          pixelSpacingX: 0.488,
          pixelSpacingY: 0.488,
          windowWidth: ord.bodyPart.includes('Chest') ? 1500 : 80,
          windowCenter: ord.bodyPart.includes('Chest') ? -600 : 40,
          kvp: 120,
          orientationCosines: '1\\0\\0\\0\\1\\0',
        },
        {
          studyId: st.id,
          seriesInstanceUid: `${st.studyInstanceUid}.2`,
          seriesNumber: 2,
          seriesDescription: ord.bodyPart.includes('Chest') ? 'Mediastinal Axial' : 'Bone Window 1.5mm',
          modality: 'CT',
          plane: 'Axial',
          instanceCount: 32,
          sliceThickness: 1.5,
          pixelSpacingX: 0.488,
          pixelSpacingY: 0.488,
          windowWidth: ord.bodyPart.includes('Chest') ? 350 : 2500,
          windowCenter: ord.bodyPart.includes('Chest') ? 50 : 480,
          kvp: 120,
          orientationCosines: '1\\0\\0\\0\\1\\0',
        },
        {
          studyId: st.id,
          seriesInstanceUid: `${st.studyInstanceUid}.3`,
          seriesNumber: 3,
          seriesDescription: 'MPR Sagittal Reformat',
          modality: 'CT',
          plane: 'Sagittal',
          instanceCount: 32,
          sliceThickness: 2.0,
          pixelSpacingX: 0.488,
          pixelSpacingY: 0.488,
          windowWidth: ord.bodyPart.includes('Chest') ? 1500 : 80,
          windowCenter: ord.bodyPart.includes('Chest') ? -600 : 40,
          kvp: 120,
          orientationCosines: '0\\1\\0\\0\\0\\-1',
        },
      ]);
    } else {
      await db.insert(series).values([
        {
          studyId: st.id,
          seriesInstanceUid: `${st.studyInstanceUid}.1`,
          seriesNumber: 1,
          seriesDescription: 'Axial T2 FSE',
          modality: 'MR',
          plane: 'Axial',
          instanceCount: 32,
          sliceThickness: 3.0,
          pixelSpacingX: 0.46875,
          pixelSpacingY: 0.46875,
          windowWidth: 1122,
          windowCenter: 561,
          trMs: 4200,
          teMs: 96,
          orientationCosines: '1\\0\\0\\0\\1\\0',
        },
        {
          studyId: st.id,
          seriesInstanceUid: `${st.studyInstanceUid}.2`,
          seriesNumber: 2,
          seriesDescription: 'Sagittal T1 MPRAGE',
          modality: 'MR',
          plane: 'Sagittal',
          instanceCount: 32,
          sliceThickness: 1.5,
          pixelSpacingX: 0.5,
          pixelSpacingY: 0.5,
          windowWidth: 980,
          windowCenter: 490,
          trMs: 1900,
          teMs: 24,
          tiMs: 900,
          orientationCosines: '0\\1\\0\\0\\0\\-1',
        },
        {
          studyId: st.id,
          seriesInstanceUid: `${st.studyInstanceUid}.3`,
          seriesNumber: 3,
          seriesDescription: 'Coronal T2 FLAIR',
          modality: 'MR',
          plane: 'Coronal',
          instanceCount: 32,
          sliceThickness: 3.0,
          pixelSpacingX: 0.46875,
          pixelSpacingY: 0.46875,
          windowWidth: 1200,
          windowCenter: 600,
          trMs: 8500,
          teMs: 120,
          tiMs: 2400,
          orientationCosines: '1\\0\\0\\0\\0\\-1',
        },
      ]);
    }

    // Order Timeline entries
    await db.insert(orderTimeline).values([
      {
        orderId: ord.id,
        previousStatus: 'Created',
        newStatus: 'Uploaded',
        actorName: 'Bongo IQ Desktop Connector (CNC-MAIN)',
        note: `DICOM study (${ord.imageCount} instances) received via STOW-RS and validated.`,
        createdAt: ord.uploadedAt,
      },
      {
        orderId: ord.id,
        previousStatus: 'Uploaded',
        newStatus: ord.status,
        actorName: ord.assignedRadiologistName !== 'Unassigned' ? ord.assignedRadiologistName : 'Bongo IQ Workflow Engine',
        note: `Current operational stage: ${ord.status}`,
        createdAt: new Date(ord.uploadedAt.getTime() + 12 * 60 * 1000),
      },
    ]);
  }

  // 7. Sample Reports (Finalized for BQ-000782, BQ-000780, BQ-000778; Draft for BQ-000784)
  const ord782 = insertedOrders.find((o) => o.accessionNumber === 'BQ-000782')!;
  const ord784 = insertedOrders.find((o) => o.accessionNumber === 'BQ-000784')!;
  const ord780 = insertedOrders.find((o) => o.accessionNumber === 'BQ-000780')!;
  const ord778 = insertedOrders.find((o) => o.accessionNumber === 'BQ-000778')!;

  const hash782 = crypto.createHash('sha256').update(`BQ-000782|v1|finalized`).digest('hex').slice(0, 16).toUpperCase();
  const hash780 = crypto.createHash('sha256').update(`BQ-000780|v1|finalized`).digest('hex').slice(0, 16).toUpperCase();
  const hash778 = crypto.createHash('sha256').update(`BQ-000778|v1|finalized`).digest('hex').slice(0, 16).toUpperCase();

  const [rep782, rep784, rep780, rep778] = await db
    .insert(reports)
    .values([
      {
        orderId: ord782.id,
        studyId: studyByAccession['BQ-000782'].id,
        status: 'Finalized',
        version: 1,
        clinicalInfo: ord782.clinicalHistory,
        indication: ord782.indication,
        technique: 'Non-contrast helical CT acquisition of the brain reconstructed in 3.0 mm axial and 2.0 mm sagittal soft-tissue and bone algorithms.',
        comparison: 'No prior CT brain study available on PACS for comparison.',
        findings:
          '• No evidence of acute intracranial hemorrhage or extra-axial collection.\n• No mass effect, hydrocephalus, or midline shift.\n• Cerebral parenchyma, basal ganglia, brainstem, and cerebellum demonstrate preserved gray-white differentiation.\n• Ventricular system and basal cisterns are proportionate for age.\n• Visualized paranasal sinuses, mastoid air cells, and calvarium are unremarkable.',
        impression: 'No acute intracranial abnormality detected on non-contrast CT brain (Demonstration Sample Report).',
        recommendations: 'Correlate clinically. Consider MRI Brain if focal neurological symptoms persist.',
        signedByUserId: radArindam.id,
        signedByName: radArindam.fullName,
        signedByCredentials: radArindam.credentials,
        signedAt: hoursAgo(4.6),
        verificationHash: `BIQ-${hash782}`,
      },
      {
        orderId: ord784.id,
        studyId: studyByAccession['BQ-000784'].id,
        status: 'Draft',
        version: 1,
        clinicalInfo: ord784.clinicalHistory,
        indication: ord784.indication,
        technique: 'Multiplanar multi-sequence 3.0T MRI Brain performed including Axial T2 FSE, Sagittal T1 MPRAGE, and Coronal T2 FLAIR.',
        comparison: 'None available.',
        findings:
          '• Cerebral hemispheres show symmetric gyral morphology.\n• Ventricular system appears midline without acute hydrocephalus.\n• Pending final review of posterior fossa and pituitary region.',
        impression: 'Draft in progress — awaiting radiologist verification and clinical sign-off.',
        recommendations: '',
      },
      {
        orderId: ord780.id,
        studyId: studyByAccession['BQ-000780'].id,
        status: 'Finalized',
        version: 1,
        clinicalInfo: ord780.clinicalHistory,
        indication: ord780.indication,
        technique: 'Emergency non-contrast stroke protocol CT brain, 3.0 mm contiguous axial slices.',
        comparison: 'None.',
        findings:
          '• No acute intracranial hemorrhage identified.\n• Subtle loss of insular ribbon definition along the left MCA territory (ASPECTS 9/10 — demonstration sample).\n• No significant midline shift or uncal herniation.\n• Major dural venous sinuses and calvarium show no acute fracture.',
        impression: 'No acute intracranial hemorrhage. Subtle early left MCA ischemic changes — urgent clinical stroke team correlation advised (Demonstration Sample).',
        recommendations: 'Immediate neurology stroke team review and CT Angiography head & neck as clinically indicated.',
        criticalFinding: true,
        criticalFindingNote: 'Communicated directly to referring clinician Dr. A. Chatterjee via phone.',
        criticalAcknowledgedBy: 'Dr. A. Chatterjee',
        criticalAcknowledgedAt: hoursAgo(17.9),
        signedByUserId: radArindam.id,
        signedByName: radArindam.fullName,
        signedByCredentials: radArindam.credentials,
        signedAt: hoursAgo(17.8),
        verificationHash: `BIQ-${hash780}`,
      },
      {
        orderId: ord778.id,
        studyId: studyByAccession['BQ-000778'].id,
        status: 'Finalized',
        version: 1,
        clinicalInfo: ord778.clinicalHistory,
        indication: ord778.indication,
        technique: 'Digital Chest Radiograph, Posteroanterior (PA) erect projection.',
        comparison: 'None available.',
        findings:
          '• Both lung fields are clear without focal consolidation, pneumothorax, or pleural effusion.\n• Cardiothoracic ratio is within normal limits.\n• Mediastinal contour and hilar shadows are unremarkable.\n• Bony thoracic cage and visualized soft tissues are intact.',
        impression: 'Clear lung fields and normal cardiomediastinal silhouette (Demonstration Sample Report).',
        recommendations: 'Routine pre-operative clinical correlation.',
        signedByUserId: radDebashis.id,
        signedByName: radDebashis.fullName,
        signedByCredentials: radDebashis.credentials,
        signedAt: hoursAgo(25.1),
        verificationHash: `BIQ-${hash778}`,
      },
    ])
    .returning();

  await db.insert(reportVersions).values([
    {
      reportId: rep782.id,
      version: 1,
      changeType: 'Finalized',
      changeReason: 'Initial clinical sign-off',
      snapshotJson: JSON.stringify(rep782),
      authorUserId: radArindam.id,
      authorName: radArindam.fullName,
    },
    {
      reportId: rep784.id,
      version: 1,
      changeType: 'Draft',
      changeReason: 'Working draft saved',
      snapshotJson: JSON.stringify(rep784),
      authorUserId: radArindam.id,
      authorName: radArindam.fullName,
    },
    {
      reportId: rep780.id,
      version: 1,
      changeType: 'Finalized',
      changeReason: 'STAT stroke sign-off with critical finding notification',
      snapshotJson: JSON.stringify(rep780),
      authorUserId: radArindam.id,
      authorName: radArindam.fullName,
    },
    {
      reportId: rep778.id,
      version: 1,
      changeType: 'Finalized',
      changeReason: 'Initial clinical sign-off',
      snapshotJson: JSON.stringify(rep778),
      authorUserId: radDebashis.id,
      authorName: radDebashis.fullName,
    },
  ]);

  // 8. Reporting Template Library (Structured sections ONLY — never auto-inserting unverified normal clinical findings!)
  await db.insert(templates).values([
    // MRI Templates
    {
      modality: 'MRI',
      bodyPart: 'Brain Plain',
      title: 'MRI Brain — Plain (Structured)',
      isFavorite: true,
      techniqueText: 'Multiplanar T1W, T2W, FLAIR, DWI/ADC, and SWI sequences of the brain acquired without IV contrast.',
      findingsStructure:
        'CEREBRAL PARENCHYMA: [Describe cortical/subcortical signal, diffusion restriction, hemorrhage]\nVENTRICLES & CISTERNS: [Describe size, symmetry, midline alignment]\nPOSTERIOR FOSSA & BRAINSTEM: [Describe cerebellum, pons, medulla, CP angles]\nSELLA & PARASELLAR REGION: [Describe pituitary gland, optic chiasm]\nPARANASAL SINUSES & MASTOIDS: [Describe aeration/mucosal findings]',
      impressionPlaceholder: '[Enter verified primary diagnostic impression]',
    },
    {
      modality: 'MRI',
      bodyPart: 'Brain Contrast',
      title: 'MRI Brain — With IV Contrast',
      isFavorite: true,
      techniqueText: 'Pre- and post-gadolinium multiplanar T1W, T2W, FLAIR, DWI, and SWI sequences.',
      findingsStructure:
        'PARENCHYMAL & ENHANCEMENT PATTERN: [Describe any abnormal parenchymal/leptomeningeal enhancement]\nDIFFUSION & SUSCEPTIBILITY: [Describe DWI/ADC & SWI findings]\nVENTRICULAR SYSTEM: [Describe caliber and symmetry]\nVASCULAR FLOW VOIDS: [Describe major intracranial vessels]',
      impressionPlaceholder: '[Enter verified diagnostic impression]',
    },
    {
      modality: 'MRI',
      bodyPart: 'Cervical Spine',
      title: 'MRI Cervical Spine',
      isFavorite: true,
      techniqueText: 'Sagittal T1W, T2W, STIR and Axial T2W/GRE sequences of the cervical spine.',
      findingsStructure:
        'ALIGNMENT & VERTEBRAL BODIES: [Describe lordosis, vertebral height, marrow signal]\nINTERVERTEBRAL DISCS (C2-C7): [Level-by-level disc contour, neural foramina, central canal]\nSPINAL CORD: [Describe caliber and intramedullary signal]\nCRANIOVERTEBRAL JUNCTION: [Describe tonsillar position and odontoid]',
      impressionPlaceholder: '[Enter verified cervical spine impression]',
    },
    {
      modality: 'MRI',
      bodyPart: 'Thoracic Spine',
      title: 'MRI Thoracic Spine',
      isFavorite: false,
      techniqueText: 'Sagittal T1W, T2W, STIR and Axial T2W sequences of the thoracic spine.',
      findingsStructure:
        'ALIGNMENT & MARROW: [Describe thoracic kyphosis and vertebral bodies]\nDISCS & CANAL: [Level-by-level canal/foraminal evaluation]\nTHORACIC CORD: [Describe cord contour and signal]',
      impressionPlaceholder: '[Enter verified thoracic spine impression]',
    },
    {
      modality: 'MRI',
      bodyPart: 'Lumbar Spine',
      title: 'MRI Lumbar Spine',
      isFavorite: true,
      techniqueText: 'Sagittal T1W, T2W, STIR and Axial T2W sequences of the lumbosacral spine.',
      findingsStructure:
        'ALIGNMENT & BONES: [Describe lumbar lordosis, vertebral alignment, marrow]\nCONUS MEDULLARIS & CAUDA EQUINA: [Describe termination level and nerve roots]\nDISCS (L1-S1): [Detail L1-L2, L2-L3, L3-L4, L4-L5, L5-S1 disc status, stenosis]\nFACET JOINTS & PARASPINAL TISSUES: [Describe arthropathy/fluid]',
      impressionPlaceholder: '[Enter verified lumbar spine impression]',
    },
    {
      modality: 'MRI',
      bodyPart: 'Whole Spine',
      title: 'MRI Whole Spine Screening',
      isFavorite: false,
      techniqueText: 'Whole-spine sagittal T2W and STIR screening with targeted axial sections.',
      findingsStructure:
        'CERVICAL REGION: [Describe findings]\nTHORACIC REGION: [Describe findings]\nLUMBOSACRAL REGION: [Describe findings]\nCORD & CANAL: [Describe overall cord/canal status]',
      impressionPlaceholder: '[Enter verified whole spine impression]',
    },
    {
      modality: 'MRI',
      bodyPart: 'Knee',
      title: 'MRI Knee Joint',
      isFavorite: false,
      techniqueText: 'Multiplanar PD-FS, T2W, and T1W sequences of the knee.',
      findingsStructure:
        'CRUCIATE LIGAMENTS (ACL/PCL): [Describe fiber integrity]\nCOLLATERAL LIGAMENTS (MCL/LCL): [Describe integrity]\nMENISCI (MEDIAL/LATERAL): [Describe horns, tears, extrusion]\nARTICULAR CARTILAGE & BONES: [Describe chondral status, marrow edema]\nJOINT EFFUSION & EXTENSOR MECHANISM: [Describe patellar/quadriceps tendon, effusion]',
      impressionPlaceholder: '[Enter verified knee MRI impression]',
    },
    {
      modality: 'MRI',
      bodyPart: 'Shoulder',
      title: 'MRI Shoulder Joint',
      isFavorite: false,
      techniqueText: 'Oblique coronal, oblique sagittal, and axial PD-FS / T1W / T2W sequences.',
      findingsStructure:
        'ROTATOR CUFF (SUPRASPINATUS, INFRASPINATUS, SUBSCAPULARIS, TERES MINOR): [Describe tendinosis/tears]\nBICEPS TENDON & LABRUM: [Describe anchor and labral contour]\nACROMIOCLAVICULAR JOINT & BURSA: [Describe impingement/bursitis]\nOSSEOUS STRUCTURES: [Describe humeral head and glenoid]',
      impressionPlaceholder: '[Enter verified shoulder MRI impression]',
    },
    {
      modality: 'MRI',
      bodyPart: 'MR Angiography',
      title: 'MR Angiography (Brain TOF)',
      isFavorite: false,
      techniqueText: '3D Time-of-Flight (TOF) MR Angiography of the intracranial arterial circulation with MIP reconstructions.',
      findingsStructure:
        'INTERNAL CAROTID ARTERIES: [Describe caliber and flow signal]\nANTERIOR & MIDDLE CEREBRAL ARTERIES: [Describe A1/A2, M1/M2 segments]\nVERTEBROBASILAR & POSTERIOR CEREBRAL ARTERIES: [Describe flow and patency]\nANEURYSM / STENOSIS EVALUATION: [Note any focal outpouching or narrowing]',
      impressionPlaceholder: '[Enter verified MRA impression]',
    },
    // CT Templates
    {
      modality: 'CT',
      bodyPart: 'Brain Plain',
      title: 'CT Brain — Non-Contrast (Plain)',
      isFavorite: true,
      techniqueText: 'Helical non-contrast CT brain with axial 3.0 mm soft tissue and bone reconstructions.',
      findingsStructure:
        'HEMORRHAGE / COLLECTION: [Assess intra-axial or extra-axial hyperdensity]\nPARENCHYMA & GRAY-WHITE DIFFERENTIATION: [Assess attenuation, focal hypodensity]\nVENTRICLES & MIDLINE: [Assess size, effacement, shift]\nPOSTERIOR FOSSA: [Assess cerebellum and brainstem]\nBONES & SINUSES: [Assess calvarium, skull base, paranasal sinuses]',
      impressionPlaceholder: '[Enter verified CT Brain impression]',
    },
    {
      modality: 'CT',
      bodyPart: 'HRCT Chest',
      title: 'HRCT Chest (High Resolution)',
      isFavorite: true,
      techniqueText: 'Thin-section (1.0–1.25 mm) high-resolution CT chest in end-inspiration.',
      findingsStructure:
        'LUNG PARENCHYMA: [Describe ground-glass, consolidation, reticulation, nodules, emphysema]\nAIRWAYS: [Describe trachea, bronchi, bronchiectasis, wall thickening]\nPLEURA & FISSURES: [Describe effusion, thickening, pneumothorax]\nMEDIASTINUM & HEART: [Describe lymph nodes, cardiac size, great vessels]\nCHEST WALL & UPPER ABDOMEN: [Describe osseous/visualized upper abdominal structures]',
      impressionPlaceholder: '[Enter verified HRCT Chest impression]',
    },
    {
      modality: 'CT',
      bodyPart: 'Abdomen & Pelvis',
      title: 'CT Abdomen & Pelvis',
      isFavorite: false,
      techniqueText: 'Multi-slice helical CT of the abdomen and pelvis with coronal and sagittal reformats.',
      findingsStructure:
        'LIVER & BILIARY TREE: [Describe size, attenuation, focal lesions, ducts]\nGALLBLADDER, PANCREAS & SPLEEN: [Describe morphology]\nKIDNEYS, ADRENALS & URETERS: [Describe calculi, hydronephrosis, lesions]\nBOWEL & PERITONEUM: [Describe caliber, wall thickening, free fluid/air]\nPELVIC ORGANS & LYMPH NODES: [Describe urinary bladder, adnexa/prostate, nodes]',
      impressionPlaceholder: '[Enter verified CT Abdomen & Pelvis impression]',
    },
    {
      modality: 'CT',
      bodyPart: 'KUB',
      title: 'CT KUB (Non-Contrast Stone Protocol)',
      isFavorite: false,
      techniqueText: 'Low-dose non-contrast helical CT from upper poles of kidneys through pubic symphysis.',
      findingsStructure:
        'RIGHT KIDNEY & URETER: [Describe calculi size/HU/location, hydronephrosis]\nLEFT KIDNEY & URETER: [Describe calculi size/HU/location, hydronephrosis]\nURINARY BLADDER: [Describe wall thickness, intraluminal calculi]\nINCIDENTAL FINDINGS: [Note any extra-urinary findings]',
      impressionPlaceholder: '[Enter verified CT KUB impression]',
    },
    {
      modality: 'CT',
      bodyPart: 'Trauma',
      title: 'CT Trauma Poly-Scan',
      isFavorite: false,
      techniqueText: 'Rapid trauma protocol helical CT with multiplanar bone and soft-tissue reformats.',
      findingsStructure:
        'INTRACRANIAL / CERVICAL: [Assess hemorrhage, herniation, fracture]\nTHORAX: [Assess pneumothorax, hemothorax, rib/sternal fractures, aorta]\nABDOMEN / PELVIS: [Assess solid organ laceration, hemoperitoneum, pelvic ring]',
      impressionPlaceholder: '[Enter verified trauma impression — document critical findings communication]',
    },
    // X-Ray Templates
    {
      modality: 'X-Ray',
      bodyPart: 'Chest',
      title: 'X-Ray Chest (PA / AP View)',
      isFavorite: true,
      techniqueText: 'Digital Chest Radiograph — PA/AP projection.',
      findingsStructure:
        'LUNGS & PLEURA: [Describe lucency, infiltrates, CP angles, pleural space]\nHEART & MEDIASTINUM: [Describe cardiothoracic ratio, aortic knuckle, hila]\nBONES & SOFT TISSUES: [Describe ribs, clavicles, diaphragm]',
      impressionPlaceholder: '[Enter verified Chest X-Ray impression]',
    },
    {
      modality: 'X-Ray',
      bodyPart: 'Lumbar Spine',
      title: 'X-Ray Lumbar Spine (AP & Lateral)',
      isFavorite: false,
      techniqueText: 'Digital AP and Lateral radiographs of the lumbosacral spine.',
      findingsStructure:
        'ALIGNMENT: [Describe lordosis, spondylolisthesis, scoliosis]\nVERTEBRAL BODIES & DISC SPACES: [Describe height, osteophytes, endplates]\nPEDICLES & SI JOINTS: [Describe integrity and joint spaces]',
      impressionPlaceholder: '[Enter verified Lumbar Spine X-Ray impression]',
    },
    {
      modality: 'X-Ray',
      bodyPart: 'Knee',
      title: 'X-Ray Knee (AP & Lateral)',
      isFavorite: false,
      techniqueText: 'Weight-bearing AP and Lateral radiographs of the knee joint.',
      findingsStructure:
        'JOINT SPACES: [Describe medial, lateral, patellofemoral compartments]\nBONES & ALIGNMENT: [Describe fracture, osteophytes, subchondral sclerosis]\nSOFT TISSUES: [Describe suprapatellar effusion or calcifications]',
      impressionPlaceholder: '[Enter verified Knee X-Ray impression]',
    },
  ]);

  // 9. Bongo IQ Windows Desktop DICOM Connectors
  await db.insert(devices).values([
    {
      deviceCode: 'BIQ-CONN-CNC01',
      deviceName: 'City Neuro 3T MRI Gateway',
      organizationId: cityNeuro.id,
      branchId: branchMain.id,
      aeTitle: 'BONGO_CNC_MRI01',
      dicomPort: 11112,
      pacsDestination: 'ORTHANC_CENTRAL_TLS',
      watchFolder: 'C:\\BongoIQ\\Incoming\\MRI_3T',
      status: 'Online',
      transferredStudies: 1482,
      failedTransfers: 0,
      connectorVersion: '1.0.0',
      lastHeartbeatAt: new Date(now - 40 * 1000),
    },
    {
      deviceCode: 'BIQ-CONN-CNC02',
      deviceName: 'City Neuro CT & X-Ray Bridge',
      organizationId: cityNeuro.id,
      branchId: branchSouth.id,
      aeTitle: 'BONGO_CNC_CT02',
      dicomPort: 11113,
      pacsDestination: 'ORTHANC_CENTRAL_TLS',
      watchFolder: 'C:\\BongoIQ\\Incoming\\CT_Suite',
      status: 'Online',
      transferredStudies: 964,
      failedTransfers: 2,
      connectorVersion: '1.0.0',
      lastHeartbeatAt: new Date(now - 90 * 1000),
    },
    {
      deviceCode: 'BIQ-CONN-BAI01',
      deviceName: 'Bengal Apex Salt Lake PACS Node',
      organizationId: bengalApex.id,
      branchId: branchSaltLake.id,
      aeTitle: 'BONGO_BAI_SL5',
      dicomPort: 11112,
      pacsDestination: 'ORTHANC_CENTRAL_TLS',
      watchFolder: 'D:\\DICOM_Export\\BongoIQ',
      status: 'Syncing',
      transferredStudies: 618,
      failedTransfers: 1,
      connectorVersion: '1.0.0',
      lastHeartbeatAt: new Date(now - 25 * 1000),
    },
    {
      deviceCode: 'BIQ-CONN-HIC01',
      deviceName: 'Howrah Neuro Console Connector',
      organizationId: howrahImaging.id,
      branchId: branchHowrah.id,
      aeTitle: 'BONGO_HIC_GT01',
      dicomPort: 11114,
      pacsDestination: 'ORTHANC_CENTRAL_TLS',
      watchFolder: 'C:\\BongoIQ\\DICOM_Drop',
      status: 'Offline',
      transferredStudies: 312,
      failedTransfers: 4,
      connectorVersion: '1.0.0',
      lastHeartbeatAt: hoursAgo(3.5),
    },
  ]);

  // 10. Billing Invoices
  await db.insert(invoices).values([
    {
      invoiceNumber: 'INV-BIQ-2026-1101',
      organizationId: cityNeuro.id,
      billingPeriod: 'November 2026',
      studyCount: 142,
      subtotalInr: 72400,
      gstPercent: 18,
      totalInr: 85432,
      status: 'Paid',
      dueDate: '2026-12-10',
      paidAt: hoursAgo(96),
    },
    {
      invoiceNumber: 'INV-BIQ-2026-1201',
      organizationId: cityNeuro.id,
      billingPeriod: 'December 2026 (MTD)',
      studyCount: 128,
      subtotalInr: 64850,
      gstPercent: 18,
      totalInr: 76523,
      status: 'Issued',
      dueDate: '2027-01-10',
    },
    {
      invoiceNumber: 'INV-BIQ-2026-1202',
      organizationId: bengalApex.id,
      billingPeriod: 'December 2026 (MTD)',
      studyCount: 84,
      subtotalInr: 41200,
      gstPercent: 18,
      totalInr: 48616,
      status: 'Issued',
      dueDate: '2027-01-10',
    },
    {
      invoiceNumber: 'INV-BIQ-2026-1103',
      organizationId: howrahImaging.id,
      billingPeriod: 'November 2026',
      studyCount: 53,
      subtotalInr: 23850,
      gstPercent: 18,
      totalInr: 28143,
      status: 'Overdue',
      dueDate: '2026-12-05',
    },
  ]);

  // 11. Notifications
  await db.insert(notifications).values([
    {
      organizationId: cityNeuro.id,
      type: 'report_ready',
      title: 'Final Report Delivered — BQ-000782',
      message: 'CT Brain (Plain) for Subho Mitra has been signed and is ready for PDF download.',
      relatedOrderId: ord782.id,
      isRead: false,
    },
    {
      organizationId: cityNeuro.id,
      type: 'critical_finding',
      title: 'STAT Critical Finding Acknowledged — BQ-000780',
      message: 'CT Brain (Stroke Protocol) critical alert acknowledged by Dr. A. Chatterjee.',
      relatedOrderId: ord780.id,
      isRead: false,
    },
    {
      organizationId: cityNeuro.id,
      type: 'urgent',
      title: 'Urgent MRI Brain In Reporting — BQ-000784',
      message: 'Amit Das (42/M) assigned to Dr. Arindam Saha. Target TAT: 90 mins.',
      relatedOrderId: ord784.id,
      isRead: false,
    },
    {
      organizationId: howrahImaging.id,
      type: 'device',
      title: 'Desktop Connector Offline — BIQ-CONN-HIC01',
      message: 'Howrah Neuro Console Connector missed heartbeat for >3 hours.',
      isRead: false,
    },
  ]);

  // 12. Audit Logs
  await db.insert(auditLogs).values([
    {
      actorUserId: radArindam.id,
      actorEmail: radArindam.email,
      actorRole: radArindam.role,
      action: 'REPORT_SIGNED',
      resourceType: 'report',
      resourceId: 'BQ-000782',
      details: 'Finalized v1 clinical report with verification hash BIQ-' + hash782,
    },
    {
      actorUserId: radArindam.id,
      actorEmail: radArindam.email,
      actorRole: radArindam.role,
      action: 'CRITICAL_FINDING_COMMUNICATED',
      resourceType: 'order',
      resourceId: 'BQ-000780',
      details: 'STAT stroke alert communicated and acknowledged by Dr. A. Chatterjee',
    },
    {
      actorEmail: 'connector@cityneuro.bongoiq.local',
      actorRole: 'DICOM Connector',
      action: 'STUDY_RECEIVED_STOW_RS',
      resourceType: 'study',
      resourceId: 'BQ-000784',
      details: 'Validated 84 DICOM instances across 3 neuroimaging series',
    },
  ]);

  // Ensure radArindam's email check isn't unused
  await db.select().from(organizations).where(eq(organizations.id, cityNeuro.id)).limit(1);

  await ensureCustomerSeedData();
}

async function ensureCustomerSeedData(): Promise<void> {
  const existingAppts = await db.select({ value: count() }).from(appointments);
  if ((existingAppts[0]?.value ?? 0) === 0) {
    const allOrgs = await db.select().from(organizations).orderBy(organizations.id);
    const allBranches = await db.select().from(branches).orderBy(branches.id);
    const firstOrg = allOrgs[0];
    if (firstOrg) {
      const secondOrg = allOrgs[1] ?? firstOrg;
      const firstBranch = allBranches.find((b) => b.organizationId === firstOrg.id) ?? null;
      const secondBranch = allBranches.find((b) => b.organizationId === secondOrg.id) ?? null;
      const tomorrow = new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10);
      const nextWeek = new Date(Date.now() + 4 * 24 * 3600 * 1000).toISOString().slice(0, 10);
      const lastWeek = new Date(Date.now() - 5 * 24 * 3600 * 1000).toISOString().slice(0, 10);

      await db.insert(appointments).values([
        {
          bookingCode: 'BK-2026-8410',
          organizationId: firstOrg.id,
          branchId: firstBranch?.id ?? null,
          patientName: 'Amit Das',
          patientAge: 42,
          patientSex: 'M',
          patientPhone: '9830100784',
          modality: 'MRI',
          bodyPart: 'Brain (Follow-up)',
          studyDescription: 'MRI Brain Follow-up (3T)',
          referringPhysician: 'Dr. S. Mukherjee',
          clinicalNotes: 'Follow-up neuroimaging after 3-week headache therapy.',
          preferredDate: tomorrow,
          timeSlot: '10:30 AM - 11:00 AM',
          estimatedAmountInr: 4500,
          paymentStatus: 'Paid',
          status: 'Confirmed',
        },
        {
          bookingCode: 'BK-2026-8412',
          organizationId: secondOrg.id,
          branchId: secondBranch?.id ?? null,
          patientName: 'Rina Sarkar',
          patientAge: 36,
          patientSex: 'F',
          patientPhone: '9830100783',
          modality: 'CT',
          bodyPart: 'Cervical Spine',
          studyDescription: 'CT Cervical Spine 3D Reformat',
          referringPhysician: 'Dr. P. Bhattacharya',
          clinicalNotes: 'Bony alignment assessment prior to orthopedic consultation.',
          preferredDate: nextWeek,
          timeSlot: '02:00 PM - 02:30 PM',
          estimatedAmountInr: 2800,
          paymentStatus: 'Pending',
          status: 'Scheduled',
        },
        {
          bookingCode: 'BK-2026-8395',
          organizationId: firstOrg.id,
          branchId: firstBranch?.id ?? null,
          patientName: 'Subho Mitra',
          patientAge: 58,
          patientSex: 'M',
          patientPhone: '9830100782',
          modality: 'CT',
          bodyPart: 'Brain',
          studyDescription: 'CT Brain (Plain)',
          referringPhysician: 'Dr. R. Bose',
          clinicalNotes: 'Completed STAT scan; finalized PDF report delivered.',
          preferredDate: lastWeek,
          timeSlot: '09:00 AM - 09:30 AM',
          estimatedAmountInr: 2200,
          paymentStatus: 'Paid',
          status: 'Completed',
        },
      ]);
    }
  }

  const existingTickets = await db.select({ value: count() }).from(supportTickets);
  if ((existingTickets[0]?.value ?? 0) === 0) {
    const allOrgs = await db.select().from(organizations).orderBy(organizations.id);
    await db.insert(supportTickets).values([
      {
        ticketCode: 'SUP-BIQ-1041',
        organizationId: allOrgs[0]?.id ?? null,
        category: 'Report Inquiry',
        subject: 'Requesting DICOM CD / Digital Viewer Link for BQ-000782',
        message: 'Please confirm how my consulting neurologist can verify the QR hash on my CT Brain report.',
        accessionNumber: 'BQ-000782',
        phone: '9002413094',
        status: 'Resolved',
        resolutionNote: 'Verification hash BIQ-active on Customer Verify tab and full-screen DICOM viewer enabled.',
      },
    ]);
  }
}

