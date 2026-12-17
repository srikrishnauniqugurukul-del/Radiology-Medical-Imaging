// src/lib/dicomServerStore.ts
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dicomParser from 'dicom-parser';
import { isSupportedTransferSyntax } from './dicomCodecs.ts';

const VAULT_DIR = path.resolve(process.cwd(), '.dicom_vault');
const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);

function getVaultEncryptionKey(): Buffer {
  const configured = process.env['DICOM_STORAGE_KEY'];
  if (configured && configured.trim().length > 0) {
    return crypto.createHash('sha256').update(configured.trim()).digest();
  }
  const dbSecret = process.env['SQL_ADMIN_PASSWORD'];
  if (dbSecret && dbSecret.trim().length > 0) {
    return crypto.createHash('sha256').update(`bongo-iq-vault-v1:${dbSecret}`).digest();
  }
  return EPHEMERAL_FALLBACK_KEY;
}

function resolveConfinedVaultPath(storageKey: string): string {
  const safeRelative = storageKey.replace(/^\/+/, '');
  const resolved = path.resolve(VAULT_DIR, safeRelative);
  if (!resolved.startsWith(VAULT_DIR + path.sep)) {
    throw new Error('Blocked unsafe storage path outside DICOM vault');
  }
  return resolved;
}

export interface ServerValidatedDicom {
  valid: boolean;
  error?: string;
  sopInstanceUid: string;
  studyInstanceUid: string;
  seriesInstanceUid: string;
  seriesNumber: number;
  seriesDescription: string;
  modality: string;
  studyDateDicom: string;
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
  windowWidth: number;
  windowCenter: number;
  trMs: number | null;
  teMs: number | null;
  kvp: number | null;
  sha256Hash: string;
  patientName: string;
}

export function validateDicomBufferOnServer(bytes: Buffer, fileName: string): ServerValidatedDicom {
  if (!bytes || bytes.length < 132) {
    return {
      valid: false,
      error: `${fileName}: Invalid DICOM Part 10 preamble (<132 bytes)`,
      sopInstanceUid: '',
      studyInstanceUid: '',
      seriesInstanceUid: '',
      seriesNumber: 1,
      seriesDescription: '',
      modality: '',
      studyDateDicom: '',
      instanceNumber: 1,
      sliceLocation: null,
      imagePositionPatient: '',
      imageOrientationPatient: '1\\0\\0\\0\\1\\0',
      transferSyntaxUid: '',
      photometricInterpretation: 'MONOCHROME2',
      rows: 0,
      columns: 0,
      bitsAllocated: 16,
      numberOfFrames: 1,
      pixelSpacingX: 1,
      pixelSpacingY: 1,
      sliceThickness: 3,
      windowWidth: 400,
      windowCenter: 40,
      trMs: null,
      teMs: null,
      kvp: null,
      sha256Hash: '',
      patientName: '',
    };
  }

  try {
    const u8 = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const dataSet = dicomParser.parseDicom(u8);
    const transferSyntaxUid = (dataSet.string('x00020010') || '1.2.840.10008.1.2.1').trim();
    const syntaxCheck = isSupportedTransferSyntax(transferSyntaxUid);
    if (!syntaxCheck.supported) {
      return {
        valid: false,
        error: `${fileName}: ${syntaxCheck.reason}`,
        sopInstanceUid: '',
        studyInstanceUid: '',
        seriesInstanceUid: '',
        seriesNumber: 1,
        seriesDescription: '',
        modality: '',
        studyDateDicom: '',
        instanceNumber: 1,
        sliceLocation: null,
        imagePositionPatient: '',
        imageOrientationPatient: '1\\0\\0\\0\\1\\0',
        transferSyntaxUid,
        photometricInterpretation: 'MONOCHROME2',
        rows: 0,
        columns: 0,
        bitsAllocated: 16,
        numberOfFrames: 1,
        pixelSpacingX: 1,
        pixelSpacingY: 1,
        sliceThickness: 3,
        windowWidth: 400,
        windowCenter: 40,
        trMs: null,
        teMs: null,
        kvp: null,
        sha256Hash: '',
        patientName: '',
      };
    }

    const pixelElement = dataSet.elements['x7fe00010'];
    const rows = dataSet.uint16('x00280010') || 0;
    const columns = dataSet.uint16('x00280011') || 0;
    if (!pixelElement || rows <= 0 || columns <= 0) {
      return {
        valid: false,
        error: `${fileName}: Missing PixelData or valid Rows/Columns matrix`,
        sopInstanceUid: '',
        studyInstanceUid: '',
        seriesInstanceUid: '',
        seriesNumber: 1,
        seriesDescription: '',
        modality: '',
        studyDateDicom: '',
        instanceNumber: 1,
        sliceLocation: null,
        imagePositionPatient: '',
        imageOrientationPatient: '1\\0\\0\\0\\1\\0',
        transferSyntaxUid,
        photometricInterpretation: 'MONOCHROME2',
        rows,
        columns,
        bitsAllocated: 16,
        numberOfFrames: 1,
        pixelSpacingX: 1,
        pixelSpacingY: 1,
        sliceThickness: 3,
        windowWidth: 400,
        windowCenter: 40,
        trMs: null,
        teMs: null,
        kvp: null,
        sha256Hash: '',
        patientName: '',
      };
    }

    const modality = (dataSet.string('x00080060') || 'OT').trim().toUpperCase();
    const spacingStr = dataSet.string('x00280030') || dataSet.string('x00181164') || '';
    const sp = spacingStr.split('\\').map((n) => parseFloat(n));
    const pixelSpacingY = Number.isFinite(sp[0]) && sp[0] > 0 ? sp[0] : 1;
    const pixelSpacingX = Number.isFinite(sp[1]) && sp[1] > 0 ? sp[1] : pixelSpacingY;
    const sliceLocRaw = parseFloat(dataSet.string('x00201041') || '');
    const wwRaw = parseFloat((dataSet.string('x00281051') || '').split('\\')[0]);
    const wlRaw = parseFloat((dataSet.string('x00281050') || '').split('\\')[0]);

    const sha256Hash = crypto.createHash('sha256').update(bytes).digest('hex');

    return {
      valid: true,
      sopInstanceUid: (dataSet.string('x00080018') || `SOP-${sha256Hash.slice(0, 16)}`).trim(),
      studyInstanceUid: (dataSet.string('x0020000d') || '').trim(),
      seriesInstanceUid: (dataSet.string('x0020000e') || '').trim(),
      seriesNumber: parseInt(dataSet.string('x00200011') || '1', 10) || 1,
      seriesDescription: (dataSet.string('x0008103e') || `${modality} Series`).trim(),
      modality,
      studyDateDicom: (dataSet.string('x00080020') || '').trim(),
      instanceNumber: parseInt(dataSet.string('x00200013') || '1', 10) || 1,
      sliceLocation: Number.isFinite(sliceLocRaw) ? sliceLocRaw : null,
      imagePositionPatient: (dataSet.string('x00200032') || '').trim(),
      imageOrientationPatient: (dataSet.string('x00200037') || '1\\0\\0\\0\\1\\0').trim(),
      transferSyntaxUid,
      photometricInterpretation: (dataSet.string('x00280004') || 'MONOCHROME2').trim().toUpperCase(),
      rows,
      columns,
      bitsAllocated: dataSet.uint16('x00280100') || 16,
      numberOfFrames: Math.max(1, parseInt(dataSet.string('x00280008') || '1', 10) || 1),
      pixelSpacingX,
      pixelSpacingY,
      sliceThickness: parseFloat(dataSet.string('x00180050') || '3') || 3,
      windowWidth: Number.isFinite(wwRaw) && wwRaw > 0 ? Math.round(wwRaw) : modality === 'CT' ? 400 : 1200,
      windowCenter: Number.isFinite(wlRaw) ? Math.round(wlRaw) : modality === 'CT' ? 40 : 600,
      trMs: Math.round(parseFloat(dataSet.string('x00180080') || '')) || null,
      teMs: Math.round(parseFloat(dataSet.string('x00180081') || '')) || null,
      kvp: Math.round(parseFloat(dataSet.string('x00180060') || '')) || null,
      sha256Hash,
      patientName: (dataSet.string('x00100010') || '').replace(/\^/g, ' ').trim(),
    };
  } catch (err) {
    return {
      valid: false,
      error: `${fileName}: ${err instanceof Error ? err.message : 'Corrupted DICOM binary structure'}`,
      sopInstanceUid: '',
      studyInstanceUid: '',
      seriesInstanceUid: '',
      seriesNumber: 1,
      seriesDescription: '',
      modality: '',
      studyDateDicom: '',
      instanceNumber: 1,
      sliceLocation: null,
      imagePositionPatient: '',
      imageOrientationPatient: '1\\0\\0\\0\\1\\0',
      transferSyntaxUid: '',
      photometricInterpretation: 'MONOCHROME2',
      rows: 0,
      columns: 0,
      bitsAllocated: 16,
      numberOfFrames: 1,
      pixelSpacingX: 1,
      pixelSpacingY: 1,
      sliceThickness: 3,
      windowWidth: 400,
      windowCenter: 40,
      trMs: null,
      teMs: null,
      kvp: null,
      sha256Hash: '',
      patientName: '',
    };
  }
}

export async function writeEncryptedDicomInstance(
  studyId: number,
  seriesId: number,
  plainBytes: Buffer,
): Promise<{ storageKey: string; ivHex: string; authTagHex: string }> {
  const key = getVaultEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainBytes), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const fileUuid = crypto.randomUUID();
  const storageKey = `study_${studyId}/series_${seriesId}/${fileUuid}.dcm.enc`;
  const targetPath = resolveConfinedVaultPath(storageKey);

  await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.promises.writeFile(targetPath, encrypted);

  return {
    storageKey,
    ivHex: iv.toString('hex'),
    authTagHex: authTag.toString('hex'),
  };
}

export async function readEncryptedDicomInstance(
  storageKey: string,
  ivHex: string,
  authTagHex: string,
): Promise<Buffer> {
  const targetPath = resolveConfinedVaultPath(storageKey);
  const encrypted = await fs.promises.readFile(targetPath);
  const key = getVaultEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}
