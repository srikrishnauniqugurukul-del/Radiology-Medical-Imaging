// src/lib/dicomEngine.ts
import dicomParser from 'dicom-parser';
import JSZip from 'jszip';
import {
  anonymizeDicomPart10Bytes,
  computeSliceNormalCoordinate,
  decodeDicomPixelFrame,
  describeTransferSyntax,
  isSupportedTransferSyntax,
} from './dicomCodecs';

export type PlaneType = 'Axial' | 'Sagittal' | 'Coronal';
export type ProjectionMode = 'Normal' | 'MIP' | 'MinIP' | 'AvgIP';
export type ColorMapId = 'grayscale' | 'hot_iron' | 'pet_rainbow' | 'viridis' | 'bone';
export type LutMode = 'voi_linear' | 'voi_sigmoid' | 'presentation';
export type ShutterShape = 'none' | 'circle' | 'rect';
export type Render3DPreset = 'bone' | 'vascular' | 'soft_tissue' | 'brain_surface';

export interface ImageDisplaySettings {
  colorMap: ColorMapId;
  lutMode: LutMode;
  gamma: number; // 0.4 .. 2.5 (1.0 default)
  brightness: number; // -100 .. +100 (0 default)
  contrast: number; // 0.5 .. 2.0 (1.0 default)
  interpolation: boolean;
  edgeEnhance: boolean;
  noiseReduce: boolean;
  shutter: ShutterShape;
}

export const DEFAULT_IMAGE_SETTINGS: ImageDisplaySettings = {
  colorMap: 'grayscale',
  lutMode: 'voi_linear',
  gamma: 1.0,
  brightness: 0,
  contrast: 1.0,
  interpolation: true,
  edgeEnhance: false,
  noiseReduce: false,
  shutter: 'none',
};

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
  frameTimeMs?: number;
  hasPetSuvTags?: boolean;
  suvFactor?: number;
  photometricInterpretation?: string;
  transferSyntaxUid?: string;
  studyDate?: string;
  studyDescription?: string;
  imagePositionPatient?: string;
  seriesInstanceUid?: string;
  isRealDicom?: boolean;
}

export interface ParsedDicomFile {
  fileName: string;
  valid: boolean;
  error?: string;
  rawBytes?: Uint8Array;
  anonymized?: boolean;
  patientName: string;
  patientId: string;
  patientSex: string;
  patientAge: string;
  patientBirthDate: string;
  studyDate: string;
  studyDescription: string;
  studyInstanceUid: string;
  seriesInstanceUid: string;
  sopInstanceUid: string;
  transferSyntaxUid: string;
  transferSyntaxName: string;
  photometricInterpretation: string;
  modality: string;
  bodyPart: string;
  seriesDescription: string;
  seriesNumber: number;
  instanceNumber: number;
  sliceLocation: number | null;
  imagePositionPatient: string;
  spatialCoordinate: number | null;
  rows: number;
  columns: number;
  bitsAllocated: number;
  numberOfFrames: number;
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
  frameTimeMs?: number;
  orientationCosines: string;
  pixelData?: Int16Array;
  extraFrames?: Int16Array[];
}

export interface ParsedSeriesGroup {
  seriesInstanceUid: string;
  seriesNumber: number;
  seriesDescription: string;
  modality: string;
  plane: PlaneType;
  sliceCount: number;
  rows: number;
  columns: number;
  transferSyntaxUid: string;
  photometricInterpretation: string;
  volume: Volume3D;
  instances: ParsedDicomFile[];
}

// Client-side session cache for freshly uploaded or streamed real DICOM Part 10 volumes
const uploadedVolumeRegistry = new Map<string, Volume3D>();
const uploadedSeriesVolumeRegistry = new Map<string, Volume3D>();

export function registerUploadedVolume(studyUid: string, volume: Volume3D): void {
  uploadedVolumeRegistry.set(studyUid, volume);
  if (volume.seriesInstanceUid) {
    uploadedSeriesVolumeRegistry.set(`${studyUid}::${volume.seriesInstanceUid}`, volume);
  }
}

export function registerUploadedSeriesVolume(studyUid: string, seriesUid: string, volume: Volume3D): void {
  uploadedSeriesVolumeRegistry.set(`${studyUid}::${seriesUid}`, volume);
  if (!uploadedVolumeRegistry.has(studyUid)) {
    uploadedVolumeRegistry.set(studyUid, volume);
  }
}

export function getUploadedVolume(studyUid: string | null | undefined, seriesUid?: string | null): Volume3D | undefined {
  if (!studyUid) return undefined;
  if (seriesUid) {
    const sVol = uploadedSeriesVolumeRegistry.get(`${studyUid}::${seriesUid}`);
    if (sVol) return sVol;
  }
  return uploadedVolumeRegistry.get(studyUid);
}

function makeInvalidParsedDicom(fileName: string, error: string): ParsedDicomFile {
  return {
    fileName,
    valid: false,
    error,
    patientName: '',
    patientId: '',
    patientSex: '',
    patientAge: '',
    patientBirthDate: '',
    studyDate: '',
    studyDescription: '',
    studyInstanceUid: '',
    seriesInstanceUid: '',
    sopInstanceUid: '',
    transferSyntaxUid: '',
    transferSyntaxName: '',
    photometricInterpretation: 'MONOCHROME2',
    modality: '',
    bodyPart: '',
    seriesDescription: '',
    seriesNumber: 1,
    instanceNumber: 1,
    sliceLocation: null,
    imagePositionPatient: '',
    spatialCoordinate: null,
    rows: 0,
    columns: 0,
    bitsAllocated: 16,
    numberOfFrames: 1,
    pixelSpacingX: 0,
    pixelSpacingY: 0,
    sliceThickness: 0,
    windowWidth: 1000,
    windowCenter: 500,
    rescaleSlope: 1,
    rescaleIntercept: 0,
    orientationCosines: '1\\0\\0\\0\\1\\0',
  };
}

function inferPlaneFromCosines(cosinesStr: string): PlaneType {
  const parts = cosinesStr.split('\\').map((n) => parseFloat(n));
  if (parts.length < 6 || !parts.slice(0, 6).every(Number.isFinite)) return 'Axial';
  const nx = Math.abs(parts[1] * parts[5] - parts[2] * parts[4]);
  const ny = Math.abs(parts[2] * parts[3] - parts[0] * parts[5]);
  const nz = Math.abs(parts[0] * parts[4] - parts[1] * parts[3]);
  if (nx >= ny && nx >= nz) return 'Sagittal';
  if (ny >= nx && ny >= nz) return 'Coronal';
  return 'Axial';
}

// Parse & optionally anonymize a single DICOM Part 10 byte buffer
export function parseSingleDicomBytes(
  rawInput: Uint8Array,
  fileName: string,
  options: { anonymize?: boolean; pseudoId?: string } = {},
): ParsedDicomFile {
  if (rawInput.length < 132) {
    return makeInvalidParsedDicom(fileName, 'File too small or invalid DICOM Part 10 header (<132 bytes)');
  }

  try {
    let workingBytes = rawInput;
    let didAnonymize = false;
    if (options.anonymize) {
      const anon = anonymizeDicomPart10Bytes(rawInput, options.pseudoId);
      workingBytes = anon.bytes;
      didAnonymize = true;
    }

    const dataSet = dicomParser.parseDicom(workingBytes);
    const transferSyntaxUid = (dataSet.string('x00020010') || '1.2.840.10008.1.2.1').trim();
    const syntaxCheck = isSupportedTransferSyntax(transferSyntaxUid);
    if (!syntaxCheck.supported) {
      return makeInvalidParsedDicom(fileName, syntaxCheck.reason || `Unsupported Transfer Syntax ${transferSyntaxUid}`);
    }

    const rows = dataSet.uint16('x00280010') || 0;
    const columns = dataSet.uint16('x00280011') || 0;
    if (rows <= 0 || columns <= 0) {
      return makeInvalidParsedDicom(fileName, 'Invalid DICOM Rows/Columns matrix dimensions');
    }

    const modality = (dataSet.string('x00080060') || 'OT').trim().toUpperCase();
    const photometric = (dataSet.string('x00280004') || 'MONOCHROME2').trim().toUpperCase();
    const bitsAllocated = dataSet.uint16('x00280100') || 16;
    const numberOfFrames = Math.max(1, parseInt(dataSet.string('x00280008') || '1', 10) || 1);
    const slope = parseFloat(dataSet.string('x00281053') || '1') || 1;
    const intercept = parseFloat(dataSet.string('x00281052') || '0') || 0;

    // Decode first frame + any additional multi-frame slices cleanly
    const firstFrame = decodeDicomPixelFrame(dataSet, workingBytes, transferSyntaxUid, 0);
    const extraFrames: Int16Array[] = [];
    for (let f = 1; f < numberOfFrames; f++) {
      try {
        const nextFrame = decodeDicomPixelFrame(dataSet, workingBytes, transferSyntaxUid, f);
        extraFrames.push(nextFrame.values);
      } catch {
        break;
      }
    }

    // Imager Pixel Spacing (0018,1164) fallback for X-Ray DX/CR when PixelSpacing (0028,0030) absent
    const spacingStr = dataSet.string('x00280030') || dataSet.string('x00181164') || '';
    const spacingParts = spacingStr.split('\\').map((n) => parseFloat(n));
    const pixelSpacingY = Number.isFinite(spacingParts[0]) && spacingParts[0] > 0 ? spacingParts[0] : 0;
    const pixelSpacingX = Number.isFinite(spacingParts[1]) && spacingParts[1] > 0 ? spacingParts[1] : pixelSpacingY;

    const wwRaw = (dataSet.string('x00281051') || '').split('\\')[0];
    const wcRaw = (dataSet.string('x00281050') || '').split('\\')[0];
    const dynamicSpan = Math.max(20, firstFrame.maxVal - firstFrame.minVal);
    const autoMid = Math.round((firstFrame.maxVal + firstFrame.minVal) / 2);

    const parsedWW = parseFloat(wwRaw);
    const parsedWL = parseFloat(wcRaw);
    const windowWidth = Number.isFinite(parsedWW) && parsedWW > 0 ? parsedWW : modality === 'CT' ? 400 : dynamicSpan;
    const windowCenter = Number.isFinite(parsedWL) ? parsedWL : modality === 'CT' ? 40 : autoMid;

    const orientationCosines = (dataSet.string('x00200037') || '1\\0\\0\\0\\1\\0').trim();
    const imagePositionPatient = (dataSet.string('x00200032') || '').trim();
    const sliceLocRaw = parseFloat(dataSet.string('x00201041') || '');
    const sliceLocation = Number.isFinite(sliceLocRaw) ? sliceLocRaw : null;
    const spatialCoordinate = computeSliceNormalCoordinate(orientationCosines, imagePositionPatient);

    return {
      fileName,
      valid: true,
      rawBytes: workingBytes,
      anonymized: didAnonymize,
      patientName: (dataSet.string('x00100010') || 'DE-IDENTIFIED').replace(/\^/g, ' ').trim(),
      patientId: (dataSet.string('x00100020') || 'ANON-ID').trim(),
      patientSex: (dataSet.string('x00100040') || '').trim(),
      patientAge: (dataSet.string('x00101010') || '').trim(),
      patientBirthDate: (dataSet.string('x00100030') || '').trim(),
      studyDate: (dataSet.string('x00080020') || '').trim(),
      studyDescription: (dataSet.string('x00081030') || '').trim(),
      studyInstanceUid: (dataSet.string('x0020000d') || '').trim(),
      seriesInstanceUid: (dataSet.string('x0020000e') || '').trim(),
      sopInstanceUid: (dataSet.string('x00080018') || `SOP-${fileName}`).trim(),
      transferSyntaxUid,
      transferSyntaxName: describeTransferSyntax(transferSyntaxUid),
      photometricInterpretation: photometric,
      modality,
      bodyPart: (dataSet.string('x00180015') || 'GENERAL').trim(),
      seriesDescription: (dataSet.string('x0008103e') || `${modality} Series`).trim(),
      seriesNumber: parseInt(dataSet.string('x00200011') || '1', 10) || 1,
      instanceNumber: parseInt(dataSet.string('x00200013') || '1', 10) || 1,
      sliceLocation,
      imagePositionPatient,
      spatialCoordinate,
      rows,
      columns,
      bitsAllocated,
      numberOfFrames,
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
      frameTimeMs: parseFloat(dataSet.string('x00181063') || '') || undefined,
      orientationCosines,
      pixelData: firstFrame.values,
      extraFrames: extraFrames.length > 0 ? extraFrames : undefined,
    };
  } catch (err) {
    return makeInvalidParsedDicom(
      fileName,
      err instanceof Error ? err.message : 'Corrupted DICOM structure or unsupported encapsulated transfer syntax',
    );
  }
}

// Real DICOM Part 10 parser (supports .dcm files & .zip archives + multi-series grouping)
export async function parseDicomFiles(
  files: File[],
  options: { anonymize?: boolean } = {},
): Promise<{
  parsed: ParsedDicomFile[];
  duplicates: number;
  corrupted: number;
  mismatchedPatients: boolean;
  studyUids: string[];
  seriesGroups: ParsedSeriesGroup[];
}> {
  const rawBuffers: { name: string; bytes: Uint8Array }[] = [];

  for (const file of files) {
    if (file.name.toLowerCase().endsWith('.zip')) {
      try {
        const zipArr = await file.arrayBuffer();
        const zip = await JSZip.loadAsync(zipArr);
        const entries = Object.values(zip.files).filter((entry) => !entry.dir);
        for (const entry of entries) {
          if (entry.name.startsWith('__MACOSX') || entry.name.endsWith('DICOMDIR')) continue;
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
  const sessionPseudoId = `ANON-${Math.floor(100000 + Math.random() * 899999)}`;

  for (const item of rawBuffers) {
    const res = parseSingleDicomBytes(item.bytes, item.name, {
      anonymize: options.anonymize,
      pseudoId: sessionPseudoId,
    });
    if (!res.valid) {
      corrupted++;
      parsed.push(res);
      continue;
    }
    if (seenSop.has(res.sopInstanceUid)) {
      duplicates++;
      continue;
    }
    seenSop.add(res.sopInstanceUid);
    parsed.push(res);
  }

  const validFiles = parsed.filter((p) => p.valid);
  const uniquePatients = new Set(validFiles.map((p) => p.patientId).filter(Boolean));
  const uniqueStudies = Array.from(new Set(validFiles.map((p) => p.studyInstanceUid).filter(Boolean)));
  const seriesGroups = buildSeriesVolumesFromParsedDicoms(validFiles);

  return {
    parsed,
    duplicates,
    corrupted,
    mismatchedPatients: uniquePatients.size > 1,
    studyUids: uniqueStudies,
    seriesGroups,
  };
}

function sortSeriesSlicesSpatially(instances: ParsedDicomFile[]): ParsedDicomFile[] {
  return [...instances].sort((a, b) => {
    if (a.spatialCoordinate !== null && b.spatialCoordinate !== null && a.spatialCoordinate !== b.spatialCoordinate) {
      return a.spatialCoordinate - b.spatialCoordinate;
    }
    if (a.sliceLocation !== null && b.sliceLocation !== null && a.sliceLocation !== b.sliceLocation) {
      return a.sliceLocation - b.sliceLocation;
    }
    return a.instanceNumber - b.instanceNumber;
  });
}

// Group parsed valid DICOM files by SeriesInstanceUID and construct independent spatial 3D volumes
export function buildSeriesVolumesFromParsedDicoms(parsed: ParsedDicomFile[]): ParsedSeriesGroup[] {
  const valid = parsed.filter((p) => p.valid && p.pixelData && p.rows > 0 && p.columns > 0);
  if (valid.length === 0) return [];

  const groupsMap = new Map<string, ParsedDicomFile[]>();
  for (const item of valid) {
    const key = item.seriesInstanceUid || `SER-${item.seriesNumber}-${item.modality}-${item.columns}x${item.rows}`;
    const list = groupsMap.get(key) || [];
    list.push(item);
    groupsMap.set(key, list);
  }

  const out: ParsedSeriesGroup[] = [];
  for (const [seriesUid, items] of groupsMap.entries()) {
    const sorted = sortSeriesSlicesSpatially(items);
    const first = sorted[0];
    const width = first.columns;
    const height = first.rows;
    const sameDim = sorted.filter((v) => v.columns === width && v.rows === height);

    // Flatten multi-frame slices if present
    const frames: Int16Array[] = [];
    for (const s of sameDim) {
      if (s.pixelData) frames.push(s.pixelData);
      if (s.extraFrames) {
        for (const ef of s.extraFrames) {
          if (ef.length === width * height) frames.push(ef);
        }
      }
    }
    const depth = frames.length;
    if (depth === 0) continue;

    const data = new Int16Array(width * height * depth);
    for (let z = 0; z < depth; z++) {
      data.set(frames[z], z * width * height);
    }

    // Compute actual inter-slice spacing when multiple spatial coordinates exist
    let computedSpacingZ = first.sliceThickness || 3;
    if (sameDim.length >= 2 && sameDim[0].spatialCoordinate !== null && sameDim[1].spatialCoordinate !== null) {
      const delta = Math.abs(sameDim[1].spatialCoordinate - sameDim[0].spatialCoordinate);
      if (delta > 0.05 && delta < 50) computedSpacingZ = delta;
    }

    const cosinesRaw = first.orientationCosines.split('\\').map((n) => parseFloat(n));
    const cosines: [number, number, number, number, number, number] =
      cosinesRaw.length === 6 && cosinesRaw.every(Number.isFinite)
        ? [cosinesRaw[0], cosinesRaw[1], cosinesRaw[2], cosinesRaw[3], cosinesRaw[4], cosinesRaw[5]]
        : [1, 0, 0, 0, 1, 0];

    const calibrated = first.pixelSpacingX > 0 && first.pixelSpacingY > 0;
    const plane = inferPlaneFromCosines(first.orientationCosines);

    const volume: Volume3D = {
      id: `${first.studyInstanceUid || 'study'}::${seriesUid}`,
      width,
      height,
      depth,
      data,
      modality: first.modality,
      isCT: first.modality === 'CT',
      pixelSpacingX: calibrated ? first.pixelSpacingX : 1,
      pixelSpacingY: calibrated ? first.pixelSpacingY : 1,
      sliceThickness: computedSpacingZ,
      calibrated,
      defaultWW: first.windowWidth,
      defaultWL: first.windowCenter,
      orientationCosines: cosines,
      sourceLabel: `Real DICOM (${depth} slice${depth > 1 ? 's' : ''})`,
      frameTimeMs: first.frameTimeMs,
      hasPetSuvTags: false,
      photometricInterpretation: first.photometricInterpretation,
      transferSyntaxUid: first.transferSyntaxUid,
      studyDate: first.studyDate,
      studyDescription: first.studyDescription,
      imagePositionPatient: first.imagePositionPatient,
      seriesInstanceUid: seriesUid,
      isRealDicom: true,
    };

    out.push({
      seriesInstanceUid: seriesUid,
      seriesNumber: first.seriesNumber,
      seriesDescription: first.seriesDescription,
      modality: first.modality,
      plane,
      sliceCount: depth,
      rows: height,
      columns: width,
      transferSyntaxUid: first.transferSyntaxUid,
      photometricInterpretation: first.photometricInterpretation,
      volume,
      instances: sameDim,
    });
  }

  return out.sort((a, b) => a.seriesNumber - b.seriesNumber);
}

// Backward-compatible builder returning primary volume
export function buildVolumeFromParsedDicoms(parsed: ParsedDicomFile[]): Volume3D | null {
  const groups = buildSeriesVolumesFromParsedDicoms(parsed);
  return groups[0]?.volume ?? null;
}

// Memoized cache for calibrated synthetic 3D volumes
const syntheticVolumeCache = new Map<string, Volume3D>();

export function getOrBuildVolume(volumeProfile: string, studyUid?: string | null, seriesUid?: string | null): Volume3D {
  if (studyUid && seriesUid && uploadedSeriesVolumeRegistry.has(`${studyUid}::${seriesUid}`)) {
    return uploadedSeriesVolumeRegistry.get(`${studyUid}::${seriesUid}`)!;
  }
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

  const hashNoise = (x: number, y: number, z: number) => {
    const n = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
    return n - Math.floor(n) - 0.5;
  };

  for (let z = 0; z < D; z++) {
    const nz = (z - D / 2) / (D / 2);
    for (let y = 0; y < H; y++) {
      const ny = (y - H / 2) / (H / 2);
      for (let x = 0; x < W; x++) {
        const nx = (x - W / 2) / (W / 2);
        const idx = z * W * H + y * W + x;
        const grain = hashNoise(x, y, z);

        if (isXRay) {
          const bodyDist = (nx * nx) / 0.72 + (ny * ny) / 0.88;
          let val = 180;
          if (bodyDist < 1.0) {
            val = 650;
            const leftLung = ((nx + 0.31) * (nx + 0.31)) / 0.11 + ((ny + 0.04) * (ny + 0.04)) / 0.38;
            const rightLung = ((nx - 0.31) * (nx - 0.31)) / 0.11 + ((ny + 0.04) * (ny + 0.04)) / 0.38;
            if (leftLung < 1.0 || rightLung < 1.0) {
              val = 340 + 60 * Math.sin(ny * 26) * Math.cos(nx * 5);
            }
            if (Math.abs(nx) < 0.085) {
              val = 1550 + 180 * Math.cos(ny * 32);
            }
            const heart = ((nx - 0.12) * (nx - 0.12)) / 0.055 + ((ny - 0.18) * (ny - 0.18)) / 0.09;
            if (heart < 1.0) val = 1480;
            if (Math.abs(ny + 0.45 + 0.12 * Math.abs(nx)) < 0.032 && Math.abs(nx) < 0.58) {
              val = 1850;
            }
            if (ny > 0.42 - 0.08 * Math.cos((nx + 0.3) * 4)) {
              val = Math.max(val, 1380);
            }
          }
          data[idx] = Math.round(val + grain * 35);
          continue;
        }

        if (isChest) {
          const thorax = (nx * nx) / 0.72 + (ny * ny) / 0.48;
          if (thorax > 1.0) {
            data[idx] = -1000;
            continue;
          }
          let hu = 40;
          if (thorax > 0.78 && thorax < 0.90 && Math.sin(z * 0.95 + ny * 2.2) > 0.35) {
            hu = 680;
          }
          const vert = (nx * nx) / 0.018 + ((ny - 0.32) * (ny - 0.32)) / 0.016;
          if (vert < 1.0) {
            hu = 520 + grain * 60;
          }
          const lungL = ((nx + 0.32) * (nx + 0.32)) / 0.12 + (ny * ny) / 0.24 + (nz * nz) / 1.15;
          const lungR = ((nx - 0.32) * (nx - 0.32)) / 0.12 + (ny * ny) / 0.24 + (nz * nz) / 1.15;
          if (lungL < 1.0 || lungR < 1.0) {
            const vessels = Math.sin(nx * 24 + nz * 8) * Math.cos(ny * 24 - nz * 6);
            hu = -780 + (vessels > 0.62 ? 280 : 0) + grain * 45;
          }
          const heart = ((nx - 0.06) * (nx - 0.06)) / 0.055 + ((ny + 0.08) * (ny + 0.08)) / 0.055 + ((nz + 0.15) * (nz + 0.15)) / 0.35;
          if (heart < 1.0) hu = 52 + grain * 10;
          const trachea = (nx * nx) / 0.004 + ((ny + 0.04) * (ny + 0.04)) / 0.004;
          if (trachea < 1.0 && nz > 0.05) hu = -960;
          data[idx] = Math.round(hu);
          continue;
        }

        if (isSpine) {
          const neck = (nx * nx) / 0.36 + (ny * ny) / 0.42;
          if (neck > 1.0) {
            data[idx] = 20;
            continue;
          }
          let si = 360;
          const inBodyXY = (nx * nx) / 0.045 + ((ny + 0.06) * (ny + 0.06)) / 0.035;
          const levelWave = Math.sin(z * 0.58);
          if (inBodyXY < 1.0) {
            si = levelWave > -0.58 ? 420 + grain * 30 : 880 + grain * 25;
          }
          const canal = (nx * nx) / 0.02 + ((ny - 0.18) * (ny - 0.18)) / 0.018;
          if (canal < 1.0) {
            const cord = (nx * nx) / 0.007 + ((ny - 0.18) * (ny - 0.18)) / 0.0065;
            si = cord < 1.0 ? 310 + grain * 18 : 1020 + grain * 20;
          }
          if (Math.abs(nx) < 0.04 && ny > 0.28 && ny < 0.62 && levelWave > 0) {
            si = 220;
          }
          data[idx] = Math.round(si);
          continue;
        }

        const rHead = (nx * nx) / 0.54 + (ny * ny) / 0.72 + (nz * nz) / 0.82;
        if (rHead > 1.06) {
          data[idx] = isCT ? -1000 : 12;
          continue;
        }
        if (rHead > 0.90) {
          data[idx] = isCT ? Math.round(780 + grain * 80) : Math.round(rHead > 0.99 ? 540 : 95);
          continue;
        }
        if (rHead > 0.83) {
          data[idx] = isCT ? 10 : isFlair ? 110 : 1040;
          continue;
        }

        const fold =
          Math.sin(nx * 19 + Math.cos(ny * 13 + nz * 5)) *
          Math.cos(ny * 19 - Math.sin(nx * 11 - nz * 4));
        const isCortex = rHead > 0.62 + fold * 0.08;
        const isInterhemispheric = Math.abs(nx) < 0.022 && nz > -0.15;

        const ventLeft =
          ((nx + 0.12 - Math.abs(ny) * 0.08) ** 2) / 0.0085 +
          ((ny + 0.02) ** 2) / 0.075 +
          ((nz - 0.08) ** 2) / 0.06;
        const ventRight =
          ((nx - 0.12 + Math.abs(ny) * 0.08) ** 2) / 0.0085 +
          ((ny + 0.02) ** 2) / 0.075 +
          ((nz - 0.08) ** 2) / 0.06;
        const isVentricle = ventLeft < 1.0 || ventRight < 1.0;

        const bgL = ((nx + 0.17) ** 2) / 0.015 + ((ny + 0.04) ** 2) / 0.025 + ((nz + 0.05) ** 2) / 0.04;
        const bgR = ((nx - 0.17) ** 2) / 0.015 + ((ny + 0.04) ** 2) / 0.025 + ((nz + 0.05) ** 2) / 0.04;
        const isDeepGray = bgL < 1.0 || bgR < 1.0;
        const isCerebellum = nz < -0.22 && ny > 0.08;

        if (isCT) {
          let hu = 30;
          if (isCortex) hu = 39;
          if (isDeepGray) hu = 37;
          if (isCerebellum) hu = 36 + 3 * Math.sin(ny * 36);
          if (isVentricle || isInterhemispheric) hu = 8;
          if (isStroke) {
            const infarct = ((nx - 0.34) ** 2) / 0.018 + ((ny + 0.06) ** 2) / 0.022 + ((nz + 0.02) ** 2) / 0.03;
            if (infarct < 1.0) hu = 21;
          }
          data[idx] = Math.round(hu + grain * 3.5);
        } else {
          let si = 410;
          if (isCortex) si = 640 + fold * 55;
          if (isDeepGray) si = 560;
          if (isCerebellum) si = 540 + 95 * Math.sin(ny * 40);
          if (isVentricle || isInterhemispheric) {
            si = isFlair ? 95 : 1080;
          }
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
    pixelSpacingX: isXRay ? 1.8 : 1.72,
    pixelSpacingY: isXRay ? 1.8 : 1.72,
    sliceThickness: isXRay ? 1.0 : 2.8,
    calibrated: true,
    defaultWW: isCT ? (isChest ? 1500 : 80) : isXRay ? 2000 : 1122,
    defaultWL: isCT ? (isChest ? -600 : 40) : isXRay ? 1050 : 561,
    orientationCosines: [1, 0, 0, 0, 1, 0],
    sourceLabel: 'Calibrated 3D Volumetric Dataset (De-identified Demo)',
    frameTimeMs: 100,
    hasPetSuvTags: false,
  };

  syntheticVolumeCache.set(volumeProfile, volume);
  return volume;
}

// Derive orientation marker letters from LPS direction cosines when standard axial, or plane fallback
export function getPlaneGeometry(volume: Volume3D, plane: PlaneType) {
  if (plane === 'Axial') {
    const [rx, ry, , cx, cy] = volume.orientationCosines;
    const rowLabel = Math.abs(rx) >= Math.abs(ry) ? (rx >= 0 ? ['R', 'L'] : ['L', 'R']) : ry >= 0 ? ['A', 'P'] : ['P', 'A'];
    const colLabel = Math.abs(cy) >= Math.abs(cx) ? (cy >= 0 ? ['A', 'P'] : ['P', 'A']) : cx >= 0 ? ['R', 'L'] : ['L', 'R'];
    return {
      cols: volume.width,
      rows: volume.height,
      maxSlice: volume.depth - 1,
      spacingX: volume.pixelSpacingX,
      spacingY: volume.pixelSpacingY,
      sliceThickness: volume.sliceThickness,
      markers: { top: colLabel[0], bottom: colLabel[1], left: rowLabel[0], right: rowLabel[1] },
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

// Sample voxel with trilinear interpolation in volume space
export function sampleTrilinear(volume: Volume3D, x: number, y: number, z: number): number {
  const { width: W, height: H, depth: D, data } = volume;
  if (x < 0 || x >= W - 1 || y < 0 || y >= H - 1 || z < 0 || z >= D - 1) {
    return volume.isCT ? -1000 : 0;
  }
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const xd = x - x0;
  const yd = y - y0;
  const zd = z - z0;

  const idx = (ix: number, iy: number, iz: number) => data[iz * W * H + iy * W + ix];
  const c00 = idx(x0, y0, z0) * (1 - xd) + idx(x0 + 1, y0, z0) * xd;
  const c10 = idx(x0, y0 + 1, z0) * (1 - xd) + idx(x0 + 1, y0 + 1, z0) * xd;
  const c01 = idx(x0, y0, z0 + 1) * (1 - xd) + idx(x0 + 1, y0, z0 + 1) * xd;
  const c11 = idx(x0, y0 + 1, z0 + 1) * (1 - xd) + idx(x0 + 1, y0 + 1, z0 + 1) * xd;

  const c0 = c00 * (1 - yd) + c10 * yd;
  const c1 = c01 * (1 - yd) + c11 * yd;
  return Math.round(c0 * (1 - zd) + c1 * zd);
}

// Extract orthogonal 2D slice (with optional MIP / MinIP / AvgIP slab thickness)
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
          v = sampleVoxel(k, c, D - 1 - r);
        } else {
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

// Extract Double-Oblique MPR slice using pitch & roll Euler tilt around volume center
export function extractObliqueSlice2D(
  volume: Volume3D,
  plane: PlaneType,
  sliceIndex: number,
  pitchDeg: number,
  rollDeg: number,
): { values: Int16Array; cols: number; rows: number } {
  if (Math.abs(pitchDeg) < 0.5 && Math.abs(rollDeg) < 0.5) {
    return extractSlice2D(volume, plane, sliceIndex, 'Normal', 1);
  }
  const geom = getPlaneGeometry(volume, plane);
  const { cols, rows } = geom;
  const out = new Int16Array(cols * rows);
  const pitch = (pitchDeg * Math.PI) / 180;
  const roll = (rollDeg * Math.PI) / 180;

  const cx = volume.width / 2;
  const cy = volume.height / 2;
  const cz = volume.depth / 2;

  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let lx = c - cols / 2;
      let ly = r - rows / 2;
      let lz = sliceIndex - geom.maxSlice / 2;

      if (plane === 'Sagittal') {
        const tmp = lx;
        lx = lz;
        lz = -(r - rows / 2);
        ly = tmp;
      } else if (plane === 'Coronal') {
        const tmpY = ly;
        ly = lz;
        lz = -tmpY;
      }

      // Apply Pitch around X, Roll around Y
      const y1 = ly * cosP - lz * sinP;
      const z1 = ly * sinP + lz * cosP;
      const x2 = lx * cosR + z1 * sinR;
      const z2 = -lx * sinR + z1 * cosR;

      // Scale Z back by aspect ratio between sliceThickness and pixelSpacing
      const zStepScale = volume.pixelSpacingX / Math.max(0.4, volume.sliceThickness);
      const vx = cx + x2;
      const vy = cy + y1;
      const vz = cz + z2 * zStepScale;
      out[r * cols + c] = sampleTrilinear(volume, vx, vy, vz);
    }
  }
  return { values: out, cols, rows };
}

// Extract Curved Planar Reconstruction (CPR) ribbon along a polyline in Axial plane
export function extractCurvedMpr2D(
  volume: Volume3D,
  pathPoints: { x: number; y: number }[],
): { values: Int16Array; cols: number; rows: number } {
  if (pathPoints.length < 2) {
    return extractSlice2D(volume, 'Coronal', Math.floor(volume.height / 2));
  }
  const rows = volume.depth;
  const cols = 128;
  const out = new Int16Array(cols * rows);

  // Sample arc-length parameterization along polyline
  const segLengths: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < pathPoints.length - 1; i++) {
    const d = Math.hypot(pathPoints[i + 1].x - pathPoints[i].x, pathPoints[i + 1].y - pathPoints[i].y);
    segLengths.push(d);
    totalLen += d;
  }

  for (let c = 0; c < cols; c++) {
    const targetDist = (c / Math.max(1, cols - 1)) * totalLen;
    let accum = 0;
    let sx = pathPoints[0].x;
    let sy = pathPoints[0].y;
    for (let i = 0; i < segLengths.length; i++) {
      if (accum + segLengths[i] >= targetDist || i === segLengths.length - 1) {
        const t = segLengths[i] > 0 ? Math.max(0, Math.min(1, (targetDist - accum) / segLengths[i])) : 0;
        sx = pathPoints[i].x + (pathPoints[i + 1].x - pathPoints[i].x) * t;
        sy = pathPoints[i].y + (pathPoints[i + 1].y - pathPoints[i].y) * t;
        break;
      }
      accum += segLengths[i];
    }
    for (let r = 0; r < rows; r++) {
      const z = volume.depth - 1 - r;
      out[r * cols + c] = sampleTrilinear(volume, sx, sy, z);
    }
  }
  return { values: out, cols, rows };
}

// Color map lookup (returns [r, g, b] for t in [0..1])
export function applyColorMap(t: number, colorMap: ColorMapId): [number, number, number] {
  const c = Math.max(0, Math.min(1, t));
  if (colorMap === 'grayscale') {
    const v = Math.round(c * 255);
    return [v, v, v];
  }
  if (colorMap === 'hot_iron') {
    const r = Math.round(Math.min(1, c * 2.5) * 255);
    const g = Math.round(Math.max(0, Math.min(1, (c - 0.35) * 2.5)) * 255);
    const b = Math.round(Math.max(0, Math.min(1, (c - 0.72) * 3.5)) * 255);
    return [r, g, b];
  }
  if (colorMap === 'pet_rainbow') {
    const r = Math.round(Math.max(0, Math.min(1, 1.5 - Math.abs(4 * c - 3))) * 255);
    const g = Math.round(Math.max(0, Math.min(1, 1.5 - Math.abs(4 * c - 2))) * 255);
    const b = Math.round(Math.max(0, Math.min(1, 1.5 - Math.abs(4 * c - 1))) * 255);
    return [r, g, b];
  }
  if (colorMap === 'viridis') {
    const r = Math.round((0.267 + 0.005 * c + 1.15 * c * c - 0.45 * c * c * c) * 255);
    const g = Math.round((0.005 + 1.38 * c - 0.48 * c * c) * 255);
    const b = Math.round((0.329 + 1.44 * c - 2.38 * c * c + 0.75 * c * c * c) * 255);
    return [Math.max(0, Math.min(255, r)), Math.max(0, Math.min(255, g)), Math.max(0, Math.min(255, b))];
  }
  // Bone (cool cyan-tinted bone ramp)
  const r = Math.round(Math.min(255, c * 235 + (c > 0.75 ? (c - 0.75) * 80 : 0)));
  const g = Math.round(Math.min(255, c * 245));
  const b = Math.round(Math.min(255, c * 255 + 14 * c));
  return [r, g, b];
}

// Non-destructive 3x3 spatial filter (Sharpen / Gaussian Smooth)
export function applySpatialFilter(
  values: Int16Array,
  cols: number,
  rows: number,
  edgeEnhance: boolean,
  noiseReduce: boolean,
): Int16Array {
  if (!edgeEnhance && !noiseReduce) return values;
  let current = values;

  if (noiseReduce) {
    const smoothed = new Int16Array(current.length);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (x === 0 || y === 0 || x === cols - 1 || y === rows - 1) {
          smoothed[y * cols + x] = current[y * cols + x];
          continue;
        }
        const i = y * cols + x;
        const sum =
          current[i - cols - 1] +
          2 * current[i - cols] +
          current[i - cols + 1] +
          2 * current[i - 1] +
          4 * current[i] +
          2 * current[i + 1] +
          current[i + cols - 1] +
          2 * current[i + cols] +
          current[i + cols + 1];
        smoothed[i] = Math.round(sum / 16);
      }
    }
    current = smoothed;
  }

  if (edgeEnhance) {
    const sharp = new Int16Array(current.length);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (x === 0 || y === 0 || x === cols - 1 || y === rows - 1) {
          sharp[y * cols + x] = current[y * cols + x];
          continue;
        }
        const i = y * cols + x;
        const val = 5 * current[i] - current[i - 1] - current[i + 1] - current[i - cols] - current[i + cols];
        sharp[i] = Math.round(current[i] * 0.45 + val * 0.55);
      }
    }
    current = sharp;
  }

  return current;
}

// Compute Optimal Auto-Windowing (1st - 99th percentile non-air voxels)
export function computeAutoWindow(values: Int16Array, isCT: boolean): { ww: number; wl: number } {
  const sample: number[] = [];
  const bgThreshold = isCT ? -920 : 25;
  for (let i = 0; i < values.length; i += 2) {
    if (values[i] > bgThreshold) sample.push(values[i]);
  }
  if (sample.length < 16) return { ww: isCT ? 400 : 1000, wl: isCT ? 40 : 500 };
  sample.sort((a, b) => a - b);
  const p01 = sample[Math.floor(sample.length * 0.02)];
  const p99 = sample[Math.floor(sample.length * 0.98)];
  const ww = Math.max(20, Math.round(p99 - p01));
  const wl = Math.round((p99 + p01) / 2);
  return { ww, wl };
}

// Render 16-bit slice to RGBA ImageData using exact DICOM LUT + Gamma + Brightness/Contrast + ColorMap + Shutter
export function renderSliceToImageData(
  ctx: CanvasRenderingContext2D,
  rawValues: Int16Array,
  cols: number,
  rows: number,
  windowWidth: number,
  windowCenter: number,
  invert: boolean,
  settings: Partial<ImageDisplaySettings> & { photometricInterpretation?: string } = {},
): ImageData {
  const colorMap = settings.colorMap ?? 'grayscale';
  const lutMode = settings.lutMode ?? 'voi_linear';
  const gamma = Math.max(0.3, Math.min(3.0, settings.gamma ?? 1.0));
  const brightness = settings.brightness ?? 0;
  const contrast = settings.contrast ?? 1.0;
  const shutter = settings.shutter ?? 'none';
  const isMonochrome1 = (settings.photometricInterpretation || '').toUpperCase() === 'MONOCHROME1';

  const values =
    settings.edgeEnhance || settings.noiseReduce
      ? applySpatialFilter(rawValues, cols, rows, Boolean(settings.edgeEnhance), Boolean(settings.noiseReduce))
      : rawValues;

  const imgData = ctx.createImageData(cols, rows);
  const buf = imgData.data;
  const ww = Math.max(1, windowWidth);
  const minVal = windowCenter - ww / 2;

  const halfW = cols / 2;
  const halfH = rows / 2;
  const radSq = Math.min(halfW, halfH) ** 2 * 0.88;

  for (let i = 0; i < values.length; i++) {
    if (shutter !== 'none') {
      const y = Math.floor(i / cols);
      const x = i - y * cols;
      if (shutter === 'circle') {
        const dSq = (x - halfW) ** 2 + (y - halfH) ** 2;
        if (dSq > radSq) {
          const p = i * 4;
          buf[p] = 0; buf[p + 1] = 0; buf[p + 2] = 0; buf[p + 3] = 255;
          continue;
        }
      } else if (shutter === 'rect') {
        if (x < cols * 0.06 || x > cols * 0.94 || y < rows * 0.06 || y > rows * 0.94) {
          const p = i * 4;
          buf[p] = 0; buf[p + 1] = 0; buf[p + 2] = 0; buf[p + 3] = 255;
          continue;
        }
      }
    }

    let norm = (values[i] - minVal) / ww;
    if (lutMode === 'voi_sigmoid') {
      const z = ((values[i] - windowCenter) * 4) / ww;
      norm = 1 / (1 + Math.exp(-z));
    } else if (lutMode === 'presentation') {
      norm = Math.max(0, Math.min(1, norm));
      norm = norm * norm * (3 - 2 * norm); // smoothstep perceptual curve
    } else {
      norm = Math.max(0, Math.min(1, norm));
    }

    if (gamma !== 1.0) {
      norm = Math.pow(norm, 1 / gamma);
    }
    if (contrast !== 1.0 || brightness !== 0) {
      norm = (norm - 0.5) * contrast + 0.5 + brightness / 255;
      norm = Math.max(0, Math.min(1, norm));
    }
    // MONOCHROME1 natively maps minimum pixel values to white; combine cleanly with user invert toggle
    if (isMonochrome1 ? !invert : invert) norm = 1 - norm;

    const [r, g, b] = applyColorMap(norm, colorMap);
    const p = i * 4;
    buf[p] = r;
    buf[p + 1] = g;
    buf[p + 2] = b;
    buf[p + 3] = 255;
  }

  return imgData;
}

// Compute real Histogram bins over full slice or ROI samples
export function computeHistogram(
  samples: ArrayLike<number>,
  binsCount = 32,
): { binStart: number; binEnd: number; count: number }[] {
  if (samples.length === 0) return [];
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (min === max) max = min + 1;
  const binSize = (max - min) / binsCount;
  const bins = Array.from({ length: binsCount }, (_, i) => ({
    binStart: Math.round(min + i * binSize),
    binEnd: Math.round(min + (i + 1) * binSize),
    count: 0,
  }));
  for (let i = 0; i < samples.length; i++) {
    const idx = Math.min(binsCount - 1, Math.max(0, Math.floor((samples[i] - min) / binSize)));
    bins[idx].count++;
  }
  return bins;
}

// Point-in-polygon ray casting helper
function pointInPolygon(x: number, y: number, poly: { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

// Compute calibrated ROI pixel statistics inside rect, ellipse, circle, or polygon
export function computeRoiStats(
  values: Int16Array,
  cols: number,
  rows: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  shape: 'rect' | 'ellipse' | 'circle' | 'polygon',
  spacingX: number,
  spacingY: number,
  polygonPts?: { x: number; y: number }[],
): {
  mean: number;
  stdDev: number;
  min: number;
  max: number;
  areaMm2: number;
  perimeterMm: number;
  pixelCount: number;
  samples: number[];
} {
  if (shape === 'polygon' && polygonPts && polygonPts.length >= 3) {
    let minX = cols - 1, maxX = 0, minY = rows - 1, maxY = 0;
    for (const p of polygonPts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    minX = Math.max(0, Math.floor(minX));
    maxX = Math.min(cols - 1, Math.ceil(maxX));
    minY = Math.max(0, Math.floor(minY));
    maxY = Math.min(rows - 1, Math.ceil(maxY));

    const samples: number[] = [];
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (pointInPolygon(x, y, polygonPts)) {
          samples.push(values[y * cols + x]);
        }
      }
    }

    let area = 0;
    let perimeterMm = 0;
    for (let i = 0; i < polygonPts.length; i++) {
      const j = (i + 1) % polygonPts.length;
      area +=
        polygonPts[i].x * spacingX * (polygonPts[j].y * spacingY) -
        polygonPts[j].x * spacingX * (polygonPts[i].y * spacingY);
      perimeterMm += Math.hypot(
        (polygonPts[j].x - polygonPts[i].x) * spacingX,
        (polygonPts[j].y - polygonPts[i].y) * spacingY,
      );
    }
    const areaMm2 = Math.abs(area) / 2;

    if (samples.length === 0) {
      return { mean: 0, stdDev: 0, min: 0, max: 0, areaMm2, perimeterMm, pixelCount: 0, samples: [] };
    }
    let sum = 0, min = Infinity, max = -Infinity;
    for (const v of samples) {
      sum += v;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    const mean = sum / samples.length;
    let varSum = 0;
    for (const v of samples) varSum += (v - mean) ** 2;
    return {
      mean,
      stdDev: Math.sqrt(varSum / samples.length),
      min,
      max,
      areaMm2,
      perimeterMm,
      pixelCount: samples.length,
      samples,
    };
  }

  let rx = Math.max(0.5, Math.abs(x1 - x0) / 2);
  let ry = Math.max(0.5, Math.abs(y1 - y0) / 2);
  let cx = (x0 + x1) / 2;
  let cy = (y0 + y1) / 2;

  if (shape === 'circle') {
    const r = Math.max(1, Math.hypot(x1 - x0, y1 - y0));
    cx = x0;
    cy = y0;
    rx = r;
    ry = r * (spacingX / spacingY);
  }

  const minX = Math.max(0, Math.floor(shape === 'circle' ? cx - rx : Math.min(x0, x1)));
  const maxX = Math.min(cols - 1, Math.ceil(shape === 'circle' ? cx + rx : Math.max(x0, x1)));
  const minY = Math.max(0, Math.floor(shape === 'circle' ? cy - ry : Math.min(y0, y1)));
  const maxY = Math.min(rows - 1, Math.ceil(shape === 'circle' ? cy + ry : Math.max(y0, y1)));

  const samples: number[] = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (shape === 'ellipse' || shape === 'circle') {
        const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        if (d > 1) continue;
      }
      samples.push(values[y * cols + x]);
    }
  }

  if (samples.length === 0) {
    return { mean: 0, stdDev: 0, min: 0, max: 0, areaMm2: 0, perimeterMm: 0, pixelCount: 0, samples: [] };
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
  for (const v of samples) varSum += (v - mean) ** 2;
  const stdDev = Math.sqrt(varSum / samples.length);

  if (shape === 'circle') {
    const rMm = rx * spacingX;
    return {
      mean,
      stdDev,
      min,
      max,
      areaMm2: Math.PI * rMm * rMm,
      perimeterMm: 2 * Math.PI * rMm,
      pixelCount: samples.length,
      samples,
    };
  }

  const widthMm = Math.abs(x1 - x0) * spacingX;
  const heightMm = Math.abs(y1 - y0) * spacingY;
  const areaMm2 = shape === 'ellipse' ? Math.PI * (widthMm / 2) * (heightMm / 2) : widthMm * heightMm;
  const a = widthMm / 2;
  const b = heightMm / 2;
  const perimeterMm =
    shape === 'ellipse'
      ? Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))
      : 2 * (widthMm + heightMm);

  return { mean, stdDev, min, max, areaMm2, perimeterMm, pixelCount: samples.length, samples };
}

// ==================== SEGMENTATION LABELMAP UTILITIES ====================
export function computeLabelmapStats(volume: Volume3D, mask: Uint8Array, labelId = 1) {
  let voxelCount = 0;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  const voxelVolumeMm3 = volume.pixelSpacingX * volume.pixelSpacingY * volume.sliceThickness;

  for (let i = 0; i < mask.length; i++) {
    if (mask[i] === labelId) {
      voxelCount++;
      const v = volume.data[i];
      sum += v;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  const volumeMm3 = voxelCount * voxelVolumeMm3;
  const volumeCm3 = volumeMm3 / 1000;
  const mean = voxelCount > 0 ? sum / voxelCount : 0;
  let varSum = 0;
  if (voxelCount > 0) {
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] === labelId) varSum += (volume.data[i] - mean) ** 2;
    }
  }
  return {
    voxelCount,
    volumeMm3,
    volumeCm3,
    mean,
    stdDev: voxelCount > 0 ? Math.sqrt(varSum / voxelCount) : 0,
    min: voxelCount > 0 ? min : 0,
    max: voxelCount > 0 ? max : 0,
  };
}

export function applyThresholdSegmentation(
  volume: Volume3D,
  mask: Uint8Array,
  minVal: number,
  maxVal: number,
  labelId = 1,
  sliceOnly?: { plane: PlaneType; sliceIndex: number },
): number {
  const { width: W, height: H, depth: D, data } = volume;
  let count = 0;
  for (let z = 0; z < D; z++) {
    if (sliceOnly?.plane === 'Axial' && z !== sliceOnly.sliceIndex) continue;
    for (let y = 0; y < H; y++) {
      if (sliceOnly?.plane === 'Coronal' && y !== sliceOnly.sliceIndex) continue;
      for (let x = 0; x < W; x++) {
        if (sliceOnly?.plane === 'Sagittal' && x !== sliceOnly.sliceIndex) continue;
        const idx = z * W * H + y * W + x;
        const v = data[idx];
        if (v >= minVal && v <= maxVal) {
          mask[idx] = labelId;
          count++;
        }
      }
    }
  }
  return count;
}

export function applyRegionGrowing3D(
  volume: Volume3D,
  mask: Uint8Array,
  seedX: number,
  seedY: number,
  seedZ: number,
  tolerance: number,
  labelId = 1,
): number {
  const { width: W, height: H, depth: D, data } = volume;
  const sx = Math.max(0, Math.min(W - 1, Math.round(seedX)));
  const sy = Math.max(0, Math.min(H - 1, Math.round(seedY)));
  const sz = Math.max(0, Math.min(D - 1, Math.round(seedZ)));
  const seedVal = data[sz * W * H + sy * W + sx];

  const visited = new Uint8Array(mask.length);
  const queue: number[] = [sz * W * H + sy * W + sx];
  let head = 0;
  let count = 0;
  const maxVoxels = 60000;

  while (head < queue.length && count < maxVoxels) {
    const idx = queue[head++];
    if (visited[idx]) continue;
    visited[idx] = 1;
    if (Math.abs(data[idx] - seedVal) > tolerance) continue;

    mask[idx] = labelId;
    count++;

    const z = Math.floor(idx / (W * H));
    const rem = idx - z * W * H;
    const y = Math.floor(rem / W);
    const x = rem - y * W;

    if (x > 0) queue.push(idx - 1);
    if (x < W - 1) queue.push(idx + 1);
    if (y > 0) queue.push(idx - W);
    if (y < H - 1) queue.push(idx + W);
    if (z > 0) queue.push(idx - W * H);
    if (z < D - 1) queue.push(idx + W * H);
  }
  return count;
}

// Linearly interpolate Axial mask slices between lowest and highest labeled Z slices
export function interpolateAxialMaskSlices(volume: Volume3D, mask: Uint8Array, labelId = 1): number {
  const { width: W, height: H, depth: D } = volume;
  const sliceSize = W * H;
  const populatedSlices: number[] = [];

  for (let z = 0; z < D; z++) {
    const offset = z * sliceSize;
    for (let i = 0; i < sliceSize; i++) {
      if (mask[offset + i] === labelId) {
        populatedSlices.push(z);
        break;
      }
    }
  }
  if (populatedSlices.length < 2) return 0;

  let added = 0;
  for (let s = 0; s < populatedSlices.length - 1; s++) {
    const z0 = populatedSlices[s];
    const z1 = populatedSlices[s + 1];
    if (z1 - z0 <= 1) continue;
    for (let z = z0 + 1; z < z1; z++) {
      const t = (z - z0) / (z1 - z0);
      for (let i = 0; i < sliceSize; i++) {
        const a = mask[z0 * sliceSize + i] === labelId ? 1 : 0;
        const b = mask[z1 * sliceSize + i] === labelId ? 1 : 0;
        if (a * (1 - t) + b * t >= 0.5) {
          mask[z * sliceSize + i] = labelId;
          added++;
        }
      }
    }
  }
  return added;
}

// ==================== SPECIALTY CLINICAL MATH HELPERS ====================

// Orthogonal distance from point P to line AB in calibrated mm -> Midline Shift
export function computeMidlineShiftMm(
  a: { x: number; y: number },
  b: { x: number; y: number },
  p: { x: number; y: number },
  spacingX: number,
  spacingY: number,
): number {
  const ax = a.x * spacingX;
  const ay = a.y * spacingY;
  const bx = b.x * spacingX;
  const by = b.y * spacingY;
  const px = p.x * spacingX;
  const py = p.y * spacingY;
  const len = Math.hypot(bx - ax, by - ay);
  if (len < 1e-6) return 0;
  return Math.abs((by - ay) * px - (bx - ax) * py + bx * ay - by * ax) / len;
}

// ABC/2 Intracerebral Hemorrhage Volume in cm³ (mL)
export function computeAbc2VolumeMl(aMm: number, bMm: number, cMm: number): number {
  return ((aMm / 10) * (bMm / 10) * (cMm / 10)) / 2;
}

// Vascular Stenosis % = (1 - d_min / d_ref) * 100
export function computeStenosisPercent(refMm: number, minMm: number): number {
  if (refMm <= 0) return 0;
  return Math.max(0, Math.min(100, (1 - minMm / refMm) * 100));
}

// Catmull-Rom Closed Spline Interpolation for Smooth ROI contours
export function sampleClosedSpline(pts: { x: number; y: number }[], subdivisions = 8): { x: number; y: number }[] {
  if (pts.length < 3) return pts;
  const out: { x: number; y: number }[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let s = 0; s < subdivisions; s++) {
      const t = s / subdivisions;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      out.push({ x, y });
    }
  }
  return out;
}

// Export Binary / JSON Segmentation payload
export function exportSegmentationJson(volume: Volume3D, mask: Uint8Array, labelName = 'Lesion ROI') {
  const stats = computeLabelmapStats(volume, mask, 1);
  const sparseVoxels: number[] = [];
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] > 0) sparseVoxels.push(i);
  }
  return {
    schema: 'BongoIQ-DICOM-SEG-Summary-v1',
    modality: volume.modality,
    dimensions: [volume.width, volume.height, volume.depth],
    voxelSpacingMm: [volume.pixelSpacingX, volume.pixelSpacingY, volume.sliceThickness],
    labelName,
    stats,
    sparseVoxelIndices: sparseVoxels.slice(0, 50000),
  };
}
