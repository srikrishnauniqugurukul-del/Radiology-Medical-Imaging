// src/lib/dicomEngine.ts
import dicomParser from 'dicom-parser';
import JSZip from 'jszip';

export type PlaneType = 'Axial' | 'Sagittal' | 'Coronal';
export type ProjectionMode = 'Normal' | 'MIP' | 'MinIP' | 'AvgIP';

export interface Volume3D {
  id: string;
  width: number;  // X (Left-Right)
  height: number; // Y (Anterior-Posterior)
  depth: number;  // Z (Inferior-Superior)
  data: Int16Array;
  modality: string;
  isCT: boolean; // True -> Hounsfield Units (HU), False -> Signal Intensity (SI)
  pixelSpacingX: number; // mm
  pixelSpacingY: number; // mm
  sliceThickness: number; // mm
  calibrated: boolean;
  defaultWW: number;
  defaultWL: number;
  orientationCosines: [number, number, number, number, number, number];
  sourceLabel: string;
}

export interface ParsedDicomFile {
  fileName: string;
  valid: boolean;
  error?: string;
  patientName: string;
  patientId: string;
  studyInstanceUid: string;
  seriesInstanceUid: string;
  sopInstanceUid: string;
  modality: string;
  bodyPart: string;
  seriesDescription: string;
  seriesNumber: number;
  instanceNumber: number;
  rows: number;
  columns: number;
  pixelSpacingX: number;
  pixelSpacingY: number;
  sliceThickness: number;
  windowWidth: number;
  windowCenter: number;
  rescaleSlope: number;
  rescaleIntercept: number;
  trMs?: number;
  teMs?: number;
  kvp?: number;
  orientationCosines: string;
  pixelData?: Int16Array;
}

// Client-side session cache for freshly uploaded real DICOM Part 10 volumes
const uploadedVolumeRegistry = new Map<string, Volume3D>();

export function registerUploadedVolume(studyUid: string, volume: Volume3D): void {
  uploadedVolumeRegistry.set(studyUid, volume);
}

export function getUploadedVolume(studyUid: string | null | undefined): Volume3D | undefined {
  if (!studyUid) return undefined;
  return uploadedVolumeRegistry.get(studyUid);
}

// Real DICOM Part 10 parser (supports .dcm files & .zip archives)
export async function parseDicomFiles(files: File[]): Promise<{
  parsed: ParsedDicomFile[];
  duplicates: number;
  corrupted: number;
  mismatchedPatients: boolean;
  studyUids: string[];
}> {
  const rawBuffers: { name: string; bytes: Uint8Array }[] = [];

  for (const file of files) {
    if (file.name.toLowerCase().endsWith('.zip')) {
      try {
        const zip = await JSZip.loadAsync(file);
        const entries = Object.values(zip.files).filter((entry) => !entry.dir);
        for (const entry of entries) {
          if (entry.name.startsWith('__MACOSX')) continue;
          const arr = await entry.async('uint8array');
          rawBuffers.push({ name: entry.name, bytes: arr });
        }
      } catch {
        rawBuffers.push({ name: file.name, bytes: new Uint8Array(0) });
      }
    } else {
      const buf = await file.arrayBuffer();
      rawBuffers.push({ name: file.name, bytes: new Uint8Array(buf) });
    }
  }

  const parsed: ParsedDicomFile[] = [];
  const seenSop = new Set<string>();
  let duplicates = 0;
  let corrupted = 0;

  for (const item of rawBuffers) {
    if (item.bytes.length < 132) {
      corrupted++;
      parsed.push({
        fileName: item.name,
        valid: false,
        error: 'File too small or invalid DICOM Part 10 preamble',
        patientName: '',
        patientId: '',
        studyInstanceUid: '',
        seriesInstanceUid: '',
        sopInstanceUid: '',
        modality: '',
        bodyPart: '',
        seriesDescription: '',
        seriesNumber: 1,
        instanceNumber: 1,
        rows: 0,
        columns: 0,
        pixelSpacingX: 0,
        pixelSpacingY: 0,
        sliceThickness: 0,
        windowWidth: 1000,
        windowCenter: 500,
        rescaleSlope: 1,
        rescaleIntercept: 0,
        orientationCosines: '1\\0\\0\\0\\1\\0',
      });
      continue;
    }

    try {
      const dataSet = dicomParser.parseDicom(item.bytes);
      const sopUid = dataSet.string('x00080018') || `SOP-${item.name}`;
      if (seenSop.has(sopUid)) {
        duplicates++;
        continue;
      }
      seenSop.add(sopUid);

      const modality = dataSet.string('x00080060') || 'OT';
      const rows = dataSet.uint16('x00280010') || 0;
      const columns = dataSet.uint16('x00280011') || 0;
      const bitsAllocated = dataSet.uint16('x00280100') || 16;
      const pixelRep = dataSet.uint16('x00280103') || 0;
      const slope = parseFloat(dataSet.string('x00281053') || '1') || 1;
      const intercept = parseFloat(dataSet.string('x00281052') || '0') || 0;

      const spacingStr = dataSet.string('x00280030') || '';
      const spacingParts = spacingStr.split('\\').map((n) => parseFloat(n));
      const pixelSpacingY = Number.isFinite(spacingParts[0]) ? spacingParts[0] : 0;
      const pixelSpacingX = Number.isFinite(spacingParts[1]) ? spacingParts[1] : pixelSpacingY;

      const wwRaw = (dataSet.string('x00281051') || '').split('\\')[0];
      const wcRaw = (dataSet.string('x00281050') || '').split('\\')[0];
      const windowWidth = parseFloat(wwRaw) || (modality === 'CT' ? 400 : 1200);
      const windowCenter = parseFloat(wcRaw) || (modality === 'CT' ? 40 : 600);

      let pixelData: Int16Array | undefined;
      const pixelElement = dataSet.elements['x7fe00010'];
      if (pixelElement && rows > 0 && columns > 0) {
        const count = rows * columns;
        pixelData = new Int16Array(count);
        const offset = pixelElement.dataOffset;
        const view = new DataView(item.bytes.buffer, item.bytes.byteOffset + offset, Math.min(pixelElement.length, item.bytes.byteLength - offset));
        if (bitsAllocated === 16) {
          for (let i = 0; i < count && i * 2 + 1 < view.byteLength; i++) {
            const rawVal = pixelRep === 1 ? view.getInt16(i * 2, true) : view.getUint16(i * 2, true);
            pixelData[i] = Math.round(rawVal * slope + intercept);
          }
        } else {
          for (let i = 0; i < count && i < view.byteLength; i++) {
            pixelData[i] = Math.round(view.getUint8(i) * slope + intercept);
          }
        }
      }

      parsed.push({
        fileName: item.name,
        valid: true,
        patientName: (dataSet.string('x00100010') || 'DE-IDENTIFIED').replace(/\^/g, ' ').trim(),
        patientId: dataSet.string('x00100020') || 'ANON-ID',
        studyInstanceUid: dataSet.string('x0020000d') || '',
        seriesInstanceUid: dataSet.string('x0020000e') || '',
        sopInstanceUid: sopUid,
        modality,
        bodyPart: dataSet.string('x00180015') || 'GENERAL',
        seriesDescription: dataSet.string('x0008103e') || `${modality} Series`,
        seriesNumber: parseInt(dataSet.string('x00200011') || '1', 10) || 1,
        instanceNumber: parseInt(dataSet.string('x00200013') || String(parsed.length + 1), 10) || parsed.length + 1,
        rows,
        columns,
        pixelSpacingX,
        pixelSpacingY,
        sliceThickness: parseFloat(dataSet.string('x00180050') || '3') || 3,
        windowWidth,
        windowCenter,
        rescaleSlope: slope,
        rescaleIntercept: intercept,
        trMs: parseFloat(dataSet.string('x00180080') || '') || undefined,
        teMs: parseFloat(dataSet.string('x00180081') || '') || undefined,
        kvp: parseFloat(dataSet.string('x00180060') || '') || undefined,
        orientationCosines: dataSet.string('x00200037') || '1\\0\\0\\0\\1\\0',
        pixelData,
      });
    } catch {
      corrupted++;
      parsed.push({
        fileName: item.name,
        valid: false,
        error: 'Corrupted DICOM structure or unsupported encapsulated transfer syntax',
        patientName: '',
        patientId: '',
        studyInstanceUid: '',
        seriesInstanceUid: '',
        sopInstanceUid: '',
        modality: '',
        bodyPart: '',
        seriesDescription: '',
        seriesNumber: 1,
        instanceNumber: 1,
        rows: 0,
        columns: 0,
        pixelSpacingX: 0,
        pixelSpacingY: 0,
        sliceThickness: 0,
        windowWidth: 1000,
        windowCenter: 500,
        rescaleSlope: 1,
        rescaleIntercept: 0,
        orientationCosines: '1\\0\\0\\0\\1\\0',
      });
    }
  }

  const validFiles = parsed.filter((p) => p.valid);
  const uniquePatients = new Set(validFiles.map((p) => p.patientId).filter(Boolean));
  const uniqueStudies = Array.from(new Set(validFiles.map((p) => p.studyInstanceUid).filter(Boolean)));

  return {
    parsed,
    duplicates,
    corrupted,
    mismatchedPatients: uniquePatients.size > 1,
    studyUids: uniqueStudies,
  };
}

// Build a real 3D Volume3D from parsed multi-slice DICOM files
export function buildVolumeFromParsedDicoms(parsed: ParsedDicomFile[]): Volume3D | null {
  const valid = parsed
    .filter((p) => p.valid && p.pixelData && p.rows > 0 && p.columns > 0)
    .sort((a, b) => a.instanceNumber - b.instanceNumber);
  if (valid.length === 0) return null;

  const first = valid[0];
  const width = first.columns;
  const height = first.rows;
  const sameDim = valid.filter((v) => v.columns === width && v.rows === height);
  const depth = sameDim.length;
  const data = new Int16Array(width * height * depth);

  for (let z = 0; z < depth; z++) {
    const slice = sameDim[z].pixelData!;
    data.set(slice, z * width * height);
  }

  const cosinesRaw = first.orientationCosines.split('\\').map((n) => parseFloat(n));
  const cosines: [number, number, number, number, number, number] =
    cosinesRaw.length === 6 && cosinesRaw.every(Number.isFinite)
      ? [cosinesRaw[0], cosinesRaw[1], cosinesRaw[2], cosinesRaw[3], cosinesRaw[4], cosinesRaw[5]]
      : [1, 0, 0, 0, 1, 0];

  const calibrated = first.pixelSpacingX > 0 && first.pixelSpacingY > 0;

  return {
    id: first.studyInstanceUid || `uploaded-${Date.now()}`,
    width,
    height,
    depth,
    data,
    modality: first.modality,
    isCT: first.modality === 'CT',
    pixelSpacingX: calibrated ? first.pixelSpacingX : 1,
    pixelSpacingY: calibrated ? first.pixelSpacingY : 1,
    sliceThickness: first.sliceThickness || 3,
    calibrated,
    defaultWW: first.windowWidth,
    defaultWL: first.windowCenter,
    orientationCosines: cosines,
    sourceLabel: `Uploaded DICOM (${depth} slice${depth > 1 ? 's' : ''})`,
  };
}

// Memoized cache for calibrated synthetic 3D volumes (true 3D scalar fields for genuine MPR!)
const syntheticVolumeCache = new Map<string, Volume3D>();

export function getOrBuildVolume(volumeProfile: string, studyUid?: string | null): Volume3D {
  if (studyUid && uploadedVolumeRegistry.has(studyUid)) {
    return uploadedVolumeRegistry.get(studyUid)!;
  }
  if (syntheticVolumeCache.has(volumeProfile)) {
    return syntheticVolumeCache.get(volumeProfile)!;
  }

  const W = 128;
  const H = 128;
  const D = 64;
  const data = new Int16Array(W * H * D);

  const isCT = volumeProfile.startsWith('ct_');
  const isXRay = volumeProfile.startsWith('xray_');
  const isSpine = volumeProfile.includes('spine');
  const isChest = volumeProfile.includes('chest');
  const isFlair = volumeProfile.includes('flair');
  const isStroke = volumeProfile.includes('stroke');

  // Deterministic pseudo-noise for realistic tissue granularity (never Math.random flicker)
  const hashNoise = (x: number, y: number, z: number) => {
    const n = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
    return n - Math.floor(n) - 0.5;
  };

  for (let z = 0; z < D; z++) {
    const nz = (z - D / 2) / (D / 2); // -1 (inferior) to +1 (superior)
    for (let y = 0; y < H; y++) {
      const ny = (y - H / 2) / (H / 2); // -1 (anterior) to +1 (posterior)
      for (let x = 0; x < W; x++) {
        const nx = (x - W / 2) / (W / 2); // -1 (right) to +1 (left)
        const idx = z * W * H + y * W + x;
        const grain = hashNoise(x, y, z);

        if (isXRay) {
          // 2D-like AP/PA thoracic projection encoded across depth for smooth viewing
          const bodyDist = (nx * nx) / 0.72 + (ny * ny) / 0.88;
          let val = 180; // Air background
          if (bodyDist < 1.0) {
            val = 650; // Soft tissue torso
            // Left & right lung fields (darker/radiolucent)
            const leftLung = ((nx + 0.31) * (nx + 0.31)) / 0.11 + ((ny + 0.04) * (ny + 0.04)) / 0.38;
            const rightLung = ((nx - 0.31) * (nx - 0.31)) / 0.11 + ((ny + 0.04) * (ny + 0.04)) / 0.38;
            if (leftLung < 1.0 || rightLung < 1.0) {
              val = 340 + 60 * Math.sin(ny * 26) * Math.cos(nx * 5); // Lung markings + posterior ribs
            }
            // Spine column
            if (Math.abs(nx) < 0.085) {
              val = 1550 + 180 * Math.cos(ny * 32);
            }
            // Cardiac silhouette (left-shifted)
            const heart = ((nx - 0.12) * (nx - 0.12)) / 0.055 + ((ny - 0.18) * (ny - 0.18)) / 0.09;
            if (heart < 1.0) val = 1480;
            // Clavicles
            if (Math.abs(ny + 0.45 + 0.12 * Math.abs(nx)) < 0.032 && Math.abs(nx) < 0.58) {
              val = 1850;
            }
            // Hemidiaphragm domes
            if (ny > 0.42 - 0.08 * Math.cos((nx + 0.3) * 4)) {
              val = Math.max(val, 1380);
            }
          }
          data[idx] = Math.round(val + grain * 35);
          continue;
        }

        if (isChest) {
          // True 3D CT Chest (Hounsfield Units!)
          const thorax = (nx * nx) / 0.72 + (ny * ny) / 0.48;
          if (thorax > 1.0) {
            data[idx] = -1000; // Air
            continue;
          }
          let hu = 40; // Chest wall soft tissue
          // Ribs ring
          if (thorax > 0.78 && thorax < 0.90 && Math.sin(z * 0.95 + ny * 2.2) > 0.35) {
            hu = 680;
          }
          // Thoracic vertebral body posteriorly
          const vert = (nx * nx) / 0.018 + ((ny - 0.32) * (ny - 0.32)) / 0.016;
          if (vert < 1.0) {
            hu = 520 + grain * 60;
          }
          // Left & right lungs
          const lungL = ((nx + 0.32) * (nx + 0.32)) / 0.12 + (ny * ny) / 0.24 + (nz * nz) / 1.15;
          const lungR = ((nx - 0.32) * (nx - 0.32)) / 0.12 + (ny * ny) / 0.24 + (nz * nz) / 1.15;
          if (lungL < 1.0 || lungR < 1.0) {
            const vessels = Math.sin(nx * 24 + nz * 8) * Math.cos(ny * 24 - nz * 6);
            hu = -780 + (vessels > 0.62 ? 280 : 0) + grain * 45;
          }
          // Heart / Mediastinum
          const heart = ((nx - 0.06) * (nx - 0.06)) / 0.055 + ((ny + 0.08) * (ny + 0.08)) / 0.055 + ((nz + 0.15) * (nz + 0.15)) / 0.35;
          if (heart < 1.0) hu = 52 + grain * 10;
          // Trachea / Bronchi air column
          const trachea = (nx * nx) / 0.004 + ((ny + 0.04) * (ny + 0.04)) / 0.004;
          if (trachea < 1.0 && nz > 0.05) hu = -960;
          data[idx] = Math.round(hu);
          continue;
        }

        if (isSpine) {
          // True 3D Cervical Spine MRI T2
          const neck = (nx * nx) / 0.36 + (ny * ny) / 0.42;
          if (neck > 1.0) {
            data[idx] = 20;
            continue;
          }
          let si = 360; // Paraspinal muscle
          // Vertebral bodies stack along Z
          const inBodyXY = (nx * nx) / 0.045 + ((ny + 0.06) * (ny + 0.06)) / 0.035;
          const levelWave = Math.sin(z * 0.58);
          if (inBodyXY < 1.0) {
            si = levelWave > -0.58 ? 420 + grain * 30 : 880 + grain * 25; // Vertebral marrow vs bright T2 intervertebral disc
          }
          // Spinal canal (bright CSF on T2) + dark spinal cord inside
          const canal = (nx * nx) / 0.02 + ((ny - 0.18) * (ny - 0.18)) / 0.018;
          if (canal < 1.0) {
            const cord = (nx * nx) / 0.007 + ((ny - 0.18) * (ny - 0.18)) / 0.0065;
            si = cord < 1.0 ? 310 + grain * 18 : 1020 + grain * 20;
          }
          // Spinous processes posteriorly
          if (Math.abs(nx) < 0.04 && ny > 0.28 && ny < 0.62 && levelWave > 0) {
            si = 220;
          }
          data[idx] = Math.round(si);
          continue;
        }

        // True 3D Brain Volume (MRI T2 / FLAIR or CT Brain Plain / Stroke)
        const rHead = (nx * nx) / 0.54 + (ny * ny) / 0.72 + (nz * nz) / 0.82;
        if (rHead > 1.06) {
          data[idx] = isCT ? -1000 : 12;
          continue;
        }

        // Scalp + Skull Outer/Inner Table
        if (rHead > 0.90) {
          data[idx] = isCT ? Math.round(780 + grain * 80) : Math.round(rHead > 0.99 ? 540 : 95);
          continue;
        }

        // Subarachnoid CSF rim
        if (rHead > 0.83) {
          data[idx] = isCT ? 10 : isFlair ? 110 : 1040;
          continue;
        }

        // Brain Parenchyma: Gyral / Sulcal cortical folding + White Matter + Ventricles + Basal Ganglia + Brainstem
        const fold =
          Math.sin(nx * 19 + Math.cos(ny * 13 + nz * 5)) *
          Math.cos(ny * 19 - Math.sin(nx * 11 - nz * 4));
        const isCortex = rHead > 0.62 + fold * 0.08;
        const isInterhemispheric = Math.abs(nx) < 0.022 && nz > -0.15;

        // Butterfly Lateral Ventricles
        const ventLeft =
          ((nx + 0.12 - Math.abs(ny) * 0.08) ** 2) / 0.0085 +
          ((ny + 0.02) ** 2) / 0.075 +
          ((nz - 0.08) ** 2) / 0.06;
        const ventRight =
          ((nx - 0.12 + Math.abs(ny) * 0.08) ** 2) / 0.0085 +
          ((ny + 0.02) ** 2) / 0.075 +
          ((nz - 0.08) ** 2) / 0.06;
        const isVentricle = ventLeft < 1.0 || ventRight < 1.0;

        // Basal ganglia / Thalamus
        const bgL = ((nx + 0.17) ** 2) / 0.015 + ((ny + 0.04) ** 2) / 0.025 + ((nz + 0.05) ** 2) / 0.04;
        const bgR = ((nx - 0.17) ** 2) / 0.015 + ((ny + 0.04) ** 2) / 0.025 + ((nz + 0.05) ** 2) / 0.04;
        const isDeepGray = bgL < 1.0 || bgR < 1.0;

        // Cerebellum folia in inferior posterior fossa
        const isCerebellum = nz < -0.22 && ny > 0.08;

        if (isCT) {
          let hu = 30; // White matter ~28-32 HU
          if (isCortex) hu = 39; // Gray matter ~38-41 HU
          if (isDeepGray) hu = 37;
          if (isCerebellum) hu = 36 + 3 * Math.sin(ny * 36);
          if (isVentricle || isInterhemispheric) hu = 8; // CSF
          // Subtle left insular hypodensity for CT Brain Stroke demo
          if (isStroke) {
            const infarct = ((nx - 0.34) ** 2) / 0.018 + ((ny + 0.06) ** 2) / 0.022 + ((nz + 0.02) ** 2) / 0.03;
            if (infarct < 1.0) hu = 21;
          }
          data[idx] = Math.round(hu + grain * 3.5);
        } else {
          // MRI T2 / FLAIR signal intensity
          let si = 410; // White matter (darker on T2)
          if (isCortex) si = 640 + fold * 55; // Gray matter brighter on T2
          if (isDeepGray) si = 560;
          if (isCerebellum) si = 540 + 95 * Math.sin(ny * 40);
          if (isVentricle || isInterhemispheric) {
            si = isFlair ? 95 : 1080; // Bright CSF on T2, nulled on FLAIR
          }
          // Subtle sulcal CSF fingers
          if (rHead > 0.67 && fold > 0.62) {
            si = isFlair ? 150 : 940;
          }
          data[idx] = Math.round(si + grain * 22);
        }
      }
    }
  }

  const volume: Volume3D = {
    id: volumeProfile,
    width: W,
    height: H,
    depth: D,
    data,
    modality: isCT ? 'CT' : isXRay ? 'DX' : 'MR',
    isCT,
    pixelSpacingX: isXRay ? 1.8 : 1.72, // Calibrated mm per voxel for 220mm FOV across 128px
    pixelSpacingY: isXRay ? 1.8 : 1.72,
    sliceThickness: isXRay ? 1.0 : 2.8,
    calibrated: true,
    defaultWW: isCT ? (isChest ? 1500 : 80) : isXRay ? 2000 : 1122,
    defaultWL: isCT ? (isChest ? -600 : 40) : isXRay ? 1050 : 561,
    orientationCosines: [1, 0, 0, 0, 1, 0],
    sourceLabel: 'Calibrated 3D Volumetric Dataset (De-identified Demo)',
  };

  syntheticVolumeCache.set(volumeProfile, volume);
  return volume;
}

// Compute orthogonal slice dimensions and pixel spacing for Axial / Sagittal / Coronal
export function getPlaneGeometry(volume: Volume3D, plane: PlaneType) {
  if (plane === 'Axial') {
    return {
      cols: volume.width,
      rows: volume.height,
      maxSlice: volume.depth - 1,
      spacingX: volume.pixelSpacingX,
      spacingY: volume.pixelSpacingY,
      sliceThickness: volume.sliceThickness,
      // Derived from LPS direction cosines for Axial [1,0,0, 0,1,0]
      markers: { top: 'A', bottom: 'P', left: 'R', right: 'L' },
    };
  }
  if (plane === 'Sagittal') {
    return {
      cols: volume.height,
      rows: volume.depth,
      maxSlice: volume.width - 1,
      spacingX: volume.pixelSpacingY,
      spacingY: volume.sliceThickness,
      sliceThickness: volume.pixelSpacingX,
      markers: { top: 'S', bottom: 'I', left: 'A', right: 'P' },
    };
  }
  // Coronal
  return {
    cols: volume.width,
    rows: volume.depth,
    maxSlice: volume.height - 1,
    spacingX: volume.pixelSpacingX,
    spacingY: volume.sliceThickness,
    sliceThickness: volume.pixelSpacingY,
    markers: { top: 'S', bottom: 'I', left: 'R', right: 'L' },
  };
}

// Extract a 2D slice (with optional MIP / MinIP / AvgIP slab thickness) directly from the 3D volume
export function extractSlice2D(
  volume: Volume3D,
  plane: PlaneType,
  sliceIndex: number,
  projection: ProjectionMode = 'Normal',
  slabThickness = 1,
): { values: Int16Array; cols: number; rows: number } {
  const geom = getPlaneGeometry(volume, plane);
  const { cols, rows, maxSlice } = geom;
  const clamped = Math.max(0, Math.min(maxSlice, Math.round(sliceIndex)));
  const halfSlab = projection === 'Normal' ? 0 : Math.floor(Math.max(1, slabThickness) / 2);
  const startK = Math.max(0, clamped - halfSlab);
  const endK = Math.min(maxSlice, clamped + halfSlab);

  const out = new Int16Array(cols * rows);
  const { width: W, height: H, depth: D, data } = volume;

  const sampleVoxel = (x: number, y: number, z: number) => data[z * W * H + y * W + x];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let acc = 0;
      let best = projection === 'MinIP' ? 32767 : -32768;
      let count = 0;

      for (let k = startK; k <= endK; k++) {
        let v = 0;
        if (plane === 'Axial') {
          v = sampleVoxel(c, r, k);
        } else if (plane === 'Sagittal') {
          // Flip Z so Superior is at top
          v = sampleVoxel(k, c, D - 1 - r);
        } else {
          // Coronal: Flip Z so Superior is at top
          v = sampleVoxel(c, k, D - 1 - r);
        }

        if (projection === 'MIP') {
          if (v > best) best = v;
        } else if (projection === 'MinIP') {
          if (v < best) best = v;
        } else {
          acc += v;
          count++;
        }
      }

      out[r * cols + c] =
        projection === 'MIP' || projection === 'MinIP'
          ? best
          : count > 0
            ? Math.round(acc / count)
            : 0;
    }
  }

  return { values: out, cols, rows };
}

// Render 16-bit slice to RGBA ImageData using exact DICOM Window Width / Window Level LUT
export function renderSliceToImageData(
  ctx: CanvasRenderingContext2D,
  values: Int16Array,
  cols: number,
  rows: number,
  windowWidth: number,
  windowCenter: number,
  invert: boolean,
): ImageData {
  const imgData = ctx.createImageData(cols, rows);
  const buf = imgData.data;
  const ww = Math.max(1, windowWidth);
  const minVal = windowCenter - ww / 2;

  for (let i = 0; i < values.length; i++) {
    let norm = (values[i] - minVal) / ww;
    if (norm < 0) norm = 0;
    if (norm > 1) norm = 1;
    let gray = Math.round(norm * 255);
    if (invert) gray = 255 - gray;
    const p = i * 4;
    buf[p] = gray;
    buf[p + 1] = gray;
    buf[p + 2] = gray;
    buf[p + 3] = 255;
  }

  return imgData;
}

// Compute calibrated ROI pixel statistics inside a rectangle/ellipse in slice coordinates
export function computeRoiStats(
  values: Int16Array,
  cols: number,
  rows: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  shape: 'rect' | 'ellipse',
  spacingX: number,
  spacingY: number,
): { mean: number; stdDev: number; min: number; max: number; areaMm2: number; perimeterMm: number; pixelCount: number } {
  const minX = Math.max(0, Math.floor(Math.min(x0, x1)));
  const maxX = Math.min(cols - 1, Math.ceil(Math.max(x0, x1)));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1)));
  const maxY = Math.min(rows - 1, Math.ceil(Math.max(y0, y1)));

  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const rx = Math.max(0.5, Math.abs(x1 - x0) / 2);
  const ry = Math.max(0.5, Math.abs(y1 - y0) / 2);

  const samples: number[] = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (shape === 'ellipse') {
        const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        if (d > 1) continue;
      }
      samples.push(values[y * cols + x]);
    }
  }

  if (samples.length === 0) {
    return { mean: 0, stdDev: 0, min: 0, max: 0, areaMm2: 0, perimeterMm: 0, pixelCount: 0 };
  }

  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const v of samples) {
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const mean = sum / samples.length;
  let varSum = 0;
  for (const v of samples) {
    varSum += (v - mean) ** 2;
  }
  const stdDev = Math.sqrt(varSum / samples.length);

  const widthMm = Math.abs(x1 - x0) * spacingX;
  const heightMm = Math.abs(y1 - y0) * spacingY;
  const areaMm2 = shape === 'ellipse' ? Math.PI * (widthMm / 2) * (heightMm / 2) : widthMm * heightMm;
  const a = widthMm / 2;
  const b = heightMm / 2;
  const perimeterMm =
    shape === 'ellipse'
      ? Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))
      : 2 * (widthMm + heightMm);

  return { mean, stdDev, min, max, areaMm2, perimeterMm, pixelCount: samples.length };
}
